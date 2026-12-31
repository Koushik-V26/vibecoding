"use client";

import { useState } from "react";
import type { AgentRequestPayload, AgentResponsePayload } from "@/types/agent";
import {
  DEFAULT_PRIORITY_CONFIG,
  type PendingRelaxationConfirmation,
  type UserPriorityConfig,
} from "@/types/priorities";
import type { UserServiceRequirements } from "@/types/services";
import { applyConversationalUpdate } from "@/lib/agent/conversationUpdater";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  RequirementsPanel,
  type RequirementsFormState,
} from "@/components/RequirementsPanel";
import { RecommendationsDashboard } from "@/components/RecommendationsDashboard";
import { ConversationalUpdateBar } from "@/components/ConversationalUpdateBar";
import { GreenFlexPanel } from "@/components/GreenFlexPanel";
import { ServicePlanView } from "@/components/ServicePlanView";
import { ExecutionLogPanel } from "@/components/ExecutionLogPanel";
import { ArrowLeftIcon, LeafIcon } from "@/components/Icons";

interface InitialHealthInfo {
  totalRecords: number;
  aiConfigured: boolean;
  modeLabel: string;
  provider: string;
  model: string;
}

interface GreenServicesAppProps {
  initialHealth: InitialHealthInfo;
}

const DEFAULT_FORM: RequirementsFormState = {
  preferredLocality: "",
  category: "",
  requiredRecyclableMaterials: [],
  requiredOrganicWaste: [],
  preferredDays: [],
  timePreset: "any",
  startTime: "09:00",
  endTime: "12:00",
  requireWheelchairAccessible: false,
  requireStepFreeEntry: false,
  requireAccessibleRestroom: false,
  requireAccessibleParking: false,
  requireTactilePaving: false,
  allowNearbyLocalities: true,
  cadence: "weekly",
  priorities: { ...DEFAULT_PRIORITY_CONFIG },
  maxSimulatedDistanceKm: "",
  preferStaffedService: false,
  preferBulkDropOff: false,
  preferShadedAreas: false,
  userNotes: "",
};

const SAMPLE_SCENARIO_FORM: RequirementsFormState = {
  preferredLocality: "MVP Colony",
  category: "",
  requiredRecyclableMaterials: ["paper", "glass", "e_waste"],
  requiredOrganicWaste: ["kitchen_scraps"],
  preferredDays: ["sunday"],
  timePreset: "custom",
  startTime: "09:00",
  endTime: "12:00",
  requireWheelchairAccessible: true,
  requireStepFreeEntry: false,
  requireAccessibleRestroom: false,
  requireAccessibleParking: false,
  requireTactilePaving: false,
  allowNearbyLocalities: true,
  cadence: "weekly",
  priorities: { ...DEFAULT_PRIORITY_CONFIG },
  maxSimulatedDistanceKm: "",
  preferStaffedService: false,
  preferBulkDropOff: false,
  preferShadedAreas: false,
  userNotes:
    "Wheelchair-friendly Sunday morning drop-off for paper, glass, electronic waste, and kitchen scraps near MVP Colony.",
};

function formToRequirements(
  form: RequirementsFormState
): UserServiceRequirements {
  const useTimeWindow = form.timePreset !== "any";
  const parsedMaxDist = Number(form.maxSimulatedDistanceKm);
  const validMaxDist =
    form.maxSimulatedDistanceKm.trim() !== "" &&
    Number.isFinite(parsedMaxDist) &&
    parsedMaxDist > 0
      ? parsedMaxDist
      : undefined;

  return {
    mandatory: {
      ...(form.category ? { category: form.category } : {}),
      ...(form.requiredRecyclableMaterials.length > 0
        ? { requiredRecyclableMaterials: form.requiredRecyclableMaterials }
        : {}),
      ...(form.requiredOrganicWaste.length > 0
        ? { requiredOrganicWaste: form.requiredOrganicWaste }
        : {}),
      ...(form.requireWheelchairAccessible
        ? { requireWheelchairAccessible: true }
        : {}),
      ...(form.requireStepFreeEntry ? { requireStepFreeEntry: true } : {}),
      ...(form.requireAccessibleRestroom
        ? { requireAccessibleRestroom: true }
        : {}),
      ...(form.requireAccessibleParking
        ? { requireAccessibleParking: true }
        : {}),
      ...(form.requireTactilePaving ? { requireTactilePaving: true } : {}),
      ...(validMaxDist !== undefined
        ? { maxSimulatedDistanceKm: validMaxDist }
        : {}),
    },
    flexible: {
      ...(form.preferredLocality
        ? { preferredLocality: form.preferredLocality }
        : {}),
      allowNearbyLocalities: form.allowNearbyLocalities,
      ...(form.preferredDays.length > 0
        ? { preferredDays: form.preferredDays }
        : {}),
      ...(useTimeWindow
        ? {
            preferredTimeWindow: {
              startTime: form.startTime,
              endTime: form.endTime,
            },
          }
        : {}),
      ...(form.preferStaffedService ? { preferStaffedService: true } : {}),
      ...(form.preferBulkDropOff ? { preferBulkDropOff: true } : {}),
      ...(form.preferShadedAreas ? { preferShadedAreas: true } : {}),
    },
    priorities: { ...form.priorities },
    ...(form.userNotes.trim() ? { userNotes: form.userNotes.trim() } : {}),
  };
}

function requirementsToForm(
  req: UserServiceRequirements,
  cadence: "weekly" | "monthly",
  prev: RequirementsFormState
): RequirementsFormState {
  const window = req.flexible.preferredTimeWindow;
  return {
    ...prev,
    preferredLocality: req.flexible.preferredLocality ?? "",
    category: req.mandatory.category ?? "",
    requiredRecyclableMaterials: req.mandatory.requiredRecyclableMaterials ?? [],
    requiredOrganicWaste: req.mandatory.requiredOrganicWaste ?? [],
    preferredDays: req.flexible.preferredDays ?? [],
    timePreset: window ? "custom" : "any",
    startTime: window?.startTime ?? prev.startTime,
    endTime: window?.endTime ?? prev.endTime,
    requireWheelchairAccessible: Boolean(req.mandatory.requireWheelchairAccessible),
    requireStepFreeEntry: Boolean(req.mandatory.requireStepFreeEntry),
    requireAccessibleRestroom: Boolean(req.mandatory.requireAccessibleRestroom),
    requireAccessibleParking: Boolean(req.mandatory.requireAccessibleParking),
    requireTactilePaving: Boolean(req.mandatory.requireTactilePaving),
    allowNearbyLocalities: req.flexible.allowNearbyLocalities ?? true,
    cadence,
    preferStaffedService: Boolean(req.flexible.preferStaffedService),
    preferBulkDropOff: Boolean(req.flexible.preferBulkDropOff),
    preferShadedAreas: Boolean(req.flexible.preferShadedAreas),
    maxSimulatedDistanceKm:
      req.mandatory.maxSimulatedDistanceKm !== undefined
        ? String(req.mandatory.maxSimulatedDistanceKm)
        : "",
    priorities: {
      ...DEFAULT_PRIORITY_CONFIG,
      ...(req.priorities ?? {}),
    },
  };
}

function buildPayload(
  form: RequirementsFormState,
  selectedAlternativeId?: string
): AgentRequestPayload {
  return {
    requirements: formToRequirements(form),
    planOptions: {
      cadence: form.cadence,
      includeParkVisits: form.category === "park",
    },
    ...(selectedAlternativeId ? { selectedAlternativeId } : {}),
  };
}

function summarizeRequest(form: RequirementsFormState): string {
  const parts: string[] = [];
  parts.push(
    form.preferredLocality
      ? form.preferredLocality
      : "Any area in Visakhapatnam"
  );

  const items = [
    ...form.requiredRecyclableMaterials,
    ...form.requiredOrganicWaste,
  ];
  if (form.category === "park") {
    parts.push("accessible parks");
  } else if (items.length > 0) {
    const shown = items.slice(0, 3).map(formatTokenLabel).join(", ");
    parts.push(`${shown}${items.length > 3 ? ` +${items.length - 3} more` : ""}`);
  } else if (form.category) {
    parts.push(formatTokenLabel(form.category).toLowerCase());
  }

  if (form.preferredDays.length > 0) {
    parts.push(
      form.preferredDays
        .map((d) => d.charAt(0).toUpperCase() + d.slice(1, 3))
        .join(", ")
    );
  }

  if (form.requireWheelchairAccessible) {
    parts.push("wheelchair-friendly");
  }

  return parts.join(" · ");
}

export function GreenServicesApp({ initialHealth }: GreenServicesAppProps) {
  const [form, setForm] = useState<RequirementsFormState>(DEFAULT_FORM);
  const [view, setView] = useState<"form" | "results">("form");
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [response, setResponse] = useState<AgentResponsePayload | null>(null);
  const [updateFeedback, setUpdateFeedback] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingRelaxationConfirmation | null>(null);

  async function executeDiscovery(
    targetForm: RequirementsFormState,
    selectedAlternativeId?: string
  ) {
    setValidationError(null);
    setApiError(null);

    if (
      targetForm.timePreset === "custom" &&
      targetForm.startTime >= targetForm.endTime
    ) {
      setValidationError(
        "Your end time needs to be later than your start time."
      );
      return;
    }

    setLoading(true);
    try {
      const payload = buildPayload(targetForm, selectedAlternativeId);
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as AgentResponsePayload & {
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !data.ok) {
        setApiError(
          data?.error?.message ??
            "Something went wrong while finding services. Please try again."
        );
        return;
      }

      setResponse(data);
      setView("results");
    } catch {
      setApiError(
        "We couldn't reach the service right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleLoadSample() {
    setForm(SAMPLE_SCENARIO_FORM);
    void executeDiscovery(SAMPLE_SCENARIO_FORM);
  }

  function handleReset() {
    setForm({
      ...DEFAULT_FORM,
      priorities: { ...DEFAULT_PRIORITY_CONFIG },
    });
    setResponse(null);
    setValidationError(null);
    setApiError(null);
    setUpdateFeedback(null);
    setPendingMessage(null);
    setPendingConfirmation(null);
    setView("form");
  }

  function handleConversationalMessage(message: string) {
    const result = applyConversationalUpdate(
      formToRequirements(form),
      form.cadence,
      message
    );
    if (result.requiresConfirmation && result.pendingConfirmation) {
      setPendingMessage(message);
      setPendingConfirmation(result.pendingConfirmation);
      setUpdateFeedback(result.summary);
      return;
    }
    setPendingMessage(null);
    setPendingConfirmation(null);
    setUpdateFeedback(result.summary);
    if (result.applied) {
      const nextForm = requirementsToForm(
        result.updatedRequirements,
        result.updatedCadence,
        form
      );
      setForm(nextForm);
      void executeDiscovery(nextForm);
    }
  }

  function handleConfirmRelaxation() {
    if (!pendingMessage) return;
    const result = applyConversationalUpdate(
      formToRequirements(form),
      form.cadence,
      pendingMessage,
      { confirmRelaxation: true }
    );
    setPendingMessage(null);
    setPendingConfirmation(null);
    setUpdateFeedback(result.summary);
    if (result.applied) {
      const nextForm = requirementsToForm(
        result.updatedRequirements,
        result.updatedCadence,
        form
      );
      setForm(nextForm);
      void executeDiscovery(nextForm);
    }
  }

  function handleChangePriorities(nextPriorities: UserPriorityConfig) {
    setForm({ ...form, priorities: nextPriorities });
  }

  const isAiConnected = response
    ? response.mode === "ai_connected"
    : initialHealth.aiConfigured;
  const statusShortLabel = isAiConnected
    ? "AI Agent Connected"
    : "Local Demo Mode — AI not connected";

  return (
    <div className="min-h-screen bg-[#f5f9f6] text-stone-900">
      {/* Compact Header & Hero */}
      <header className="border-b border-emerald-900/8 bg-white">
        <div className="mx-auto max-w-4xl px-5 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-xs">
                <LeafIcon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-emerald-950 sm:text-2xl">
                  Green Services Assistant
                </h1>
                <p className="text-sm text-emerald-800/80">
                  Make every green choice count.
                </p>
              </div>
            </div>

            {/* Unobtrusive AI availability indicator */}
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
                isAiConnected
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-stone-100 text-stone-600"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isAiConnected ? "bg-emerald-600" : "bg-amber-500"
                }`}
                aria-hidden="true"
              />
              <span>{statusShortLabel}</span>
            </div>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
            Tell us your area, what you want to recycle or compost, and any
            accessibility needs. We&apos;ll match you with the best local
            options and put together a simple plan.
          </p>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-5 py-8 sm:px-6">
        {apiError && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            {apiError}
          </div>
        )}

        {view === "form" && (
          <RequirementsPanel
            form={form}
            loading={loading}
            validationError={validationError}
            onChange={setForm}
            onSubmit={() => void executeDiscovery(form)}
            onLoadSample={handleLoadSample}
            onReset={handleReset}
          />
        )}

        {view === "results" && loading && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-emerald-100 bg-white p-12 text-center shadow-xs">
            <span
              className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-emerald-950">
              Updating your green service options...
            </p>
          </div>
        )}

        {view === "results" && !loading && response && (
          <div className="flex flex-col gap-6">
            {/* Results Header Summary */}
            <section className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-stone-900">
                  Here are your green service options.
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  {summarizeRequest(form)}
                </p>
                {response.mode === "ai_connected" && response.assistantSummary && (
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-emerald-950/90">
                    {response.assistantSummary
                      .replace(/\*\*/g, "")
                      .replace(/\*([^*\n]+)\*/g, "$1")}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setView("form")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 transition hover:border-emerald-400 hover:bg-emerald-50/60"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                <span>Change answers</span>
              </button>
            </section>

            {/* Unobtrusive connection warning if Groq failed/unconfigured */}
            {response.connectionWarning && (
              <p className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950">
                {response.connectionWarning}
              </p>
            )}

            {/* Conversational requirement updater & live priority controls */}
            <ConversationalUpdateBar
              priorities={form.priorities}
              loading={loading}
              updateFeedback={updateFeedback}
              pendingConfirmation={pendingConfirmation}
              onSendMessage={handleConversationalMessage}
              onConfirmRelaxation={handleConfirmRelaxation}
              onCancelRelaxation={() => {
                const label =
                  pendingConfirmation?.constraint === "distance"
                    ? "Kept your maximum travel distance as critical."
                    : "Kept your accessibility requirement as critical.";
                setPendingMessage(null);
                setPendingConfirmation(null);
                setUpdateFeedback(label);
              }}
              onChangePriorities={handleChangePriorities}
              onRecalculatePriorities={() => {
                setUpdateFeedback("Recalculated recommendations using your updated priority levels.");
                void executeDiscovery(form);
              }}
            />

            {/* 5 & 6. Best recommendation + expandable alternatives + conflicts */}
            <RecommendationsDashboard
              matches={response.matches}
              onRequestRelaxConstraint={(constraint) => {
                if (constraint === "accessibility") {
                  handleConversationalMessage("Relax accessibility requirement");
                } else if (
                  form.priorities.distance === "critical" &&
                  form.maxSimulatedDistanceKm.trim() !== ""
                ) {
                  setPendingMessage("Relax distance limit");
                  setPendingConfirmation({
                    id: "relax-distance",
                    constraint: "distance",
                    message:
                      "Your maximum travel distance is a critical requirement. Relaxing it may show services beyond your selected limit. Continue?",
                    previousValue: `Critical (max ${form.maxSimulatedDistanceKm} km simulated)`,
                    proposedValue: "Flexible (no hard distance limit)",
                  });
                  setUpdateFeedback(
                    "Confirmation required before relaxing your critical maximum travel distance."
                  );
                } else {
                  const nextForm: RequirementsFormState = {
                    ...form,
                    maxSimulatedDistanceKm: "",
                    priorities: {
                      ...form.priorities,
                      distance: "flexible",
                    },
                  };
                  setForm(nextForm);
                  setUpdateFeedback(
                    "Relaxed distance limit to Flexible and recalculated."
                  );
                  void executeDiscovery(nextForm);
                }
              }}
            />

            {/* 7. Smart alternatives when needed */}
            <GreenFlexPanel
              greenFlex={response.matches.greenFlex}
              selectedAlternativeId={response.selectedAlternativeId}
              loading={loading}
              onSelectAlternative={(serviceId) =>
                void executeDiscovery(form, serviceId)
              }
            />

            {/* 8. Personalized service schedule */}
            {response.plan && <ServicePlanView plan={response.plan} />}

            {/* 9. Collapsible execution log */}
            <ExecutionLogPanel
              logs={response.executionLog}
              toolCallsExecuted={response.toolCallsExecuted}
              modeLabel={response.modeLabel}
            />
          </div>
        )}
      </main>

      {/* 10. Small synthetic dataset disclaimer in footer */}
      <footer className="mt-10 border-t border-emerald-900/8 bg-white py-6">
        <div className="mx-auto max-w-4xl px-5 text-center text-xs leading-relaxed text-stone-500 sm:px-6">
          Demo disclaimer: All {initialHealth.totalRecords} Visakhapatnam
          locations shown in this app are fictional sample records created for
          demonstration purposes. They do not represent verified real-world
          facilities, distances, ratings, or confirmed bookings.
        </div>
      </footer>
    </div>
  );
}
