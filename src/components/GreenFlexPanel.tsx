"use client";

import { useState } from "react";
import type { GreenFlexAlternative, GreenFlexResult } from "@/types/tools";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  InfoIcon,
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
      className={`rounded-xl border p-4 transition ${
        isSelected
          ? "border-primary bg-surface ring-1 ring-primary/30"
          : primary
            ? "border-primary/30 bg-surface"
            : "border-border-soft bg-surface"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-light-green px-2.5 py-0.5 text-xs font-medium text-primary">
            <SparklesIcon className="h-3 w-3" />
            <span>{getFriendlyAltLabel(alt)}</span>
          </span>
          <h4 className="mt-1.5 text-base font-semibold text-ink">
            {alt.serviceName}
          </h4>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1">
              <MapPinIcon className="h-3.5 w-3.5 text-secondary" />
              {alt.locality}
            </span>
            <span>{formatTokenLabel(alt.category)}</span>
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onSelect}
          className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
            isSelected
              ? "border border-primary bg-light-green text-primary"
              : "bg-primary text-surface hover:bg-primary-hover"
          }`}
        >
          {isSelected ? "Chosen for plan" : "Choose this option"}
        </button>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink">
        {alt.reasonForChange}
      </p>

      <div className="mt-3 grid gap-2.5 text-sm sm:grid-cols-2">
        {alt.requirementsPreserved.length > 0 && (
          <div className="rounded-xl border border-primary/15 bg-light-green px-3 py-2.5">
            <div className="text-xs font-semibold text-primary">
              Kept from your request
            </div>
            <ul className="mt-1 space-y-1 text-xs text-ink">
              {alt.requirementsPreserved.slice(0, 3).map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {alt.preferencesChanged.length > 0 && (
          <div className="rounded-xl border border-warning/30 bg-warning-bg px-3 py-2.5">
            <div className="flex items-center gap-1 text-xs font-semibold text-warning-ink">
              <InfoIcon className="h-3.5 w-3.5 text-warning" />
              <span>What changed</span>
            </div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-ink">
              {alt.preferencesChanged.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted">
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

  if (!greenFlex.fallbackTriggered && !greenFlex.noValidAlternative) {
    return null;
  }

  const bestAlt = greenFlex.alternatives[0];
  const extraAlts = greenFlex.alternatives.slice(1);

  return (
    <section
      className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-light-green p-5 sm:p-6"
      aria-label="Smart alternatives"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-surface">
          <SparklesIcon className="h-4 w-4" />
        </span>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-primary">
            Smart alternatives &middot; GreenFlex AI
          </div>
          <h3 className="mt-0.5 text-lg font-semibold text-ink">
            {greenFlex.noValidAlternative
              ? "We couldn't find an option matching all Critical requirements."
              : "We couldn't find an exact match, but here's another option."}
          </h3>
          <p className="mt-1 text-sm text-muted">
            {greenFlex.noValidAlternative
              ? "Critical accessibility, waste, or limit requirements are never skipped. Adjust a filter or allow nearby areas."
              : "Your Critical requirements were preserved — only flexible preferences were adjusted."}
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
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-primary/30 bg-surface px-4 py-2 text-sm font-medium text-primary transition hover:border-primary"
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
