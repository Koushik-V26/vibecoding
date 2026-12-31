import { describe, expect, it } from "vitest";
import rawGreenServices from "@/data/green_services.json";
import rawLocalityMap from "@/data/locality_map.json";
import { LOCALITIES, RECYCLABLE_MATERIALS } from "@/types/services";
import {
  GreenServiceSchema,
  OpeningHoursSchema,
  TIME_24H_REGEX,
  timeStringToMinutes,
} from "@/lib/validation/schemas";
import {
  EXPECTED_CATEGORY_COUNTS,
  EXPECTED_TOTAL_RECORDS,
  validateGreenServicesDataset,
  validateLocalityMap,
} from "@/lib/validation/validateDataset";
import {
  getCategoryCounts,
  getGreenServices,
  getLocalityCounts,
  getLocalityMap,
} from "@/lib/utils/dataset";

const FORBIDDEN_OFFICIAL_FIELDS = [
  "address",
  "streetAddress",
  "phone",
  "phoneNumber",
  "telephone",
  "email",
  "website",
  "url",
  "rating",
  "ratings",
  "reviewCount",
  "reviews",
  "verified",
  "isVerified",
  "coordinates",
  "lat",
  "lng",
  "latitude",
  "longitude",
  "distance",
  "distanceKm",
  "travelTime",
  "travelTimeMinutes",
];

describe("Green Services Dataset Validation (Phase 1)", () => {
  it("passes full dataset and locality map validation with zero issues", () => {
    const result = validateGreenServicesDataset(rawGreenServices, rawLocalityMap);
    expect(result.issues).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("1. contains exactly 70 records", () => {
    expect(rawGreenServices).toHaveLength(EXPECTED_TOTAL_RECORDS);
    const services = getGreenServices();
    expect(services).toHaveLength(70);
  });

  it("2. contains exactly 40 recycling points, 15 composting hubs, and 15 parks", () => {
    const counts = getCategoryCounts(getGreenServices());
    expect(counts).toEqual(EXPECTED_CATEGORY_COUNTS);
    expect(counts.recycling_point).toBe(40);
    expect(counts.composting_hub).toBe(15);
    expect(counts.park).toBe(15);
  });

  it("2b. distributes at least 5 recycling points to each of the 6 localities and covers all 12 recyclable materials in every locality", () => {
    const services = getGreenServices();
    const recyclingPoints = services.filter(
      (s) => s.category === "recycling_point"
    );

    for (const locality of LOCALITIES) {
      const localPoints = recyclingPoints.filter(
        (s) => s.locality === locality
      );
      expect(localPoints.length).toBeGreaterThanOrEqual(5);

      const coveredMaterials = new Set<string>();
      for (const point of localPoints) {
        for (const mat of point.acceptedMaterials) {
          coveredMaterials.add(mat);
        }
      }
      for (const mat of RECYCLABLE_MATERIALS) {
        expect(coveredMaterials.has(mat)).toBe(true);
      }
    }
  });

  it("2c. includes all 15 new recycling IDs REC-016 through REC-030 marked synthetic and valid", () => {
    const services = getGreenServices();
    const byId = new Map(services.map((s) => [s.id, s]));
    for (let num = 16; num <= 30; num++) {
      const id = `REC-${String(num).padStart(3, "0")}`;
      const record = byId.get(id);
      expect(record).toBeDefined();
      expect(record?.category).toBe("recycling_point");
      expect(record?.isSynthetic).toBe(true);
      expect(record?.syntheticLabel).toMatch(/synthetic|fictional/i);
      expect(GreenServiceSchema.safeParse(record).success).toBe(true);
    }
  });

  it("3. represents all six Visakhapatnam localities", () => {
    const localityCounts = getLocalityCounts(getGreenServices());
    for (const locality of LOCALITIES) {
      expect(localityCounts[locality]).toBeGreaterThan(0);
    }
    expect(Object.keys(localityCounts).sort()).toEqual([...LOCALITIES].sort());
  });

  it("4. uses unique service IDs matching their category prefix", () => {
    const services = getGreenServices();
    const ids = services.map((s) => s.id);
    expect(new Set(ids).size).toBe(services.length);

    for (const service of services) {
      if (service.category === "recycling_point") {
        expect(service.id).toMatch(/^REC-\d{3}$/);
      } else if (service.category === "composting_hub") {
        expect(service.id).toMatch(/^CMP-\d{3}$/);
      } else {
        expect(service.id).toMatch(/^PRK-\d{3}$/);
      }
    }
  });

  it("5. clearly marks every record as synthetic", () => {
    const services = getGreenServices();
    for (const service of services) {
      expect(service.isSynthetic).toBe(true);
      expect(service.syntheticLabel).toMatch(/synthetic|fictional/i);
    }
    expect(getLocalityMap().metadata.isSynthetic).toBe(true);
  });

  it("6. defines valid 24-hour operating hours (or explicit isUnknown) with openTime < closeTime", () => {
    const services = getGreenServices();
    for (const service of services) {
      const { operatingHours } = service;
      if (operatingHours.isUnknown === true) {
        continue;
      }
      expect(operatingHours.days.length).toBeGreaterThan(0);
      expect(operatingHours.openTime).toMatch(TIME_24H_REGEX);
      expect(operatingHours.closeTime).toMatch(TIME_24H_REGEX);
      expect(timeStringToMinutes(operatingHours.openTime)).toBeLessThan(
        timeStringToMinutes(operatingHours.closeTime)
      );

      for (const override of operatingHours.overrides ?? []) {
        expect(override.openTime).toMatch(TIME_24H_REGEX);
        expect(override.closeTime).toMatch(TIME_24H_REGEX);
        expect(timeStringToMinutes(override.openTime)).toBeLessThan(
          timeStringToMinutes(override.closeTime)
        );
      }
    }
  });

  it("7. contains valid, symmetric nearby-locality references with no self-links", () => {
    const mapResult = validateLocalityMap(rawLocalityMap);
    expect(mapResult.issues).toEqual([]);
    expect(mapResult.valid).toBe(true);

    const localityMap = getLocalityMap();
    const services = getGreenServices();

    for (const service of services) {
      expect(service.nearbyAreas).not.toContain(service.locality);
      const allowed = new Set(localityMap.localities[service.locality].nearby);
      for (const area of service.nearbyAreas) {
        expect(LOCALITIES).toContain(area);
        expect(allowed.has(area)).toBe(true);
      }
    }
  });

  it("8. includes required category-specific fields on every record", () => {
    const services = getGreenServices();
    for (const service of services) {
      if (service.category === "recycling_point") {
        expect(service.acceptedMaterials.length).toBeGreaterThan(0);
        expect(["staffed_counter", "self_service_bin", "hybrid"]).toContain(
          service.dropOffType
        );
        expect(typeof service.requiresSorting).toBe("boolean");
        expect(typeof service.bulkDropOffAvailable).toBe("boolean");
      } else if (service.category === "composting_hub") {
        expect(service.acceptedOrganicWaste.length).toBeGreaterThan(0);
        expect([
          "aerobic_pit",
          "vermicomposting",
          "tumbler",
          "community_windrow",
        ]).toContain(service.compostingMethod);
        expect([
          "staffed_drop_off",
          "self_service_bin",
          "scheduled_intake",
        ]).toContain(service.dropOffType);
        expect(typeof service.requiresPreSegregation).toBe("boolean");
      } else {
        expect(service.amenities.length).toBeGreaterThan(0);
        expect(service.facilities.length).toBeGreaterThan(0);
        expect(typeof service.shadedAreas).toBe("boolean");
        expect(["paved", "gravel", "mixed", "natural_soil"]).toContain(
          service.trailSurface
        );
        expect(typeof service.familyFriendly).toBe("boolean");
        expect(["free", "nominal_fee"]).toContain(service.entryFeeType);
      }
    }
  });

  it("9. contains no duplicate service records or names", () => {
    const services = getGreenServices();
    const normalizedNames = services.map((s) =>
      s.name.trim().toLowerCase().replace(/\s+/g, " ")
    );
    expect(new Set(normalizedNames).size).toBe(services.length);

    const signatures = services.map(
      (s) =>
        `${s.category}|${s.locality}|${s.name.trim().toLowerCase().replace(/\s+/g, " ")}`
    );
    expect(new Set(signatures).size).toBe(services.length);
  });

  it("10. includes complete, structured accessibility details (boolean or tri-state) on every record", () => {
    const validVals = [true, false, "yes", "no", "unknown"];
    const services = getGreenServices();
    for (const service of services) {
      const a = service.accessibility;
      expect(validVals).toContain(a.wheelchairAccessible);
      expect(validVals).toContain(a.stepFreeEntry);
      if (a.accessiblePathways !== undefined) {
        expect(validVals).toContain(a.accessiblePathways);
      }
      expect(validVals).toContain(a.accessibleParking);
      expect(validVals).toContain(a.accessibleRestroom);
      expect(validVals).toContain(a.tactilePaving);
      expect(validVals).toContain(a.seatingAvailable);
      expect(validVals).toContain(a.assistanceAvailable);
    }
    // Verify dataset genuinely contains both unknown accessibility and unknown schedules.
    expect(
      services.some((s) => s.accessibility.wheelchairAccessible === "unknown")
    ).toBe(true);
    expect(services.some((s) => s.operatingHours.isUnknown === true)).toBe(true);
  });

  it("does not include fabricated official addresses, phone numbers, ratings, verified status, distances, or coordinates", () => {
    for (const record of rawGreenServices as Record<string, unknown>[]) {
      for (const field of FORBIDDEN_OFFICIAL_FIELDS) {
        expect(record).not.toHaveProperty(field);
      }
    }

    const mapString = JSON.stringify(rawLocalityMap);
    expect(mapString).not.toMatch(/\b(km|minutes?|mins?|latitude|longitude|distance|travelTime)\b/i);
  });
});

describe("Validator Rejection Tests (Negative Cases)", () => {
  it("rejects non-synthetic records", () => {
    const tampered = structuredClone(rawGreenServices) as Record<string, unknown>[];
    tampered[0].isSynthetic = false;
    const result = validateGreenServicesDataset(tampered, rawLocalityMap);
    expect(result.valid).toBe(false);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it("rejects duplicate IDs", () => {
    const tampered = structuredClone(rawGreenServices) as Record<string, unknown>[];
    tampered[1].id = tampered[0].id;
    const result = validateGreenServicesDataset(tampered, rawLocalityMap);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "DUPLICATE_ID")).toBe(true);
  });

  it("rejects invalid operating hours where openTime >= closeTime", () => {
    const badHours = OpeningHoursSchema.safeParse({
      days: ["monday"],
      openTime: "18:00",
      closeTime: "08:00",
    });
    expect(badHours.success).toBe(false);
  });

  it("rejects records missing category-specific fields", () => {
    const tampered = structuredClone(rawGreenServices[0]) as Record<string, unknown>;
    delete tampered.acceptedMaterials;
    expect(GreenServiceSchema.safeParse(tampered).success).toBe(false);
  });

  it("rejects records containing fabricated official fields like phone or rating", () => {
    const tampered = {
      ...(rawGreenServices[0] as Record<string, unknown>),
      phone: "0891-0000000",
      rating: 4.8,
      verified: true,
    };
    expect(GreenServiceSchema.safeParse(tampered).success).toBe(false);
  });

  it("rejects asymmetric locality maps", () => {
    const tamperedMap = structuredClone(rawLocalityMap);
    tamperedMap.localities["Seethammadhara"].nearby =
      tamperedMap.localities["Seethammadhara"].nearby.filter(
        (loc) => loc !== "MVP Colony"
      );
    const result = validateLocalityMap(tamperedMap);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "LOCALITY_ASYMMETRIC")).toBe(true);
  });
});
