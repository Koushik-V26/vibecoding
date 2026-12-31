import { describe, expect, it } from "vitest";
import { getGreenServices, getLocalityMap } from "@/lib/utils/dataset";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import {
  getEffectiveDayHours,
  getWindowOverlap,
  isOpenOnDayAtTime,
} from "@/lib/utils/schedule";
import type { GreenService, UserServiceRequirements } from "@/types/services";

describe("Green Services Directory Matcher", () => {
  const realServices = getGreenServices();
  const realLocalityMap = getLocalityMap();
  const validDatasetIds = new Set(realServices.map((s) => s.id));

  it("1. matches exact locality recycling points and ranks them first", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
      },
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.recommendations.length).toBeGreaterThan(0);

    for (const rec of result.recommendations) {
      expect(validDatasetIds.has(rec.serviceId)).toBe(true);
      expect(rec.locality).toBe("MVP Colony");
      expect(rec.localityRelation).toBe("exact");
      expect(rec.fallbackLevel).toBe(0);
      expect(rec.score).toBe(100);
      expect(rec.isSyntheticReminder).toMatch(/synthetic|fictional/i);
    }
    expect(result.wasteCoverage.completeCoverage).toBe(true);
    expect(result.greenFlex.fallbackTriggered).toBe(false);
  });

  it("2. includes valid nearby locality matches from locality_map.json when allowed", () => {
    const req: UserServiceRequirements = {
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

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    // In MVP Colony, REC-003 accepts glass but is NOT wheelchair accessible.
    expect(result.recommendations.some((r) => r.serviceId === "REC-003")).toBe(
      false
    );
    const allowedNeighbors = new Set(
      realLocalityMap.localities["MVP Colony"].nearby
    );
    expect(result.recommendations.length).toBeGreaterThan(0);
    for (const rec of result.recommendations) {
      expect(allowedNeighbors.has(rec.locality)).toBe(true);
      expect(rec.localityRelation).toBe("nearby");
      expect(rec.accessibility.wheelchairAccessible).toBe(true);
    }
  });

  it("3. matches a single organic waste category at composting hubs only", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requiredOrganicWaste: ["coconut_shells"],
      },
      flexible: {
        preferredLocality: "Madhurawada",
      },
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.recommendations.length).toBeGreaterThan(0);
    for (const rec of result.recommendations) {
      expect(rec.category).toBe("composting_hub");
      expect(rec.acceptedMaterials).toContain("coconut_shells");
    }
    expect(result.recommendations[0].serviceId).toBe("CMP-005");
    expect(result.wasteCoverage.coveredMaterials).toEqual(["coconut_shells"]);
  });

  it("4. covers multiple waste categories collectively across multiple facilities", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper", "e_waste"],
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
      },
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.wasteCoverage.requiredMaterials).toEqual([
      "paper",
      "e_waste",
    ]);
    expect(result.wasteCoverage.completeCoverage).toBe(true);
    expect(result.wasteCoverage.uncoveredMaterials).toEqual([]);
    // REC-001 covers paper, REC-002 covers e_waste.
    expect(result.wasteCoverage.materialToServiceIds.paper).toContain("REC-001");
    expect(result.wasteCoverage.materialToServiceIds.e_waste).toContain(
      "REC-002"
    );
    // Neither covers both, so collective coverage is required.
    expect(result.wasteCoverage.materialToServiceIds.paper).not.toContain(
      "REC-002"
    );
    expect(result.wasteCoverage.materialToServiceIds.e_waste).not.toContain(
      "REC-001"
    );
  });

  it("5. explicitly reports uncovered materials when no eligible service accepts them", () => {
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

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.wasteCoverage.completeCoverage).toBe(false);
    expect(result.wasteCoverage.coveredMaterials).toContain("paper");
    expect(result.wasteCoverage.uncoveredMaterials).toContain("textiles");
    expect(
      result.unavailableRequirements.some((msg) => /textiles/i.test(msg))
    ).toBe(true);
  });

  it("6. strictly enforces mandatory wheelchair accessibility", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        requireWheelchairAccessible: true,
      },
      flexible: {},
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.recommendations.length).toBeGreaterThan(0);
    for (const rec of result.recommendations) {
      expect(rec.accessibility.wheelchairAccessible).toBe(true);
    }
    const excludedFalse = realServices.filter(
      (s) =>
        s.accessibility.wheelchairAccessible !== true &&
        s.accessibility.wheelchairAccessible !== "yes"
    );
    for (const s of excludedFalse) {
      expect(result.recommendations.some((r) => r.serviceId === s.id)).toBe(
        false
      );
    }
  });

  it("7. excludes records with unknown (undefined/missing) accessibility when mandatory", () => {
    const base = structuredClone(realServices[0]) as GreenService;
    const unknownAccessRecord = {
      ...base,
      id: "REC-999",
      accessibility: {
        ...base.accessibility,
        wheelchairAccessible: undefined,
      },
    } as unknown as GreenService;

    const result = matchGreenServices(
      {
        mandatory: {
          category: "recycling_point",
          requireWheelchairAccessible: true,
        },
        flexible: {
          preferredLocality: "MVP Colony",
          allowNearbyLocalities: false,
        },
      },
      {
        services: [unknownAccessRecord, realServices[0]],
        localityMap: realLocalityMap,
      }
    );

    expect(result.valid).toBe(true);
    expect(result.recommendations.map((r) => r.serviceId)).toEqual(["REC-001"]);
  });

  it("8. handles preferred Sunday availability accurately including overrides", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["e_waste"],
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredDays: ["sunday"],
        allowNearbyLocalities: true,
      },
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    // REC-002 in MVP Colony is open Sunday 10:00-19:00.
    expect(result.recommendations[0].serviceId).toBe("REC-002");
    expect(result.recommendations[0].fallbackLevel).toBe(0);
    // REC-008 in Madhurawada is Mon-Fri only, so it must be Level 3 (nearby + alt day).
    const rec008 = result.recommendations.find((r) => r.serviceId === "REC-008");
    expect(rec008).toBeDefined();
    expect(rec008?.fallbackLevel).toBe(3);
  });

  it("9. enforces mandatory operating-day constraints without relaxing them", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        mustBeOpenOnDays: ["sunday"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
    };

    const result = matchGreenServices(req);
    expect(result.valid).toBe(true);
    expect(result.recommendations.length).toBeGreaterThan(0);
    for (const rec of result.recommendations) {
      expect(rec.operatingHours.days).toContain("sunday");
      expect(rec.accessibility.wheelchairAccessible).toBe(true);
    }
    // REC-001 is closed Sundays; REC-003 is not wheelchair accessible.
    expect(result.recommendations.some((r) => r.serviceId === "REC-001")).toBe(
      false
    );
    expect(result.recommendations.some((r) => r.serviceId === "REC-003")).toBe(
      false
    );
  });

  it("10. matches preferred time windows accurately using actual day overrides", () => {
    const rec001 = realServices.find((s) => s.id === "REC-001")!;
    // REC-001 Saturday override is 09:00-15:00 (not standard 08:00-18:00).
    expect(getEffectiveDayHours(rec001.operatingHours, "saturday")).toEqual({
      day: "saturday",
      openTime: "09:00",
      closeTime: "15:00",
      isOverride: true,
      label: "Saturday shorter intake",
    });
    expect(isOpenOnDayAtTime(rec001.operatingHours, "saturday", "08:30")).toBe(
      false
    );
    expect(isOpenOnDayAtTime(rec001.operatingHours, "saturday", "15:00")).toBe(
      false
    );
    expect(
      getWindowOverlap(rec001.operatingHours, "saturday", {
        startTime: "14:00",
        endTime: "17:00",
      })
    ).toEqual({
      startTime: "14:00",
      endTime: "15:00",
    });
    expect(
      getWindowOverlap(rec001.operatingHours, "saturday", {
        startTime: "15:30",
        endTime: "17:30",
      })
    ).toBeNull();
  });

  it("18. records genuine sequential execution-log entries across matcher and GreenFlex", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "composting_hub",
        requiredOrganicWaste: ["kitchen_scraps"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "Gajuwaka",
        preferredDays: ["sunday"],
      },
    };

    const result = matchGreenServices(req);
    expect(result.executionLog.length).toBeGreaterThanOrEqual(4);

    for (const entry of result.executionLog) {
      expect(entry.stepId).toMatch(/^(DM|GF)-\d{3}$/);
      expect(["directory_matcher", "greenflex_fallback"]).toContain(
        entry.toolName
      );
      expect(entry.action.length).toBeGreaterThan(0);
      expect(entry.inputSummary.length).toBeGreaterThan(0);
      expect(entry.resultSummary.length).toBeGreaterThan(0);
      expect(entry.explanation.length).toBeGreaterThan(0);
    }
    expect(
      result.executionLog.some((e) => e.toolName === "greenflex_fallback")
    ).toBe(true);
  });

  it("19. supports park discovery without ever treating parks as recycling or composting facilities", () => {
    const parkReq: UserServiceRequirements = {
      mandatory: {
        category: "park",
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        preferredAmenities: ["walking_track", "shaded_seating"],
        preferShadedAreas: true,
      },
    };

    const parkResult = matchGreenServices(parkReq);
    expect(parkResult.valid).toBe(true);
    expect(parkResult.recommendations[0].serviceId).toBe("PRK-001");
    expect(parkResult.recommendations[0].category).toBe("park");

    // Requesting waste with category="park" must NEVER return parks.
    const invalidParkWasteReq: UserServiceRequirements = {
      mandatory: {
        category: "park",
        requiredRecyclableMaterials: ["paper"],
      },
      flexible: {},
    };
    const wasteResult = matchGreenServices(invalidParkWasteReq);
    expect(wasteResult.valid).toBe(true);
    expect(wasteResult.recommendations).toEqual([]);
    expect(wasteResult.wasteCoverage.uncoveredMaterials).toEqual(["paper"]);
  });

  it("20. handles empty valid queries and malformed invalid inputs gracefully", () => {
    const emptyValid = matchGreenServices({
      mandatory: {},
      flexible: {},
    });
    expect(emptyValid.valid).toBe(true);
    expect(emptyValid.inputErrors).toEqual([]);
    expect(emptyValid.recommendations).toHaveLength(70);

    const badTime = matchGreenServices({
      mandatory: {
        mustBeOpenAtTime: "25:99",
      },
      flexible: {
        preferredTimeWindow: {
          startTime: "18:00",
          endTime: "08:00",
        },
      },
    });
    expect(badTime.valid).toBe(false);
    expect(badTime.inputErrors.length).toBeGreaterThanOrEqual(2);
    expect(badTime.executionLog[0].status).toBe("error");

    const malformed = matchGreenServices(
      null as unknown as UserServiceRequirements
    );
    expect(malformed.valid).toBe(false);
    expect(malformed.recommendations).toEqual([]);
  });

  it("21. accurately classifies schedule availability, excludes unknown schedules when critical, and responds to day/time changes", () => {
    // Switching Saturday -> Sunday in MVP Colony for paper genuinely changes top match!
    const saturday = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["saturday"],
        preferredTimeWindow: { startTime: "09:00", endTime: "12:00" },
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        preferredDays: "high",
        preferredHours: "high",
        schedule: "high",
        distance: "medium",
      },
    });
    expect(saturday.recommendations[0].serviceId).toBe("REC-001");
    expect(saturday.recommendations[0].scheduleAvailabilityStatus).toBe(
      "available_preferred_time"
    );
    const rec032OnSat = saturday.recommendations.find(
      (r) => r.serviceId === "REC-032"
    );
    expect(rec032OnSat?.scheduleAvailabilityStatus).toBe("closed_selected_day");
    expect(rec032OnSat?.scoreBreakdown.daysScore).toBe(0);
    expect(rec032OnSat?.scoreBreakdown.hoursScore).toBe(0);

    const sunday = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["sunday"],
        preferredTimeWindow: { startTime: "09:00", endTime: "12:00" },
      },
      priorities: {
        waste: "critical",
        accessibility: "critical",
        locality: "high",
        preferredDays: "high",
        preferredHours: "high",
        schedule: "high",
        distance: "medium",
      },
    });
    expect(sunday.recommendations[0].serviceId).toBe("REC-032");
    expect(sunday.recommendations[0].scheduleAvailabilityStatus).toBe(
      "available_preferred_time"
    );

    // Unknown schedule (REC-040 in Pendurthi) is excluded when preferredDays is critical!
    const pendurthiCritical = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
      },
      flexible: {
        preferredLocality: "Pendurthi",
        allowNearbyLocalities: false,
        preferredDays: ["sunday"],
      },
      priorities: {
        waste: "critical",
        accessibility: "flexible",
        locality: "high",
        preferredDays: "critical",
        preferredHours: "medium",
        schedule: "critical",
        distance: "flexible",
      },
    });
    expect(
      pendurthiCritical.recommendations.some((r) => r.serviceId === "REC-040")
    ).toBe(false);
    const excl040 = pendurthiCritical.excludedServices.find(
      (e) => e.serviceId === "REC-040"
    );
    expect(excl040?.isUnverified).toBe(true);
    expect(excl040?.reasonCategories).toContain("schedule_unknown");
    expect(excl040?.scheduleAvailabilityStatus).toBe("unknown_schedule");

    // New accessibility flags (accessiblePathways, seatingAvailable, assistanceAvailable) filter strictly!
    const pathwayCheck = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireAccessiblePathways: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
      },
      priorities: { accessibility: "critical" },
    });
    // REC-032 has accessiblePathways: "unknown" -> must be excluded as unverified!
    expect(
      pathwayCheck.recommendations.some((r) => r.serviceId === "REC-032")
    ).toBe(false);
    const excl032 = pathwayCheck.excludedServices.find(
      (e) => e.serviceId === "REC-032"
    );
    expect(excl032?.isUnverified).toBe(true);
    expect(excl032?.reasonCategories).toContain("accessibility_unknown");
  });
});
