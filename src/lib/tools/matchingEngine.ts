import type {
  DayOfWeek,
  GreenService,
  Locality,
  LocalityMap,
  MatchTier,
  OrganicWasteCategory,
  RecyclableMaterial,
  UserServiceRequirements,
} from "@/types/services";
import {
  DEFAULT_PRIORITY_CONFIG,
  PRIORITY_WEIGHTS,
  type AccessibilityStatusMap,
  type ExcludedReasonCategory,
  type ExcludedServiceRecord,
  type TriStateAccessibility,
  type UserPriorityConfig,
} from "@/types/priorities";
import type {
  FallbackLevel,
  LocalityRelation,
  MatchedServiceRecommendation,
  MaterialCoverageEntry,
  ScoreBreakdown,
  WasteCoverageReport,
  WasteItem,
} from "@/types/tools";
import {
  SCHEDULE_AVAILABILITY_LABELS,
  evaluateScheduleCompatibility,
  formatDayName,
  formatHoursSummary,
  isOpenOnDayAtTime,
  isScheduleUnknown,
  type ScheduleEvaluation,
} from "@/lib/utils/schedule";

export const SYNTHETIC_REMINDER =
  "Synthetic dataset entry — fictional facility for demonstration purposes only.";

export const SYNTHETIC_DISCLAIMER =
  "All recommendations come from a local synthetic dataset for Visakhapatnam. They do not represent verified real-world facilities, ratings, distances, or travel times.";

export function resolvePriorityConfig(
  requirements: UserServiceRequirements
): UserPriorityConfig | null {
  if (!requirements.priorities) return null;
  return {
    waste: requirements.priorities.waste ?? DEFAULT_PRIORITY_CONFIG.waste,
    locality:
      requirements.priorities.locality ?? DEFAULT_PRIORITY_CONFIG.locality,
    schedule:
      requirements.priorities.schedule ?? DEFAULT_PRIORITY_CONFIG.schedule,
    ...(requirements.priorities.preferredDays !== undefined
      ? { preferredDays: requirements.priorities.preferredDays }
      : {}),
    ...(requirements.priorities.preferredHours !== undefined
      ? { preferredHours: requirements.priorities.preferredHours }
      : {}),
    accessibility:
      requirements.priorities.accessibility ??
      DEFAULT_PRIORITY_CONFIG.accessibility,
    distance:
      requirements.priorities.distance ?? DEFAULT_PRIORITY_CONFIG.distance,
    ...(requirements.priorities.extras !== undefined
      ? { extras: requirements.priorities.extras }
      : {}),
  };
}

export function getAcceptedWasteItems(service: GreenService): WasteItem[] {
  if (service.category === "recycling_point") {
    return [...service.acceptedMaterials];
  }
  if (service.category === "composting_hub") {
    return [...service.acceptedOrganicWaste];
  }
  return [];
}

export function getRequestedRecyclables(
  requirements: UserServiceRequirements
): RecyclableMaterial[] {
  return Array.from(
    new Set(requirements.mandatory.requiredRecyclableMaterials ?? [])
  );
}

export function getRequestedOrganics(
  requirements: UserServiceRequirements
): OrganicWasteCategory[] {
  return Array.from(new Set(requirements.mandatory.requiredOrganicWaste ?? []));
}

export function hasParkPreferences(
  requirements: UserServiceRequirements
): boolean {
  const flex = requirements.flexible;
  return (
    (flex.preferredAmenities?.length ?? 0) > 0 ||
    (flex.preferredFacilities?.length ?? 0) > 0 ||
    flex.preferShadedAreas === true
  );
}

/**
 * Converts a raw accessibility value (boolean, "yes"/"no"/"unknown", or missing)
 * into an explicit tri-state status. Missing/unknown values are NEVER assumed true.
 */
export function toTriState(value: unknown): TriStateAccessibility {
  if (value === true || value === "yes") return "yes";
  if (value === false || value === "no") return "no";
  return "unknown";
}

export function getAccessibilityStatusMap(
  service: GreenService
): AccessibilityStatusMap {
  const raw = service.accessibility as
    | Partial<Record<keyof AccessibilityStatusMap, unknown>>
    | undefined;
  return {
    wheelchairAccessible: toTriState(raw?.wheelchairAccessible),
    stepFreeEntry: toTriState(raw?.stepFreeEntry),
    accessiblePathways: toTriState(raw?.accessiblePathways),
    accessibleParking: toTriState(raw?.accessibleParking),
    accessibleRestroom: toTriState(raw?.accessibleRestroom),
    tactilePaving: toTriState(raw?.tactilePaving),
    seatingAvailable: toTriState(raw?.seatingAvailable),
    assistanceAvailable: toTriState(raw?.assistanceAvailable),
  };
}

/**
 * Checks whether a single service satisfies a strict boolean accessibility flag.
 * Both explicit `false`/`"no"` and `"unknown"`/missing values fail.
 */
export function hasAccessibilityFlag(
  service: GreenService,
  flag: keyof AccessibilityStatusMap
): boolean {
  const statusMap = getAccessibilityStatusMap(service);
  return statusMap[flag] === "yes";
}

export interface HardFilterOutcome {
  eligible: boolean;
  reasonsFailed: string[];
  reasonCategories: ExcludedReasonCategory[];
  isUnverified: boolean;
  requiresConfirmationToRelax: boolean;
  mandatoryCriteriaMet: string[];
  acceptedRequestedWaste: WasteItem[];
}

export interface EvaluationContext {
  distanceMap?: Record<string, number>;
}

/**
 * Evaluates whether a service satisfies all non-negotiable hard constraints
 * (including any criterion elevated to "critical" in `requirements.priorities`).
 */
export function evaluateHardConstraints(
  service: GreenService,
  requirements: UserServiceRequirements,
  localityMap: LocalityMap,
  context: EvaluationContext = {}
): HardFilterOutcome {
  const reasonsFailed: string[] = [];
  const reasonCategories = new Set<ExcludedReasonCategory>();
  const mandatoryCriteriaMet: string[] = [];
  let isUnverified = false;
  let requiresConfirmationToRelax = false;

  const mandatory = requirements.mandatory;
  const flex = requirements.flexible;
  const priorityCfg = resolvePriorityConfig(requirements);

  const requestedRecyclables = getRequestedRecyclables(requirements);
  const requestedOrganics = getRequestedOrganics(requirements);
  const requestedAnyWaste =
    requestedRecyclables.length > 0 || requestedOrganics.length > 0;
  const parkPrefs = hasParkPreferences(requirements);

  // 1. Category eligibility (never treat parks as recycling/composting facilities).
  if (mandatory.category !== undefined) {
    if (service.category !== mandatory.category) {
      reasonsFailed.push(
        `Category "${service.category}" does not match required category "${mandatory.category}".`
      );
      reasonCategories.add("category_mismatch");
      return {
        eligible: false,
        reasonsFailed,
        reasonCategories: Array.from(reasonCategories),
        isUnverified,
        requiresConfirmationToRelax,
        mandatoryCriteriaMet,
        acceptedRequestedWaste: [],
      };
    }
    mandatoryCriteriaMet.push(`Category matches ${mandatory.category}`);
  } else if (requestedAnyWaste && !parkPrefs && service.category === "park") {
    reasonsFailed.push(
      "Parks cannot fulfill recycling or organic waste disposal requirements."
    );
    reasonCategories.add("category_mismatch");
    return {
      eligible: false,
      reasonsFailed,
      reasonCategories: Array.from(reasonCategories),
      isUnverified,
      requiresConfirmationToRelax,
      mandatoryCriteriaMet,
      acceptedRequestedWaste: [],
    };
  } else if (!requestedAnyWaste && parkPrefs && service.category !== "park") {
    reasonsFailed.push(
      "Only parks apply when park amenities/facilities are requested without waste items."
    );
    reasonCategories.add("category_mismatch");
    return {
      eligible: false,
      reasonsFailed,
      reasonCategories: Array.from(reasonCategories),
      isUnverified,
      requiresConfirmationToRelax,
      mandatoryCriteriaMet,
      acceptedRequestedWaste: [],
    };
  }

  // 2. Waste acceptance eligibility (allow collective coverage across facilities).
  const acceptedRequestedWaste: WasteItem[] = [];
  if (service.category === "recycling_point") {
    if (requestedRecyclables.length > 0) {
      const acceptedSet = new Set<string>(service.acceptedMaterials);
      for (const mat of requestedRecyclables) {
        if (acceptedSet.has(mat)) {
          acceptedRequestedWaste.push(mat);
        }
      }
      if (acceptedRequestedWaste.length === 0) {
        reasonsFailed.push(
          "Does not accept any of the required recyclable materials."
        );
        reasonCategories.add("waste_mismatch");
      } else {
        mandatoryCriteriaMet.push(
          `Accepts recyclable(s): ${acceptedRequestedWaste.join(", ")}`
        );
      }
    } else if (requestedOrganics.length > 0 && mandatory.category === undefined) {
      reasonsFailed.push(
        "Recycling points do not handle organic composting waste requirements."
      );
      reasonCategories.add("waste_mismatch");
    }
  } else if (service.category === "composting_hub") {
    if (requestedOrganics.length > 0) {
      const acceptedSet = new Set<string>(service.acceptedOrganicWaste);
      for (const mat of requestedOrganics) {
        if (acceptedSet.has(mat)) {
          acceptedRequestedWaste.push(mat);
        }
      }
      if (acceptedRequestedWaste.length === 0) {
        reasonsFailed.push(
          "Does not accept any of the required organic waste categories."
        );
        reasonCategories.add("waste_mismatch");
      } else {
        mandatoryCriteriaMet.push(
          `Accepts organic waste: ${acceptedRequestedWaste.join(", ")}`
        );
      }
    } else if (requestedRecyclables.length > 0 && mandatory.category === undefined) {
      reasonsFailed.push(
        "Composting hubs do not handle dry recyclable material requirements."
      );
      reasonCategories.add("waste_mismatch");
    }
  } else if (service.category === "park" && mandatory.category === "park") {
    if (requestedAnyWaste) {
      reasonsFailed.push(
        "Parks do not accept recyclable materials or organic waste."
      );
      reasonCategories.add("waste_mismatch");
    }
  }

  // 3. Mandatory accessibility constraints (tri-state: Yes passes; No & Unknown fail).
  // If priorityCfg.accessibility === "critical", any explicitly requested flag is a hard gate.
  const statusMap = getAccessibilityStatusMap(service);
  const accessibilityIsHardGate =
    !priorityCfg || priorityCfg.accessibility === "critical";

  const accessibilityChecks: Array<{
    required?: boolean;
    field: keyof AccessibilityStatusMap;
    label: string;
  }> = [
    {
      required: mandatory.requireWheelchairAccessible,
      field: "wheelchairAccessible",
      label: "Wheelchair-friendly access",
    },
    {
      required: mandatory.requireStepFreeEntry,
      field: "stepFreeEntry",
      label: "Step-free entrance",
    },
    {
      required: mandatory.requireAccessiblePathways,
      field: "accessiblePathways",
      label: "Accessible pathways",
    },
    {
      required: mandatory.requireAccessibleRestroom,
      field: "accessibleRestroom",
      label: "Accessible restroom",
    },
    {
      required: mandatory.requireAccessibleParking,
      field: "accessibleParking",
      label: "Accessible parking",
    },
    {
      required: mandatory.requireTactilePaving,
      field: "tactilePaving",
      label: "Tactile paving",
    },
    {
      required: mandatory.requireSeatingAvailable,
      field: "seatingAvailable",
      label: "Seating available",
    },
    {
      required: mandatory.requireAssistanceAvailable,
      field: "assistanceAvailable",
      label: "Staff assistance available",
    },
  ];

  for (const check of accessibilityChecks) {
    if (check.required === true) {
      const state = statusMap[check.field];
      if (state === "yes") {
        mandatoryCriteriaMet.push(`${check.label}: confirmed (Yes)`);
      } else if (accessibilityIsHardGate) {
        if (state === "unknown") {
          isUnverified = true;
          reasonCategories.add("accessibility_unknown");
          reasonsFailed.push(
            `${check.label} is Unknown (unverified) — excluded because this requirement is critical.`
          );
        } else {
          reasonCategories.add("accessibility_conflict");
          reasonsFailed.push(
            `${check.label} is No — conflicts with your critical accessibility requirement.`
          );
        }
        requiresConfirmationToRelax = true;
      }
    }
  }

  // 4. Mandatory operating days (and schedule elevated to "critical").
  const scheduleUnknown = isScheduleUnknown(service.operatingHours);
  const requiredDays: DayOfWeek[] = Array.from(
    new Set(mandatory.mustBeOpenOnDays ?? [])
  );
  if (requiredDays.length > 0) {
    if (scheduleUnknown) {
      isUnverified = true;
      reasonsFailed.push(
        "Operating schedule is unknown (unverified) — excluded because specific open day(s) are required."
      );
      reasonCategories.add("schedule_unknown");
    } else {
      const openDays = new Set(service.operatingHours.days);
      const missingDays = requiredDays.filter((d) => !openDays.has(d));
      if (missingDays.length > 0) {
        reasonsFailed.push(
          `Closed on required day(s): ${missingDays.map(formatDayName).join(", ")}.`
        );
        reasonCategories.add("schedule_conflict");
      } else {
        mandatoryCriteriaMet.push(
          `Open on required day(s): ${requiredDays.map(formatDayName).join(", ")}`
        );
      }
    }
  }

  // Also enforce independent critical priority gates for preferred days, preferred hours, and extras.
  const effectiveDaysPriority =
    priorityCfg?.preferredDays ?? priorityCfg?.schedule;
  const effectiveHoursPriority =
    priorityCfg?.preferredHours ?? priorityCfg?.schedule;

  if (
    effectiveDaysPriority === "critical" &&
    (flex.preferredDays?.length ?? 0) > 0
  ) {
    if (scheduleUnknown) {
      isUnverified = true;
      reasonsFailed.push(
        "Operating schedule is unknown (unverified) — excluded because preferred days are critical."
      );
      reasonCategories.add("schedule_unknown");
    } else {
      const openDays = new Set(service.operatingHours.days);
      const hasPreferredDay = flex.preferredDays!.some((d) => openDays.has(d));
      if (!hasPreferredDay) {
        reasonsFailed.push(
          `Closed on your critical preferred day(s): ${flex.preferredDays!.map(formatDayName).join(", ")}.`
        );
        reasonCategories.add("schedule_conflict");
      }
    }
  }

  if (
    effectiveHoursPriority === "critical" &&
    flex.preferredTimeWindow !== undefined
  ) {
    if (scheduleUnknown) {
      isUnverified = true;
      reasonsFailed.push(
        "Operating schedule is unknown (unverified) — excluded because preferred hours are critical."
      );
      reasonCategories.add("schedule_unknown");
    } else {
      const schedEval = evaluateScheduleCompatibility(
        service.operatingHours,
        effectiveDaysPriority === "critical" ? flex.preferredDays : undefined,
        flex.preferredTimeWindow
      );
      const hasOverlap =
        effectiveDaysPriority === "critical"
          ? schedEval.timeMatch
          : Object.keys(schedEval.overlapByDay).length > 0;
      if (!hasOverlap) {
        reasonsFailed.push(
          `Operating hours do not overlap your critical preferred time window (${flex.preferredTimeWindow.startTime}–${flex.preferredTimeWindow.endTime}).`
        );
        reasonCategories.add("schedule_conflict");
      }
    }
  }

  if (priorityCfg?.extras === "critical") {
    const extraCheck = evaluateExtraPreferences(service, requirements);
    if (extraCheck.unmatched.length > 0) {
      reasonsFailed.push(
        `Other preference conflict (critical priority): ${extraCheck.unmatched.join("; ")}.`
      );
      reasonCategories.add("category_mismatch");
    }
  }

  // 5. Mandatory operating time (checked against overrides on required days, or any open day).
  if (mandatory.mustBeOpenAtTime !== undefined) {
    if (scheduleUnknown) {
      isUnverified = true;
      reasonsFailed.push(
        `Operating schedule is unknown (unverified) — cannot verify open at ${mandatory.mustBeOpenAtTime}.`
      );
      reasonCategories.add("schedule_unknown");
    } else {
      const daysToCheck =
        requiredDays.length > 0 ? requiredDays : service.operatingHours.days;
      const isOpen =
        requiredDays.length > 0
          ? daysToCheck.every((d) =>
              isOpenOnDayAtTime(
                service.operatingHours,
                d,
                mandatory.mustBeOpenAtTime!
              )
            )
          : daysToCheck.some((d) =>
              isOpenOnDayAtTime(
                service.operatingHours,
                d,
                mandatory.mustBeOpenAtTime!
              )
            );

      if (!isOpen) {
        reasonsFailed.push(
          `Not open at required time ${mandatory.mustBeOpenAtTime}.`
        );
        reasonCategories.add("schedule_conflict");
      } else {
        mandatoryCriteriaMet.push(
          `Open at required time ${mandatory.mustBeOpenAtTime}`
        );
      }
    }
  }

  // 6. Optional simulated distance limit:
  // Hard exclusion applies ONLY when user explicitly marks distance as Critical
  // (or in legacy mode without priorities when maxSimulatedDistanceKm is set).
  const maxDistance = mandatory.maxSimulatedDistanceKm;
  const serviceDistance = context.distanceMap?.[service.id];
  const distanceIsHardGate =
    !priorityCfg || priorityCfg.distance === "critical";
  if (
    maxDistance !== undefined &&
    serviceDistance !== undefined &&
    distanceIsHardGate
  ) {
    if (serviceDistance > maxDistance) {
      reasonsFailed.push(
        `Simulated distance (${serviceDistance.toFixed(1)} km, illustrative) exceeds your critical maximum limit (${maxDistance} km).`
      );
      reasonCategories.add("distance_exceeded");
    } else {
      mandatoryCriteriaMet.push(
        `Within critical simulated distance limit (${serviceDistance.toFixed(1)} km ≤ ${maxDistance} km, illustrative)`
      );
    }
  }

  // 7. Locality scope when nearby localities are disallowed OR locality priority is "critical".
  if (flex.preferredLocality !== undefined) {
    const relation = getLocalityRelation(
      service.locality,
      flex.preferredLocality,
      localityMap
    );
    const localityMustBeExact =
      flex.allowNearbyLocalities === false ||
      priorityCfg?.locality === "critical";

    if (localityMustBeExact && relation !== "exact") {
      reasonsFailed.push(
        `Located in ${service.locality}; only ${flex.preferredLocality} is allowed under current settings.`
      );
      reasonCategories.add("locality_restricted");
    } else if (relation === "other") {
      reasonsFailed.push(
        `Located in ${service.locality}, which is not listed as adjacent to ${flex.preferredLocality} in locality_map.json.`
      );
      reasonCategories.add("locality_restricted");
    }
  }

  return {
    eligible: reasonsFailed.length === 0,
    reasonsFailed,
    reasonCategories: Array.from(reasonCategories),
    isUnverified,
    requiresConfirmationToRelax,
    mandatoryCriteriaMet,
    acceptedRequestedWaste,
  };
}

export function buildExcludedServiceRecord(
  service: GreenService,
  hardOutcome: HardFilterOutcome,
  context: EvaluationContext = {}
): ExcludedServiceRecord {
  const serviceDistance = context.distanceMap?.[service.id];
  const scheduleAvailabilityStatus = evaluateScheduleCompatibility(
    service.operatingHours,
    undefined,
    undefined
  ).isUnknown
    ? ("unknown_schedule" as const)
    : hardOutcome.reasonCategories.includes("schedule_conflict")
      ? ("closed_selected_day" as const)
      : undefined;
  return {
    serviceId: service.id,
    serviceName: service.name,
    category: service.category,
    locality: service.locality,
    isUnverified: hardOutcome.isUnverified,
    reasonCategories: hardOutcome.reasonCategories,
    reasons: hardOutcome.reasonsFailed,
    accessibilityStatus: getAccessibilityStatusMap(service),
    availabilitySummary: formatHoursSummary(service.operatingHours),
    ...(scheduleAvailabilityStatus ? { scheduleAvailabilityStatus } : {}),
    ...(serviceDistance !== undefined
      ? { simulatedDistanceKm: serviceDistance, isSimulatedDistance: true }
      : {}),
    requiresConfirmationToRelax: hardOutcome.requiresConfirmationToRelax,
  };
}

/**
 * Classifies a service's locality relative to the preferred locality using only
 * the explicit relationships defined in `locality_map.json`.
 */
export function getLocalityRelation(
  serviceLocality: Locality,
  preferredLocality: Locality | undefined,
  localityMap: LocalityMap
): "exact" | "nearby" | "other" | "any" {
  if (preferredLocality === undefined) {
    return "any";
  }
  if (serviceLocality === preferredLocality) {
    return "exact";
  }
  const neighbors = localityMap.localities[preferredLocality]?.nearby ?? [];
  if (neighbors.includes(serviceLocality)) {
    return "nearby";
  }
  return "other";
}

export function determineFallbackLevel(
  localityRelation: LocalityRelation,
  scheduleEval: ScheduleEvaluation
): FallbackLevel {
  const isSameOrAnyLocality =
    localityRelation === "exact" || localityRelation === "any";
  const isExactSchedule = scheduleEval.exactScheduleMatch;

  if (isSameOrAnyLocality && isExactSchedule) return 0;
  if (isSameOrAnyLocality && !isExactSchedule) return 1;
  if (!isSameOrAnyLocality && isExactSchedule) return 2;
  return 3;
}

export function fallbackLevelToMatchTier(level: FallbackLevel): MatchTier {
  if (level === 0) return "exact_match";
  if (level === 1) return "flexible_match";
  return "nearby_alternative";
}

const LEGACY_BASE_WEIGHTS = {
  waste: 0.5,
  locality: 0.3,
  schedule: 0.2,
} as const;

function computeAccessibilitySoftScore(
  service: GreenService,
  requirements: UserServiceRequirements
): number | null {
  const mandatory = requirements.mandatory;
  const requestedFlags: Array<keyof AccessibilityStatusMap> = [];
  if (mandatory.requireWheelchairAccessible) requestedFlags.push("wheelchairAccessible");
  if (mandatory.requireStepFreeEntry) requestedFlags.push("stepFreeEntry");
  if (mandatory.requireAccessiblePathways) requestedFlags.push("accessiblePathways");
  if (mandatory.requireAccessibleRestroom) requestedFlags.push("accessibleRestroom");
  if (mandatory.requireAccessibleParking) requestedFlags.push("accessibleParking");
  if (mandatory.requireTactilePaving) requestedFlags.push("tactilePaving");
  if (mandatory.requireSeatingAvailable) requestedFlags.push("seatingAvailable");
  if (mandatory.requireAssistanceAvailable) requestedFlags.push("assistanceAvailable");

  if (requestedFlags.length === 0) return null;

  const statusMap = getAccessibilityStatusMap(service);
  let sum = 0;
  for (const flag of requestedFlags) {
    if (statusMap[flag] === "yes") sum += 1;
    else if (statusMap[flag] === "unknown") sum += 0.25; // Never treat unknown as confirmed yes.
  }
  return sum / requestedFlags.length;
}

function computeDistanceSoftScore(
  serviceDistance: number | undefined,
  maxDistance: number | undefined
): number | null {
  if (serviceDistance === undefined) return null;
  const refMax = maxDistance ?? 10;
  return Math.max(0, Math.min(1, 1 - serviceDistance / Math.max(refMax, 1)));
}

/**
 * Computes a transparent, normalized 0–100 score.
 * - Legacy mode (no `requirements.priorities`): fixed 50% waste / 30% locality / 20% schedule.
 * - Priority mode (`requirements.priorities` set): dynamic normalized weights using
 *   High = 3, Medium = 2, Flexible = 1 across applicable non-critical criteria.
 */
export function computeScoreBreakdown(
  service: GreenService,
  requirements: UserServiceRequirements,
  localityRelation: LocalityRelation,
  scheduleEval: ScheduleEvaluation,
  acceptedRequestedWaste: WasteItem[],
  context: EvaluationContext = {}
): ScoreBreakdown {
  const requestedRecyclables = getRequestedRecyclables(requirements);
  const requestedOrganics = getRequestedOrganics(requirements);

  let wasteNormalized: number | null = null;
  if (
    service.category === "recycling_point" &&
    requestedRecyclables.length > 0
  ) {
    wasteNormalized =
      acceptedRequestedWaste.length / requestedRecyclables.length;
  } else if (
    service.category === "composting_hub" &&
    requestedOrganics.length > 0
  ) {
    wasteNormalized = acceptedRequestedWaste.length / requestedOrganics.length;
  }

  let localityNormalized: number | null = null;
  if (requirements.flexible.preferredLocality !== undefined) {
    localityNormalized = localityRelation === "exact" ? 1 : 0.5;
  }

  const scheduleNormalized = scheduleEval.applicable
    ? scheduleEval.scoreNormalized
    : null;

  const priorityCfg = resolvePriorityConfig(requirements);

  if (!priorityCfg) {
    const activeWeightSum =
      (wasteNormalized !== null ? LEGACY_BASE_WEIGHTS.waste : 0) +
      (localityNormalized !== null ? LEGACY_BASE_WEIGHTS.locality : 0) +
      (scheduleNormalized !== null ? LEGACY_BASE_WEIGHTS.schedule : 0);

    if (activeWeightSum === 0) {
      return {
        totalScore: 100,
        wasteScore: null,
        localityScore: null,
        scheduleScore: null,
        normalizedWeights: { waste: 0, locality: 0, schedule: 0 },
      };
    }

    const wWaste =
      wasteNormalized !== null ? LEGACY_BASE_WEIGHTS.waste / activeWeightSum : 0;
    const wLocality =
      localityNormalized !== null
        ? LEGACY_BASE_WEIGHTS.locality / activeWeightSum
        : 0;
    const wSchedule =
      scheduleNormalized !== null
        ? LEGACY_BASE_WEIGHTS.schedule / activeWeightSum
        : 0;

    const totalNormalized =
      (wasteNormalized ?? 0) * wWaste +
      (localityNormalized ?? 0) * wLocality +
      (scheduleNormalized ?? 0) * wSchedule;

    return {
      totalScore: Math.round(totalNormalized * 100),
      wasteScore:
        wasteNormalized !== null ? Math.round(wasteNormalized * 100) : null,
      localityScore:
        localityNormalized !== null
          ? Math.round(localityNormalized * 100)
          : null,
      scheduleScore:
        scheduleNormalized !== null
          ? Math.round(scheduleNormalized * 100)
          : null,
      normalizedWeights: {
        waste: Number(wWaste.toFixed(4)),
        locality: Number(wLocality.toFixed(4)),
        schedule: Number(wSchedule.toFixed(4)),
      },
    };
  }

  // Priority-aware normalized weighted scoring across applicable criteria.
  const accessibilityNormalized = computeAccessibilitySoftScore(
    service,
    requirements
  );
  const serviceDistance = context.distanceMap?.[service.id];
  const distanceNormalized = computeDistanceSoftScore(
    serviceDistance,
    requirements.mandatory.maxSimulatedDistanceKm
  );

  // Critical criteria are hard gates, but if non-critical we use PRIORITY_WEIGHTS.
  // For waste partial coverage (even when waste is critical gate >=1 item), allow
  // multi-material coverage fraction to still participate at High weight (3) so
  // fuller coverage ranks higher among eligible services!
  const rawWeightFor = (
    key: keyof UserPriorityConfig,
    value: number | null
  ): number => {
    if (value === null) return 0;
    const level = priorityCfg[key] ?? "flexible";
    if (level === "critical") {
      return key === "waste" ? PRIORITY_WEIGHTS.high : 0;
    }
    return PRIORITY_WEIGHTS[level];
  };

  // Independent preferred days / operating hours scoring when explicitly configured.
  const useIndependentSchedule =
    requirements.priorities?.preferredDays !== undefined ||
    requirements.priorities?.preferredHours !== undefined;

  const hasPrefDays = (requirements.flexible.preferredDays?.length ?? 0) > 0;
  const hasPrefHours = requirements.flexible.preferredTimeWindow !== undefined;

  const daysScoreNorm =
    useIndependentSchedule && hasPrefDays
      ? scheduleEval.isUnknown
        ? 0
        : scheduleEval.dayMatch
          ? 1
          : 0
      : null;
  const hoursScoreNorm =
    useIndependentSchedule && hasPrefHours
      ? scheduleEval.isUnknown
        ? 0
        : scheduleEval.dayMatch
          ? scheduleEval.timeMatch
            ? 1
            : 0
          : 0 // Closed on the selected day -> hours do NOT match!
      : null;

  const extraEval = evaluateExtraPreferences(service, requirements);
  const totalExtrasRequested = extraEval.matched.length + extraEval.unmatched.length;
  const extrasScoreNorm =
    totalExtrasRequested > 0
      ? extraEval.matched.length / totalExtrasRequested
      : null;

  const rwWaste = rawWeightFor("waste", wasteNormalized);
  const rwLocality = rawWeightFor("locality", localityNormalized);
  const rwSchedule = useIndependentSchedule
    ? 0
    : rawWeightFor("schedule", scheduleNormalized);
  const rwDays =
    daysScoreNorm !== null
      ? (() => {
          const lvl = priorityCfg.preferredDays ?? priorityCfg.schedule;
          return lvl === "critical" ? 0 : PRIORITY_WEIGHTS[lvl];
        })()
      : 0;
  const rwHours =
    hoursScoreNorm !== null
      ? (() => {
          const lvl = priorityCfg.preferredHours ?? priorityCfg.schedule;
          return lvl === "critical" ? 0 : PRIORITY_WEIGHTS[lvl];
        })()
      : 0;
  const rwAccess = rawWeightFor("accessibility", accessibilityNormalized);
  const rwDistance = rawWeightFor("distance", distanceNormalized);
  const rwExtras =
    extrasScoreNorm !== null
      ? (() => {
          const lvl = priorityCfg.extras ?? "flexible";
          return lvl === "critical" ? 0 : PRIORITY_WEIGHTS[lvl];
        })()
      : 0;

  const sumWeights =
    rwWaste +
    rwLocality +
    rwSchedule +
    rwDays +
    rwHours +
    rwAccess +
    rwDistance +
    rwExtras;

  if (sumWeights === 0) {
    return {
      totalScore: 100,
      wasteScore:
        wasteNormalized !== null ? Math.round(wasteNormalized * 100) : null,
      localityScore:
        localityNormalized !== null
          ? Math.round(localityNormalized * 100)
          : null,
      scheduleScore:
        scheduleNormalized !== null
          ? Math.round(scheduleNormalized * 100)
          : null,
      accessibilityScore:
        accessibilityNormalized !== null
          ? Math.round(accessibilityNormalized * 100)
          : null,
      distanceScore:
        distanceNormalized !== null
          ? Math.round(distanceNormalized * 100)
          : null,
      normalizedWeights: {
        waste: 0,
        locality: 0,
        schedule: 0,
        accessibility: 0,
        distance: 0,
      },
      explanation: "All applicable criteria are critical hard filters.",
    };
  }

  const wWaste = rwWaste / sumWeights;
  const wLocality = rwLocality / sumWeights;
  const wSchedule = (rwSchedule + rwDays + rwHours) / sumWeights;
  const wDays = rwDays / sumWeights;
  const wHours = rwHours / sumWeights;
  const wAccess = rwAccess / sumWeights;
  const wDistance = rwDistance / sumWeights;
  const wExtras = rwExtras / sumWeights;

  const totalNormalized =
    (wasteNormalized ?? 0) * wWaste +
    (localityNormalized ?? 0) * wLocality +
    (scheduleNormalized ?? 0) * (rwSchedule / sumWeights) +
    (daysScoreNorm ?? 0) * wDays +
    (hoursScoreNorm ?? 0) * wHours +
    (accessibilityNormalized ?? 0) * wAccess +
    (distanceNormalized ?? 0) * wDistance +
    (extrasScoreNorm ?? 0) * wExtras;

  const weightParts: string[] = [];
  if (wWaste > 0) weightParts.push(`waste ${Math.round(wWaste * 100)}%`);
  if (wLocality > 0) weightParts.push(`area ${Math.round(wLocality * 100)}%`);
  if (rwSchedule > 0) weightParts.push(`schedule ${Math.round((rwSchedule / sumWeights) * 100)}%`);
  if (wDays > 0) weightParts.push(`days ${Math.round(wDays * 100)}%`);
  if (wHours > 0) weightParts.push(`hours ${Math.round(wHours * 100)}%`);
  if (wAccess > 0) weightParts.push(`accessibility ${Math.round(wAccess * 100)}%`);
  if (wDistance > 0) weightParts.push(`distance ${Math.round(wDistance * 100)}% (simulated)`);
  if (wExtras > 0) weightParts.push(`other prefs ${Math.round(wExtras * 100)}%`);

  return {
    totalScore: Math.round(totalNormalized * 100),
    wasteScore:
      wasteNormalized !== null ? Math.round(wasteNormalized * 100) : null,
    localityScore:
      localityNormalized !== null ? Math.round(localityNormalized * 100) : null,
    scheduleScore:
      scheduleNormalized !== null ? Math.round(scheduleNormalized * 100) : null,
    daysScore: daysScoreNorm !== null ? Math.round(daysScoreNorm * 100) : null,
    hoursScore:
      hoursScoreNorm !== null ? Math.round(hoursScoreNorm * 100) : null,
    accessibilityScore:
      accessibilityNormalized !== null
        ? Math.round(accessibilityNormalized * 100)
        : null,
    distanceScore:
      distanceNormalized !== null ? Math.round(distanceNormalized * 100) : null,
    extrasScore:
      extrasScoreNorm !== null ? Math.round(extrasScoreNorm * 100) : null,
    normalizedWeights: {
      waste: Number(wWaste.toFixed(4)),
      locality: Number(wLocality.toFixed(4)),
      schedule: Number(wSchedule.toFixed(4)),
      accessibility: Number(wAccess.toFixed(4)),
      distance: Number(wDistance.toFixed(4)),
    },
    explanation: `Normalized weights: ${weightParts.join(", ")}.`,
  };
}

/**
 * Evaluates secondary soft preferences (used for explanations and deterministic tie-breaking).
 */
export function evaluateExtraPreferences(
  service: GreenService,
  requirements: UserServiceRequirements
): { matched: string[]; unmatched: string[]; hitCount: number } {
  const matched: string[] = [];
  const unmatched: string[] = [];
  const flex = requirements.flexible;

  if (flex.preferStaffedService === true) {
    const isStaffed =
      service.category === "recycling_point"
        ? service.dropOffType === "staffed_counter" ||
          service.dropOffType === "hybrid"
        : service.category === "composting_hub"
          ? service.dropOffType === "staffed_drop_off"
          : service.accessibility.assistanceAvailable;
    if (isStaffed) {
      matched.push("Staffed/assisted service available");
    } else {
      unmatched.push("Unstaffed or self-service option");
    }
  }

  if (
    flex.preferBulkDropOff === true &&
    service.category === "recycling_point"
  ) {
    if (service.bulkDropOffAvailable) {
      matched.push("Bulk drop-off available");
    } else {
      unmatched.push("Bulk drop-off not available");
    }
  }

  if (flex.preferShadedAreas === true && service.category === "park") {
    if (service.shadedAreas) {
      matched.push("Shaded areas available");
    } else {
      unmatched.push("Limited or no shaded areas");
    }
  }

  if (
    (flex.preferredAmenities?.length ?? 0) > 0 &&
    service.category === "park"
  ) {
    const amenitySet = new Set<string>(service.amenities);
    for (const amenity of flex.preferredAmenities!) {
      if (amenitySet.has(amenity)) {
        matched.push(`Park amenity: ${amenity}`);
      } else {
        unmatched.push(`Missing preferred park amenity: ${amenity}`);
      }
    }
  }

  if (
    (flex.preferredFacilities?.length ?? 0) > 0 &&
    service.category === "park"
  ) {
    const facilitySet = new Set<string>(service.facilities);
    for (const facility of flex.preferredFacilities!) {
      if (facilitySet.has(facility)) {
        matched.push(`Park facility: ${facility}`);
      } else {
        unmatched.push(`Missing preferred park facility: ${facility}`);
      }
    }
  }

  return { matched, unmatched, hitCount: matched.length };
}

/**
 * Builds a complete, ranked MatchedServiceRecommendation for an eligible service.
 */
export function buildRecommendation(
  service: GreenService,
  requirements: UserServiceRequirements,
  localityMap: LocalityMap,
  hardOutcome: HardFilterOutcome,
  context: EvaluationContext = {}
): {
  recommendation: MatchedServiceRecommendation;
  extraHitCount: number;
  scheduleEval: ScheduleEvaluation;
} {
  const rawRelation = getLocalityRelation(
    service.locality,
    requirements.flexible.preferredLocality,
    localityMap
  );
  const localityRelation: LocalityRelation =
    rawRelation === "nearby"
      ? "nearby"
      : rawRelation === "exact"
        ? "exact"
        : "any";

  const scheduleEval = evaluateScheduleCompatibility(
    service.operatingHours,
    requirements.flexible.preferredDays,
    requirements.flexible.preferredTimeWindow
  );

  const fallbackLevel = determineFallbackLevel(localityRelation, scheduleEval);
  const matchTier = fallbackLevelToMatchTier(fallbackLevel);
  const scoreBreakdown = computeScoreBreakdown(
    service,
    requirements,
    localityRelation,
    scheduleEval,
    hardOutcome.acceptedRequestedWaste,
    context
  );

  const matchedCriteria: string[] = [...hardOutcome.mandatoryCriteriaMet];
  const unmatchedPreferences: string[] = [];

  if (requirements.flexible.preferredLocality !== undefined) {
    if (localityRelation === "exact") {
      matchedCriteria.push(`Exact locality match: ${service.locality}`);
    } else {
      unmatchedPreferences.push(
        `Locality adjusted from ${requirements.flexible.preferredLocality} to nearby area ${service.locality}`
      );
    }
  }

  if (scheduleEval.applicable) {
    if (scheduleEval.exactScheduleMatch) {
      matchedCriteria.push(scheduleEval.reason);
    } else {
      unmatchedPreferences.push(scheduleEval.reason);
    }
  }

  const extra = evaluateExtraPreferences(service, requirements);
  matchedCriteria.push(...extra.matched);
  unmatchedPreferences.push(...extra.unmatched);

  const availabilitySummary = formatHoursSummary(service.operatingHours);
  const acceptedMaterials = getAcceptedWasteItems(service);
  const accessibilityStatus = getAccessibilityStatusMap(service);
  const serviceDistance = context.distanceMap?.[service.id];

  const tierLabel =
    fallbackLevel === 0
      ? "Exact match"
      : fallbackLevel === 1
        ? "Same-locality flexible schedule match"
        : fallbackLevel === 2
          ? "Nearby-locality match on preferred schedule"
          : "Nearby-locality flexible schedule alternative";

  const explanationParts = [
    `${tierLabel} (Level ${fallbackLevel}) at ${service.name} in ${service.locality}.`,
    `Score: ${scoreBreakdown.totalScore}/100.`,
  ];
  if (hardOutcome.acceptedRequestedWaste.length > 0) {
    explanationParts.push(
      `Accepts requested item(s): ${hardOutcome.acceptedRequestedWaste.join(", ")}.`
    );
  }
  if (serviceDistance !== undefined) {
    explanationParts.push(
      `Simulated distance: ${serviceDistance.toFixed(1)} km (illustrative demo estimate).`
    );
  }
  if (scoreBreakdown.explanation) {
    explanationParts.push(scoreBreakdown.explanation);
  }
  if (scheduleEval.applicable) {
    explanationParts.push(scheduleEval.reason);
  }

  return {
    recommendation: {
      service,
      serviceId: service.id,
      serviceName: service.name,
      category: service.category,
      locality: service.locality,
      localityRelation,
      matchTier,
      fallbackLevel,
      score: scoreBreakdown.totalScore,
      scoreBreakdown,
      matchedCriteria,
      unmatchedPreferences,
      acceptedMaterials,
      accessibility: service.accessibility,
      accessibilityStatus,
      ...(serviceDistance !== undefined
        ? { simulatedDistanceKm: serviceDistance, isSimulatedDistance: true }
        : {}),
      operatingHours: service.operatingHours,
      availabilitySummary,
      scheduleAvailabilityStatus: scheduleEval.availabilityStatus,
      scheduleAvailabilityLabel:
        SCHEDULE_AVAILABILITY_LABELS[scheduleEval.availabilityStatus],
      explanation: explanationParts.join(" "),
      isSyntheticReminder: SYNTHETIC_REMINDER,
    },
    extraHitCount: extra.hitCount,
    scheduleEval,
  };
}

/**
 * Computes collective waste coverage across matched services without claiming
 * full coverage if any requested material lacks an eligible facility.
 */
export function buildWasteCoverageReport(
  requirements: UserServiceRequirements,
  recommendations: MatchedServiceRecommendation[]
): WasteCoverageReport {
  const requestedRecyclables = getRequestedRecyclables(requirements);
  const requestedOrganics = getRequestedOrganics(requirements);

  const entries: MaterialCoverageEntry[] = [];
  const materialToServiceIds: Record<string, string[]> = {};

  for (const mat of requestedRecyclables) {
    const coveringIds = recommendations
      .filter(
        (rec) =>
          rec.service.category === "recycling_point" &&
          rec.service.acceptedMaterials.includes(mat)
      )
      .map((rec) => rec.serviceId);

    materialToServiceIds[mat] = coveringIds;
    entries.push({
      material: mat,
      materialType: "recyclable",
      covered: coveringIds.length > 0,
      coveredByServiceIds: coveringIds,
    });
  }

  for (const mat of requestedOrganics) {
    const coveringIds = recommendations
      .filter(
        (rec) =>
          rec.service.category === "composting_hub" &&
          rec.service.acceptedOrganicWaste.includes(mat)
      )
      .map((rec) => rec.serviceId);

    materialToServiceIds[mat] = coveringIds;
    entries.push({
      material: mat,
      materialType: "organic",
      covered: coveringIds.length > 0,
      coveredByServiceIds: coveringIds,
    });
  }

  const requiredMaterials = entries.map((e) => e.material);
  const coveredMaterials = entries
    .filter((e) => e.covered)
    .map((e) => e.material);
  const uncoveredMaterials = entries
    .filter((e) => !e.covered)
    .map((e) => e.material);
  const coverageRatio =
    requiredMaterials.length === 0
      ? 1
      : Number((coveredMaterials.length / requiredMaterials.length).toFixed(4));

  return {
    requiredMaterials,
    coveredMaterials,
    uncoveredMaterials,
    coverageRatio,
    completeCoverage: uncoveredMaterials.length === 0,
    entries,
    materialToServiceIds,
  };
}
