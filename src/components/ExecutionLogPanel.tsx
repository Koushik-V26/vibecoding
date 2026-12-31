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
  success: "bg-emerald-50 text-emerald-800 border-emerald-200",
  filtered: "bg-sky-50 text-sky-800 border-sky-200",
  fallback: "bg-amber-50 text-amber-900 border-amber-200",
  warning: "bg-orange-50 text-orange-900 border-orange-200",
  error: "bg-rose-50 text-rose-900 border-rose-200",
};

export function ExecutionLogPanel({
  logs,
  toolCallsExecuted,
  modeLabel,
}: ExecutionLogPanelProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      className="rounded-2xl border border-stone-200 bg-white"
      aria-label="How did the assistant find these results"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-stone-50"
      >
        <span className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
          <InfoIcon className="h-4 w-4 text-emerald-700" />
          <span>How did the assistant find these results?</span>
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 text-stone-500 transition-transform ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded && (
        <div className="border-t border-stone-100 px-5 py-4 text-xs">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-stone-600">
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-800">
              {modeLabel}
            </span>
            {toolCallsExecuted.map((call, idx) => (
              <span
                key={`${call.name}-${idx}`}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-900"
              >
                {call.name} (
                {call.source === "groq_tool_call"
                  ? "AI tool call"
                  : "local tool"}
                )
              </span>
            ))}
          </div>

          <ol className="space-y-2">
            {logs.map((entry, idx) => (
              <li
                key={`${entry.stepId}-${idx}`}
                className="rounded-xl border border-stone-100 bg-stone-50/80 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-stone-500">
                      {entry.stepId}
                    </span>
                    <span className="font-semibold text-stone-800">
                      {entry.toolName}
                    </span>
                    <span className="text-stone-400">/</span>
                    <span className="font-mono text-emerald-900">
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
                <p className="mt-1 text-stone-700">{entry.explanation}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-stone-500">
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
