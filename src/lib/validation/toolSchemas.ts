import { z } from "zod";
import { SERVICE_CATEGORIES } from "@/types/services";
import { PRIORITY_LEVELS } from "@/types/priorities";
import {
  DayOfWeekSchema,
  LocalitySchema,
  OrganicWasteCategorySchema,
  ParkAmenitySchema,
  ParkFacilitySchema,
  RecyclableMaterialSchema,
  TimeStringSchema,
  timeStringToMinutes,
} from "@/lib/validation/schemas";

export const TimeWindowSchema = z
  .object({
    startTime: TimeStringSchema,
    endTime: TimeStringSchema,
  })
  .strict()
  .refine(
    (data) =>
      timeStringToMinutes(data.startTime) < timeStringToMinutes(data.endTime),
    {
      message: "preferredTimeWindow.startTime must be earlier than endTime",
      path: ["endTime"],
    }
  );

export const MandatoryServiceConstraintsSchema = z
  .object({
    category: z.enum(SERVICE_CATEGORIES).optional(),
    requiredRecyclableMaterials: z
      .array(RecyclableMaterialSchema)
      .optional(),
    requiredOrganicWaste: z.array(OrganicWasteCategorySchema).optional(),
    requireWheelchairAccessible: z.boolean().optional(),
    requireStepFreeEntry: z.boolean().optional(),
    requireAccessiblePathways: z.boolean().optional(),
    requireAccessibleRestroom: z.boolean().optional(),
    requireAccessibleParking: z.boolean().optional(),
    requireTactilePaving: z.boolean().optional(),
    requireSeatingAvailable: z.boolean().optional(),
    requireAssistanceAvailable: z.boolean().optional(),
    mustBeOpenOnDays: z.array(DayOfWeekSchema).optional(),
    mustBeOpenAtTime: TimeStringSchema.optional(),
    maxSimulatedDistanceKm: z.number().positive().max(100).optional(),
  })
  .strict();

export const PriorityLevelSchema = z.enum(PRIORITY_LEVELS);

export const UserPriorityConfigSchema = z
  .object({
    waste: PriorityLevelSchema.optional(),
    locality: PriorityLevelSchema.optional(),
    schedule: PriorityLevelSchema.optional(),
    preferredDays: PriorityLevelSchema.optional(),
    preferredHours: PriorityLevelSchema.optional(),
    accessibility: PriorityLevelSchema.optional(),
    distance: PriorityLevelSchema.optional(),
    extras: PriorityLevelSchema.optional(),
  })
  .strict();

export const FlexibleServicePreferencesSchema = z
  .object({
    preferredLocality: LocalitySchema.optional(),
    allowNearbyLocalities: z.boolean().optional(),
    preferredDays: z.array(DayOfWeekSchema).optional(),
    preferredTimeWindow: TimeWindowSchema.optional(),
    preferredAmenities: z.array(ParkAmenitySchema).optional(),
    preferredFacilities: z.array(ParkFacilitySchema).optional(),
    preferStaffedService: z.boolean().optional(),
    preferShadedAreas: z.boolean().optional(),
    preferBulkDropOff: z.boolean().optional(),
  })
  .strict();

export const UserServiceRequirementsSchema = z
  .object({
    mandatory: MandatoryServiceConstraintsSchema,
    flexible: FlexibleServicePreferencesSchema,
    priorities: UserPriorityConfigSchema.optional(),
    userNotes: z.string().optional(),
  })
  .strict();

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [year, month, day] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const ServicePlanOptionsSchema = z
  .object({
    cadence: z.enum(["weekly", "monthly"]),
    maxVisitsPerWeek: z.number().int().min(1).max(14).optional(),
    preferredSessionDurationMinutes: z.number().int().min(15).max(240).optional(),
    includeParkVisits: z.boolean().optional(),
    startDate: z
      .string()
      .refine(isValidCalendarDate, {
        message: "startDate must be a valid calendar date in YYYY-MM-DD format",
      })
      .optional(),
  })
  .strict();
