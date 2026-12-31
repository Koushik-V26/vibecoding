import { z } from "zod";
import {
  ServicePlanOptionsSchema,
  UserServiceRequirementsSchema,
} from "@/lib/validation/toolSchemas";

export const AgentRequestPayloadSchema = z
  .object({
    requirements: UserServiceRequirementsSchema,
    planOptions: ServicePlanOptionsSchema.optional(),
    selectedAlternativeId: z
      .string()
      .regex(/^(REC|CMP|PRK)-\d{3}$/, "selectedAlternativeId must match REC-NNN, CMP-NNN, or PRK-NNN")
      .optional(),
  })
  .strict();
