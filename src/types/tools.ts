import type {
  AccessibilityDetails,
  DayOfWeek,
  GreenService,
  Locality,
  MatchTier,
  OpeningHours,
  OrganicWasteCategory,
  RecyclableMaterial,
  ServiceCategory,
} from "@/types/services";

import type {
  AccessibilityStatusMap,
  ExcludedServiceRecord,
  UserPriorityConfig,
} from "@/types/priorities";

export type WasteItem = RecyclableMaterial | OrganicWasteCategory;

export type ToolName =
  | "directory_matcher"
  | "greenflex_fallback"
  | "service_plan_builder";

export type ExecutionLogStatus =
  | "success"
  | "filtered"
  | "fallback"
  | "warning"
  | "error";

export interface ExecutionLogEntry {
  stepId: string;
  toolName: ToolName;
  action: string;
  inputSummary: string;
  resultSummary: string;
  status: ExecutionLogStatus;
  explanation: string;
}

export interface TimeWindow {
  startTime: string; // 24-hour HH:MM
  endTime: string; // 24-hour HH:MM
}

export interface EffectiveDayHours {
  day: DayOfWeek;
  openTime: string; // 24-hour HH:MM
  closeTime: string; // 24-hour HH:MM
  isOverride: boolean;
  label?: string;
}

export type FallbackLevel = 0 | 1 | 2 | 3;

export type LocalityRelation = "exact" | "nearby" | "any";

export type ScheduleAvailabilityStatus =
  | "available_preferred_time"
  | "available_different_time"
  | "closed_selected_day"
  | "unknown_schedule"
  | "not_specified";

export interface ScoreBreakdown {
  totalScore: number; // 0-100 normalized score
  wasteScore: number | null; // 0-100 when applicable
  localityScore: number | null; // 0-100 when applicable
  scheduleScore: number | null; // 0-100 when applicable
  daysScore?: number | null; // 0-100 when preferred days are specified
  hoursScore?: number | null; // 0-100 when preferred hours are specified
  accessibilityScore?: number | null; // 0-100 when applicable under priority mode
  distanceScore?: number | null; // 0-100 when simulated distance data is supplied
  extrasScore?: number | null; // 0-100 when secondary preferences are specified
  normalizedWeights: {
    waste: number;
    locality: number;
    schedule: number;
    accessibility?: number;
    distance?: number;
  };
  explanation?: string;
}

export interface MatchedServiceRecommendation {
  service: GreenService;
  serviceId: string;
  serviceName: string;
  category: ServiceCategory;
  locality: Locality;
  localityRelation: LocalityRelation;
  matchTier: MatchTier;
  fallbackLevel: FallbackLevel;
  score: number; // 0-100
  scoreBreakdown: ScoreBreakdown;
  matchedCriteria: string[];
  unmatchedPreferences: string[];
  acceptedMaterials: WasteItem[];
  accessibility: AccessibilityDetails;
  accessibilityStatus?: AccessibilityStatusMap;
  simulatedDistanceKm?: number;
  isSimulatedDistance?: boolean;
  operatingHours: OpeningHours;
  availabilitySummary: string;
  scheduleAvailabilityStatus: ScheduleAvailabilityStatus;
  scheduleAvailabilityLabel: string;
  explanation: string;
  isSyntheticReminder: string;
}

export interface MaterialCoverageEntry {
  material: WasteItem;
  materialType: "recyclable" | "organic";
  covered: boolean;
  coveredByServiceIds: string[];
}

export interface WasteCoverageReport {
  requiredMaterials: WasteItem[];
  coveredMaterials: WasteItem[];
  uncoveredMaterials: WasteItem[];
  coverageRatio: number; // 0-1 (1 when no materials required)
  completeCoverage: boolean;
  entries: MaterialCoverageEntry[];
  materialToServiceIds: Record<string, string[]>;
}

export interface GreenFlexAlternative {
  fallbackLevel: FallbackLevel;
  service: GreenService;
  serviceId: string;
  serviceName: string;
  category: ServiceCategory;
  locality: Locality;
  score: number;
  requirementsPreserved: string[];
  preferencesChanged: string[];
  reasonForChange: string;
  availabilitySummary: string;
  effectiveHours: EffectiveDayHours[];
  suggestedDays: DayOfWeek[];
  suggestedWindow?: TimeWindow;
  acceptedMaterials: WasteItem[];
  accessibility: AccessibilityDetails;
}

export interface GreenFlexResult {
  fallbackTriggered: boolean;
  highestLevelUsed: FallbackLevel | null;
  exactMatches: MatchedServiceRecommendation[];
  alternatives: GreenFlexAlternative[];
  uncoveredMaterials: WasteItem[];
  noValidAlternative: boolean;
  reason?: string;
  executionLog: ExecutionLogEntry[];
}

export interface DirectoryMatchResult {
  valid: boolean;
  inputErrors: string[];
  recommendations: MatchedServiceRecommendation[];
  excludedServices: ExcludedServiceRecord[];
  priorityConfigUsed: UserPriorityConfig | null;
  wasteCoverage: WasteCoverageReport;
  greenFlex: GreenFlexResult;
  unavailableRequirements: string[];
  syntheticDisclaimer: string;
  executionLog: ExecutionLogEntry[];
}

export type PlanCadence = "weekly" | "monthly";

export type MonthlyOccurrencePattern =
  | "first_occurrence"
  | "second_occurrence"
  | "third_occurrence"
  | "fourth_occurrence";

export interface ServicePlanOptions {
  cadence: PlanCadence;
  maxVisitsPerWeek?: number;
  preferredSessionDurationMinutes?: number;
  includeParkVisits?: boolean;
  startDate?: string; // Optional ISO YYYY-MM-DD
}

export interface PlannedVisit {
  visitId: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: ServiceCategory;
  locality: Locality;
  fallbackLevel: FallbackLevel;
  scheduleType: PlanCadence;
  dayOfWeek: DayOfWeek;
  monthlyOccurrence?: MonthlyOccurrencePattern;
  occurrenceLabel?: string;
  suggestedDate?: string;
  suggestedTime: TimeWindow;
  itemsToDispose: WasteItem[];
  reason: string;
  accessibility: AccessibilityDetails;
  isSyntheticReminder: string;
}

export interface ServicePlanResult {
  valid: boolean;
  inputErrors: string[];
  cadence: PlanCadence;
  visits: PlannedVisit[];
  coveredMaterials: WasteItem[];
  uncoveredMaterials: WasteItem[];
  summary: string;
  notes: string[];
  bookingDisclaimer: string;
  syntheticDisclaimer: string;
  executionLog: ExecutionLogEntry[];
}
