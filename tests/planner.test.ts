import { describe, expect, it } from "vitest";
import { getGreenServices } from "@/lib/utils/dataset";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { buildServicePlan } from "@/lib/tools/servicePlanBuilder";
import { getEffectiveDayHours } from "@/lib/utils/schedule";
import { timeStringToMinutes } from "@/lib/validation/schemas";
import type { UserServiceRequirements } from "@/types/services";

describe("Personalized Service Plan Builder", () => {
  const realServicesById = new Map(getGreenServices().map((s) => [s.id, s]));

  it("14. builds a recurring monthly schedule without inventing calendar dates unless startDate is given", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requiredRecyclableMaterials: ["paper", "e_waste"],
        requiredOrganicWaste: ["kitchen_scraps"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredDays: ["saturday"],
        preferredTimeWindow: {
          startTime: "10:00",
          endTime: "12:00",
        },
      },
    };

    const matches = matchGreenServices(req);
    const planWithoutDate = buildServicePlan(req, matches, {
      cadence: "monthly",
    });

    expect(planWithoutDate.valid).toBe(true);
    expect(planWithoutDate.cadence).toBe("monthly");
    expect(planWithoutDate.visits.length).toBeGreaterThanOrEqual(2);
    expect(planWithoutDate.uncoveredMaterials).toEqual([]);

    for (const visit of planWithoutDate.visits) {
      expect(visit.scheduleType).toBe("monthly");
      expect(visit.monthlyOccurrence).toBeDefined();
      expect(visit.occurrenceLabel).toMatch(/of the month$/);
      expect(visit.suggestedDate).toBeUndefined();
      expect(visit.itemsToDispose.length).toBeGreaterThan(0);
    }
    expect(planWithoutDate.bookingDisclaimer).toMatch(/No visits have been booked/i);

    const planWithDate = buildServicePlan(req, matches, {
      cadence: "monthly",
      startDate: "2027-01-01",
    });
    expect(planWithDate.valid).toBe(true);
    for (const visit of planWithDate.visits) {
      expect(visit.suggestedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("15 & 16. builds a weekly schedule grouping compatible materials and avoiding duplicate visits", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: [
          "paper",
          "cardboard",
          "plastic_pet",
          "e_waste",
          "batteries",
        ],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["saturday"],
      },
    };

    const matches = matchGreenServices(req);
    const plan = buildServicePlan(req, matches, { cadence: "weekly" });

    expect(plan.valid).toBe(true);
    expect(plan.uncoveredMaterials).toEqual([]);
    // REC-001 handles paper+cardboard+plastic_pet; REC-002 handles e_waste+batteries -> exactly 2 visits!
    expect(plan.visits).toHaveLength(2);
    const serviceIds = plan.visits.map((v) => v.serviceId);
    expect(new Set(serviceIds).size).toBe(serviceIds.length);
    expect(serviceIds).toContain("REC-001");
    expect(serviceIds).toContain("REC-002");

    const rec001Visit = plan.visits.find((v) => v.serviceId === "REC-001")!;
    expect(rec001Visit.itemsToDispose.sort()).toEqual(
      ["cardboard", "paper", "plastic_pet"].sort()
    );
    const rec002Visit = plan.visits.find((v) => v.serviceId === "REC-002")!;
    expect(rec002Visit.itemsToDispose.sort()).toEqual(
      ["batteries", "e_waste"].sort()
    );
  });

  it("17. guarantees every scheduled visit falls strictly inside actual effective operating hours (including overrides)", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper", "glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "Dwaraka Nagar",
        preferredDays: ["sunday"],
        preferredTimeWindow: {
          startTime: "08:00",
          endTime: "18:00",
        },
      },
    };

    const matches = matchGreenServices(req);
    const plan = buildServicePlan(req, matches, {
      cadence: "weekly",
      preferredSessionDurationMinutes: 60,
    });

    expect(plan.valid).toBe(true);
    expect(plan.visits.length).toBeGreaterThan(0);

    for (const visit of plan.visits) {
      const source = realServicesById.get(visit.serviceId)!;
      expect(source).toBeDefined();
      const effective = getEffectiveDayHours(
        source.operatingHours,
        visit.dayOfWeek
      );
      expect(effective).not.toBeNull();
      expect(timeStringToMinutes(visit.suggestedTime.startTime)).toBeGreaterThanOrEqual(
        timeStringToMinutes(effective!.openTime)
      );
      expect(timeStringToMinutes(visit.suggestedTime.endTime)).toBeLessThanOrEqual(
        timeStringToMinutes(effective!.closeTime)
      );
      expect(timeStringToMinutes(visit.suggestedTime.startTime)).toBeLessThan(
        timeStringToMinutes(visit.suggestedTime.endTime)
      );
    }

    // REC-012 Sunday override is 10:00-16:00, so 08:00-18:00 must be clamped to start at 10:00.
    const rec012Visit = plan.visits.find((v) => v.serviceId === "REC-012")!;
    expect(rec012Visit.dayOfWeek).toBe("sunday");
    expect(rec012Visit.suggestedTime).toEqual({
      startTime: "10:00",
      endTime: "11:00",
    });
  });

  it("explicitly lists uncovered materials when plan cannot cover all requested items", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper", "textiles"],
        requireWheelchairAccessible: true,
        requireAccessibleParking: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    const matches = matchGreenServices(req);
    const plan = buildServicePlan(req, matches, { cadence: "weekly" });
    expect(plan.valid).toBe(true);
    expect(plan.coveredMaterials).toContain("paper");
    expect(plan.uncoveredMaterials).toEqual(["textiles"]);
    expect(plan.notes.some((n) => /textiles/i.test(n))).toBe(true);
  });

  it("handles invalid planner options gracefully and logs error", () => {
    const req: UserServiceRequirements = {
      mandatory: { category: "park" },
      flexible: {},
    };
    const matches = matchGreenServices(req);
    const badPlan = buildServicePlan(req, matches, {
      cadence: "weekly",
      startDate: "2027-02-30",
    });
    expect(badPlan.valid).toBe(false);
    expect(badPlan.inputErrors.length).toBeGreaterThan(0);
    expect(badPlan.executionLog[0].status).toBe("error");
  });

  it("produces genuine sequential execution logs for planner runs", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
      },
    };
    const matches = matchGreenServices(req);
    const plan = buildServicePlan(req, matches, { cadence: "weekly" });

    expect(plan.executionLog.length).toBeGreaterThanOrEqual(3);
    for (const entry of plan.executionLog) {
      expect(entry.stepId).toMatch(/^SP-\d{3}$/);
      expect(entry.toolName).toBe("service_plan_builder");
      expect(entry.explanation.length).toBeGreaterThan(0);
    }
  });
});
