"use client";

import { useState } from "react";
import {
  PRIORITY_LEVELS,
  type PendingRelaxationConfirmation,
  type PreferencePriority,
  type UserPriorityConfig,
} from "@/types/priorities";
import { ChevronDownIcon, SparklesIcon } from "@/components/Icons";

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
      className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs"
      aria-label="Update your preferences"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <input
            type="text"
            value={message}
            disabled={loading}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Update in plain English — e.g. 'Try Madhurawada', 'Also recycle glass', 'Monthly plan'"
            aria-label="Update requirements conversationally"
            className="w-full rounded-xl border border-stone-300 bg-stone-50/70 px-4 py-2.5 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !message.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
        >
          <SparklesIcon className="h-4 w-4" />
          <span>Update</span>
        </button>
      </form>

      {updateFeedback && (
        <p className="text-xs text-emerald-900">{updateFeedback}</p>
      )}

      {pendingConfirmation && (
        <div
          role="alertdialog"
          aria-label="Confirm relaxing critical requirement"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">Confirm requirement change</p>
          <p className="mt-1 text-xs leading-relaxed">
            {pendingConfirmation.message}
          </p>
          <p className="mt-1 text-[11px] text-amber-900/80">
            Change: {pendingConfirmation.previousValue} →{" "}
            {pendingConfirmation.proposedValue}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={onConfirmRelaxation}
              className="rounded-lg bg-amber-800 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-900"
            >
              Confirm
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onCancelRelaxation}
              className="rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="border-t border-stone-100 pt-2">
        <button
          type="button"
          onClick={() => setShowPriorities((prev) => !prev)}
          aria-expanded={showPriorities}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 transition hover:text-emerald-950"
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
            <p className="text-xs text-stone-500">
              <strong>Critical</strong> excludes any service that doesn&apos;t
              meet the rule. <strong>High</strong>, <strong>Medium</strong>, and{" "}
              <strong>Flexible</strong> adjust how eligible options are ranked.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {PRIORITY_FIELDS.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-xs font-medium text-stone-700"
                >
                  <span>{label}</span>
                  <select
                    value={priorities[key] ?? "medium"}
                    onChange={(e) =>
                      onChangePriorities({
                        ...priorities,
                        [key]: e.target.value as PreferencePriority,
                      })
                    }
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs capitalize text-stone-900"
                  >
                    {PRIORITY_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div>
              <button
                type="button"
                disabled={loading}
                onClick={onRecalculatePriorities}
                className="rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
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
