import { DAYS_OF_WEEK, type DayOfWeek, type UserServiceRequirements } from "@/types/services";
import type {
  DirectoryMatchResult,
  MatchedServiceRecommendation,
  MonthlyOccurrencePattern,
  PlannedVisit,
  ServicePlanOptions,
  ServicePlanResult,
  WasteItem,
} from "@/types/tools";
import { createExecutionLogBuilder } from "@/lib/utils/executionLog";
import {
  formatDayName,
  getEffectiveDayHours,
  isOpenOnDayAtTime,
  isScheduleUnknown,
  suggestVisitWindow,
} from "@/lib/utils/schedule";
import {
  ServicePlanOptionsSchema,
  UserServiceRequirementsSchema,
} from "@/lib/validation/toolSchemas";
import {
  SYNTHETIC_DISCLAIMER,
  SYNTHETIC_REMINDER,
  getRequestedOrganics,
  getRequestedRecyclables,
  hasParkPreferences,
} from "@/lib/tools/matchingEngine";

const BOOKING_DISCLAIMER =
  "Suggested planning schedule only based on synthetic operating hours. No visits have been booked or reserved, and no optimized travel route is implied.";

const MONTHLY_PATTERNS: Array<{
  pattern: MonthlyOccurrencePattern;
  weekIndex: number;
  label: string;
}> = [
  { pattern: "first_occurrence", weekIndex: 0, label: "1st" },
  { pattern: "second_occurrence", weekIndex: 1, label: "2nd" },
  { pattern: "third_occurrence", weekIndex: 2, label: "3rd" },
  { pattern: "fourth_occurrence", weekIndex: 3, label: "4th" },
];

const JS_DAY_TO_DAY_OF_WEEK: DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

function computeSuggestedDate(
  startDateIso: string,
  targetDay: DayOfWeek,
  occurrenceIndex: number
): string {
  const [year, month, day] = startDateIso.split("-").map(Number);
  const base = new Date(Date.UTC(year, month - 1, day));
  const targetJsDay = JS_DAY_TO_DAY_OF_WEEK.indexOf(targetDay);
  const deltaDays = (targetJsDay - base.getUTCDay() + 7) % 7;
  const totalOffset = deltaDays + occurrenceIndex * 7;
  base.setUTCDate(base.getUTCDate() + totalOffset);
  return base.toISOString().slice(0, 10);
}

function getAcceptedRequestedItemsForService(
  rec: MatchedServiceRecommendation,
  remainingRecyclables: Set<string>,
  remainingOrganics: Set<string>
): WasteItem[] {
  if (rec.service.category === "recycling_point") {
    return rec.service.acceptedMaterials.filter((m) =>
      remainingRecyclables.has(m)
    );
  }
  if (rec.service.category === "composting_hub") {
    return rec.service.acceptedOrganicWaste.filter((m) =>
      remainingOrganics.has(m)
    );
  }
  return [];
}

function pickBestDayForService(
  rec: MatchedServiceRecommendation,
  requirements: UserServiceRequirements
): DayOfWeek | null {
  if (isScheduleUnknown(rec.service.operatingHours)) return null;
  const openDays = rec.service.operatingHours.days;
  if (openDays.length === 0) return null;

  const mandatoryTime = requirements.mandatory.mustBeOpenAtTime;
  const preferredDays = requirements.flexible.preferredDays ?? [];
  const mandatoryDays = requirements.mandatory.mustBeOpenOnDays ?? [];

  const isDayValid = (d: DayOfWeek): boolean => {
    if (!openDays.includes(d)) return false;
    if (mandatoryTime && !isOpenOnDayAtTime(rec.service.operatingHours, d, mandatoryTime)) {
      return false;
    }
    return true;
  };

  // 1. Prefer intersection of mandatory/preferred days that are valid.
  for (const d of preferredDays) {
    if (isDayValid(d)) return d;
  }
  // 2. Mandatory days that are valid.
  for (const d of mandatoryDays) {
    if (isDayValid(d)) return d;
  }
  // 3. First valid open day matching preferred time window overlap.
  const prefWindow = requirements.flexible.preferredTimeWindow;
  if (prefWindow) {
    for (const d of DAYS_OF_WEEK) {
      if (!isDayValid(d)) continue;
      const effective = getEffectiveDayHours(rec.service.operatingHours, d);
      if (!effective) continue;
      const suggested = suggestVisitWindow(effective, prefWindow);
      if (
        !(
          suggested.endTime <= prefWindow.startTime ||
          suggested.startTime >= prefWindow.endTime
        )
      ) {
        return d;
      }
    }
  }
  // 4. First valid open day in canonical week order.
  for (const d of DAYS_OF_WEEK) {
    if (isDayValid(d)) return d;
  }
  return null;
}

/**
 * Pure, deterministic Personalized Service Plan Builder.
 * Groups compatible waste items into minimal visits (avoiding duplicates),
 * schedules strictly inside actual dataset operating hours, and supports
 * weekly or recurring monthly occurrence plans.
 */
export function buildServicePlan(
  requirements: UserServiceRequirements,
  matches: DirectoryMatchResult,
  options: ServicePlanOptions
): ServicePlanResult {
  const log = createExecutionLogBuilder("service_plan_builder");

  const parsedReq = UserServiceRequirementsSchema.safeParse(requirements);
  const parsedOpt = ServicePlanOptionsSchema.safeParse(options);

  const inputErrors: string[] = [];
  if (!parsedReq.success) {
    inputErrors.push(
      ...parsedReq.error.issues.map(
        (i) => `requirements.${i.path.join(".") || "input"}: ${i.message}`
      )
    );
  }
  if (!parsedOpt.success) {
    inputErrors.push(
      ...parsedOpt.error.issues.map(
        (i) => `options.${i.path.join(".") || "input"}: ${i.message}`
      )
    );
  }
  if (!matches || !matches.valid) {
    inputErrors.push(
      "matches: DirectoryMatchResult must be valid before building a service plan."
    );
  }

  if (inputErrors.length > 0 || !parsedReq.success || !parsedOpt.success) {
    log.record({
      action: "validate_inputs",
      inputSummary: "requirements, matches, options",
      resultSummary: `${inputErrors.length} validation error(s)`,
      status: "error",
      explanation: `Cannot build service plan due to invalid input: ${inputErrors.join("; ")}`,
    });
    return {
      valid: false,
      inputErrors,
      cadence: options?.cadence === "monthly" ? "monthly" : "weekly",
      visits: [],
      coveredMaterials: [],
      uncoveredMaterials: [],
      summary: "Service plan could not be created because inputs were invalid.",
      notes: inputErrors,
      bookingDisclaimer: BOOKING_DISCLAIMER,
      syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
      executionLog: log.getEntries(),
    };
  }

  const validReq = parsedReq.data;
  const validOpt = parsedOpt.data;
  const durationMinutes = validOpt.preferredSessionDurationMinutes ?? 45;

  log.record({
    action: "validate_inputs",
    inputSummary: `cadence=${validOpt.cadence}, matches=${matches.recommendations.length}`,
    resultSummary: "Inputs validated",
    status: "success",
    explanation: `Preparing ${validOpt.cadence} schedule from matched synthetic services.`,
  });

  const requestedRecyclableSet = new Set<string>(
    getRequestedRecyclables(validReq)
  );
  const remainingRecyclables = new Set<string>(requestedRecyclableSet);
  const remainingOrganics = new Set<string>(getRequestedOrganics(validReq));
  const totalRequestedMaterials =
    remainingRecyclables.size + remainingOrganics.size;

  const assignedServiceIds = new Set<string>();
  const selectedWasteAssignments: Array<{
    rec: MatchedServiceRecommendation;
    items: WasteItem[];
  }> = [];

  // Greedy deterministic set-cover grouping to minimize visits and avoid duplicates.
  while (remainingRecyclables.size > 0 || remainingOrganics.size > 0) {
    let bestCandidate: {
      rec: MatchedServiceRecommendation;
      items: WasteItem[];
    } | null = null;

    for (const rec of matches.recommendations) {
      if (assignedServiceIds.has(rec.serviceId)) continue;
      if (rec.service.category === "park") continue;

      const items = getAcceptedRequestedItemsForService(
        rec,
        remainingRecyclables,
        remainingOrganics
      );
      if (items.length === 0) continue;

      if (!bestCandidate) {
        bestCandidate = { rec, items };
        continue;
      }

      if (items.length > bestCandidate.items.length) {
        bestCandidate = { rec, items };
      } else if (items.length === bestCandidate.items.length) {
        if (rec.fallbackLevel < bestCandidate.rec.fallbackLevel) {
          bestCandidate = { rec, items };
        } else if (
          rec.fallbackLevel === bestCandidate.rec.fallbackLevel &&
          rec.score > bestCandidate.rec.score
        ) {
          bestCandidate = { rec, items };
        } else if (
          rec.fallbackLevel === bestCandidate.rec.fallbackLevel &&
          rec.score === bestCandidate.rec.score &&
          rec.serviceId.localeCompare(bestCandidate.rec.serviceId) < 0
        ) {
          bestCandidate = { rec, items };
        }
      }
    }

    if (!bestCandidate) {
      break; // Remaining materials have no compatible matched service.
    }

    assignedServiceIds.add(bestCandidate.rec.serviceId);
    selectedWasteAssignments.push(bestCandidate);
    for (const item of bestCandidate.items) {
      remainingRecyclables.delete(item);
      remainingOrganics.delete(item);
    }
  }

  log.record({
    action: "group_waste_items",
    inputSummary: `${totalRequestedMaterials} requested waste item(s)`,
    resultSummary: `${selectedWasteAssignments.length} grouped waste visit(s); ${remainingRecyclables.size + remainingOrganics.size} uncovered`,
    status:
      remainingRecyclables.size + remainingOrganics.size === 0
        ? "success"
        : "warning",
    explanation:
      "Grouped co-accepted materials into one visit per service using deterministic greedy set cover to prevent duplicate visits.",
  });

  // Optionally include a single top park visit when requested (never for waste).
  const shouldIncludePark =
    validOpt.includeParkVisits === true ||
    validReq.mandatory.category === "park" ||
    hasParkPreferences(validReq);

  const selectedPark = shouldIncludePark
    ? matches.recommendations.find(
        (rec) =>
          rec.service.category === "park" &&
          !assignedServiceIds.has(rec.serviceId)
      ) ?? null
    : null;

  const scheduledEntries: Array<{
    rec: MatchedServiceRecommendation;
    items: WasteItem[];
  }> = [...selectedWasteAssignments];

  if (selectedPark) {
    assignedServiceIds.add(selectedPark.serviceId);
    scheduledEntries.push({ rec: selectedPark, items: [] });
  }

  // Enforce optional maxVisitsPerWeek cap if explicitly requested (note uncovered).
  const notes: string[] = [];
  const cap =
    validOpt.cadence === "weekly" && validOpt.maxVisitsPerWeek !== undefined
      ? validOpt.maxVisitsPerWeek
      : scheduledEntries.length;

  const cappedEntries = scheduledEntries.slice(0, cap);
  if (scheduledEntries.length > cap) {
    const omitted = scheduledEntries.slice(cap);
    for (const entry of omitted) {
      for (const item of entry.items) {
        // Items omitted by visit cap remain uncovered for this weekly plan.
        if (requestedRecyclableSet.has(item)) {
          remainingRecyclables.add(item);
        } else {
          remainingOrganics.add(item);
        }
      }
    }
    notes.push(
      `Weekly visit cap (${cap}) omitted ${omitted.length} lower-priority service visit(s).`
    );
  }

  const visits: PlannedVisit[] = [];
  cappedEntries.forEach((entry, idx) => {
    const chosenDay = pickBestDayForService(entry.rec, validReq);
    if (!chosenDay) {
      notes.push(
        `Could not assign an open day for ${entry.rec.serviceId} within mandatory operating constraints.`
      );
      return;
    }

    const effective = getEffectiveDayHours(
      entry.rec.service.operatingHours,
      chosenDay
    );
    if (!effective) return;

    const suggestedTime = suggestVisitWindow(
      effective,
      validReq.flexible.preferredTimeWindow,
      durationMinutes
    );

    const monthSlot =
      validOpt.cadence === "monthly"
        ? MONTHLY_PATTERNS[idx % MONTHLY_PATTERNS.length]
        : undefined;

    const suggestedDate =
      validOpt.cadence === "monthly" && validOpt.startDate && monthSlot
        ? computeSuggestedDate(
            validOpt.startDate,
            chosenDay,
            monthSlot.weekIndex
          )
        : validOpt.cadence === "weekly" && validOpt.startDate
          ? computeSuggestedDate(validOpt.startDate, chosenDay, 0)
          : undefined;

    const itemText =
      entry.items.length > 0
        ? `Grouped drop-off for: ${entry.items.join(", ")}.`
        : "Accessible green-space visit (no waste drop-off assigned).";

    const fallbackNote =
      entry.rec.fallbackLevel === 0
        ? "Matches preferred locality and schedule."
        : `GreenFlex Level ${entry.rec.fallbackLevel} alternative (${entry.rec.locality}, adjusted schedule/area).`;

    visits.push({
      visitId: `VIS-${String(visits.length + 1).padStart(3, "0")}`,
      serviceId: entry.rec.serviceId,
      serviceName: entry.rec.serviceName,
      serviceCategory: entry.rec.category,
      locality: entry.rec.locality,
      fallbackLevel: entry.rec.fallbackLevel,
      scheduleType: validOpt.cadence,
      dayOfWeek: chosenDay,
      monthlyOccurrence: monthSlot?.pattern,
      occurrenceLabel: monthSlot
        ? `${monthSlot.label} ${formatDayName(chosenDay)} of the month`
        : undefined,
      suggestedDate,
      suggestedTime,
      itemsToDispose: entry.items,
      reason: `${itemText} ${fallbackNote} Actual hours on ${formatDayName(chosenDay)}: ${effective.openTime}–${effective.closeTime}${effective.isOverride ? ` (${effective.label ?? "override"})` : ""}.`,
      accessibility: entry.rec.accessibility,
      isSyntheticReminder: SYNTHETIC_REMINDER,
    });
  });

  const coveredMaterials: WasteItem[] = Array.from(
    new Set(visits.flatMap((v) => v.itemsToDispose))
  );
  const uncoveredMaterials: WasteItem[] = [
    ...Array.from(remainingRecyclables),
    ...Array.from(remainingOrganics),
  ] as WasteItem[];

  if (uncoveredMaterials.length > 0) {
    notes.push(
      `Uncovered material(s) with no scheduled visit: ${uncoveredMaterials.join(", ")}.`
    );
  }
  if (validOpt.cadence === "monthly" && !validOpt.startDate) {
    notes.push(
      "Monthly schedule uses recurring weekday occurrence patterns because no start calendar date was provided."
    );
  }

  log.record({
    action: "assign_schedule_slots",
    inputSummary: `cadence=${validOpt.cadence}, duration=${durationMinutes}m`,
    resultSummary: `Scheduled ${visits.length} visit(s) within actual dataset operating hours`,
    status: visits.length > 0 ? "success" : "warning",
    explanation:
      "Assigned each unique service to a valid open day and time window strictly inside its effective dataset hours (honoring day overrides).",
  });

  const summary =
    visits.length === 0
      ? `No ${validOpt.cadence} visits could be scheduled under the current requirements.`
      : `Generated ${visits.length} ${validOpt.cadence} visit(s) covering ${coveredMaterials.length}/${totalRequestedMaterials} requested material(s).`;

  return {
    valid: true,
    inputErrors: [],
    cadence: validOpt.cadence,
    visits,
    coveredMaterials,
    uncoveredMaterials,
    summary,
    notes,
    bookingDisclaimer: BOOKING_DISCLAIMER,
    syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
    executionLog: log.getEntries(),
  };
}
