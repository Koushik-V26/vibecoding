import { describe, expect, it } from "vitest";
import { getGreenServices, getLocalityMap } from "@/lib/utils/dataset";
import {
  SIMULATED_DISTANCE_DISCLAIMER,
  buildSimulatedDistanceMap,
} from "@/lib/utils/simulatedDistances";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { applyConversationalUpdate } from "@/lib/agent/conversationUpdater";
import type { GreenService, UserServiceRequirements } from "@/types/services";

describe("Final Functional Upgrade: Priority Engine & Simulated Distances", () => {
  const realServices = getGreenServices();
  const realLocalityMap = getLocalityMap();

  it("1. enforces Critical accessibility strictly and treats non-critical accessibility as soft preference", () => {
    const reqBase: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    // Critical -> REC-003 (wheelchair=false) MUST be excluded into excludedServices.
    const criticalRes = matchGreenServices({
      ...reqBase,
      priorities: { accessibility: "critical" },
    });
    expect(
      criticalRes.recommendations.some((r) => r.serviceId === "REC-003")
    ).toBe(false);
    expect(
      criticalRes.excludedServices.some((e) => e.serviceId === "REC-003")
    ).toBe(true);

    // High (NOT Critical) -> REC-003 stays eligible, ranked below accessible services!
    const softRes = matchGreenServices({
      ...reqBase,
      priorities: { accessibility: "high", locality: "flexible" },
    });
    expect(
      softRes.recommendations.some((r) => r.serviceId === "REC-003")
    ).toBe(true);
    const rec003 = softRes.recommendations.find((r) => r.serviceId === "REC-003")!;
    expect(rec003.scoreBreakdown.accessibilityScore).toBe(0);
    expect(rec003.accessibilityStatus?.wheelchairAccessible).toBe("no");
  });

  it("2. differentiates High (weight 3) vs Medium (weight 2) preference scoring with explicit explanation", () => {
    const highSched = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredDays: ["sunday"],
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        schedule: "high",
        locality: "medium",
      },
    });
    const wSched = highSched.recommendations[0].scoreBreakdown.normalizedWeights;
    expect(wSched.schedule).toBeGreaterThan(wSched.locality);
    expect(highSched.recommendations[0].scoreBreakdown.explanation).toMatch(
      /Normalized weights:/
    );
  });

  it("3. treats distance as flexible ranking when non-critical, and hard limit only when Critical", () => {
    const distanceMap = buildSimulatedDistanceMap("MVP Colony", realServices);

    const baseReq: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        maxSimulatedDistanceKm: 2.0,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    // Distance = Flexible -> services > 2.0 km are NOT excluded!
    const flexibleRes = matchGreenServices(
      { ...baseReq, priorities: { distance: "flexible" } },
      { distanceMap }
    );
    expect(
      flexibleRes.excludedServices.some((e) =>
        e.reasonCategories.includes("distance_exceeded")
      )
    ).toBe(false);
    expect(
      flexibleRes.recommendations.some(
        (r) => (r.simulatedDistanceKm ?? 0) > 2.0
      )
    ).toBe(true);

    // Distance = Critical -> services > 2.0 km ARE excluded with distance_exceeded!
    const criticalRes = matchGreenServices(
      { ...baseReq, priorities: { distance: "critical" } },
      { distanceMap }
    );
    expect(
      criticalRes.recommendations.every(
        (r) => (r.simulatedDistanceKm ?? 0) <= 2.0
      )
    ).toBe(true);
    expect(
      criticalRes.excludedServices.some((e) =>
        e.reasonCategories.includes("distance_exceeded")
      )
    ).toBe(true);
  });

  it("4. never treats unknown accessibility as confirmed accessible", () => {
    const unknownSvc = {
      ...structuredClone(realServices[0]),
      id: "REC-888",
      accessibility: {
        ...realServices[0].accessibility,
        wheelchairAccessible: undefined,
      },
    } as unknown as GreenService;

    // Critical excludes it as unverified.
    const criticalRes = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["paper"],
          requireWheelchairAccessible: true,
        },
        flexible: { preferredLocality: "MVP Colony" },
        priorities: { accessibility: "critical" },
      },
      { services: [unknownSvc, realServices[0]], localityMap: realLocalityMap }
    );
    expect(criticalRes.recommendations.map((r) => r.serviceId)).toEqual([
      "REC-001",
    ]);
    expect(criticalRes.excludedServices[0].isUnverified).toBe(true);
    expect(
      criticalRes.excludedServices[0].accessibilityStatus.wheelchairAccessible
    ).toBe("unknown");

    // Soft priority does NOT score unknown as 100%!
    const softRes = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["paper"],
          requireWheelchairAccessible: true,
        },
        flexible: { preferredLocality: "MVP Colony" },
        priorities: { accessibility: "high" },
      },
      { services: [unknownSvc, realServices[0]], localityMap: realLocalityMap }
    );
    const unkRec = softRes.recommendations.find(
      (r) => r.serviceId === "REC-888"
    )!;
    expect(unkRec.scoreBreakdown.accessibilityScore).toBeLessThan(100);
    expect(unkRec.accessibilityStatus?.wheelchairAccessible).toBe("unknown");
  });

  it("5 & 6. keeps ineligible services completely separate and returns ALL eligible alternatives", () => {
    const result = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        schedule: "medium",
        distance: "flexible",
      },
    });

    const eligibleIds = new Set(result.recommendations.map((r) => r.serviceId));
    const excludedIds = new Set(result.excludedServices.map((e) => e.serviceId));

    // Zero overlap between eligible and ineligible.
    for (const id of eligibleIds) {
      expect(excludedIds.has(id)).toBe(false);
    }
    // Every recycling point in dataset is accounted for (eligible + excluded = 35 total).
    expect(result.recommendations.length + result.excludedServices.length).toBe(
      35
    );
    // More than 3 eligible alternatives exist and all are returned.
    expect(result.recommendations.length).toBeGreaterThan(3);
  });

  it("7. supports explicit relaxation of critical accessibility via confirmation gate", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requireWheelchairAccessible: true,
      },
      flexible: { preferredLocality: "MVP Colony" },
      priorities: { accessibility: "critical" },
    };

    const gated = applyConversationalUpdate(
      req,
      "weekly",
      "Relax accessibility requirement"
    );
    expect(gated.requiresConfirmation).toBe(true);
    expect(gated.applied).toBe(false);

    const relaxed = applyConversationalUpdate(
      req,
      "weekly",
      "Relax accessibility requirement",
      { confirmRelaxation: true }
    );
    expect(relaxed.applied).toBe(true);
    expect(relaxed.updatedRequirements.priorities?.accessibility).toBe(
      "flexible"
    );
  });

  it("8. produces 100% deterministic rankings across repeated executions", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requiredRecyclableMaterials: ["paper", "glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredDays: ["sunday"],
        allowNearbyLocalities: true,
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        schedule: "medium",
        distance: "flexible",
      },
    };
    const distanceMap = buildSimulatedDistanceMap("MVP Colony", realServices);

    const first = matchGreenServices(req, { distanceMap });
    const second = matchGreenServices(req, { distanceMap });

    expect(second.recommendations.map((r) => [r.serviceId, r.score])).toEqual(
      first.recommendations.map((r) => [r.serviceId, r.score])
    );
    expect(second.excludedServices.map((e) => e.serviceId)).toEqual(
      first.excludedServices.map((e) => e.serviceId)
    );
  });

  it("9. clearly labels simulated distance metadata with zero GPS or address claims", () => {
    expect(SIMULATED_DISTANCE_DISCLAIMER).toMatch(/illustrative|simulated/i);
    expect(SIMULATED_DISTANCE_DISCLAIMER).toMatch(/not.*verified/i);

    const map = buildSimulatedDistanceMap("MVP Colony", realServices);
    expect(Object.keys(map)).toHaveLength(35);
    const res = matchGreenServices(
      {
        mandatory: { category: "park" },
        flexible: { preferredLocality: "MVP Colony" },
        priorities: { distance: "medium" },
      },
      { distanceMap: map }
    );
    for (const rec of res.recommendations) {
      expect(rec.isSimulatedDistance).toBe(true);
      expect(rec.explanation).toMatch(/illustrative/i);
      expect(rec.explanation).not.toMatch(/GPS|latitude|longitude/i);
    }
  });
});
