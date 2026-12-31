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
      `Distance: ${rec.simulatedDistanceKm.toFixed(1)} km (simulated estimate).`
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
        className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-light-green px-2.5 py-0.5 text-xs text-ink"
      >
        <CheckIcon className="h-3 w-3 text-primary" />
        <span>{label}: Yes</span>
      </span>
    );
  }
  if (state === "unknown") {
    return (
      <span
        key={label}
        className="inline-flex items-center gap-1 rounded-full border border-warning/35 bg-warning-bg px-2.5 py-0.5 text-xs text-warning-ink"
      >
        <InfoIcon className="h-3 w-3 text-warning" />
        <span>{label}: Unknown</span>
      </span>
    );
  }
  return (
    <span
      key={label}
      className="inline-flex items-center gap-1 rounded-full border border-border-soft bg-canvas px-2.5 py-0.5 text-xs text-muted"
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
      className={`rounded-2xl border p-5 transition sm:p-6 ${
        isBest
          ? "border-primary/40 bg-light-green/60 ring-1 ring-primary/15"
          : "border-border-soft bg-surface hover:border-secondary"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                isBest
                  ? "bg-primary text-surface"
                  : "border border-primary/20 bg-light-green text-primary"
              }`}
            >
              {isBest && <CheckIcon className="h-3.5 w-3.5" />}
              <span>
                #{rank} &middot; {badge}
              </span>
            </span>
            <span className="text-xs font-medium text-muted">
              {formatTokenLabel(rec.category)}
            </span>
          </div>

          <h4
            className={`font-semibold text-ink ${
              isBest ? "text-xl" : "text-base"
            }`}
          >
            {rec.serviceName}
          </h4>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="h-4 w-4 text-secondary" />
              {rec.locality}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ClockIcon className="h-4 w-4 text-secondary" />
              {rec.availabilitySummary}
            </span>
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full border border-primary/25 bg-surface px-3 py-1 text-xs font-semibold text-primary">
            Match: {rec.score}%
          </span>
          <span className="text-[11px] text-muted">Sample record</span>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink">
        {getPlainExplanation(rec)}
      </p>

      {rec.acceptedMaterials.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-medium text-muted">Accepts</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {rec.acceptedMaterials.map((mat) => (
              <span
                key={mat}
                className="rounded-full border border-primary/15 bg-surface px-2.5 py-1 text-xs font-medium text-ink"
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
        <p className="mt-4 flex items-start gap-1.5 rounded-xl border border-warning/30 bg-warning-bg px-3.5 py-2 text-xs text-warning-ink">
          <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          <span>
            <strong className="font-semibold">Compromise: </strong>
            {rec.unmatchedPreferences[0]}
          </span>
        </p>
      )}

      {rec.scoreBreakdown.explanation && (
        <p className="mt-3 text-[11px] text-muted">
          {rec.scoreBreakdown.explanation}
        </p>
      )}
    </article>
  );
}

function ExcludedServiceRow({ item }: { item: ExcludedServiceRecord }) {
  return (
    <li className="rounded-xl border border-border-soft bg-canvas p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h5 className="text-sm font-semibold text-ink">{item.serviceName}</h5>
          <p className="text-xs text-muted">
            {formatTokenLabel(item.category)} &middot; {item.locality} &middot;{" "}
            {item.serviceId}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            item.isUnverified
              ? "border-warning/35 bg-warning-bg text-warning-ink"
              : "border-error/35 bg-error-bg text-error-ink"
          }`}
        >
          <InfoIcon
            className={`h-3 w-3 ${
              item.isUnverified ? "text-warning" : "text-error"
            }`}
          />
          <span>{item.isUnverified ? "Unverified access" : "Not eligible"}</span>
        </span>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-ink">
        {item.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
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
          className="rounded-2xl border border-border-soft bg-surface px-5 py-4"
          aria-label="Items you can recycle or compost"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              Items you can recycle or compost
            </h3>
            <span className="text-xs font-medium text-primary">
              {matches.wasteCoverage.coveredMaterials.length} of{" "}
              {matches.wasteCoverage.requiredMaterials.length} covered
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {matches.wasteCoverage.entries.map((entry) => (
              <span
                key={entry.material}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                  entry.covered
                    ? "border-primary/20 bg-light-green text-ink"
                    : "border-error/35 bg-error-bg text-error-ink"
                }`}
              >
                {entry.covered ? (
                  <CheckIcon className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <InfoIcon className="h-3.5 w-3.5 text-error" />
                )}
                <span>
                  {formatTokenLabel(entry.material)}
                  {entry.covered ? "" : " (uncovered)"}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* No Eligible Services state */}
      {!bestMatch ? (
        <section className="rounded-2xl border border-border-soft bg-surface p-8 text-center">
          <h3 className="text-lg font-semibold text-ink">
            No matching services found
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            None of our sample locations meet all your Critical requirements.
            Adjust your answers above or inspect the conflicting options below.
          </p>
        </section>
      ) : (
        <>
          {/* Single Best Personalized Match */}
          <section className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold text-ink">
              Best recommendation
            </h3>
            <ServiceCard rec={bestMatch} rank={1} isBest />
          </section>

          {/* Expandable: ALL other eligible alternatives in ranked order */}
          {allOtherMatches.length > 0 && (
            <section
              className="rounded-2xl border border-border-soft bg-surface"
              aria-label="Other suitable alternatives"
            >
              <button
                type="button"
                onClick={() => setShowOtherAlternatives((prev) => !prev)}
                aria-expanded={showOtherAlternatives}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-canvas"
              >
                <span className="text-sm font-semibold text-ink">
                  Other suitable alternatives ({allOtherMatches.length})
                </span>
                <ChevronDownIcon
                  className={`h-4 w-4 text-muted transition-transform ${
                    showOtherAlternatives ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showOtherAlternatives && (
                <div className="border-t border-border-soft px-5 py-4">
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
          className="rounded-2xl border border-border-soft bg-surface"
          aria-label="Options that don't meet your requirements"
        >
          <button
            type="button"
            onClick={() => setShowConflicts((prev) => !prev)}
            aria-expanded={showConflicts}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-canvas"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
              <InfoIcon className="h-4 w-4 text-warning" />
              <span>
                Options that don&apos;t meet your requirements (
                {displayExcluded.length})
              </span>
            </span>
            <ChevronDownIcon
              className={`h-4 w-4 text-muted transition-transform ${
                showConflicts ? "rotate-180" : ""
              }`}
            />
          </button>

          {showConflicts && (
            <div className="border-t border-border-soft px-5 py-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  Excluded because they conflict with a Critical requirement or
                  have unverified (Unknown) accessibility details.
                </p>
                <div className="flex flex-wrap gap-2">
                  {onRequestRelaxConstraint && hasAccessibilityConflict && (
                    <button
                      type="button"
                      onClick={() => onRequestRelaxConstraint("accessibility")}
                      className="min-h-[36px] rounded-lg border border-warning/40 bg-warning-bg px-3 py-1.5 text-xs font-medium text-warning-ink transition hover:border-warning"
                    >
                      Relax accessibility
                    </button>
                  )}
                  {onRequestRelaxConstraint && hasDistanceConflict && (
                    <button
                      type="button"
                      onClick={() => onRequestRelaxConstraint("distance")}
                      className="min-h-[36px] rounded-lg border border-warning/40 bg-warning-bg px-3 py-1.5 text-xs font-medium text-warning-ink transition hover:border-warning"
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
