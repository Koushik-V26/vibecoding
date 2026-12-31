import { DAYS_OF_WEEK, type DayOfWeek, type OpeningHours } from "@/types/services";
import { timeStringToMinutes } from "@/lib/validation/schemas";
import type {
  EffectiveDayHours,
  ScheduleAvailabilityStatus,
  TimeWindow,
} from "@/types/tools";

export const SCHEDULE_AVAILABILITY_LABELS: Record<
  ScheduleAvailabilityStatus,
  string
> = {
  available_preferred_time: "Available at your preferred time",
  available_different_time: "Available at a different time",
  closed_selected_day: "Closed on selected day",
  unknown_schedule: "Schedule unknown (unverified)",
  not_specified: "Open (no day/time filter)",
};

export function isScheduleUnknown(hours: OpeningHours): boolean {
  return (
    hours.isUnknown === true ||
    !Array.isArray(hours.days) ||
    hours.days.length === 0 ||
    !hours.openTime ||
    !hours.closeTime
  );
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatDayName(day: DayOfWeek): string {
  return day.charAt(0).toUpperCase() + day.slice(1);
}

/**
 * Resolves the effective operating window for a specific day, applying any
 * special day override defined in the dataset.
 */
export function getEffectiveDayHours(
  hours: OpeningHours,
  day: DayOfWeek
): EffectiveDayHours | null {
  if (isScheduleUnknown(hours) || !hours.days.includes(day)) {
    return null;
  }

  const matchingOverride = hours.overrides?.find((ov) =>
    ov.days.includes(day)
  );
  if (matchingOverride) {
    return {
      day,
      openTime: matchingOverride.openTime,
      closeTime: matchingOverride.closeTime,
      isOverride: true,
      label: matchingOverride.label,
    };
  }

  return {
    day,
    openTime: hours.openTime,
    closeTime: hours.closeTime,
    isOverride: false,
  };
}

/**
 * Returns effective operating hours for all open days in canonical week order.
 */
export function getAllEffectiveHours(hours: OpeningHours): EffectiveDayHours[] {
  const list: EffectiveDayHours[] = [];
  for (const day of DAYS_OF_WEEK) {
    const effective = getEffectiveDayHours(hours, day);
    if (effective) {
      list.push(effective);
    }
  }
  return list;
}

/**
 * Checks whether a service is open on a given day at a specific 24-hour time.
 * Closing time is treated as exclusive (a service closing at 18:00 does not
 * accept a visit starting at 18:00).
 */
export function isOpenOnDayAtTime(
  hours: OpeningHours,
  day: DayOfWeek,
  time: string
): boolean {
  const effective = getEffectiveDayHours(hours, day);
  if (!effective) return false;
  const targetMin = timeStringToMinutes(time);
  const openMin = timeStringToMinutes(effective.openTime);
  const closeMin = timeStringToMinutes(effective.closeTime);
  return targetMin >= openMin && targetMin < closeMin;
}

/**
 * Computes the overlap interval between a user's preferred time window and the
 * service's actual operating hours on a given day.
 */
export function getWindowOverlap(
  hours: OpeningHours,
  day: DayOfWeek,
  preferredWindow: TimeWindow
): TimeWindow | null {
  const effective = getEffectiveDayHours(hours, day);
  if (!effective) return null;

  const openMin = timeStringToMinutes(effective.openTime);
  const closeMin = timeStringToMinutes(effective.closeTime);
  const prefStart = timeStringToMinutes(preferredWindow.startTime);
  const prefEnd = timeStringToMinutes(preferredWindow.endTime);

  const overlapStart = Math.max(openMin, prefStart);
  const overlapEnd = Math.min(closeMin, prefEnd);

  if (overlapStart >= overlapEnd) {
    return null;
  }

  return {
    startTime: minutesToTimeString(overlapStart),
    endTime: minutesToTimeString(overlapEnd),
  };
}

export interface ScheduleEvaluation {
  applicable: boolean;
  isUnknown: boolean;
  availabilityStatus: ScheduleAvailabilityStatus;
  dayMatch: boolean;
  timeMatch: boolean;
  exactScheduleMatch: boolean;
  matchingDays: DayOfWeek[];
  exactMatchDays: DayOfWeek[];
  overlapByDay: Partial<Record<DayOfWeek, TimeWindow>>;
  alternateOpenDays: DayOfWeek[];
  scoreNormalized: number | null; // 0-1 when applicable
  reason: string;
}

/**
 * Evaluates a service's actual schedule (including day overrides) against the
 * user's flexible preferred days and/or preferred time window.
 */
export function evaluateScheduleCompatibility(
  hours: OpeningHours,
  preferredDays?: DayOfWeek[],
  preferredWindow?: TimeWindow
): ScheduleEvaluation {
  const uniquePreferredDays = preferredDays
    ? Array.from(new Set(preferredDays))
    : [];
  const hasDays = uniquePreferredDays.length > 0;
  const hasWindow = preferredWindow !== undefined;
  const unknown = isScheduleUnknown(hours);

  if (unknown) {
    return {
      applicable: hasDays || hasWindow,
      isUnknown: true,
      availabilityStatus: "unknown_schedule",
      dayMatch: false,
      timeMatch: false,
      exactScheduleMatch: false,
      matchingDays: [],
      exactMatchDays: [],
      overlapByDay: {},
      alternateOpenDays: [],
      scoreNormalized: hasDays || hasWindow ? 0 : null,
      reason: "Operating days and hours are unknown (unverified).",
    };
  }

  if (!hasDays && !hasWindow) {
    return {
      applicable: false,
      isUnknown: false,
      availabilityStatus: "not_specified",
      dayMatch: true,
      timeMatch: true,
      exactScheduleMatch: true,
      matchingDays: hours.days,
      exactMatchDays: hours.days,
      overlapByDay: {},
      alternateOpenDays: [],
      scoreNormalized: null,
      reason: "No preferred day or time window specified.",
    };
  }

  const allEffective = getAllEffectiveHours(hours);
  const openDaySet = new Set(allEffective.map((e) => e.day));
  const matchingDays = hasDays
    ? uniquePreferredDays.filter((d) => openDaySet.has(d))
    : allEffective.map((e) => e.day);

  const overlapByDay: Partial<Record<DayOfWeek, TimeWindow>> = {};
  if (hasWindow) {
    for (const effective of allEffective) {
      const overlap = getWindowOverlap(hours, effective.day, preferredWindow);
      if (overlap) {
        overlapByDay[effective.day] = overlap;
      }
    }
  }

  const dayMatch = !hasDays || matchingDays.length > 0;
  const exactMatchDays = hasWindow
    ? matchingDays.filter((d) => overlapByDay[d] !== undefined)
    : matchingDays;
  const timeMatch = !hasWindow || exactMatchDays.length > 0;

  const alternateOpenDays = allEffective
    .map((e) => e.day)
    .filter((d) => !uniquePreferredDays.includes(d));

  let scoreNormalized: number;
  let availabilityStatus: ScheduleAvailabilityStatus;
  let reason: string;

  if (dayMatch && timeMatch) {
    scoreNormalized = 1;
    availabilityStatus = "available_preferred_time";
    if (hasDays && hasWindow) {
      reason = `Open on preferred day(s) (${exactMatchDays.map(formatDayName).join(", ")}) overlapping ${preferredWindow.startTime}–${preferredWindow.endTime}.`;
    } else if (hasDays) {
      reason = `Open on preferred day(s): ${matchingDays.map(formatDayName).join(", ")}.`;
    } else {
      reason = `Open during preferred window ${preferredWindow!.startTime}–${preferredWindow!.endTime} on ${Object.keys(overlapByDay).map((d) => formatDayName(d as DayOfWeek)).join(", ")}.`;
    }
  } else if (dayMatch && !timeMatch) {
    scoreNormalized = 0.45;
    availabilityStatus = "available_different_time";
    const altTimeDays = Object.keys(overlapByDay) as DayOfWeek[];
    if (altTimeDays.length > 0) {
      reason = `Open on preferred day(s) (${matchingDays.map(formatDayName).join(", ")}), but outside ${preferredWindow!.startTime}–${preferredWindow!.endTime}. Window matches on ${altTimeDays.map(formatDayName).join(", ")}.`;
    } else {
      reason = `Open on preferred day(s) (${matchingDays.map(formatDayName).join(", ")}), but operating hours do not overlap ${preferredWindow!.startTime}–${preferredWindow!.endTime}.`;
    }
  } else if (!dayMatch) {
    // Closed on the selected day(s): never treat other weekdays' hours as open!
    scoreNormalized = 0;
    availabilityStatus = "closed_selected_day";
    reason = `Closed on selected day(s) (${uniquePreferredDays.map(formatDayName).join(", ")}); open on ${allEffective.map((e) => formatDayName(e.day)).join(", ")}.`;
  } else {
    scoreNormalized = 0.35;
    availabilityStatus = "available_different_time";
    reason = `Operating hours do not overlap ${preferredWindow!.startTime}–${preferredWindow!.endTime}.`;
  }

  return {
    applicable: true,
    isUnknown: false,
    availabilityStatus,
    dayMatch,
    timeMatch,
    exactScheduleMatch: dayMatch && timeMatch,
    matchingDays,
    exactMatchDays,
    overlapByDay,
    alternateOpenDays,
    scoreNormalized,
    reason,
  };
}

/**
 * Computes a valid suggested visit time window strictly inside the facility's
 * actual effective opening hours for the selected day.
 */
export function suggestVisitWindow(
  effective: EffectiveDayHours,
  preferredWindow?: TimeWindow,
  durationMinutes = 45
): TimeWindow {
  const openMin = timeStringToMinutes(effective.openTime);
  const closeMin = timeStringToMinutes(effective.closeTime);
  const maxDuration = Math.max(15, closeMin - openMin);
  const sessionLen = Math.min(Math.max(15, durationMinutes), maxDuration);

  let startMin = openMin;
  let endMin = Math.min(closeMin, openMin + sessionLen);

  if (preferredWindow) {
    const prefStart = timeStringToMinutes(preferredWindow.startTime);
    const prefEnd = timeStringToMinutes(preferredWindow.endTime);
    const overlapStart = Math.max(openMin, prefStart);
    const overlapEnd = Math.min(closeMin, prefEnd);

    if (overlapStart < overlapEnd) {
      startMin = overlapStart;
      endMin = Math.min(overlapEnd, overlapStart + sessionLen);
      // If overlap is too tiny and facility stays open longer, keep inside facility hours.
      if (endMin - startMin < 15 && openMin + 15 <= closeMin) {
        endMin = Math.min(closeMin, overlapStart + sessionLen);
      }
    }
  }

  // Final guarantee: strictly inside [openMin, closeMin] with start < end.
  const safeStart = Math.max(openMin, Math.min(startMin, closeMin - 1));
  const safeEnd = Math.max(safeStart + 1, Math.min(endMin, closeMin));

  return {
    startTime: minutesToTimeString(safeStart),
    endTime: minutesToTimeString(safeEnd),
  };
}

/**
 * Produces a concise human-readable operating hours summary preserving overrides.
 */
export function formatHoursSummary(hours: OpeningHours): string {
  if (isScheduleUnknown(hours)) {
    return hours.notes
      ? `Schedule unknown (${hours.notes})`
      : "Schedule unknown (unverified)";
  }
  const effective = getAllEffectiveHours(hours);
  if (effective.length === 0) return "Schedule unknown (unverified)";

  const dayList =
    effective.length === 7
      ? "Daily"
      : effective.map((e) => formatDayName(e.day).slice(0, 3)).join(", ");

  const base = `${dayList} ${hours.openTime}–${hours.closeTime}`;
  const overrides = hours.overrides ?? [];
  if (overrides.length === 0) {
    return base;
  }

  const overrideText = overrides
    .map(
      (ov) =>
        `${ov.days.map((d) => formatDayName(d).slice(0, 3)).join("/")}: ${ov.openTime}–${ov.closeTime}`
    )
    .join("; ");
  return `${base} (overrides: ${overrideText})`;
}
