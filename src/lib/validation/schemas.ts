import { z } from "zod";
import {
  DAYS_OF_WEEK,
  LOCALITIES,
  ORGANIC_WASTE_CATEGORIES,
  PARK_AMENITIES,
  PARK_FACILITIES,
  RECYCLABLE_MATERIALS,
} from "@/types/services";

export const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function timeStringToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export const LocalitySchema = z.enum(LOCALITIES);
export const DayOfWeekSchema = z.enum(DAYS_OF_WEEK);
export const RecyclableMaterialSchema = z.enum(RECYCLABLE_MATERIALS);
export const OrganicWasteCategorySchema = z.enum(ORGANIC_WASTE_CATEGORIES);
export const ParkAmenitySchema = z.enum(PARK_AMENITIES);
export const ParkFacilitySchema = z.enum(PARK_FACILITIES);

export const TimeStringSchema = z
  .string()
  .regex(TIME_24H_REGEX, "Time must be in valid 24-hour HH:MM format (00:00–23:59)");

const HoursWindowSchema = z
  .object({
    days: z
      .array(DayOfWeekSchema)
      .min(1, "At least one operating day is required")
      .refine((days) => new Set(days).size === days.length, {
        message: "Operating days must not contain duplicates",
      }),
    openTime: TimeStringSchema,
    closeTime: TimeStringSchema,
    label: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (data) =>
      timeStringToMinutes(data.openTime) < timeStringToMinutes(data.closeTime),
    {
      message: "openTime must be strictly earlier than closeTime",
      path: ["closeTime"],
    }
  );

export const OpeningHoursSchema = z
  .object({
    days: z
      .array(DayOfWeekSchema)
      .refine((days) => new Set(days).size === days.length, {
        message: "Operating days must not contain duplicates",
      }),
    openTime: z.union([TimeStringSchema, z.literal("")]),
    closeTime: z.union([TimeStringSchema, z.literal("")]),
    isUnknown: z.boolean().optional(),
    overrides: z.array(HoursWindowSchema).optional(),
    notes: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.isUnknown === true) {
      return;
    }
    if (data.days.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one operating day is required unless schedule is unknown",
        path: ["days"],
      });
    }
    if (!TIME_24H_REGEX.test(data.openTime)) {
      ctx.addIssue({
        code: "custom",
        message: "openTime must be in valid 24-hour HH:MM format",
        path: ["openTime"],
      });
    }
    if (!TIME_24H_REGEX.test(data.closeTime)) {
      ctx.addIssue({
        code: "custom",
        message: "closeTime must be in valid 24-hour HH:MM format",
        path: ["closeTime"],
      });
    }
    if (
      TIME_24H_REGEX.test(data.openTime) &&
      TIME_24H_REGEX.test(data.closeTime) &&
      timeStringToMinutes(data.openTime) >= timeStringToMinutes(data.closeTime)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "openTime must be strictly earlier than closeTime",
        path: ["closeTime"],
      });
    }
    if (!data.overrides) return;
    const baseDaySet = new Set(data.days);
    const seenOverrideDays = new Set<string>();
    data.overrides.forEach((override, idx) => {
      for (const day of override.days) {
        if (!baseDaySet.has(day)) {
          ctx.addIssue({
            code: "custom",
            message: `Override day "${day}" is not listed in operatingHours.days`,
            path: ["overrides", idx, "days"],
          });
        }
        if (seenOverrideDays.has(day)) {
          ctx.addIssue({
            code: "custom",
            message: `Duplicate override specified for day "${day}"`,
            path: ["overrides", idx, "days"],
          });
        }
        seenOverrideDays.add(day);
      }
    });
  });

export const AccessibilityFlagSchema = z.union([
  z.boolean(),
  z.enum(["yes", "no", "unknown"]),
]);

export const AccessibilityDetailsSchema = z
  .object({
    wheelchairAccessible: AccessibilityFlagSchema,
    stepFreeEntry: AccessibilityFlagSchema,
    accessiblePathways: AccessibilityFlagSchema.optional(),
    accessibleParking: AccessibilityFlagSchema,
    accessibleRestroom: AccessibilityFlagSchema,
    tactilePaving: AccessibilityFlagSchema,
    seatingAvailable: AccessibilityFlagSchema,
    assistanceAvailable: AccessibilityFlagSchema,
    notes: z.string().min(1).optional(),
  })
  .strict();

const BaseGreenServiceShape = {
  id: z
    .string()
    .regex(/^(REC|CMP|PRK)-\d{3}$/, "Service ID must match REC-NNN, CMP-NNN, or PRK-NNN"),
  name: z.string().min(3, "Service name must be at least 3 characters"),
  locality: LocalitySchema,
  nearbyAreas: z
    .array(LocalitySchema)
    .min(1, "At least one nearby area must be listed")
    .refine((areas) => new Set(areas).size === areas.length, {
      message: "nearbyAreas must not contain duplicate localities",
    }),
  description: z.string().min(10, "Description must be descriptive"),
  operatingHours: OpeningHoursSchema,
  accessibility: AccessibilityDetailsSchema,
  isSynthetic: z.literal(true),
  syntheticLabel: z
    .string()
    .min(5)
    .refine((val) => /synthetic|fictional/i.test(val), {
      message: "syntheticLabel must clearly indicate the record is synthetic or fictional",
    }),
};

export const RecyclingPointSchema = z
  .object({
    ...BaseGreenServiceShape,
    category: z.literal("recycling_point"),
    acceptedMaterials: z
      .array(RecyclableMaterialSchema)
      .min(1, "Recycling point must accept at least one material")
      .refine((items) => new Set(items).size === items.length, {
        message: "acceptedMaterials must not contain duplicates",
      }),
    dropOffType: z.enum(["staffed_counter", "self_service_bin", "hybrid"]),
    requiresSorting: z.boolean(),
    bulkDropOffAvailable: z.boolean(),
    acceptedConditionNotes: z.string().min(1).optional(),
  })
  .strict()
  .refine((data) => !data.nearbyAreas.includes(data.locality), {
    message: "nearbyAreas must not include the service's own locality",
    path: ["nearbyAreas"],
  });

export const CompostingHubSchema = z
  .object({
    ...BaseGreenServiceShape,
    category: z.literal("composting_hub"),
    acceptedOrganicWaste: z
      .array(OrganicWasteCategorySchema)
      .min(1, "Composting hub must accept at least one organic waste category")
      .refine((items) => new Set(items).size === items.length, {
        message: "acceptedOrganicWaste must not contain duplicates",
      }),
    compostingMethod: z.enum([
      "aerobic_pit",
      "vermicomposting",
      "tumbler",
      "community_windrow",
    ]),
    dropOffType: z.enum(["staffed_drop_off", "self_service_bin", "scheduled_intake"]),
    requiresPreSegregation: z.boolean(),
    rejectedItemsNotes: z.string().min(1).optional(),
  })
  .strict()
  .refine((data) => !data.nearbyAreas.includes(data.locality), {
    message: "nearbyAreas must not include the service's own locality",
    path: ["nearbyAreas"],
  });

export const GreenParkSchema = z
  .object({
    ...BaseGreenServiceShape,
    category: z.literal("park"),
    amenities: z
      .array(ParkAmenitySchema)
      .min(1, "Park must list at least one amenity")
      .refine((items) => new Set(items).size === items.length, {
        message: "amenities must not contain duplicates",
      }),
    facilities: z
      .array(ParkFacilitySchema)
      .min(1, "Park must list at least one facility")
      .refine((items) => new Set(items).size === items.length, {
        message: "facilities must not contain duplicates",
      }),
    shadedAreas: z.boolean(),
    trailSurface: z.enum(["paved", "gravel", "mixed", "natural_soil"]),
    familyFriendly: z.boolean(),
    entryFeeType: z.enum(["free", "nominal_fee"]),
  })
  .strict()
  .refine((data) => !data.nearbyAreas.includes(data.locality), {
    message: "nearbyAreas must not include the service's own locality",
    path: ["nearbyAreas"],
  });

export const GreenServiceSchema = z.discriminatedUnion("category", [
  RecyclingPointSchema,
  CompostingHubSchema,
  GreenParkSchema,
]);

export const GreenServicesDatasetSchema = z.array(GreenServiceSchema);

export const LocalityRelationshipSchema = z
  .object({
    nearby: z
      .array(LocalitySchema)
      .min(1, "Each locality must list at least one nearby locality")
      .refine((areas) => new Set(areas).size === areas.length, {
        message: "nearby list must not contain duplicates",
      }),
    notes: z.string().min(5),
  })
  .strict();

export const LocalityMapSchema = z
  .object({
    metadata: z
      .object({
        city: z.literal("Visakhapatnam"),
        state: z.literal("Andhra Pradesh"),
        isSynthetic: z.literal(true),
        disclaimer: z.string().min(10),
      })
      .strict(),
    localities: z
      .object({
        "MVP Colony": LocalityRelationshipSchema,
        Seethammadhara: LocalityRelationshipSchema,
        Madhurawada: LocalityRelationshipSchema,
        Gajuwaka: LocalityRelationshipSchema,
        "Dwaraka Nagar": LocalityRelationshipSchema,
        Pendurthi: LocalityRelationshipSchema,
      })
      .strict(),
  })
  .strict();
