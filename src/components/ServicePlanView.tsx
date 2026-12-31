"use client";

import { DAYS_OF_WEEK } from "@/types/services";
import type { ServicePlanResult } from "@/types/tools";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  CalendarIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
} from "@/components/Icons";

interface ServicePlanViewProps {
  plan: ServicePlanResult;
}

export function ServicePlanView({ plan }: ServicePlanViewProps) {
  const title =
    plan.cadence === "monthly" ? "Your monthly plan" : "Your weekly plan";
  const orderedVisits =
    plan.cadence === "weekly"
      ? [...plan.visits].sort((a, b) => {
          const dayDiff =
            DAYS_OF_WEEK.indexOf(a.dayOfWeek) -
            DAYS_OF_WEEK.indexOf(b.dayOfWeek);
          if (dayDiff !== 0) return dayDiff;
          return a.suggestedTime.startTime.localeCompare(
            b.suggestedTime.startTime
          );
        })
      : plan.visits;

  return (
    <section
      className="rounded-2xl border border-border-soft bg-surface p-5 sm:p-6"
      aria-label="Suggested service plan"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-light-green text-primary">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-lg font-semibold text-ink">{title}</h3>
            <p className="text-xs text-muted">
              Suggested visit times only — not confirmed bookings.
            </p>
          </div>
        </div>
      </div>

      {plan.visits.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          No visits could be scheduled under your current requirements.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-border-soft">
          {orderedVisits.map((visit) => (
            <div
              key={visit.visitId}
              className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded-lg border border-primary/20 bg-light-green px-2.5 py-1 text-xs font-semibold capitalize text-primary">
                    {visit.occurrenceLabel ?? visit.dayOfWeek}
                    {visit.suggestedDate ? ` · ${visit.suggestedDate}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-ink">
                    <ClockIcon className="h-3.5 w-3.5 text-secondary" />
                    {visit.suggestedTime.startTime}–{visit.suggestedTime.endTime}
                  </span>
                </div>

                <h4 className="text-base font-semibold text-ink">
                  {visit.serviceName}
                </h4>
                <p className="inline-flex items-center gap-1 text-xs text-muted">
                  <MapPinIcon className="h-3.5 w-3.5 text-secondary" />
                  <span>
                    {visit.locality} &middot;{" "}
                    {visit.accessibility.wheelchairAccessible === true ||
                    visit.accessibility.wheelchairAccessible === "yes"
                      ? "Wheelchair-friendly: Yes"
                      : visit.accessibility.wheelchairAccessible === "unknown"
                        ? "Wheelchair-friendly: Unknown (unverified)"
                        : "Wheelchair-friendly: No"}
                  </span>
                </p>

                {visit.itemsToDispose.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {visit.itemsToDispose.map((item) => (
                      <span
                        key={item}
                        className="rounded-full border border-border-soft bg-canvas px-2.5 py-0.5 text-xs font-medium text-ink"
                      >
                        {formatTokenLabel(item)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {plan.uncoveredMaterials.length > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-error/35 bg-error-bg px-4 py-3 text-xs text-error-ink">
          <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error" />
          <span>
            <strong>Not yet covered: </strong>
            {plan.uncoveredMaterials.map(formatTokenLabel).join(", ")}. No
            sample facility met all Critical requirements for these items.
          </span>
        </div>
      )}
    </section>
  );
}
