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
import {
  ArrowLeftIcon,
  CheckIcon,
  InfoIcon,
  LeafIcon,
} from "@/components/Icons";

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
  requireAccessiblePathways: false,
  requireAccessibleRestroom: false,
  requireAccessibleParking: false,
  requireTactilePaving: false,
  requireSeatingAvailable: false,
  requireAssistanceAvailable: false,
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
  requireAccessiblePathways: false,
  requireAccessibleRestroom: false,
  requireAccessibleParking: false,
  requireTactilePaving: false,
  requireSeatingAvailable: false,
  requireAssistanceAvailable: false,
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
      ...(form.requireAccessiblePathways
        ? { requireAccessiblePathways: true }
        : {}),
      ...(form.requireAccessibleRestroom
        ? { requireAccessibleRestroom: true }
        : {}),
      ...(form.requireAccessibleParking
        ? { requireAccessibleParking: true }
        : {}),
      ...(form.requireTactilePaving ? { requireTactilePaving: true } : {}),
      ...(form.requireSeatingAvailable
        ? { requireSeatingAvailable: true }
        : {}),
      ...(form.requireAssistanceAvailable
        ? { requireAssistanceAvailable: true }
        : {}),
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
    requireAccessiblePathways: Boolean(req.mandatory.requireAccessiblePathways),
    requireAccessibleRestroom: Boolean(req.mandatory.requireAccessibleRestroom),
    requireAccessibleParking: Boolean(req.mandatory.requireAccessibleParking),
    requireTactilePaving: Boolean(req.mandatory.requireTactilePaving),
    requireSeatingAvailable: Boolean(req.mandatory.requireSeatingAvailable),
    requireAssistanceAvailable: Boolean(req.mandatory.requireAssistanceAvailable),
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
    // Guard against silent relaxation of critical accessibility or distance.
    const relaxingAccessibility =
      form.priorities.accessibility === "critical" &&
      nextPriorities.accessibility !== "critical" &&
      (form.requireWheelchairAccessible ||
        form.requireStepFreeEntry ||
        form.requireAccessiblePathways ||
        form.requireAccessibleRestroom ||
        form.requireAccessibleParking ||
        form.requireTactilePaving ||
        form.requireSeatingAvailable ||
        form.requireAssistanceAvailable);

    if (relaxingAccessibility) {
      setPendingMessage("Relax accessibility requirement");
      setPendingConfirmation({
        id: "relax-accessibility",
        constraint: "accessibility",
        message:
          "Relaxing a critical accessibility requirement may show locations that do not meet your accessibility needs or have unverified access. Do you want to continue?",
        previousValue: "Critical (must-have)",
        proposedValue: nextPriorities.accessibility,
      });
      setUpdateFeedback(
        "Confirmation required before relaxing your critical accessibility requirement."
      );
      return;
    }

    const relaxingDistance =
      form.priorities.distance === "critical" &&
      nextPriorities.distance !== "critical" &&
      form.maxSimulatedDistanceKm.trim() !== "";

    if (relaxingDistance) {
      setPendingMessage("Relax distance limit");
      setPendingConfirmation({
        id: "relax-distance",
        constraint: "distance",
        message:
          "Your maximum travel distance is a critical requirement. Relaxing it may show services beyond your selected limit. Continue?",
        previousValue: `Critical (max ${form.maxSimulatedDistanceKm} km simulated)`,
        proposedValue: nextPriorities.distance,
      });
      setUpdateFeedback(
        "Confirmation required before relaxing your critical maximum travel distance."
      );
      return;
    }

    const nextForm = { ...form, priorities: nextPriorities };
    setForm(nextForm);
    setUpdateFeedback(
      "Updated priorities and recalculated recommendations and match scores."
    );
    void executeDiscovery(nextForm);
  }

  const isAiConnected = Boolean(response && response.mode === "ai_connected");
  const isAiConfigured = !response && initialHealth.aiConfigured;
  const statusShortLabel = response
    ? response.modeLabel
    : initialHealth.modeLabel;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Compact Header & Hero */}
      <header className="border-b border-border-soft bg-surface">
        <div className="mx-auto max-w-4xl px-5 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-surface">
                <LeafIcon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                  Green Services Assistant
                </h1>
                <p className="text-sm text-secondary">
                  Make every green choice count.
                </p>
              </div>
            </div>

            {/* Status badge using both icon and text (never color alone) */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                isAiConnected
                  ? "border-primary/25 bg-light-green text-primary"
                  : isAiConfigured
                    ? "border-secondary/35 bg-surface text-ink"
                    : "border-warning/35 bg-warning-bg text-warning-ink"
              }`}
              role="status"
            >
              {isAiConnected ? (
                <CheckIcon className="h-3.5 w-3.5" />
              ) : (
                <InfoIcon className="h-3.5 w-3.5" />
              )}
              <span>{statusShortLabel}</span>
            </div>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
            Choose your area, the items you want to recycle or compost, and any
            accessibility requirements. We&apos;ll find the best local options
            and prepare a simple plan.
          </p>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-5 py-8 sm:px-6">
        {apiError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-xl border border-error/35 bg-error-bg px-4 py-3 text-sm text-error-ink"
          >
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <span>{apiError}</span>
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
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border-soft bg-surface p-12 text-center"
          >
            <span
              className="h-6 w-6 animate-spin rounded-full border-2 border-light-green border-t-primary"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-ink">
              Updating your green service options...
            </p>
          </div>
        )}

        {view === "results" && !loading && response && (
          <div className="flex flex-col gap-6">
            {/* Results Header Summary */}
            <section className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-2xl font-semibold tracking-tight text-ink">
                  Here are your green service options.
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {summarizeRequest(form)}
                </p>
                {response.mode === "ai_connected" &&
                  response.assistantSummary && (
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink">
                      {response.assistantSummary
                        .replace(/\*\*/g, "")
                        .replace(/\*([^*\n]+)\*/g, "$1")}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setView("form")}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border-soft bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-primary/40 hover:bg-light-green"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                <span>Change answers</span>
              </button>
            </section>

            {/* Honest connection warning when running in Local Demo fallback */}
            {response.connectionWarning && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning-bg px-4 py-3 text-xs leading-relaxed text-warning-ink"
              >
                <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>{response.connectionWarning}</span>
              </div>
            )}

            {/* Conversational requirement updater & priority controls */}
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
                setUpdateFeedback(
                  "Recalculated recommendations using your updated priority levels."
                );
                void executeDiscovery(form);
              }}
            />

            {/* Best recommendation + expandable alternatives + conflicts */}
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

            {/* Smart alternatives when fallback triggered */}
            <GreenFlexPanel
              greenFlex={response.matches.greenFlex}
              selectedAlternativeId={response.selectedAlternativeId}
              loading={loading}
              onSelectAlternative={(serviceId) =>
                void executeDiscovery(form, serviceId)
              }
            />

            {/* Personalized service schedule */}
            {response.plan && <ServicePlanView plan={response.plan} />}

            {/* Collapsible execution log */}
            <ExecutionLogPanel
              logs={response.executionLog}
              toolCallsExecuted={response.toolCallsExecuted}
              modeLabel={response.modeLabel}
            />
          </div>
        )}
      </main>

      {/* Subtle footer disclosure */}
      <footer className="mt-10 border-t border-border-soft bg-surface py-6">
        <div className="mx-auto max-w-4xl px-5 text-center text-xs leading-relaxed text-muted sm:px-6">
          Demo disclaimer: All {initialHealth.totalRecords} Visakhapatnam
          locations shown in this app are fictional sample records created for
          demonstration purposes. They do not represent verified real-world
          facilities, distances, ratings, or confirmed bookings.
        </div>
      </footer>
    </div>
  );
}
