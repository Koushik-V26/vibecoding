import {
  LOCALITIES,
  type GreenService,
  type Locality,
  type LocalityMap,
  type ServiceCategory,
} from "@/types/services";
import {
  GreenServicesDatasetSchema,
  LocalityMapSchema,
} from "@/lib/validation/schemas";

export const EXPECTED_TOTAL_RECORDS = 70;
export const EXPECTED_CATEGORY_COUNTS: Record<ServiceCategory, number> = {
  recycling_point: 40,
  composting_hub: 15,
  park: 15,
};

export interface ValidationIssue {
  code: string;
  message: string;
  path?: string;
}

export interface DatasetValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  summary: {
    totalRecords: number;
    categoryCounts: Record<ServiceCategory, number>;
    localityCounts: Record<Locality, number>;
  };
}

function createEmptyCategoryCounts(): Record<ServiceCategory, number> {
  return {
    recycling_point: 0,
    composting_hub: 0,
    park: 0,
  };
}

function createEmptyLocalityCounts(): Record<Locality, number> {
  return {
    "MVP Colony": 0,
    Seethammadhara: 0,
    Madhurawada: 0,
    Gajuwaka: 0,
    "Dwaraka Nagar": 0,
    Pendurthi: 0,
  };
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Validates the qualitative locality adjacency map for schema compliance,
 * absence of self-references, and graph symmetry.
 */
export function validateLocalityMap(rawMap: unknown): {
  valid: boolean;
  issues: ValidationIssue[];
  data?: LocalityMap;
} {
  const issues: ValidationIssue[] = [];
  const parsed = LocalityMapSchema.safeParse(rawMap);

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        code: "LOCALITY_MAP_SCHEMA",
        message: issue.message,
        path: issue.path.join("."),
      });
    }
    return { valid: false, issues };
  }

  const map = parsed.data;

  for (const locality of LOCALITIES) {
    const entry = map.localities[locality];
    if (entry.nearby.includes(locality)) {
      issues.push({
        code: "LOCALITY_SELF_REFERENCE",
        message: `Locality "${locality}" must not list itself as nearby.`,
        path: `localities.${locality}.nearby`,
      });
    }

    for (const neighbor of entry.nearby) {
      const reverseNeighbors = map.localities[neighbor].nearby;
      if (!reverseNeighbors.includes(locality)) {
        issues.push({
          code: "LOCALITY_ASYMMETRIC",
          message: `Nearby relationship is asymmetric: "${locality}" lists "${neighbor}", but "${neighbor}" does not list "${locality}".`,
          path: `localities.${neighbor}.nearby`,
        });
      }
    }
  }

  return { valid: issues.length === 0, issues, data: map };
}

/**
 * Validates the complete synthetic green services dataset against schema rules
 * and all cross-record integrity constraints.
 */
export function validateGreenServicesDataset(
  rawServices: unknown,
  rawLocalityMap: unknown
): DatasetValidationResult {
  const issues: ValidationIssue[] = [];
  const categoryCounts = createEmptyCategoryCounts();
  const localityCounts = createEmptyLocalityCounts();

  const mapResult = validateLocalityMap(rawLocalityMap);
  if (!mapResult.valid) {
    issues.push(...mapResult.issues);
  }

  const parsed = GreenServicesDatasetSchema.safeParse(rawServices);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        code: "SERVICE_SCHEMA",
        message: issue.message,
        path: issue.path.join("."),
      });
    }
    return {
      valid: false,
      issues,
      summary: {
        totalRecords: Array.isArray(rawServices) ? rawServices.length : 0,
        categoryCounts,
        localityCounts,
      },
    };
  }

  const services: GreenService[] = parsed.data;
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const seenSignatures = new Set<string>();

  for (let i = 0; i < services.length; i++) {
    const service = services[i];
    categoryCounts[service.category] += 1;
    localityCounts[service.locality] += 1;

    // Enforce ID prefix matches category.
    const expectedPrefix =
      service.category === "recycling_point"
        ? "REC-"
        : service.category === "composting_hub"
          ? "CMP-"
          : "PRK-";
    if (!service.id.startsWith(expectedPrefix)) {
      issues.push({
        code: "ID_CATEGORY_MISMATCH",
        message: `Service "${service.id}" of category "${service.category}" must start with "${expectedPrefix}".`,
        path: `${i}.id`,
      });
    }

    // Unique service IDs.
    if (seenIds.has(service.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        message: `Duplicate service ID detected: "${service.id}".`,
        path: `${i}.id`,
      });
    }
    seenIds.add(service.id);

    // Duplicate record checks (normalized name + composite signature).
    const normalizedName = normalizeText(service.name);
    if (seenNames.has(normalizedName)) {
      issues.push({
        code: "DUPLICATE_NAME",
        message: `Duplicate service name detected: "${service.name}".`,
        path: `${i}.name`,
      });
    }
    seenNames.add(normalizedName);

    const signature = `${service.category}|${service.locality}|${normalizedName}`;
    if (seenSignatures.has(signature)) {
      issues.push({
        code: "DUPLICATE_RECORD",
        message: `Duplicate service record signature detected for "${service.name}".`,
        path: `${i}`,
      });
    }
    seenSignatures.add(signature);

    // Cross-check nearbyAreas against locality_map.json.
    if (mapResult.data) {
      const allowedNearby = new Set(
        mapResult.data.localities[service.locality].nearby
      );
      for (const nearbyArea of service.nearbyAreas) {
        if (!allowedNearby.has(nearbyArea)) {
          issues.push({
            code: "INVALID_NEARBY_REFERENCE",
            message: `Service "${service.id}" in "${service.locality}" references "${nearbyArea}", which is not listed as nearby in locality_map.json.`,
            path: `${i}.nearbyAreas`,
          });
        }
      }
    }
  }

  // Exact total record count.
  if (services.length !== EXPECTED_TOTAL_RECORDS) {
    issues.push({
      code: "INVALID_TOTAL_COUNT",
      message: `Expected exactly ${EXPECTED_TOTAL_RECORDS} records, found ${services.length}.`,
    });
  }

  // Exact per-category counts.
  (Object.keys(EXPECTED_CATEGORY_COUNTS) as ServiceCategory[]).forEach(
    (category) => {
      const expected = EXPECTED_CATEGORY_COUNTS[category];
      const actual = categoryCounts[category];
      if (actual !== expected) {
        issues.push({
          code: "INVALID_CATEGORY_COUNT",
          message: `Expected exactly ${expected} records for "${category}", found ${actual}.`,
        });
      }
    }
  );

  // Every supported locality must be represented.
  for (const locality of LOCALITIES) {
    if (localityCounts[locality] === 0) {
      issues.push({
        code: "MISSING_LOCALITY",
        message: `Locality "${locality}" has no service records.`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    summary: {
      totalRecords: services.length,
      categoryCounts,
      localityCounts,
    },
  };
}
