"use client";

import { useState } from "react";
import {
  PRIORITY_LEVELS,
  type PendingRelaxationConfirmation,
  type PreferencePriority,
  type UserPriorityConfig,
} from "@/types/priorities";
import { ChevronDownIcon, InfoIcon, SparklesIcon } from "@/components/Icons";

interface ConversationalUpdateBarProps {
  priorities: UserPriorityConfig;
  loading: boolean;
  updateFeedback: string | null;
  pendingConfirmation: PendingRelaxationConfirmation | null;
  onSendMessage: (message: string) => void;
  onConfirmRelaxation: () => void;
  onCancelRelaxation: () => void;
  onChangePriorities: (next: UserPriorityConfig) => void;
  onRecalculatePriorities: () => void;
}

const PRIORITY_FIELDS: Array<{
  key: keyof UserPriorityConfig;
  label: string;
}> = [
  { key: "waste", label: "Waste match" },
  { key: "locality", label: "Area" },
  { key: "preferredDays", label: "Preferred days" },
  { key: "preferredHours", label: "Preferred hours" },
  { key: "accessibility", label: "Accessibility" },
  { key: "distance", label: "Distance (simulated)" },
  { key: "extras", label: "Other preferences" },
];

const PRIORITY_DESC: Record<PreferencePriority, string> = {
  critical: "Must match",
  high: "Strong weight",
  medium: "Balanced",
  flexible: "Light weight",
};

function selectTone(level: PreferencePriority): string {
  if (level === "critical") return "border-error/50 bg-error-bg text-error-ink";
  if (level === "high") return "border-primary/50 bg-light-green text-primary";
  if (level === "medium") return "border-secondary/40 bg-surface text-ink";
  return "border-border-soft bg-canvas text-muted";
}

export function ConversationalUpdateBar({
  priorities,
  loading,
  updateFeedback,
  pendingConfirmation,
  onSendMessage,
  onConfirmRelaxation,
  onCancelRelaxation,
  onChangePriorities,
  onRecalculatePriorities,
}: ConversationalUpdateBarProps) {
  const [message, setMessage] = useState("");
  const [showPriorities, setShowPriorities] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim() || loading) return;
    onSendMessage(message);
    setMessage("");
  }

  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border border-border-soft bg-surface p-4 sm:p-5"
      aria-label="Update your preferences"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <label className="flex flex-1 flex-col gap-1 text-xs font-medium text-ink">
          <span>Update your request</span>
          <input
            type="text"
            value={message}
            disabled={loading}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="E.g. 'Try Madhurawada', 'Also recycle glass', or 'Monthly plan'"
            className="min-h-[42px] w-full rounded-xl border border-border-soft bg-canvas px-4 py-2 text-sm text-ink placeholder:text-muted/80 transition focus:bg-surface"
          />
        </label>
        <button
          type="submit"
          disabled={loading || !message.trim()}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-surface transition hover:bg-primary-hover disabled:opacity-50"
        >
          <SparklesIcon className="h-4 w-4" />
          <span>Update</span>
        </button>
      </form>

      {updateFeedback && (
        <p className="text-xs text-primary" role="status">
          {updateFeedback}
        </p>
      )}

      {pendingConfirmation && (
        <div
          role="alertdialog"
          aria-label="Confirm relaxing critical requirement"
          className="rounded-xl border border-warning/45 bg-warning-bg p-4 text-sm text-warning-ink"
        >
          <div className="flex items-start gap-2">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-ink">
                Confirm requirement change
              </p>
              <p className="mt-1 text-xs leading-relaxed">
                {pendingConfirmation.message}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Change: {pendingConfirmation.previousValue} →{" "}
                {pendingConfirmation.proposedValue}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onConfirmRelaxation}
              className="min-h-[38px] rounded-lg bg-warning px-4 py-1.5 text-xs font-semibold text-surface transition hover:opacity-90"
            >
              Confirm
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onCancelRelaxation}
              className="min-h-[38px] rounded-lg border border-warning/40 bg-surface px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-canvas"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="border-t border-border-soft pt-2">
        <button
          type="button"
          onClick={() => setShowPriorities((prev) => !prev)}
          aria-expanded={showPriorities}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-primary transition hover:text-primary-hover"
        >
          <span>Adjust priority levels</span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 transition-transform ${
              showPriorities ? "rotate-180" : ""
            }`}
          />
        </button>

        {showPriorities && (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-xs text-muted">
              <strong className="text-error-ink">Critical</strong> excludes
              non-matching locations.{" "}
              <strong className="text-primary">High</strong>,{" "}
              <strong className="text-ink">Medium</strong>, and{" "}
              <strong className="text-muted">Flexible</strong> weight eligible
              options.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {PRIORITY_FIELDS.map(({ key, label }) => {
                const val = priorities[key] ?? "medium";
                return (
                  <label
                    key={key}
                    className="flex flex-col gap-1 text-xs font-medium text-ink"
                  >
                    <span>{label}</span>
                    <select
                      value={val}
                      onChange={(e) =>
                        onChangePriorities({
                          ...priorities,
                          [key]: e.target.value as PreferencePriority,
                        })
                      }
                      className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize ${selectTone(val)}`}
                    >
                      {PRIORITY_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] font-normal text-muted">
                      {PRIORITY_DESC[val]}
                    </span>
                  </label>
                );
              })}
            </div>
            <div>
              <button
                type="button"
                disabled={loading}
                onClick={onRecalculatePriorities}
                className="min-h-[40px] rounded-xl border border-primary bg-light-green px-4 py-2 text-xs font-semibold text-primary transition hover:bg-primary hover:text-surface disabled:opacity-50"
              >
                Recalculate recommendations
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
