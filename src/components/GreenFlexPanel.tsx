"use client";

import { useState } from "react";
import type { GreenFlexAlternative, GreenFlexResult } from "@/types/tools";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  MapPinIcon,
  SparklesIcon,
} from "@/components/Icons";

interface GreenFlexPanelProps {
  greenFlex: GreenFlexResult;
  selectedAlternativeId?: string;
  loading: boolean;
  onSelectAlternative: (serviceId: string) => void;
}

function getFriendlyAltLabel(alt: GreenFlexAlternative): string {
  if (alt.fallbackLevel === 1) return "Same area, different time";
  if (alt.fallbackLevel === 2) return "Nearby option";
  if (alt.fallbackLevel === 3) return "Nearby, different time";
  return "Alternative option";
}

function AlternativeRow({
  alt,
  isSelected,
  loading,
  primary,
  onSelect,
}: {
  alt: GreenFlexAlternative;
  isSelected: boolean;
  loading: boolean;
  primary: boolean;
  onSelect: () => void;
}) {
  return (
    <article
      className={`rounded-2xl border p-4 transition ${
        isSelected
          ? "border-emerald-600 bg-emerald-50/70"
          : primary
            ? "border-emerald-200 bg-white shadow-xs"
            : "border-stone-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
            {getFriendlyAltLabel(alt)}
          </span>
          <h4 className="mt-1.5 text-base font-semibold text-stone-900">
            {alt.serviceName}
          </h4>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-600">
            <span className="inline-flex items-center gap-1">
              <MapPinIcon className="h-3.5 w-3.5 text-emerald-700" />
              {alt.locality}
            </span>
            <span>{formatTokenLabel(alt.category)}</span>
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onSelect}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50 ${
            isSelected
              ? "bg-emerald-800 text-white"
              : "bg-emerald-700 text-white hover:bg-emerald-800"
          }`}
        >
          {isSelected ? "Chosen for plan" : "Choose this option"}
        </button>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-stone-700">
        {alt.reasonForChange}
      </p>

      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {alt.requirementsPreserved.length > 0 && (
          <div className="rounded-xl bg-emerald-50/70 px-3 py-2.5">
            <div className="text-xs font-semibold text-emerald-900">
              Kept from your request
            </div>
            <ul className="mt-1 space-y-1 text-xs text-emerald-900/90">
              {alt.requirementsPreserved.slice(0, 3).map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {alt.preferencesChanged.length > 0 && (
          <div className="rounded-xl bg-amber-50/80 px-3 py-2.5">
            <div className="text-xs font-semibold text-amber-950">
              What changed
            </div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-amber-950/90">
              {alt.preferencesChanged.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-stone-500">
        <ClockIcon className="h-3.5 w-3.5" />
        <span>Open: {alt.availabilitySummary}</span>
      </p>
    </article>
  );
}

export function GreenFlexPanel({
  greenFlex,
  selectedAlternativeId,
  loading,
  onSelectAlternative,
}: GreenFlexPanelProps) {
  const [showMore, setShowMore] = useState(false);

  // Only show prominently when fallback was triggered or an alternative matters.
  if (!greenFlex.fallbackTriggered && !greenFlex.noValidAlternative) {
    return null;
  }

  const bestAlt = greenFlex.alternatives[0];
  const extraAlts = greenFlex.alternatives.slice(1);

  return (
    <section
      className="flex flex-col gap-4 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/60 p-5 sm:p-6"
      aria-label="Smart alternatives"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white">
          <SparklesIcon className="h-4 w-4" />
        </span>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
            Smart alternatives &middot; GreenFlex AI
          </div>
          <h3 className="mt-0.5 text-lg font-semibold text-stone-900">
            {greenFlex.noValidAlternative
              ? "We couldn't find an option matching all must-have requirements."
              : "We couldn't find an exact match, but here's another option."}
          </h3>
          <p className="mt-1 text-sm text-stone-600">
            {greenFlex.noValidAlternative
              ? "We never skip your must-have accessibility or waste requirements. Try adjusting a filter or allowing nearby areas."
              : "Your must-have requirements were kept safe — only flexible preferences like day, time, or area were adjusted."}
          </p>
        </div>
      </div>

      {bestAlt && (
        <AlternativeRow
          alt={bestAlt}
          isSelected={selectedAlternativeId === bestAlt.serviceId}
          loading={loading}
          primary
          onSelect={() => onSelectAlternative(bestAlt.serviceId)}
        />
      )}

      {extraAlts.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            aria-expanded={showMore}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-medium text-emerald-900 transition hover:bg-emerald-50"
          >
            <span>
              {showMore
                ? "Hide extra alternatives"
                : `See more alternatives (${extraAlts.length})`}
            </span>
            <ChevronDownIcon
              className={`h-4 w-4 transition-transform ${
                showMore ? "rotate-180" : ""
              }`}
            />
          </button>

          {showMore && (
            <div className="mt-3 flex flex-col gap-3">
              {extraAlts.map((alt) => (
                <AlternativeRow
                  key={alt.serviceId}
                  alt={alt}
                  isSelected={selectedAlternativeId === alt.serviceId}
                  loading={loading}
                  primary={false}
                  onSelect={() => onSelectAlternative(alt.serviceId)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
