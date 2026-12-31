export const PRIORITY_LEVELS = [
  "critical",
  "high",
  "medium",
  "flexible",
] as const;

export type PreferencePriority = (typeof PRIORITY_LEVELS)[number];

/**
 * Relative weights used for normalized scoring of non-critical criteria.
 * "critical" criteria are strictly enforced as hard eligibility gates.
 */
export const PRIORITY_WEIGHTS: Record<
  Exclude<PreferencePriority, "critical">,
  number
> = {
  high: 3,
  medium: 2,
  flexible: 1,
};

export const TRI_STATE_ACCESSIBILITY = ["yes", "no", "unknown"] as const;

export type TriStateAccessibility = (typeof TRI_STATE_ACCESSIBILITY)[number];

export interface AccessibilityStatusMap {
  wheelchairAccessible: TriStateAccessibility;
  stepFreeEntry: TriStateAccessibility;
  accessiblePathways: TriStateAccessibility;
  accessibleParking: TriStateAccessibility;
  accessibleRestroom: TriStateAccessibility;
  tactilePaving: TriStateAccessibility;
  seatingAvailable: TriStateAccessibility;
  assistanceAvailable: TriStateAccessibility;
}

export interface UserPriorityConfig {
  waste: PreferencePriority;
  locality: PreferencePriority;
  schedule: PreferencePriority;
  preferredDays?: PreferencePriority;
  preferredHours?: PreferencePriority;
  accessibility: PreferencePriority;
  distance: PreferencePriority;
  extras?: PreferencePriority;
}

export const DEFAULT_PRIORITY_CONFIG: UserPriorityConfig = {
  waste: "critical",
  locality: "high",
  schedule: "medium",
  preferredDays: "medium",
  preferredHours: "medium",
  accessibility: "critical",
  distance: "medium",
  extras: "flexible",
};

export type ExcludedReasonCategory =
  | "category_mismatch"
  | "waste_mismatch"
  | "accessibility_conflict"
  | "accessibility_unknown"
  | "schedule_conflict"
  | "schedule_unknown"
  | "distance_exceeded"
  | "locality_restricted";

export interface ExcludedServiceRecord {
  serviceId: string;
  serviceName: string;
  category: string;
  locality: string;
  isUnverified: boolean;
  reasonCategories: ExcludedReasonCategory[];
  reasons: string[];
  accessibilityStatus: AccessibilityStatusMap;
  availabilitySummary: string;
  scheduleAvailabilityStatus?:
    | "available_preferred_time"
    | "available_different_time"
    | "closed_selected_day"
    | "unknown_schedule"
    | "not_specified";
  simulatedDistanceKm?: number;
  isSimulatedDistance?: boolean;
  requiresConfirmationToRelax: boolean;
}

export interface PendingRelaxationConfirmation {
  id: string;
  constraint: "wheelchairAccessible" | "accessibility" | "distance";
  message: string;
  previousValue: string;
  proposedValue: string;
}
