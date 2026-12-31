"use client";

import { DAYS_OF_WEEK } from "@/types/services";
import type { ServicePlanResult } from "@/types/tools";
import { formatTokenLabel } from "@/lib/utils/labels";
import { CalendarIcon, ClockIcon, MapPinIcon } from "@/components/Icons";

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
      className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="Suggested service plan"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-lg font-semibold text-stone-900">{title}</h3>
            <p className="text-xs text-stone-500">
              Suggested visit times only — not confirmed bookings.
            </p>
          </div>
        </div>
      </div>

      {plan.visits.length === 0 ? (
        <p className="mt-4 text-sm text-stone-600">
          No visits could be scheduled under your current requirements.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-stone-100">
          {orderedVisits.map((visit) => (
            <div
              key={visit.visitId}
              className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-900">
                    {visit.occurrenceLabel ?? visit.dayOfWeek}
                    {visit.suggestedDate ? ` · ${visit.suggestedDate}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-stone-800">
                    <ClockIcon className="h-3.5 w-3.5 text-emerald-700" />
                    {visit.suggestedTime.startTime}–{visit.suggestedTime.endTime}
                  </span>
                </div>

                <h4 className="mt-1 text-base font-semibold text-stone-900">
                  {visit.serviceName}
                </h4>
                <p className="inline-flex items-center gap-1 text-xs text-stone-500">
                  <MapPinIcon className="h-3.5 w-3.5 text-emerald-700" />
                  {visit.locality} &middot;{" "}
                  {visit.accessibility.wheelchairAccessible
                    ? "Wheelchair-friendly"
                    : "Check access details"}
                </p>

                {visit.itemsToDispose.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {visit.itemsToDispose.map((item) => (
                      <span
                        key={item}
                        className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700"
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
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <strong>Not yet covered: </strong>
          {plan.uncoveredMaterials.map(formatTokenLabel).join(", ")}. No sample
          facility met all your must-have requirements for these items.
        </div>
      )}
    </section>
  );
}
