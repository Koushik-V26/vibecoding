import type {
  GreenService,
  LocalityMap,
  UserServiceRequirements,
} from "@/types/services";
import type { ExcludedServiceRecord } from "@/types/priorities";
import type {
  DirectoryMatchResult,
  MatchedServiceRecommendation,
} from "@/types/tools";
import { getGreenServices, getLocalityMap } from "@/lib/utils/dataset";
import { createExecutionLogBuilder } from "@/lib/utils/executionLog";
import { UserServiceRequirementsSchema } from "@/lib/validation/toolSchemas";
import { generateGreenFlexAlternatives } from "@/lib/tools/greenFlexFallback";
import {
  SYNTHETIC_DISCLAIMER,
  buildExcludedServiceRecord,
  buildRecommendation,
  buildWasteCoverageReport,
  evaluateHardConstraints,
  getRequestedOrganics,
  getRequestedRecyclables,
  resolvePriorityConfig,
} from "@/lib/tools/matchingEngine";

export interface DirectoryMatcherOptions {
  services?: GreenService[];
  localityMap?: LocalityMap;
  distanceMap?: Record<string, number>; // Optional simulated distances keyed by service ID
}

/**
 * Pure, deterministic Green Services Directory Matcher.
 * Supports both legacy fixed weights (50/30/20) and configurable 4-level
 * priority-aware normalized scoring (Critical/High/Medium/Flexible).
 * Separately records all excluded, conflicting, and unverified services.
 */
export function matchGreenServices(
  requirements: UserServiceRequirements,
  options: DirectoryMatcherOptions = {}
): DirectoryMatchResult {
  const log = createExecutionLogBuilder("directory_matcher");

  const parsed = UserServiceRequirementsSchema.safeParse(requirements);
  if (!parsed.success) {
    const inputErrors = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "input"}: ${issue.message}`
    );
    log.record({
      action: "validate_requirements",
      inputSummary: "UserServiceRequirements",
      resultSummary: `${inputErrors.length} validation error(s)`,
      status: "error",
      explanation: `Rejected invalid input: ${inputErrors.join("; ")}`,
    });

    return {
      valid: false,
      inputErrors,
      recommendations: [],
      excludedServices: [],
      priorityConfigUsed: null,
      wasteCoverage: {
        requiredMaterials: [],
        coveredMaterials: [],
        uncoveredMaterials: [],
        coverageRatio: 1,
        completeCoverage: true,
        entries: [],
        materialToServiceIds: {},
      },
      greenFlex: {
        fallbackTriggered: false,
        highestLevelUsed: null,
        exactMatches: [],
        alternatives: [],
        uncoveredMaterials: [],
        noValidAlternative: true,
        reason: "Input validation failed.",
        executionLog: [],
      },
      unavailableRequirements: ["Input validation failed."],
      syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
      executionLog: log.getEntries(),
    };
  }

  const validRequirements = parsed.data;
  const services = options.services ?? getGreenServices();
  const localityMap = options.localityMap ?? getLocalityMap();
  const evalContext = { distanceMap: options.distanceMap };
  const priorityConfigUsed = resolvePriorityConfig(validRequirements);

  const reqRecyclables = getRequestedRecyclables(validRequirements);
  const reqOrganics = getRequestedOrganics(validRequirements);
  const requiredMaterialCount = reqRecyclables.length + reqOrganics.length;

  log.record({
    action: "validate_requirements",
    inputSummary: `category=${validRequirements.mandatory.category ?? "any"}, locality=${validRequirements.flexible.preferredLocality ?? "any"}, materials=${requiredMaterialCount}, priorityMode=${priorityConfigUsed ? "custom" : "default"}`,
    resultSummary: "Requirements validated",
    status: "success",
    explanation:
      "Validated requirements, optional priority levels, and preferences against Zod schema.",
  });

  // Step 1: Strictly apply mandatory/critical eligibility filters and capture excluded records.
  const eligiblePairs: Array<{
    recommendation: MatchedServiceRecommendation;
    extraHitCount: number;
  }> = [];
  const excludedServices: ExcludedServiceRecord[] = [];

  for (const service of services) {
    const hardOutcome = evaluateHardConstraints(
      service,
      validRequirements,
      localityMap,
      evalContext
    );
    if (!hardOutcome.eligible) {
      excludedServices.push(
        buildExcludedServiceRecord(service, hardOutcome, evalContext)
      );
      continue;
    }
    const built = buildRecommendation(
      service,
      validRequirements,
      localityMap,
      hardOutcome,
      evalContext
    );
    eligiblePairs.push({
      recommendation: built.recommendation,
      extraHitCount: built.extraHitCount,
    });
  }

  const unverifiedCount = excludedServices.filter((e) => e.isUnverified).length;
  log.record({
    action: "filter_mandatory_constraints",
    inputSummary: `${services.length} dataset record(s)`,
    resultSummary: `${eligiblePairs.length} eligible, ${excludedServices.length} excluded (${unverifiedCount} unverified)`,
    status: "filtered",
    explanation:
      "Applied critical/mandatory category, waste acceptance, tri-state accessibility (Yes/No/Unknown), schedule, distance, and locality checks.",
  });

  // Step 2: Deterministic ranking.
  // In priority mode: rank directly by normalized weighted score (so user priority
  // adjustments visibly re-order eligible alternatives!), then fallback level, then ID.
  // In legacy mode (no priorities): fallback level -> score -> extra prefs -> ID.
  eligiblePairs.sort((a, b) => {
    if (priorityConfigUsed) {
      if (b.recommendation.score !== a.recommendation.score) {
        return b.recommendation.score - a.recommendation.score;
      }
      if (a.recommendation.fallbackLevel !== b.recommendation.fallbackLevel) {
        return a.recommendation.fallbackLevel - b.recommendation.fallbackLevel;
      }
      if (b.extraHitCount !== a.extraHitCount) {
        return b.extraHitCount - a.extraHitCount;
      }
      return a.recommendation.serviceId.localeCompare(b.recommendation.serviceId);
    }

    if (a.recommendation.fallbackLevel !== b.recommendation.fallbackLevel) {
      return a.recommendation.fallbackLevel - b.recommendation.fallbackLevel;
    }
    if (b.recommendation.score !== a.recommendation.score) {
      return b.recommendation.score - a.recommendation.score;
    }
    if (b.extraHitCount !== a.extraHitCount) {
      return b.extraHitCount - a.extraHitCount;
    }
    return a.recommendation.serviceId.localeCompare(b.recommendation.serviceId);
  });

  const recommendations = eligiblePairs.map((p) => p.recommendation);

  log.record({
    action: "rank_recommendations",
    inputSummary: `${recommendations.length} eligible service(s)`,
    resultSummary:
      recommendations.length > 0
        ? `Top match: ${recommendations[0].serviceId} (score ${recommendations[0].score}/100, Level ${recommendations[0].fallbackLevel})`
        : "No eligible services to rank",
    status: "success",
    explanation: priorityConfigUsed
      ? "Ranked eligible services using normalized priority-aware weights (High=3, Medium=2, Flexible=1)."
      : "Ranked eligible services by fallback level (0→3), normalized soft score (50% waste / 30% locality / 20% schedule), preference hits, and service ID.",
  });

  // Step 3: Compute collective waste coverage report.
  const wasteCoverage = buildWasteCoverageReport(
    validRequirements,
    recommendations
  );

  if (requiredMaterialCount > 0) {
    log.record({
      action: "compute_waste_coverage",
      inputSummary: `${requiredMaterialCount} requested material(s)`,
      resultSummary: `${wasteCoverage.coveredMaterials.length}/${requiredMaterialCount} covered; ${wasteCoverage.uncoveredMaterials.length} uncovered`,
      status: wasteCoverage.completeCoverage ? "success" : "warning",
      explanation: wasteCoverage.completeCoverage
        ? "Matched services collectively cover all requested materials."
        : `No eligible service accepts: ${wasteCoverage.uncoveredMaterials.join(", ")}.`,
    });
  }

  // Step 4: Invoke GreenFlex AI fallback engine when exact match is absent or incomplete.
  const greenFlex = generateGreenFlexAlternatives(validRequirements, {
    services,
    localityMap,
    precomputedRecommendations: recommendations,
  });

  // Step 5: Report unavailable requirements explicitly.
  const unavailableRequirements: string[] = [];
  for (const uncovered of wasteCoverage.uncoveredMaterials) {
    unavailableRequirements.push(
      `No eligible service found that accepts "${uncovered}" under the specified mandatory constraints.`
    );
  }
  if (recommendations.length === 0) {
    unavailableRequirements.push(
      "No service in the local synthetic dataset satisfies all mandatory constraints."
    );
  } else if (greenFlex.exactMatches.length === 0) {
    unavailableRequirements.push(
      "No exact Level 0 match exists for the preferred locality and schedule; flexible/nearby alternatives are provided where permitted."
    );
  }

  const combinedLog = [...log.getEntries(), ...greenFlex.executionLog];

  return {
    valid: true,
    inputErrors: [],
    recommendations,
    excludedServices,
    priorityConfigUsed,
    wasteCoverage,
    greenFlex,
    unavailableRequirements,
    syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
    executionLog: combinedLog,
  };
}
