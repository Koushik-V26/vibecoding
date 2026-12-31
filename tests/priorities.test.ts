import { describe, expect, it } from "vitest";
import { getLocalityMap } from "@/lib/utils/dataset";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { applyConversationalUpdate } from "@/lib/agent/conversationUpdater";
import type { GreenService, UserServiceRequirements } from "@/types/services";

const baseLabel =
  "Synthetic dataset entry — fictional facility for demonstration purposes only.";

/**
 * Green Hub A / B / C / D fixture representing the master specification scenario:
 * - Hub A: Accessible (Yes), accepts paper, nearby, Sunday -> eligible alternative
 * - Hub B: Wheelchair NOT accessible (No), accepts paper+glass, exact area, Sunday -> INELIGIBLE when critical!
 * - Hub C: Accessible (Yes), accepts paper, exact area, Mon-Sat (alt day) -> eligible alternative
 * - Hub D: Accessible (Yes), accepts paper+glass, exact area, Sunday -> BEST ELIGIBLE MATCH (#1)
 */
const GREEN_HUB_FIXTURE: GreenService[] = [
  {
    id: "REC-901",
    name: "Green Hub A",
    category: "recycling_point",
    locality: "Seethammadhara",
    nearbyAreas: ["MVP Colony", "Dwaraka Nagar", "Madhurawada"],
    description: "Fictional accessible hub A in nearby Seethammadhara.",
    operatingHours: {
      days: ["sunday"],
      openTime: "09:00",
      closeTime: "17:00",
    },
    accessibility: {
      wheelchairAccessible: true,
      stepFreeEntry: true,
      accessibleParking: true,
      accessibleRestroom: false,
      tactilePaving: false,
      seatingAvailable: true,
      assistanceAvailable: true,
    },
    isSynthetic: true,
    syntheticLabel: baseLabel,
    acceptedMaterials: ["paper"],
    dropOffType: "staffed_counter",
    requiresSorting: true,
    bulkDropOffAvailable: false,
  },
  {
    id: "REC-902",
    name: "Green Hub B",
    category: "recycling_point",
    locality: "MVP Colony",
    nearbyAreas: ["Seethammadhara", "Dwaraka Nagar", "Madhurawada"],
    description: "Fictional non-accessible hub B in MVP Colony.",
    operatingHours: {
      days: ["sunday"],
      openTime: "09:00",
      closeTime: "17:00",
    },
    accessibility: {
      wheelchairAccessible: false,
      stepFreeEntry: false,
      accessibleParking: false,
      accessibleRestroom: false,
      tactilePaving: false,
      seatingAvailable: false,
      assistanceAvailable: false,
    },
    isSynthetic: true,
    syntheticLabel: baseLabel,
    acceptedMaterials: ["paper", "glass"],
    dropOffType: "self_service_bin",
    requiresSorting: true,
    bulkDropOffAvailable: false,
  },
  {
    id: "REC-903",
    name: "Green Hub C",
    category: "recycling_point",
    locality: "MVP Colony",
    nearbyAreas: ["Seethammadhara", "Dwaraka Nagar", "Madhurawada"],
    description: "Fictional accessible hub C open Monday to Saturday.",
    operatingHours: {
      days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"],
      openTime: "09:00",
      closeTime: "17:00",
    },
    accessibility: {
      wheelchairAccessible: true,
      stepFreeEntry: true,
      accessibleParking: false,
      accessibleRestroom: false,
      tactilePaving: false,
      seatingAvailable: true,
      assistanceAvailable: true,
    },
    isSynthetic: true,
    syntheticLabel: baseLabel,
    acceptedMaterials: ["paper"],
    dropOffType: "hybrid",
    requiresSorting: true,
    bulkDropOffAvailable: false,
  },
  {
    id: "REC-904",
    name: "Green Hub D",
    category: "recycling_point",
    locality: "MVP Colony",
    nearbyAreas: ["Seethammadhara", "Dwaraka Nagar", "Madhurawada"],
    description: "Fictional fully accessible hub D in MVP Colony open Sunday.",
    operatingHours: {
      days: ["sunday"],
      openTime: "08:00",
      closeTime: "18:00",
    },
    accessibility: {
      wheelchairAccessible: true,
      stepFreeEntry: true,
      accessibleParking: true,
      accessibleRestroom: true,
      tactilePaving: true,
      seatingAvailable: true,
      assistanceAvailable: true,
    },
    isSynthetic: true,
    syntheticLabel: baseLabel,
    acceptedMaterials: ["paper", "glass"],
    dropOffType: "staffed_counter",
    requiresSorting: false,
    bulkDropOffAvailable: true,
  },
];

const HUB_DISTANCES: Record<string, number> = {
  "REC-901": 6.5, // A
  "REC-902": 0.8, // B (closest, but NOT wheelchair accessible!)
  "REC-903": 2.1, // C
  "REC-904": 1.4, // D
};

describe("Master Specification: Priority Engine, Green Hub A/B/C/D & Conversational Updates", () => {
  const localityMap = getLocalityMap();

  it("ranks Green Hub D as best match, keeps A and C visible as alternatives, and isolates B as ineligible", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper", "glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferredDays: ["sunday"],
        preferredTimeWindow: { startTime: "09:00", endTime: "12:00" },
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        schedule: "medium",
        distance: "medium",
      },
    };

    const result = matchGreenServices(req, {
      services: GREEN_HUB_FIXTURE,
      localityMap,
      distanceMap: HUB_DISTANCES,
    });

    expect(result.valid).toBe(true);
    // D is the best eligible match (#1).
    expect(result.recommendations[0].serviceName).toBe("Green Hub D");
    // A and C remain visible as ALL eligible alternatives (3 eligible total: D, A, C).
    expect(result.recommendations).toHaveLength(3);
    const eligibleNames = result.recommendations.map((r) => r.serviceName);
    expect(eligibleNames).toContain("Green Hub A");
    expect(eligibleNames).toContain("Green Hub C");
    expect(eligibleNames).not.toContain("Green Hub B");

    // B is separately identified as ineligible with explicit accessibility conflict explanation.
    expect(result.excludedServices).toHaveLength(1);
    expect(result.excludedServices[0].serviceName).toBe("Green Hub B");
    expect(result.excludedServices[0].reasonCategories).toContain(
      "accessibility_conflict"
    );
    expect(result.excludedServices[0].accessibilityStatus.wheelchairAccessible).toBe(
      "no"
    );
    expect(result.excludedServices[0].requiresConfirmationToRelax).toBe(true);
  });

  it("requires explicit user confirmation before relaxing critical accessibility to make Hub B eligible", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper", "glass"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferredDays: ["sunday"],
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        schedule: "medium",
        distance: "medium",
      },
    };

    // Attempt 1: WITHOUT explicit confirmation -> MUST refuse to silently relax!
    const pending = applyConversationalUpdate(
      req,
      "weekly",
      "Relax wheelchair access requirement"
    );
    expect(pending.applied).toBe(false);
    expect(pending.requiresConfirmation).toBe(true);
    expect(pending.pendingConfirmation).toBeDefined();
    expect(
      pending.updatedRequirements.mandatory.requireWheelchairAccessible
    ).toBe(true);

    // Attempt 2: WITH explicit confirmation -> relaxes & Hub B becomes eligible on recalculation!
    const confirmed = applyConversationalUpdate(
      req,
      "weekly",
      "Relax wheelchair access requirement",
      { confirmRelaxation: true }
    );
    expect(confirmed.applied).toBe(true);
    expect(confirmed.requiresConfirmation).toBe(false);
    expect(
      confirmed.updatedRequirements.mandatory.requireWheelchairAccessible
    ).toBeUndefined();

    const recalculated = matchGreenServices(confirmed.updatedRequirements, {
      services: GREEN_HUB_FIXTURE,
      localityMap,
      distanceMap: HUB_DISTANCES,
    });
    expect(
      recalculated.recommendations.some((r) => r.serviceName === "Green Hub B")
    ).toBe(true);
  });

  it("treats unknown accessibility as unverified and excludes it when accessibility is critical", () => {
    const unknownHub = {
      ...structuredClone(GREEN_HUB_FIXTURE[3]),
      id: "REC-999",
      name: "Unknown Access Hub",
      accessibility: {
        ...GREEN_HUB_FIXTURE[3].accessibility,
        wheelchairAccessible: "unknown",
      },
    } as unknown as GreenService;

    const result = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["paper"],
          requireWheelchairAccessible: true,
        },
        flexible: { preferredLocality: "MVP Colony" },
        priorities: { accessibility: "critical" },
      },
      { services: [unknownHub, GREEN_HUB_FIXTURE[3]], localityMap }
    );

    expect(result.recommendations.map((r) => r.serviceId)).toEqual(["REC-904"]);
    expect(result.excludedServices).toHaveLength(1);
    expect(result.excludedServices[0].isUnverified).toBe(true);
    expect(result.excludedServices[0].reasonCategories).toContain(
      "accessibility_unknown"
    );
    expect(
      result.excludedServices[0].accessibilityStatus.wheelchairAccessible
    ).toBe("unknown");
  });

  it("re-ranks alternatives when user changes priority levels (distance vs schedule)", () => {
    const baseReq: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferredDays: ["sunday"],
        preferredTimeWindow: { startTime: "09:00", endTime: "12:00" },
      },
    };

    // High schedule priority favors Hub A (open Sunday) over Hub C (closed Sunday).
    const schedPriority = matchGreenServices(
      {
        ...baseReq,
        priorities: {
          waste: "critical",
          accessibility: "critical",
          schedule: "high",
          locality: "flexible",
          distance: "flexible",
        },
      },
      {
        services: [GREEN_HUB_FIXTURE[0], GREEN_HUB_FIXTURE[2]], // A vs C
        localityMap,
        distanceMap: HUB_DISTANCES,
      }
    );
    expect(schedPriority.recommendations[0].serviceName).toBe("Green Hub A");

    // High distance & locality priority favors closer exact-area Hub C (2.1 km) over Hub A (6.5 km).
    const distPriority = matchGreenServices(
      {
        ...baseReq,
        priorities: {
          waste: "critical",
          accessibility: "critical",
          distance: "high",
          locality: "high",
          schedule: "flexible",
        },
      },
      {
        services: [GREEN_HUB_FIXTURE[0], GREEN_HUB_FIXTURE[2]], // A vs C
        localityMap,
        distanceMap: HUB_DISTANCES,
      }
    );
    expect(distPriority.recommendations[0].serviceName).toBe("Green Hub C");
  });

  it("enforces maximum simulated travel distance and reports excluded records", () => {
    const result = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["paper"],
          requireWheelchairAccessible: true,
          maxSimulatedDistanceKm: 3,
        },
        flexible: {
          preferredLocality: "MVP Colony",
          allowNearbyLocalities: true,
        },
        priorities: { distance: "critical" },
      },
      {
        services: GREEN_HUB_FIXTURE,
        localityMap,
        distanceMap: HUB_DISTANCES,
      }
    );

    // Hub A (6.5 km) must be excluded; D (1.4 km) and C (2.1 km) pass.
    expect(
      result.recommendations.some((r) => r.serviceName === "Green Hub A")
    ).toBe(false);
    const excludedA = result.excludedServices.find(
      (e) => e.serviceName === "Green Hub A"
    );
    expect(excludedA?.reasonCategories).toContain("distance_exceeded");
    expect(excludedA?.isSimulatedDistance).toBe(true);
  });

  it("treats schedule conflicts as hard exclusions when schedule priority is critical", () => {
    const result = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["paper"],
          requireWheelchairAccessible: true,
        },
        flexible: {
          preferredLocality: "MVP Colony",
          allowNearbyLocalities: true,
          preferredDays: ["sunday"],
        },
        priorities: { schedule: "critical" },
      },
      {
        services: GREEN_HUB_FIXTURE,
        localityMap,
      }
    );

    // Hub C is closed Sunday -> must be excluded with schedule_conflict!
    expect(
      result.recommendations.some((r) => r.serviceName === "Green Hub C")
    ).toBe(false);
    const excludedC = result.excludedServices.find(
      (e) => e.serviceName === "Green Hub C"
    );
    expect(excludedC?.reasonCategories).toContain("schedule_conflict");
  });

  it("reports uncovered waste categories and zero-eligible-services state accurately", () => {
    const result = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requiredRecyclableMaterials: ["batteries"],
          requireWheelchairAccessible: true,
        },
        flexible: { preferredLocality: "MVP Colony" },
      },
      {
        services: GREEN_HUB_FIXTURE,
        localityMap,
      }
    );

    expect(result.recommendations).toEqual([]);
    expect(result.wasteCoverage.completeCoverage).toBe(false);
    expect(result.wasteCoverage.uncoveredMaterials).toEqual(["batteries"]);
    expect(result.excludedServices.length).toBe(4);
  });

  it("applies conversational requirement updates while preserving existing context", () => {
    const initial: UserServiceRequirements = {
      mandatory: {
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredDays: ["sunday"],
      },
      priorities: {
        waste: "critical",
        locality: "high",
        schedule: "medium",
        accessibility: "critical",
        distance: "medium",
      },
    };

    const updated = applyConversationalUpdate(
      initial,
      "weekly",
      "Try Madhurawada, also recycle glass, make schedule critical, and switch to monthly plan"
    );

    expect(updated.applied).toBe(true);
    expect(updated.requiresConfirmation).toBe(false);
    expect(updated.updatedCadence).toBe("monthly");
    expect(updated.updatedRequirements.flexible.preferredLocality).toBe(
      "Madhurawada"
    );
    // Existing context preserved!
    expect(updated.updatedRequirements.flexible.preferredDays).toEqual([
      "sunday",
    ]);
    expect(
      updated.updatedRequirements.mandatory.requireWheelchairAccessible
    ).toBe(true);
    expect(
      updated.updatedRequirements.mandatory.requiredRecyclableMaterials
    ).toEqual(["paper", "glass"]);
    expect(updated.updatedRequirements.priorities?.schedule).toBe("critical");
  });
});
