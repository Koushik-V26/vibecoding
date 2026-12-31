"use client";

import { useState } from "react";
import type {
  DirectoryMatchResult,
  MatchedServiceRecommendation,
} from "@/types/tools";
import type {
  ExcludedServiceRecord,
  TriStateAccessibility,
} from "@/types/priorities";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
} from "@/components/Icons";

interface RecommendationsDashboardProps {
  matches: DirectoryMatchResult;
  onRequestRelaxConstraint?: (constraint: "accessibility" | "distance") => void;
}

function getFriendlyBadge(
  rec: MatchedServiceRecommendation,
  isBest: boolean
): string {
  if (isBest && rec.fallbackLevel === 0) return "Best match";
  if (rec.localityRelation === "nearby" && rec.fallbackLevel === 2) {
    return "Nearby option";
  }
  if (rec.localityRelation === "nearby") return "Nearby schedule option";
  if (rec.fallbackLevel === 1) return "Schedule alternative";
  return isBest ? "Best match" : "Eligible option";
}

function getPlainExplanation(rec: MatchedServiceRecommendation): string {
  const parts: string[] = [];
  if (rec.localityRelation === "exact") {
    parts.push(`Located in your chosen area (${rec.locality}).`);
  } else if (rec.localityRelation === "nearby") {
    parts.push(`In nearby ${rec.locality}.`);
  }

  if (rec.acceptedMaterials.length > 0 && rec.category !== "park") {
    const sampleItems = rec.acceptedMaterials
      .slice(0, 3)
      .map(formatTokenLabel)
      .join(", ");
    parts.push(
      `Accepts ${sampleItems}${rec.acceptedMaterials.length > 3 ? " and more" : ""}.`
    );
  } else if (rec.service.category === "park") {
    parts.push(
      `Offers a ${formatTokenLabel(rec.service.trailSurface).toLowerCase()} trail${rec.service.shadedAreas ? " with shaded areas" : ""}.`
    );
  }

  if (rec.simulatedDistanceKm !== undefined) {
    parts.push(
      `Simulated distance: ${rec.simulatedDistanceKm.toFixed(1)} km (demo estimate).`
    );
  }

  if (rec.accessibilityStatus?.wheelchairAccessible === "yes") {
    parts.push("Wheelchair-friendly access: Yes.");
  } else if (rec.accessibilityStatus?.wheelchairAccessible === "unknown") {
    parts.push("Wheelchair-friendly access: Unknown (unverified).");
  }

  return parts.join(" ");
}

function triStateBadge(label: string, state: TriStateAccessibility) {
  if (state === "yes") {
    return (
      <span
        key={label}
        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-900"
      >
        <CheckIcon className="h-3 w-3 text-emerald-700" />
        <span>{label}: Yes</span>
      </span>
    );
  }
  if (state === "unknown") {
    return (
      <span
        key={label}
        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs text-amber-900"
      >
        <span>{label}: Unknown</span>
      </span>
    );
  }
  return (
    <span
      key={label}
      className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-500"
    >
      <span>{label}: No</span>
    </span>
  );
}

function ServiceCard({
  rec,
  rank,
  isBest,
}: {
  rec: MatchedServiceRecommendation;
  rank: number;
  isBest: boolean;
}) {
  const badge = getFriendlyBadge(rec, isBest);
  const status = rec.accessibilityStatus;

  return (
    <article
      className={`rounded-3xl border bg-white p-5 transition sm:p-6 ${
        isBest
          ? "border-emerald-300 shadow-md shadow-emerald-900/5 ring-1 ring-emerald-200/70"
          : "border-stone-200 shadow-xs hover:border-emerald-300"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isBest
                  ? "bg-emerald-700 text-white"
                  : "bg-emerald-50 text-emerald-900"
              }`}
            >
              #{rank} &middot; {badge}
            </span>
            <span className="text-xs font-medium text-stone-500">
              {formatTokenLabel(rec.category)}
            </span>
          </div>

          <h4
            className={`font-semibold text-stone-900 ${
              isBest ? "text-xl" : "text-base"
            }`}
          >
            {rec.serviceName}
          </h4>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="h-4 w-4 text-emerald-700" />
              {rec.locality}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ClockIcon className="h-4 w-4 text-emerald-700" />
              {rec.availabilitySummary}
            </span>
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
            Match: {rec.score}%
          </span>
          <span className="text-[11px] text-stone-400">Sample record</span>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-stone-700">
        {getPlainExplanation(rec)}
      </p>

      {rec.acceptedMaterials.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-medium text-stone-500">Accepts</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {rec.acceptedMaterials.map((mat) => (
              <span
                key={mat}
                className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900"
              >
                {formatTokenLabel(mat)}
              </span>
            ))}
          </div>
        </div>
      )}

      {status && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {triStateBadge("Wheelchair", status.wheelchairAccessible)}
          {triStateBadge("Step-free", status.stepFreeEntry)}
          {triStateBadge("Restroom", status.accessibleRestroom)}
          {triStateBadge("Parking", status.accessibleParking)}
        </div>
      )}

      {rec.unmatchedPreferences.length > 0 && (
        <p className="mt-4 rounded-xl bg-amber-50/80 px-3.5 py-2 text-xs text-amber-950">
          <span className="font-semibold">Good to know: </span>
          {rec.unmatchedPreferences[0]}
        </p>
      )}

      {rec.scoreBreakdown.explanation && (
        <p className="mt-3 text-[11px] text-stone-500">
          {rec.scoreBreakdown.explanation}
        </p>
      )}
    </article>
  );
}

function ExcludedServiceRow({ item }: { item: ExcludedServiceRecord }) {
  return (
    <li className="rounded-2xl border border-stone-200 bg-stone-50/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h5 className="text-sm font-semibold text-stone-900">
            {item.serviceName}
          </h5>
          <p className="text-xs text-stone-500">
            {formatTokenLabel(item.category)} &middot; {item.locality} &middot;{" "}
            {item.serviceId}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            item.isUnverified
              ? "bg-amber-100 text-amber-950"
              : "bg-rose-100 text-rose-900"
          }`}
        >
          {item.isUnverified ? "Unverified access" : "Not eligible"}
        </span>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-stone-700">
        {item.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {triStateBadge(
          "Wheelchair",
          item.accessibilityStatus.wheelchairAccessible
        )}
        {triStateBadge("Step-free", item.accessibilityStatus.stepFreeEntry)}
      </div>
    </li>
  );
}

export function RecommendationsDashboard({
  matches,
  onRequestRelaxConstraint,
}: RecommendationsDashboardProps) {
  const [showOtherAlternatives, setShowOtherAlternatives] = useState(false);
  const [showConflicts, setShowConflicts] = useState(false);

  const bestMatch = matches.recommendations[0];
  const allOtherMatches = matches.recommendations.slice(1);
  const conflictList = matches.excludedServices.filter(
    (e) =>
      e.isUnverified ||
      e.reasonCategories.some(
        (c) =>
          c === "accessibility_conflict" ||
          c === "accessibility_unknown" ||
          c === "schedule_conflict" ||
          c === "distance_exceeded"
      )
  );
  const displayExcluded =
    conflictList.length > 0 ? conflictList : matches.excludedServices;
  const hasAccessibilityConflict = displayExcluded.some((e) =>
    e.reasonCategories.some(
      (c) => c === "accessibility_conflict" || c === "accessibility_unknown"
    )
  );
  const hasDistanceConflict = displayExcluded.some((e) =>
    e.reasonCategories.includes("distance_exceeded")
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Compact coverage strip when waste items were selected */}
      {matches.wasteCoverage.entries.length > 0 && (
        <section
          className="rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-xs"
          aria-label="Items you can recycle or compost"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-stone-900">
              Items you can recycle or compost
            </h3>
            <span className="text-xs font-medium text-emerald-800">
              {matches.wasteCoverage.coveredMaterials.length} of{" "}
              {matches.wasteCoverage.requiredMaterials.length} covered
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {matches.wasteCoverage.entries.map((entry) => (
              <span
                key={entry.material}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  entry.covered
                    ? "bg-emerald-50 text-emerald-900"
                    : "bg-rose-50 text-rose-800"
                }`}
              >
                {entry.covered ? (
                  <CheckIcon className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <span aria-hidden="true">!</span>
                )}
                <span>{formatTokenLabel(entry.material)}</span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* No Eligible Services state */}
      {!bestMatch ? (
        <section className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-xs">
          <h3 className="text-lg font-semibold text-stone-900">
            No matching services found
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            None of our sample locations meet all your critical requirements.
            Adjust your answers above or inspect the conflicting services below.
          </p>
        </section>
      ) : (
        <>
          {/* Single Best Personalized Match */}
          <section className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold text-stone-900">
              Best recommendation
            </h3>
            <ServiceCard rec={bestMatch} rank={1} isBest />
          </section>

          {/* Expandable: ALL other eligible alternatives in ranked order */}
          {allOtherMatches.length > 0 && (
            <section
              className="rounded-2xl border border-stone-200 bg-white"
              aria-label="Other suitable alternatives"
            >
              <button
                type="button"
                onClick={() => setShowOtherAlternatives((prev) => !prev)}
                aria-expanded={showOtherAlternatives}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-stone-50"
              >
                <span className="text-sm font-semibold text-stone-900">
                  Other suitable alternatives ({allOtherMatches.length})
                </span>
                <ChevronDownIcon
                  className={`h-4 w-4 text-stone-500 transition-transform ${
                    showOtherAlternatives ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showOtherAlternatives && (
                <div className="border-t border-stone-100 px-5 py-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    {allOtherMatches.map((rec, idx) => (
                      <ServiceCard
                        key={rec.serviceId}
                        rec={rec}
                        rank={idx + 2}
                        isBest={false}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Expandable: Options that don't meet your requirements */}
      {displayExcluded.length > 0 && (
        <section
          className="rounded-2xl border border-stone-200 bg-white"
          aria-label="Options that don't meet your requirements"
        >
          <button
            type="button"
            onClick={() => setShowConflicts((prev) => !prev)}
            aria-expanded={showConflicts}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-stone-50"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-stone-800">
              <InfoIcon className="h-4 w-4 text-amber-700" />
              <span>
                Options that don&apos;t meet your requirements (
                {displayExcluded.length})
              </span>
            </span>
            <ChevronDownIcon
              className={`h-4 w-4 text-stone-500 transition-transform ${
                showConflicts ? "rotate-180" : ""
              }`}
            />
          </button>

          {showConflicts && (
            <div className="border-t border-stone-100 px-5 py-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-stone-600">
                  These sample facilities were excluded because they conflict
                  with a Critical requirement or have unverified (Unknown)
                  accessibility information.
                </p>
                <div className="flex flex-wrap gap-2">
                  {onRequestRelaxConstraint && hasAccessibilityConflict && (
                    <button
                      type="button"
                      onClick={() => onRequestRelaxConstraint("accessibility")}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
                    >
                      Relax accessibility
                    </button>
                  )}
                  {onRequestRelaxConstraint && hasDistanceConflict && (
                    <button
                      type="button"
                      onClick={() => onRequestRelaxConstraint("distance")}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
                    >
                      Relax distance limit
                    </button>
                  )}
                </div>
              </div>
              <ul className="grid gap-3 md:grid-cols-2">
                {displayExcluded.map((item) => (
                  <ExcludedServiceRow key={item.serviceId} item={item} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
