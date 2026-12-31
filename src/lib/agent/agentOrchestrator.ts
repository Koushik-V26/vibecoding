import { z } from "zod";
import type {
  GreenService,
  LocalityMap,
  UserServiceRequirements,
} from "@/types/services";
import type {
  AgentLogEntry,
  AgentRequestPayload,
  AgentResponsePayload,
  ExecutedToolSummary,
} from "@/types/agent";
import type {
  DirectoryMatchResult,
  ServicePlanOptions,
  ServicePlanResult,
} from "@/types/tools";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { buildServicePlan } from "@/lib/tools/servicePlanBuilder";
import { SYNTHETIC_DISCLAIMER } from "@/lib/tools/matchingEngine";
import { getGreenServices } from "@/lib/utils/dataset";
import { buildSimulatedDistanceMap } from "@/lib/utils/simulatedDistances";
import { AgentRequestPayloadSchema } from "@/lib/validation/agentSchemas";
import {
  ServicePlanOptionsSchema,
  UserServiceRequirementsSchema,
} from "@/lib/validation/toolSchemas";
import {
  AGENT_TOOL_DEFINITIONS,
  summarizeMatchResultForModel,
  summarizePlanResultForModel,
} from "@/lib/agent/agentToolDefinitions";
import {
  GroqClientError,
  callGroqChatCompletions,
  type GroqConfig,
  type GroqMessage,
} from "@/lib/agent/groqClient";
import {
  OpenRouterClientError,
  callOpenRouterChatCompletions,
  type OpenRouterConfig,
} from "@/lib/agent/openRouterClient";
import {
  getActiveLlmConfig,
  type ActiveLlmConfig,
} from "@/lib/agent/llmProvider";

const MAX_TOOL_ITERATIONS = 5;

const SYSTEM_PROMPT = `You are the Green Services Assistant (PS075) for Visakhapatnam, Andhra Pradesh.
Rules you MUST strictly follow:
1. Always invoke the "match_green_services" tool first to search the local synthetic dataset. Never guess or invent facilities, opening hours, accepted materials, scores, or accessibility details.
2. When a weekly or monthly plan is requested, invoke the "build_service_plan" tool after "match_green_services".
3. Never claim a visit is booked or reserved. Never invent distances, travel times, phone numbers, street addresses, or ratings.
4. Clearly preserve mandatory/critical constraints (especially wheelchair accessibility and waste acceptance).
5. In your final response, write a concise, helpful 2–4 sentence summary grounded strictly in the tool outputs, including a brief reminder that records are fictional synthetic sample data.`;

const MatchToolArgsSchema = z
  .object({
    requirements: UserServiceRequirementsSchema,
  })
  .strict();

const PlanToolArgsSchema = z
  .object({
    options: ServicePlanOptionsSchema,
  })
  .strict();

export interface AgentOrchestratorOptions {
  services?: GreenService[];
  localityMap?: LocalityMap;
  openRouterConfig?: OpenRouterConfig;
  groqConfig?: GroqConfig;
  llmConfig?: ActiveLlmConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function createAgentLogRecorder() {
  const entries: AgentLogEntry[] = [];
  let seq = 0;

  return {
    record(entry: Omit<AgentLogEntry, "stepId">) {
      seq += 1;
      entries.push({
        stepId: `AG-${String(seq).padStart(3, "0")}`,
        ...entry,
      });
    },
    getEntries() {
      return [...entries];
    },
  };
}

function prioritizeAlternativeInMatches(
  matches: DirectoryMatchResult,
  selectedAlternativeId: string | undefined
): { updatedMatches: DirectoryMatchResult; applied: boolean } {
  if (!selectedAlternativeId) {
    return { updatedMatches: matches, applied: false };
  }
  const index = matches.recommendations.findIndex(
    (r) => r.serviceId === selectedAlternativeId
  );
  if (index <= 0) {
    return {
      updatedMatches: matches,
      applied: index === 0,
    };
  }
  const chosen = matches.recommendations[index];
  const reordered = [
    chosen,
    ...matches.recommendations.slice(0, index),
    ...matches.recommendations.slice(index + 1),
  ];
  return {
    updatedMatches: {
      ...matches,
      recommendations: reordered,
    },
    applied: true,
  };
}

function buildDeterministicSummary(
  matches: DirectoryMatchResult,
  plan: ServicePlanResult | null,
  selectedAlternativeId?: string
): string {
  const total = matches.recommendations.length;
  if (total === 0) {
    return "No fictional sample facilities in the local dataset satisfy all mandatory constraints. Review your accessibility, day/time, or waste requirements to try again.";
  }

  const exact = matches.greenFlex.exactMatches.length;
  const parts: string[] = [
    `Found ${total} eligible fictional sample service(s) (${exact} exact Level 0 match${exact === 1 ? "" : "es"}).`,
  ];

  if (matches.wasteCoverage.requiredMaterials.length > 0) {
    parts.push(
      `Waste coverage: ${matches.wasteCoverage.coveredMaterials.length}/${matches.wasteCoverage.requiredMaterials.length} requested material(s)` +
        (matches.wasteCoverage.uncoveredMaterials.length > 0
          ? ` (uncovered: ${matches.wasteCoverage.uncoveredMaterials.join(", ")}).`
          : " covered collectively.")
    );
  }

  if (
    matches.greenFlex.fallbackTriggered &&
    matches.greenFlex.alternatives.length > 0
  ) {
    parts.push(
      `GreenFlex AI surfaced ${matches.greenFlex.alternatives.length} alternative(s) without relaxing mandatory constraints.`
    );
  }

  if (plan && plan.valid) {
    parts.push(
      selectedAlternativeId
        ? `Updated ${plan.cadence} plan prioritizing ${selectedAlternativeId}: ${plan.visits.length} suggested visit(s) within actual sample hours.`
        : `Generated ${plan.cadence} plan with ${plan.visits.length} suggested visit(s) within actual sample hours (no booking created).`
    );
  }

  parts.push("All records are synthetic demonstration entries.");
  return parts.join(" ");
}

function buildEmptyInvalidMatchResult(errors: string[]): DirectoryMatchResult {
  return {
    valid: false,
    inputErrors: errors,
    recommendations: [],
    excludedServices: [],
    priorityConfigUsed: null,
    wasteCoverage: {
      requiredMaterials: [],
      coveredMaterials: [],
      uncoveredMaterials: [],
      coverageRatio: 1,
      completeCoverage: true,
      entries: [],
      materialToServiceIds: {},
    },
    greenFlex: {
      fallbackTriggered: false,
      highestLevelUsed: null,
      exactMatches: [],
      alternatives: [],
      uncoveredMaterials: [],
      noValidAlternative: true,
      reason: "Invalid request payload.",
      executionLog: [],
    },
    unavailableRequirements: errors,
    syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
    executionLog: [],
  };
}

function runLocalDemoWorkflow(
  requirements: UserServiceRequirements,
  planOptions: ServicePlanOptions | undefined,
  selectedAlternativeId: string | undefined,
  datasetOpts: {
    services?: GreenService[];
    localityMap?: LocalityMap;
    distanceMap?: Record<string, number>;
  },
  log: ReturnType<typeof createAgentLogRecorder>,
  connectionWarning: string
): AgentResponsePayload {
  const toolCallsExecuted: ExecutedToolSummary[] = [];

  const matches = matchGreenServices(requirements, datasetOpts);
  toolCallsExecuted.push({
    name: "match_green_services",
    source: "local_demo",
    argumentsValid: matches.valid,
    summary: `${matches.recommendations.length} eligible service(s), ${matches.wasteCoverage.coveredMaterials.length}/${matches.wasteCoverage.requiredMaterials.length} material(s) covered.`,
  });

  const { updatedMatches, applied } = prioritizeAlternativeInMatches(
    matches,
    selectedAlternativeId
  );

  if (applied && selectedAlternativeId) {
    log.record({
      toolName: "greenflex_fallback",
      action: "select_alternative",
      inputSummary: `selectedAlternativeId=${selectedAlternativeId}`,
      resultSummary: "Alternative prioritized for service plan",
      status: "fallback",
      explanation: `User selected eligible GreenFlex alternative ${selectedAlternativeId}; it was prioritized without relaxing mandatory constraints.`,
    });
  }

  let plan: ServicePlanResult | null = null;
  if (planOptions) {
    plan = buildServicePlan(requirements, updatedMatches, planOptions);
    toolCallsExecuted.push({
      name: "build_service_plan",
      source: "local_demo",
      argumentsValid: plan.valid,
      summary: `${plan.visits.length} ${plan.cadence} visit(s) scheduled within actual dataset hours.`,
    });
  }

  const combinedLog: AgentLogEntry[] = [
    ...log.getEntries(),
    ...matches.executionLog,
    ...(plan ? plan.executionLog : []),
  ];

  return {
    ok: true,
    mode: "local_demo",
    modeLabel: "Local Demo Mode — AI not connected",
    provider: "local",
    connectionWarning,
    assistantSummary: buildDeterministicSummary(
      updatedMatches,
      plan,
      applied ? selectedAlternativeId : undefined
    ),
    matches: updatedMatches,
    plan,
    selectedAlternativeId: applied ? selectedAlternativeId : undefined,
    toolCallsExecuted,
    executionLog: combinedLog,
    syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
  };
}

function safeParseJson(
  raw: string
): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, error: "Tool arguments are not valid JSON." };
  }
}

function resolveRequestedProviderConfig(
  options: AgentOrchestratorOptions
): ActiveLlmConfig {
  if (options.llmConfig) return options.llmConfig;
  if (options.groqConfig) {
    return {
      provider: options.groqConfig.provider,
      apiKey: options.groqConfig.apiKey,
      model: options.groqConfig.model,
      configured: options.groqConfig.configured,
      modeLabel: options.groqConfig.configured
        ? "Groq AI Configured"
        : "Local Demo Mode — AI not connected",
    };
  }
  if (options.openRouterConfig) {
    return {
      provider: "openrouter",
      apiKey: options.openRouterConfig.apiKey,
      model: options.openRouterConfig.model,
      configured: options.openRouterConfig.configured,
      appUrl: options.openRouterConfig.appUrl,
      modeLabel: options.openRouterConfig.configured
        ? "OpenRouter AI Configured"
        : "Local Demo Mode — AI not connected",
    };
  }
  return getActiveLlmConfig();
}

/**
 * Orchestrates the Green Services Assistant workflow using Groq as the
 * primary default provider (with OpenRouter retained optionally via LLM_PROVIDER=openrouter)
 * and deterministic Local Demo Mode as an honest fallback.
 */
export async function runGreenServicesAgent(
  rawRequest: AgentRequestPayload,
  options: AgentOrchestratorOptions = {}
): Promise<AgentResponsePayload> {
  const log = createAgentLogRecorder();
  const parsedRequest = AgentRequestPayloadSchema.safeParse(rawRequest);

  if (!parsedRequest.success) {
    const errors = parsedRequest.error.issues.map(
      (issue) => `${issue.path.join(".") || "request"}: ${issue.message}`
    );
    log.record({
      toolName: "api_route",
      action: "validate_request",
      inputSummary: "AgentRequestPayload",
      resultSummary: `${errors.length} validation error(s)`,
      status: "error",
      explanation: `Request rejected before execution: ${errors.join("; ")}`,
    });

    return {
      ok: false,
      mode: "local_demo",
      modeLabel: "Local Demo Mode — AI not connected",
      provider: "local",
      assistantSummary:
        "Request validation failed. Please review your form inputs.",
      matches: buildEmptyInvalidMatchResult(errors),
      plan: null,
      toolCallsExecuted: [],
      executionLog: log.getEntries(),
      syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
      error: {
        code: "VALIDATION_ERROR",
        message: errors.join("; "),
      },
    };
  }

  const { requirements, planOptions, selectedAlternativeId } = parsedRequest.data;
  const prefLocality = requirements.flexible.preferredLocality;
  const shouldAttachSimulatedDistances =
    prefLocality !== undefined &&
    (requirements.mandatory.maxSimulatedDistanceKm !== undefined ||
      requirements.priorities?.distance !== undefined);
  const distanceMap = shouldAttachSimulatedDistances
    ? buildSimulatedDistanceMap(
        prefLocality,
        options.services ?? getGreenServices()
      )
    : undefined;

  const datasetOpts = {
    services: options.services,
    localityMap: options.localityMap,
    ...(distanceMap ? { distanceMap } : {}),
  };

  log.record({
    toolName: "api_route",
    action: "validate_request",
    inputSummary: `locality=${requirements.flexible.preferredLocality ?? "any"}, plan=${planOptions?.cadence ?? "none"}`,
    resultSummary: "Request payload validated",
    status: "success",
    explanation:
      "Validated requirements and planning options against existing Zod schemas.",
  });

  const activeConfig = resolveRequestedProviderConfig(options);

  if (
    (activeConfig.provider !== "openrouter" &&
      activeConfig.provider !== "groq") ||
    !activeConfig.configured ||
    !activeConfig.apiKey
  ) {
    const warning =
      activeConfig.provider === "openrouter"
        ? "OPENROUTER_API_KEY is not configured. Running deterministic local tools without an LLM."
        : activeConfig.provider === "groq"
          ? "GROQ_API_KEY is not configured. Running deterministic local tools without an LLM."
          : `Unsupported LLM_PROVIDER "${activeConfig.provider}". Running deterministic local tools instead.`;

    log.record({
      toolName: "ai_agent",
      action: "check_provider_config",
      inputSummary: `provider=${activeConfig.provider}`,
      resultSummary: "LLM not configured — Local Demo Mode active",
      status: "warning",
      explanation: warning,
    });
    return runLocalDemoWorkflow(
      requirements,
      planOptions,
      selectedAlternativeId,
      datasetOpts,
      log,
      warning
    );
  }

  const isOpenRouter = activeConfig.provider === "openrouter";
  const providerDisplay = isOpenRouter ? "OpenRouter" : "Groq";
  const toolSource: "openrouter_tool_call" | "groq_tool_call" = isOpenRouter
    ? "openrouter_tool_call"
    : "groq_tool_call";

  const userPrompt = [
    "Find suitable local green services using the structured requirements below.",
    `Requirements JSON: ${JSON.stringify(requirements)}`,
    planOptions
      ? `Also build a ${planOptions.cadence} service plan with options: ${JSON.stringify(planOptions)}.`
      : "No schedule plan was requested; only call match_green_services.",
    selectedAlternativeId
      ? `Prioritize GreenFlex alternative ID "${selectedAlternativeId}" when building the plan if it passed mandatory constraints.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const messages: GroqMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
  ];

  const toolCallsExecuted: ExecutedToolSummary[] = [];
  let realMatches: DirectoryMatchResult | null = null;
  let realPlan: ServicePlanResult | null = null;
  let appliedAltId: string | undefined = undefined;
  let finalAssistantText: string | null = null;

  log.record({
    toolName: "ai_agent",
    action: isOpenRouter ? "invoke_openrouter_agent" : "invoke_groq_agent",
    inputSummary: `provider=${activeConfig.provider}, model=${activeConfig.model}, maxIterations=${MAX_TOOL_ITERATIONS}`,
    resultSummary: `Starting ${providerDisplay} tool-calling session`,
    status: "success",
    explanation: `Sent validated requirements and executable tool definitions to ${providerDisplay} Chat Completions API.`,
  });

  try {
    for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
      const response = isOpenRouter
        ? await callOpenRouterChatCompletions({
            apiKey: activeConfig.apiKey,
            model: activeConfig.model,
            messages,
            tools: AGENT_TOOL_DEFINITIONS,
            toolChoice: "auto",
            appUrl: activeConfig.appUrl,
            timeoutMs: options.timeoutMs,
            fetchImpl: options.fetchImpl,
          })
        : await callGroqChatCompletions({
            apiKey: activeConfig.apiKey,
            model: activeConfig.model,
            messages,
            tools: AGENT_TOOL_DEFINITIONS,
            toolChoice: "auto",
            timeoutMs: options.timeoutMs,
            fetchImpl: options.fetchImpl,
          });

      const assistantMsg = response.choices[0].message;
      const toolCalls = assistantMsg.tool_calls ?? [];

      messages.push({
        role: "assistant",
        content: assistantMsg.content ?? null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });

      if (toolCalls.length === 0) {
        finalAssistantText = assistantMsg.content?.trim() || null;
        log.record({
          toolName: "ai_agent",
          action: "generate_response",
          inputSummary: `iteration=${iteration + 1}`,
          resultSummary: `Final summary received from ${providerDisplay}`,
          status: "success",
          explanation:
            "Model produced a natural-language summary strictly after tool outputs.",
        });
        break;
      }

      for (const tc of toolCalls) {
        const parsedJson = safeParseJson(tc.function.arguments);
        if (!parsedJson.ok) {
          toolCallsExecuted.push({
            name:
              tc.function.name === "build_service_plan"
                ? "build_service_plan"
                : "match_green_services",
            source: toolSource,
            argumentsValid: false,
            summary: parsedJson.error,
          });
          log.record({
            toolName: "ai_agent",
            action: "validate_tool_arguments",
            inputSummary: tc.function.name,
            resultSummary: "Invalid JSON tool arguments rejected",
            status: "warning",
            explanation: parsedJson.error,
          });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify({ error: parsedJson.error }),
          });
          continue;
        }

        if (tc.function.name === "match_green_services") {
          const validArgs = MatchToolArgsSchema.safeParse(parsedJson.value);
          if (!validArgs.success) {
            const errMsg = validArgs.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ");
            toolCallsExecuted.push({
              name: "match_green_services",
              source: toolSource,
              argumentsValid: false,
              summary: `Rejected invalid arguments: ${errMsg}`,
            });
            log.record({
              toolName: "ai_agent",
              action: "validate_tool_arguments",
              inputSummary: "match_green_services",
              resultSummary: "Schema validation failed",
              status: "warning",
              explanation: `Refused to run matcher with invalid arguments: ${errMsg}`,
            });
            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({
                error: "Invalid tool arguments for match_green_services",
                details: errMsg,
              }),
            });
            continue;
          }

          // Always enforce user's original mandatory constraints so the LLM cannot drop them.
          const safeRequirements: UserServiceRequirements = {
            ...validArgs.data.requirements,
            mandatory: requirements.mandatory,
            ...(requirements.priorities
              ? { priorities: requirements.priorities }
              : {}),
          };

          const executed = matchGreenServices(safeRequirements, datasetOpts);
          const { updatedMatches, applied } = prioritizeAlternativeInMatches(
            executed,
            selectedAlternativeId
          );
          realMatches = updatedMatches;
          appliedAltId = applied ? selectedAlternativeId : undefined;

          toolCallsExecuted.push({
            name: "match_green_services",
            source: toolSource,
            argumentsValid: true,
            summary: `${realMatches.recommendations.length} eligible service(s); ${realMatches.wasteCoverage.coveredMaterials.length}/${realMatches.wasteCoverage.requiredMaterials.length} material(s) covered.`,
          });

          log.record({
            toolName: "ai_agent",
            action: "execute_tool_call",
            inputSummary: "match_green_services",
            resultSummary: `Executed matcher (${realMatches.recommendations.length} matches)`,
            status: "success",
            explanation: `${providerDisplay} invoked match_green_services; server executed real deterministic matcher preserving all mandatory constraints.`,
          });

          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: summarizeMatchResultForModel(realMatches),
          });
        } else if (tc.function.name === "build_service_plan") {
          const validArgs = PlanToolArgsSchema.safeParse(parsedJson.value);
          if (!validArgs.success) {
            const errMsg = validArgs.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ");
            toolCallsExecuted.push({
              name: "build_service_plan",
              source: toolSource,
              argumentsValid: false,
              summary: `Rejected invalid arguments: ${errMsg}`,
            });
            log.record({
              toolName: "ai_agent",
              action: "validate_tool_arguments",
              inputSummary: "build_service_plan",
              resultSummary: "Schema validation failed",
              status: "warning",
              explanation: `Refused to run planner with invalid arguments: ${errMsg}`,
            });
            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({
                error: "Invalid tool arguments for build_service_plan",
                details: errMsg,
              }),
            });
            continue;
          }

          if (!realMatches) {
            messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({
                error: "Call match_green_services before build_service_plan.",
              }),
            });
            continue;
          }

          const effectivePlanOpts: ServicePlanOptions = {
            ...validArgs.data.options,
            ...(planOptions ? { cadence: planOptions.cadence } : {}),
          };
          realPlan = buildServicePlan(
            requirements,
            realMatches,
            effectivePlanOpts
          );

          toolCallsExecuted.push({
            name: "build_service_plan",
            source: toolSource,
            argumentsValid: true,
            summary: `${realPlan.visits.length} ${realPlan.cadence} visit(s) scheduled.`,
          });

          log.record({
            toolName: "ai_agent",
            action: "execute_tool_call",
            inputSummary: "build_service_plan",
            resultSummary: `Executed planner (${realPlan.visits.length} visits)`,
            status: "success",
            explanation: `${providerDisplay} invoked build_service_plan; server executed real deterministic planner inside dataset operating hours.`,
          });

          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: summarizePlanResultForModel(realPlan),
          });
        } else {
          log.record({
            toolName: "ai_agent",
            action: "reject_unknown_tool",
            inputSummary: tc.function.name,
            resultSummary: "Unknown tool ignored",
            status: "warning",
            explanation: `Model requested unsupported tool "${tc.function.name}".`,
          });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify({
              error: `Unsupported tool "${tc.function.name}".`,
            }),
          });
        }
      }
    }

    // If model never completed a valid matcher tool call, fall back honestly.
    if (!realMatches) {
      const warning = `${providerDisplay} responded without completing a valid match_green_services tool call. Executed local deterministic tools instead.`;
      log.record({
        toolName: "ai_agent",
        action: "incomplete_tool_workflow",
        inputSummary: `provider=${activeConfig.provider}, model=${activeConfig.model}`,
        resultSummary: "Fallback to Local Demo Mode",
        status: "warning",
        explanation: warning,
      });
      return runLocalDemoWorkflow(
        requirements,
        planOptions,
        selectedAlternativeId,
        datasetOpts,
        log,
        warning
      );
    }

    let warning: string | undefined;
    if (planOptions && !realPlan) {
      realPlan = buildServicePlan(requirements, realMatches, planOptions);
      toolCallsExecuted.push({
        name: "build_service_plan",
        source: "local_demo",
        argumentsValid: realPlan.valid,
        summary: `${realPlan.visits.length} ${realPlan.cadence} visit(s) generated locally after matcher tool call.`,
      });
      warning =
        "AI executed match_green_services via tool call; service plan was completed deterministically because the model did not invoke build_service_plan.";
    }

    const combinedLog: AgentLogEntry[] = [
      ...log.getEntries(),
      ...realMatches.executionLog,
      ...(realPlan ? realPlan.executionLog : []),
    ];

    return {
      ok: true,
      mode: "ai_connected",
      modeLabel: isOpenRouter
        ? "OpenRouter AI Connected"
        : "Groq AI Connected",
      provider: isOpenRouter ? "openrouter" : "groq",
      model: activeConfig.model,
      connectionWarning: warning,
      assistantSummary:
        finalAssistantText ??
        buildDeterministicSummary(realMatches, realPlan, appliedAltId),
      matches: realMatches,
      plan: realPlan,
      selectedAlternativeId: appliedAltId,
      toolCallsExecuted,
      executionLog: combinedLog,
      syntheticDisclaimer: SYNTHETIC_DISCLAIMER,
    };
  } catch (err) {
    const code =
      err instanceof OpenRouterClientError || err instanceof GroqClientError
        ? err.code
        : "PROVIDER_ERROR";
    const msg =
      err instanceof OpenRouterClientError || err instanceof GroqClientError
        ? err.message
        : `${providerDisplay} AI request failed unexpectedly.`;

    const warning = `${providerDisplay} unavailable (${code}): ${msg} Running in Local Demo Mode.`;
    log.record({
      toolName: "ai_agent",
      action: "provider_error",
      inputSummary: `provider=${activeConfig.provider}, code=${code}`,
      resultSummary: "Falling back to Local Demo Mode",
      status: "warning",
      explanation: warning,
    });

    return runLocalDemoWorkflow(
      requirements,
      planOptions,
      selectedAlternativeId,
      datasetOpts,
      log,
      warning
    );
  }
}
