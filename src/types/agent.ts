import type { UserServiceRequirements } from "@/types/services";
import type {
  DirectoryMatchResult,
  ExecutionLogStatus,
  ServicePlanOptions,
  ServicePlanResult,
  ToolName,
} from "@/types/tools";

export type AgentMode = "ai_connected" | "local_demo";

export type AgentLogToolName = ToolName | "ai_agent" | "api_route";

export interface AgentLogEntry {
  stepId: string;
  toolName: AgentLogToolName;
  action: string;
  inputSummary: string;
  resultSummary: string;
  status: ExecutionLogStatus;
  explanation: string;
}

export interface AgentRequestPayload {
  requirements: UserServiceRequirements;
  planOptions?: ServicePlanOptions;
  selectedAlternativeId?: string;
}

export interface ExecutedToolSummary {
  name: "match_green_services" | "build_service_plan";
  source: "openrouter_tool_call" | "groq_tool_call" | "local_demo";
  argumentsValid: boolean;
  summary: string;
}

export interface AgentResponsePayload {
  ok: boolean;
  mode: AgentMode;
  modeLabel:
    | "OpenRouter AI Connected"
    | "AI Agent Connected"
    | "Local Demo Mode — AI not connected";
  provider: "openrouter" | "groq" | "local";
  model?: string;
  connectionWarning?: string;
  assistantSummary: string;
  matches: DirectoryMatchResult;
  plan: ServicePlanResult | null;
  selectedAlternativeId?: string;
  toolCallsExecuted: ExecutedToolSummary[];
  executionLog: AgentLogEntry[];
  syntheticDisclaimer: string;
  error?: {
    code: string;
    message: string;
  };
}
