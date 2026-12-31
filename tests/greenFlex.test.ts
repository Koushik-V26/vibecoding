import { describe, expect, it } from "vitest";
import { getGreenServices, getLocalityMap } from "@/lib/utils/dataset";
import { generateGreenFlexAlternatives } from "@/lib/tools/greenFlexFallback";
import type { UserServiceRequirements } from "@/types/services";

describe("GreenFlex AI Fallback Engine", () => {
  const realServices = getGreenServices();
  const realLocalityMap = getLocalityMap();
  const validDatasetIds = new Set(realServices.map((s) => s.id));

  it("11. generates Level 1 alternate-time fallback inside the same locality", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["e_waste"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["tuesday"],
        preferredTimeWindow: {
          startTime: "07:00",
          endTime: "09:00",
        },
      },
    };

    const result = generateGreenFlexAlternatives(req);
    expect(result.fallbackTriggered).toBe(true);
    expect(result.exactMatches).toEqual([]);
    expect(result.noValidAlternative).toBe(false);
    expect(result.highestLevelUsed).toBe(1);

    const rec002Alt = result.alternatives.find((a) => a.serviceId === "REC-002");
    expect(rec002Alt).toBeDefined();
    expect(rec002Alt?.fallbackLevel).toBe(1);
    expect(rec002Alt?.locality).toBe("MVP Colony");
    expect(rec002Alt?.preferencesChanged.some((c) => /Time window adjusted/i.test(c))).toBe(true);
    expect(rec002Alt?.requirementsPreserved.some((r) => /Wheelchair accessible/i.test(r))).toBe(true);
    // Must suggest time inside REC-002 actual hours (10:00-19:00).
    expect(rec002Alt?.suggestedWindow?.startTime).toBe("10:00");
  });

  it("12. generates Level 2 nearby-locality fallback strictly using locality_map.json", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["e_waste"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "Gajuwaka",
        allowNearbyLocalities: true,
        preferredDays: ["sunday"],
        preferredTimeWindow: {
          startTime: "10:00",
          endTime: "14:00",
        },
      },
    };

    const result = generateGreenFlexAlternatives(req);
    expect(result.fallbackTriggered).toBe(true);
    expect(result.exactMatches).toEqual([]);
    expect(result.noValidAlternative).toBe(false);

    const allowedNeighbors = new Set(
      realLocalityMap.localities["Gajuwaka"].nearby
    );
    expect(allowedNeighbors.has("Dwaraka Nagar")).toBe(true);

    const rec012Alt = result.alternatives.find((a) => a.serviceId === "REC-012");
    expect(rec012Alt).toBeDefined();
    expect(rec012Alt?.fallbackLevel).toBe(2);
    expect(rec012Alt?.locality).toBe("Dwaraka Nagar");
    expect(rec012Alt?.preferencesChanged.some((c) => /Locality changed/i.test(c))).toBe(true);
    // All returned alternatives must originate from the real dataset and valid adjacency.
    for (const alt of result.alternatives) {
      expect(validDatasetIds.has(alt.serviceId)).toBe(true);
      expect(
        alt.locality === "Gajuwaka" || allowedNeighbors.has(alt.locality)
      ).toBe(true);
    }
  });

  it("13. reports noValidAlternative cleanly when mandatory constraints cannot be satisfied", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["textiles"],
        requireWheelchairAccessible: true,
        requireAccessibleParking: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    const result = generateGreenFlexAlternatives(req);
    expect(result.fallbackTriggered).toBe(true);
    expect(result.noValidAlternative).toBe(true);
    expect(result.exactMatches).toEqual([]);
    expect(result.alternatives).toEqual([]);
    expect(result.uncoveredMaterials).toEqual(["textiles"]);
    expect(result.reason).toMatch(/No service/i);
  });

  it("never relaxes mandatory wheelchair accessibility, waste acceptance, or operating-day/time rules", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "composting_hub",
        requiredOrganicWaste: ["coconut_shells"],
        requireWheelchairAccessible: true,
        mustBeOpenOnDays: ["sunday"],
        mustBeOpenAtTime: "10:00",
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferredTimeWindow: {
          startTime: "15:00",
          endTime: "17:00",
        },
      },
    };

    const result = generateGreenFlexAlternatives(req);
    expect(result.fallbackTriggered).toBe(true);
    expect(result.noValidAlternative).toBe(false);
    // CMP-005 (Madhurawada) accepts coconut_shells, wheelchair=true, Sunday 08:00-13:00 (open at 10:00!).
    expect(result.alternatives.length).toBeGreaterThan(0);
    for (const alt of result.alternatives) {
      expect(alt.service.category).toBe("composting_hub");
      expect(alt.acceptedMaterials).toContain("coconut_shells");
      expect(alt.accessibility.wheelchairAccessible).toBe(true);
      expect(alt.service.operatingHours.days).toContain("sunday");
    }
    // CMP-004 (Seethammadhara) accepts coconut_shells on Sunday but wheelchair=false -> MUST be excluded.
    expect(result.alternatives.some((a) => a.serviceId === "CMP-004")).toBe(
      false
    );
    // CMP-010 (Pendurthi) is wheelchair=true and accepts coconut_shells but CLOSED Sunday -> MUST be excluded.
    expect(result.alternatives.some((a) => a.serviceId === "CMP-010")).toBe(
      false
    );
  });

  it("returns no alternatives when mandatory time is outside all dataset operating hours", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        mustBeOpenOnDays: ["monday"],
        mustBeOpenAtTime: "23:00",
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    const result = generateGreenFlexAlternatives(req);
    expect(result.noValidAlternative).toBe(true);
    expect(result.alternatives).toEqual([]);
  });

  it("does not fabricate distances or travel times in fallback explanations", () => {
    const result = generateGreenFlexAlternatives({
      mandatory: {
        requiredRecyclableMaterials: ["glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    });

    const serialized = JSON.stringify(result.alternatives);
    expect(serialized).not.toMatch(/\b\d+\s?(km|miles?|mins?|minutes?)\b/i);
  });
});
