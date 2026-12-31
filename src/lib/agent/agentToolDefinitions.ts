import {
  DAYS_OF_WEEK,
  LOCALITIES,
  ORGANIC_WASTE_CATEGORIES,
  PARK_AMENITIES,
  PARK_FACILITIES,
  RECYCLABLE_MATERIALS,
  SERVICE_CATEGORIES,
} from "@/types/services";
import type { DirectoryMatchResult, ServicePlanResult } from "@/types/tools";

export interface GroqToolDefinition {
  type: "function";
  function: {
    name: "match_green_services" | "build_service_plan";
    description: string;
    parameters: Record<string, unknown>;
  };
}

/**
 * OpenAI-compatible function/tool schemas exposed to Groq.
 * Every execution is validated locally with Zod before running real tools.
 */
export const AGENT_TOOL_DEFINITIONS: GroqToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "match_green_services",
      description:
        "Searches the local synthetic Visakhapatnam green-services dataset (70 records), enforces all mandatory constraints, scores eligible services dynamically, computes collective waste coverage, and invokes GreenFlex AI fallback levels 0–3 when exact matches are unavailable.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["requirements"],
        properties: {
          requirements: {
            type: "object",
            additionalProperties: false,
            required: ["mandatory", "flexible"],
            properties: {
              mandatory: {
                type: "object",
                additionalProperties: false,
                properties: {
                  category: { type: "string", enum: [...SERVICE_CATEGORIES] },
                  requiredRecyclableMaterials: {
                    type: "array",
                    items: { type: "string", enum: [...RECYCLABLE_MATERIALS] },
                  },
                  requiredOrganicWaste: {
                    type: "array",
                    items: { type: "string", enum: [...ORGANIC_WASTE_CATEGORIES] },
                  },
                  requireWheelchairAccessible: { type: "boolean" },
                  requireStepFreeEntry: { type: "boolean" },
                  requireAccessiblePathways: { type: "boolean" },
                  requireAccessibleRestroom: { type: "boolean" },
                  requireAccessibleParking: { type: "boolean" },
                  requireTactilePaving: { type: "boolean" },
                  requireSeatingAvailable: { type: "boolean" },
                  requireAssistanceAvailable: { type: "boolean" },
                  mustBeOpenOnDays: {
                    type: "array",
                    items: { type: "string", enum: [...DAYS_OF_WEEK] },
                  },
                  mustBeOpenAtTime: {
                    type: "string",
                    description: "24-hour HH:MM time string",
                  },
                  maxSimulatedDistanceKm: {
                    type: "number",
                    description: "Optional max travel distance in km when simulated distance data is available",
                  },
                },
              },
              priorities: {
                type: "object",
                additionalProperties: false,
                properties: {
                  waste: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  locality: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  schedule: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  preferredDays: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  preferredHours: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  accessibility: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  distance: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                  extras: { type: "string", enum: ["critical", "high", "medium", "flexible"] },
                },
              },
              flexible: {
                type: "object",
                additionalProperties: false,
                properties: {
                  preferredLocality: { type: "string", enum: [...LOCALITIES] },
                  allowNearbyLocalities: { type: "boolean" },
                  preferredDays: {
                    type: "array",
                    items: { type: "string", enum: [...DAYS_OF_WEEK] },
                  },
                  preferredTimeWindow: {
                    type: "object",
                    additionalProperties: false,
                    required: ["startTime", "endTime"],
                    properties: {
                      startTime: { type: "string" },
                      endTime: { type: "string" },
                    },
                  },
                  preferredAmenities: {
                    type: "array",
                    items: { type: "string", enum: [...PARK_AMENITIES] },
                  },
                  preferredFacilities: {
                    type: "array",
                    items: { type: "string", enum: [...PARK_FACILITIES] },
                  },
                  preferStaffedService: { type: "boolean" },
                  preferShadedAreas: { type: "boolean" },
                  preferBulkDropOff: { type: "boolean" },
                },
              },
              userNotes: { type: "string" },
            },
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "build_service_plan",
      description:
        "Builds a deterministic weekly or recurring monthly visit plan from the matched services returned by match_green_services. Groups compatible waste items to avoid duplicate visits and schedules strictly within actual dataset operating hours. Must be called after match_green_services.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["options"],
        properties: {
          options: {
            type: "object",
            additionalProperties: false,
            required: ["cadence"],
            properties: {
              cadence: { type: "string", enum: ["weekly", "monthly"] },
              maxVisitsPerWeek: { type: "integer", minimum: 1, maximum: 14 },
              preferredSessionDurationMinutes: {
                type: "integer",
                minimum: 15,
                maximum: 240,
              },
              includeParkVisits: { type: "boolean" },
              startDate: {
                type: "string",
                description: "Optional ISO YYYY-MM-DD start date",
              },
            },
          },
        },
      },
    },
  },
];

/**
 * Produces a concise, strictly factual summary of matcher output to pass back
 * to Groq as a tool message without leaking extra prose or exceeding context limits.
 */
export function summarizeMatchResultForModel(result: DirectoryMatchResult): string {
  return JSON.stringify({
    valid: result.valid,
    totalMatches: result.recommendations.length,
    topMatches: result.recommendations.slice(0, 8).map((r) => ({
      id: r.serviceId,
      name: r.serviceName,
      category: r.category,
      locality: r.locality,
      relation: r.localityRelation,
      fallbackLevel: r.fallbackLevel,
      score: r.score,
      acceptedMaterials: r.acceptedMaterials,
      hours: r.availabilitySummary,
      wheelchairAccessible: r.accessibility.wheelchairAccessible,
      unmatchedPreferences: r.unmatchedPreferences,
    })),
    wasteCoverage: {
      required: result.wasteCoverage.requiredMaterials,
      covered: result.wasteCoverage.coveredMaterials,
      uncovered: result.wasteCoverage.uncoveredMaterials,
      completeCoverage: result.wasteCoverage.completeCoverage,
      materialToServiceIds: result.wasteCoverage.materialToServiceIds,
    },
    greenFlex: {
      fallbackTriggered: result.greenFlex.fallbackTriggered,
      highestLevelUsed: result.greenFlex.highestLevelUsed,
      exactMatchCount: result.greenFlex.exactMatches.length,
      noValidAlternative: result.greenFlex.noValidAlternative,
      reason: result.greenFlex.reason,
      topAlternatives: result.greenFlex.alternatives.slice(0, 5).map((a) => ({
        id: a.serviceId,
        name: a.serviceName,
        locality: a.locality,
        fallbackLevel: a.fallbackLevel,
        requirementsPreserved: a.requirementsPreserved,
        preferencesChanged: a.preferencesChanged,
        reasonForChange: a.reasonForChange,
        hours: a.availabilitySummary,
      })),
    },
    unavailableRequirements: result.unavailableRequirements,
    syntheticReminder: "All facilities are fictional synthetic sample records.",
  });
}

/**
 * Produces a concise, strictly factual summary of planner output for Groq.
 */
export function summarizePlanResultForModel(plan: ServicePlanResult): string {
  return JSON.stringify({
    valid: plan.valid,
    cadence: plan.cadence,
    summary: plan.summary,
    visits: plan.visits.map((v) => ({
      visitId: v.visitId,
      serviceId: v.serviceId,
      serviceName: v.serviceName,
      locality: v.locality,
      fallbackLevel: v.fallbackLevel,
      dayOfWeek: v.dayOfWeek,
      occurrenceLabel: v.occurrenceLabel,
      suggestedTime: v.suggestedTime,
      itemsToDispose: v.itemsToDispose,
    })),
    coveredMaterials: plan.coveredMaterials,
    uncoveredMaterials: plan.uncoveredMaterials,
    notes: plan.notes,
    bookingDisclaimer: plan.bookingDisclaimer,
  });
}
