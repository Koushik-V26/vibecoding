import type {
  GreenService,
  LocalityMap,
  UserServiceRequirements,
} from "@/types/services";
import type {
  FallbackLevel,
  GreenFlexAlternative,
  GreenFlexResult,
  MatchedServiceRecommendation,
  WasteItem,
} from "@/types/tools";
import { getGreenServices, getLocalityMap } from "@/lib/utils/dataset";
import { createExecutionLogBuilder } from "@/lib/utils/executionLog";
import {
  formatDayName,
  getAllEffectiveHours,
  suggestVisitWindow,
} from "@/lib/utils/schedule";
import { UserServiceRequirementsSchema } from "@/lib/validation/toolSchemas";
import {
  buildRecommendation,
  buildWasteCoverageReport,
  evaluateHardConstraints,
  getAcceptedWasteItems,
} from "@/lib/tools/matchingEngine";

export interface GreenFlexOptions {
  services?: GreenService[];
  localityMap?: LocalityMap;
  precomputedRecommendations?: MatchedServiceRecommendation[];
}

function buildAlternativeRecord(
  rec: MatchedServiceRecommendation,
  requirements: UserServiceRequirements
): GreenFlexAlternative {
  const effectiveHours = getAllEffectiveHours(rec.service.operatingHours);
  const prefDays = requirements.flexible.preferredDays ?? [];
  const prefWindow = requirements.flexible.preferredTimeWindow;

  const requirementsPreserved: string[] = [];
  const preferencesChanged: string[] = [];
  const reasons: string[] = [];

  if (requirements.mandatory.category) {
    requirementsPreserved.push(`Category: ${requirements.mandatory.category}`);
  }
  if (requirements.mandatory.requireWheelchairAccessible) {
    requirementsPreserved.push("Wheelchair accessible: confirmed");
  }
  if (requirements.mandatory.requireStepFreeEntry) {
    requirementsPreserved.push("Step-free entry: confirmed");
  }
  if (requirements.mandatory.requireAccessibleRestroom) {
    requirementsPreserved.push("Accessible restroom: confirmed");
  }
  if (requirements.mandatory.requireAccessibleParking) {
    requirementsPreserved.push("Accessible parking: confirmed");
  }
  if (requirements.mandatory.requireTactilePaving) {
    requirementsPreserved.push("Tactile paving: confirmed");
  }
  if ((requirements.mandatory.mustBeOpenOnDays?.length ?? 0) > 0) {
    requirementsPreserved.push(
      `Mandatory open day(s): ${requirements.mandatory.mustBeOpenOnDays!.map(formatDayName).join(", ")}`
    );
  }
  if (requirements.mandatory.mustBeOpenAtTime) {
    requirementsPreserved.push(
      `Mandatory open time: ${requirements.mandatory.mustBeOpenAtTime}`
    );
  }

  const requestedWaste = [
    ...(requirements.mandatory.requiredRecyclableMaterials ?? []),
    ...(requirements.mandatory.requiredOrganicWaste ?? []),
  ];
  const acceptedItems = getAcceptedWasteItems(rec.service);
  const matchedWaste = requestedWaste.filter((item) =>
    acceptedItems.includes(item)
  );
  if (matchedWaste.length > 0) {
    requirementsPreserved.push(
      `Accepts required material(s): ${matchedWaste.join(", ")}`
    );
  }

  // Record exact preference adjustments made by GreenFlex.
  if (rec.localityRelation === "nearby" && requirements.flexible.preferredLocality) {
    preferencesChanged.push(
      `Locality changed from ${requirements.flexible.preferredLocality} to nearby locality ${rec.locality}`
    );
    reasons.push(
      `Uses explicit nearby-locality relationship from locality_map.json (${requirements.flexible.preferredLocality} → ${rec.locality}).`
    );
  } else if (requirements.flexible.preferredLocality) {
    requirementsPreserved.push(`Preferred locality: ${rec.locality}`);
  }

  const openDays = effectiveHours.map((e) => e.day);
  const matchedPrefDays = prefDays.filter((d) => openDays.includes(d));
  let dayAdjusted = prefDays.length > 0 && matchedPrefDays.length === 0;

  let suggestedDays =
    matchedPrefDays.length > 0 ? matchedPrefDays : openDays.slice(0, 3);

  let timeAdjusted = false;
  let suggestedWindow = undefined;

  if (effectiveHours.length > 0) {
    const candidateDay = suggestedDays[0] ?? effectiveHours[0].day;
    const candidateHours =
      effectiveHours.find((e) => e.day === candidateDay) ?? effectiveHours[0];

    if (prefWindow) {
      // Check if preferred window overlaps any suggested day.
      const dayWithOverlap = effectiveHours.find((e) => {
        const w = suggestVisitWindow(e, prefWindow);
        return !(w.endTime <= prefWindow.startTime || w.startTime >= prefWindow.endTime);
      });
      const candidateSuggested = suggestVisitWindow(candidateHours, prefWindow);
      const overlapsPreferred = !(
        candidateSuggested.endTime <= prefWindow.startTime ||
        candidateSuggested.startTime >= prefWindow.endTime
      );
      if (!overlapsPreferred) {
        if (dayWithOverlap && !matchedPrefDays.includes(dayWithOverlap.day)) {
          suggestedDays = [dayWithOverlap.day];
          suggestedWindow = suggestVisitWindow(dayWithOverlap, prefWindow);
          if (prefDays.length > 0) {
            dayAdjusted = true;
          }
        } else {
          timeAdjusted = true;
          suggestedWindow = candidateSuggested;
        }
      } else {
        suggestedWindow = candidateSuggested;
      }
    } else {
      suggestedWindow = suggestVisitWindow(candidateHours);
    }
  }

  if (dayAdjusted) {
    preferencesChanged.push(
      `Day adjusted from ${prefDays.map(formatDayName).join(", ")} to available day(s): ${suggestedDays.map(formatDayName).join(", ")}`
    );
    reasons.push(
      `Facility is closed on preferred day(s); suggesting actual open day(s) from the local dataset.`
    );
  }

  if (timeAdjusted && prefWindow) {
    preferencesChanged.push(
      `Time window adjusted from ${prefWindow.startTime}–${prefWindow.endTime} to actual open hours (${suggestedWindow?.startTime}–${suggestedWindow?.endTime})`
    );
    reasons.push(
      `Preferred time window does not overlap this facility's operating hours.`
    );
  }

  if (reasons.length === 0) {
    reasons.push(
      `Matches fallback level ${rec.fallbackLevel} while keeping all mandatory constraints intact.`
    );
  }

  return {
    fallbackLevel: rec.fallbackLevel,
    service: rec.service,
    serviceId: rec.serviceId,
    serviceName: rec.serviceName,
    category: rec.category,
    locality: rec.locality,
    score: rec.score,
    requirementsPreserved,
    preferencesChanged,
    reasonForChange: reasons.join(" "),
    availabilitySummary: rec.availabilitySummary,
    effectiveHours,
    suggestedDays,
    suggestedWindow,
    acceptedMaterials: acceptedItems,
    accessibility: rec.accessibility,
  };
}

/**
 * GreenFlex AI Fallback Engine.
 * Deterministically generates explainable Level 0 → 1 → 2 → 3 alternatives
 * without ever relaxing mandatory constraints or inventing facilities.
 */
export function generateGreenFlexAlternatives(
  requirements: UserServiceRequirements,
  options: GreenFlexOptions = {}
): GreenFlexResult {
  const log = createExecutionLogBuilder("greenflex_fallback");

  const parsed = UserServiceRequirementsSchema.safeParse(requirements);
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
      .join("; ");
    log.record({
      action: "validate_input",
      inputSummary: "UserServiceRequirements",
      resultSummary: "Validation failed",
      status: "error",
      explanation: `Invalid requirements passed to GreenFlex: ${msg}`,
    });
    return {
      fallbackTriggered: false,
      highestLevelUsed: null,
      exactMatches: [],
      alternatives: [],
      uncoveredMaterials: [],
      noValidAlternative: true,
      reason: `Invalid input: ${msg}`,
      executionLog: log.getEntries(),
    };
  }

  const validRequirements = parsed.data;
  const services = options.services ?? getGreenServices();
  const localityMap = options.localityMap ?? getLocalityMap();

  let allEligible: MatchedServiceRecommendation[];
  if (options.precomputedRecommendations) {
    allEligible = [...options.precomputedRecommendations];
    log.record({
      action: "ingest_candidates",
      inputSummary: `${allEligible.length} pre-filtered eligible services`,
      resultSummary: "Using precomputed hard-constraint-safe candidates",
      status: "success",
      explanation:
        "Reused eligible matches already filtered against all mandatory constraints.",
    });
  } else {
    const built: MatchedServiceRecommendation[] = [];
    for (const service of services) {
      const hardOutcome = evaluateHardConstraints(
        service,
        validRequirements,
        localityMap
      );
      if (hardOutcome.eligible) {
        built.push(
          buildRecommendation(
            service,
            validRequirements,
            localityMap,
            hardOutcome
          ).recommendation
        );
      }
    }
    allEligible = built.sort((a, b) => {
      if (a.fallbackLevel !== b.fallbackLevel) {
        return a.fallbackLevel - b.fallbackLevel;
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.serviceId.localeCompare(b.serviceId);
    });
    log.record({
      action: "filter_hard_constraints",
      inputSummary: `${services.length} local dataset services`,
      resultSummary: `${allEligible.length} eligible service(s) passed mandatory constraints`,
      status: "filtered",
      explanation:
        "Excluded services failing mandatory category, waste, accessibility, day/time, or locality-restriction rules.",
    });
  }

  const exactMatches = allEligible.filter((rec) => rec.fallbackLevel === 0);
  const fullCoverage = buildWasteCoverageReport(validRequirements, allEligible);
  const level0Coverage = buildWasteCoverageReport(
    validRequirements,
    exactMatches
  );

  const needsFallback =
    exactMatches.length === 0 || !level0Coverage.completeCoverage;

  if (!needsFallback) {
    log.record({
      action: "evaluate_exact_matches",
      inputSummary: `${exactMatches.length} Level 0 match(es)`,
      resultSummary: "Fallback not required",
      status: "success",
      explanation:
        "Exact matches satisfy preferred locality, schedule, and all required materials without relaxing preferences.",
    });
    return {
      fallbackTriggered: false,
      highestLevelUsed: 0,
      exactMatches,
      alternatives: [],
      uncoveredMaterials: [],
      noValidAlternative: false,
      executionLog: log.getEntries(),
    };
  }

  const fallbackCandidates = allEligible
    .filter((rec) => rec.fallbackLevel > 0)
    .sort((a, b) => {
      if (a.fallbackLevel !== b.fallbackLevel) {
        return a.fallbackLevel - b.fallbackLevel;
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.serviceId.localeCompare(b.serviceId);
    });

  const alternatives = fallbackCandidates.map((rec) =>
    buildAlternativeRecord(rec, validRequirements)
  );

  const levelCounts: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
  for (const alt of alternatives) {
    if (alt.fallbackLevel === 1 || alt.fallbackLevel === 2 || alt.fallbackLevel === 3) {
      levelCounts[alt.fallbackLevel] += 1;
    }
  }

  let highestLevelUsed: FallbackLevel | null = null;
  if (alternatives.length > 0) {
    highestLevelUsed = alternatives[0].fallbackLevel;
  } else if (exactMatches.length > 0) {
    highestLevelUsed = 0;
  }

  const uncoveredMaterials: WasteItem[] = fullCoverage.uncoveredMaterials;
  const noValidAlternative =
    exactMatches.length === 0 && alternatives.length === 0;

  if (noValidAlternative) {
    const reason =
      "No service in the local synthetic dataset satisfies all mandatory constraints, even after checking flexible days/times and permitted nearby localities.";
    log.record({
      action: "search_fallback_levels",
      inputSummary: `allowNearbyLocalities=${validRequirements.flexible.allowNearbyLocalities !== false}`,
      resultSummary: "0 valid alternatives found",
      status: "warning",
      explanation: reason,
    });
    return {
      fallbackTriggered: true,
      highestLevelUsed: null,
      exactMatches,
      alternatives: [],
      uncoveredMaterials,
      noValidAlternative: true,
      reason,
      executionLog: log.getEntries(),
    };
  }

  const reason =
    exactMatches.length === 0
      ? `No Level 0 exact match available; GreenFlex surfaced ${alternatives.length} alternative(s) across Level 1 (${levelCounts[1]}), Level 2 (${levelCounts[2]}), and Level 3 (${levelCounts[3]}) while preserving all mandatory constraints.`
      : `Exact Level 0 matches do not cover all required materials (${level0Coverage.uncoveredMaterials.join(", ")}); GreenFlex surfaced ${alternatives.length} fallback alternative(s) while preserving all mandatory constraints.`;

  log.record({
    action: "search_fallback_levels",
    inputSummary: `Exact=${exactMatches.length}; L0 uncovered=[${level0Coverage.uncoveredMaterials.join(", ")}]`,
    resultSummary: `L1=${levelCounts[1]}, L2=${levelCounts[2]}, L3=${levelCounts[3]}; uncovered=[${uncoveredMaterials.join(", ")}]`,
    status: "fallback",
    explanation: reason,
  });

  return {
    fallbackTriggered: true,
    highestLevelUsed,
    exactMatches,
    alternatives,
    uncoveredMaterials,
    noValidAlternative: false,
    reason,
    executionLog: log.getEntries(),
  };
}
