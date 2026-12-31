import type {
  ExecutionLogEntry,
  ExecutionLogStatus,
  ToolName,
} from "@/types/tools";

const TOOL_PREFIX: Record<ToolName, string> = {
  directory_matcher: "DM",
  greenflex_fallback: "GF",
  service_plan_builder: "SP",
};

export interface ExecutionLogBuilder {
  record(entry: {
    action: string;
    inputSummary: string;
    resultSummary: string;
    status: ExecutionLogStatus;
    explanation: string;
  }): ExecutionLogEntry;
  getEntries(): ExecutionLogEntry[];
}

/**
 * Creates a deterministic, sequential execution-log recorder for a tool run.
 */
export function createExecutionLogBuilder(
  toolName: ToolName
): ExecutionLogBuilder {
  const entries: ExecutionLogEntry[] = [];
  const prefix = TOOL_PREFIX[toolName];

  return {
    record(entry) {
      const stepNumber = String(entries.length + 1).padStart(3, "0");
      const fullEntry: ExecutionLogEntry = {
        stepId: `${prefix}-${stepNumber}`,
        toolName,
        ...entry,
      };
      entries.push(fullEntry);
      return fullEntry;
    },
    getEntries() {
      return [...entries];
    },
  };
}
