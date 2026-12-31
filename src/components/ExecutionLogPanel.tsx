"use client";

import { useState } from "react";
import type { AgentLogEntry, ExecutedToolSummary } from "@/types/agent";
import { ChevronDownIcon, InfoIcon } from "@/components/Icons";

interface ExecutionLogPanelProps {
  logs: AgentLogEntry[];
  toolCallsExecuted: ExecutedToolSummary[];
  modeLabel: string;
}

const STATUS_STYLES: Record<string, string> = {
  success: "border-primary/25 bg-light-green text-primary",
  filtered: "border-secondary/30 bg-canvas text-ink",
  fallback: "border-warning/35 bg-warning-bg text-warning-ink",
  warning: "border-warning/35 bg-warning-bg text-warning-ink",
  error: "border-error/35 bg-error-bg text-error-ink",
};

export function ExecutionLogPanel({
  logs,
  toolCallsExecuted,
  modeLabel,
}: ExecutionLogPanelProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      className="rounded-2xl border border-border-soft bg-surface"
      aria-label="How did the assistant find these results"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-canvas"
      >
        <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <InfoIcon className="h-4 w-4 text-primary" />
          <span>How did the assistant find these results?</span>
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 text-muted transition-transform ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded && (
        <div className="border-t border-border-soft px-5 py-4 text-xs">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-muted">
            <span className="rounded-full border border-border-soft bg-canvas px-2.5 py-0.5 font-medium text-ink">
              {modeLabel}
            </span>
            {toolCallsExecuted.map((call, idx) => (
              <span
                key={`${call.name}-${idx}`}
                className="rounded-full border border-primary/25 bg-light-green px-2.5 py-0.5 font-medium text-primary"
              >
                {call.name} (
                {call.source === "openrouter_tool_call"
                  ? "OpenRouter AI tool call"
                  : call.source === "groq_tool_call"
                    ? "Groq AI tool call"
                    : "local tool"}
                )
              </span>
            ))}
          </div>

          <ol className="space-y-2">
            {logs.map((entry, idx) => (
              <li
                key={`${entry.stepId}-${idx}`}
                className="rounded-xl border border-border-soft bg-canvas p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-muted">
                      {entry.stepId}
                    </span>
                    <span className="font-semibold text-ink">
                      {entry.toolName}
                    </span>
                    <span className="text-muted">/</span>
                    <span className="font-mono text-primary">
                      {entry.action}
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      STATUS_STYLES[entry.status] ?? STATUS_STYLES.success
                    }`}
                  >
                    {entry.status}
                  </span>
                </div>
                <p className="mt-1 text-ink">{entry.explanation}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-muted">
                  <span>In: {entry.inputSummary}</span>
                  <span>Out: {entry.resultSummary}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
