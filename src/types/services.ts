import type { UserPriorityConfig } from "@/types/priorities";

export const LOCALITIES = [
  "MVP Colony",
  "Seethammadhara",
  "Madhurawada",
  "Gajuwaka",
  "Dwaraka Nagar",
  "Pendurthi",
] as const;

export type Locality = (typeof LOCALITIES)[number];

export const SERVICE_CATEGORIES = [
  "recycling_point",
  "composting_hub",
  "park",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const DAYS_OF_WEEK = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const RECYCLABLE_MATERIALS = [
  "paper",
  "cardboard",
  "plastic_pet",
  "plastic_hdpe",
  "glass",
  "aluminum_cans",
  "steel_cans",
  "e_waste",
  "batteries",
  "textiles",
  "metal_scrap",
  "bulbs_cfl",
] as const;

export type RecyclableMaterial = (typeof RECYCLABLE_MATERIALS)[number];

export const ORGANIC_WASTE_CATEGORIES = [
  "kitchen_scraps",
  "vegetable_peels",
  "fruit_waste",
  "coffee_grounds",
  "tea_leaves",
  "garden_trimmings",
  "dry_leaves",
  "eggshells",
  "shredded_paper",
  "coconut_shells",
] as const;

export type OrganicWasteCategory = (typeof ORGANIC_WASTE_CATEGORIES)[number];

export const PARK_AMENITIES = [
  "walking_track",
  "benches",
  "shaded_seating",
  "children_play_area",
  "drinking_water",
  "restrooms",
  "open_gym",
  "lawn_area",
  "gazebo",
  "lighting",
  "bicycle_rack",
  "sensory_garden",
  "senior_zone",
  "butterfly_garden",
] as const;

export type ParkAmenity = (typeof PARK_AMENITIES)[number];

export const PARK_FACILITIES = [
  "paved_pathways",
  "ramp_access",
  "waste_segregation_bins",
  "public_toilets",
  "shelter_pavilion",
  "parking_zone",
  "help_desk",
  "first_aid_point",
  "tactile_guide_strips",
  "water_refill_station",
] as const;

export type ParkFacility = (typeof PARK_FACILITIES)[number];

export interface DailyHoursOverride {
  days: DayOfWeek[];
  openTime: string; // 24-hour HH:MM
  closeTime: string; // 24-hour HH:MM
  label?: string;
}

export type AccessibilityFlagValue = boolean | "yes" | "no" | "unknown";

export interface OpeningHours {
  days: DayOfWeek[];
  openTime: string; // 24-hour HH:MM ("" when isUnknown is true)
  closeTime: string; // 24-hour HH:MM ("" when isUnknown is true)
  isUnknown?: boolean;
  overrides?: DailyHoursOverride[];
  notes?: string;
}

export interface AccessibilityDetails {
  wheelchairAccessible: AccessibilityFlagValue;
  stepFreeEntry: AccessibilityFlagValue;
  accessiblePathways?: AccessibilityFlagValue;
  accessibleParking: AccessibilityFlagValue;
  accessibleRestroom: AccessibilityFlagValue;
  tactilePaving: AccessibilityFlagValue;
  seatingAvailable: AccessibilityFlagValue;
  assistanceAvailable: AccessibilityFlagValue;
  notes?: string;
}

export interface BaseGreenService {
  id: string;
  name: string;
  category: ServiceCategory;
  locality: Locality;
  nearbyAreas: Locality[];
  description: string;
  operatingHours: OpeningHours;
  accessibility: AccessibilityDetails;
  isSynthetic: true;
  syntheticLabel: string;
}

export interface RecyclingPoint extends BaseGreenService {
  category: "recycling_point";
  acceptedMaterials: RecyclableMaterial[];
  dropOffType: "staffed_counter" | "self_service_bin" | "hybrid";
  requiresSorting: boolean;
  bulkDropOffAvailable: boolean;
  acceptedConditionNotes?: string;
}

export interface CompostingHub extends BaseGreenService {
  category: "composting_hub";
  acceptedOrganicWaste: OrganicWasteCategory[];
  compostingMethod:
    | "aerobic_pit"
    | "vermicomposting"
    | "tumbler"
    | "community_windrow";
  dropOffType: "staffed_drop_off" | "self_service_bin" | "scheduled_intake";
  requiresPreSegregation: boolean;
  rejectedItemsNotes?: string;
}

export interface GreenPark extends BaseGreenService {
  category: "park";
  amenities: ParkAmenity[];
  facilities: ParkFacility[];
  shadedAreas: boolean;
  trailSurface: "paved" | "gravel" | "mixed" | "natural_soil";
  familyFriendly: boolean;
  entryFeeType: "free" | "nominal_fee";
}

export type GreenService = RecyclingPoint | CompostingHub | GreenPark;

export interface LocalityRelationship {
  nearby: Locality[];
  notes: string;
}

export interface LocalityMap {
  metadata: {
    city: "Visakhapatnam";
    state: "Andhra Pradesh";
    isSynthetic: true;
    disclaimer: string;
  };
  localities: Record<Locality, LocalityRelationship>;
}

/**
 * Non-negotiable constraints that a recommended service must satisfy.
 */
export interface MandatoryServiceConstraints {
  category?: ServiceCategory;
  requiredRecyclableMaterials?: RecyclableMaterial[];
  requiredOrganicWaste?: OrganicWasteCategory[];
  requireWheelchairAccessible?: boolean;
  requireStepFreeEntry?: boolean;
  requireAccessiblePathways?: boolean;
  requireAccessibleRestroom?: boolean;
  requireAccessibleParking?: boolean;
  requireTactilePaving?: boolean;
  requireSeatingAvailable?: boolean;
  requireAssistanceAvailable?: boolean;
  mustBeOpenOnDays?: DayOfWeek[];
  mustBeOpenAtTime?: string; // 24-hour HH:MM
  maxSimulatedDistanceKm?: number; // Optional max travel distance when distance data is supplied
}

/**
 * Soft preferences that may be relaxed when proposing flexible or nearby alternatives.
 */
export interface FlexibleServicePreferences {
  preferredLocality?: Locality;
  allowNearbyLocalities?: boolean;
  preferredDays?: DayOfWeek[];
  preferredTimeWindow?: {
    startTime: string; // 24-hour HH:MM
    endTime: string; // 24-hour HH:MM
  };
  preferredAmenities?: ParkAmenity[];
  preferredFacilities?: ParkFacility[];
  preferStaffedService?: boolean;
  preferShadedAreas?: boolean;
  preferBulkDropOff?: boolean;
}

/**
 * Captures resident needs while separating hard requirements from flexible preferences.
 */
export interface UserServiceRequirements {
  mandatory: MandatoryServiceConstraints;
  flexible: FlexibleServicePreferences;
  priorities?: Partial<UserPriorityConfig>;
  userNotes?: string;
}

export type MatchTier =
  | "exact_match"
  | "flexible_match"
  | "nearby_alternative"
  | "unmatched";

/**
 * Explains why a synthetic service record was selected or adjusted for a user query.
 */
export interface ServiceMatchExplanation {
  serviceId: string;
  serviceName: string;
  category: ServiceCategory;
  locality: Locality;
  matchTier: MatchTier;
  mandatoryCriteriaMet: string[];
  mandatoryCriteriaMissed: string[];
  flexiblePreferencesMet: string[];
  flexibleAdjustmentsApplied: string[];
  summary: string;
  isSyntheticReminder: string;
}

export type GreenImpactActionType =
  | "recycling_dropoff"
  | "composting_dropoff"
  | "accessible_park_visit";

/**
 * Records a user's logged or planned eco-friendly activity against a green service.
 */
export interface GreenImpactActivity {
  id: string;
  serviceId: string;
  serviceCategory: ServiceCategory;
  locality: Locality;
  actionType: GreenImpactActionType;
  activityDate: string; // ISO date YYYY-MM-DD
  itemsHandled?: Array<RecyclableMaterial | OrganicWasteCategory>;
  estimatedWeightKg?: number;
  qualitativeNote?: string;
  isSyntheticRecord: boolean;
}
