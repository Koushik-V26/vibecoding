"use client";

import { useState } from "react";
import {
  DAYS_OF_WEEK,
  LOCALITIES,
  ORGANIC_WASTE_CATEGORIES,
  RECYCLABLE_MATERIALS,
  type DayOfWeek,
  type Locality,
  type OrganicWasteCategory,
  type RecyclableMaterial,
  type ServiceCategory,
} from "@/types/services";
import {
  PRIORITY_LEVELS,
  type PreferencePriority,
  type UserPriorityConfig,
} from "@/types/priorities";
import type { PlanCadence } from "@/types/tools";
import { formatTokenLabel } from "@/lib/utils/labels";
import {
  AccessibilityIcon,
  CalendarIcon,
  ChevronDownIcon,
  InfoIcon,
  LeafIcon,
  MapPinIcon,
} from "@/components/Icons";

export type TimePreset = "any" | "morning" | "afternoon" | "evening" | "custom";

export interface RequirementsFormState {
  preferredLocality: Locality | "";
  category: ServiceCategory | "";
  requiredRecyclableMaterials: RecyclableMaterial[];
  requiredOrganicWaste: OrganicWasteCategory[];
  preferredDays: DayOfWeek[];
  timePreset: TimePreset;
  startTime: string;
  endTime: string;
  requireWheelchairAccessible: boolean;
  requireStepFreeEntry: boolean;
  requireAccessiblePathways: boolean;
  requireAccessibleRestroom: boolean;
  requireAccessibleParking: boolean;
  requireTactilePaving: boolean;
  requireSeatingAvailable: boolean;
  requireAssistanceAvailable: boolean;
  allowNearbyLocalities: boolean;
  cadence: PlanCadence;
  priorities: UserPriorityConfig;
  maxSimulatedDistanceKm: string;
  preferStaffedService: boolean;
  preferBulkDropOff: boolean;
  preferShadedAreas: boolean;
  userNotes: string;
}

interface RequirementsPanelProps {
  form: RequirementsFormState;
  loading: boolean;
  validationError: string | null;
  onChange: (next: RequirementsFormState) => void;
  onSubmit: () => void;
  onLoadSample: () => void;
  onReset: () => void;
}

const SERVICE_FILTERS: Array<{ value: ServiceCategory | ""; label: string }> = [
  { value: "", label: "All services" },
  { value: "recycling_point", label: "Recycling" },
  { value: "composting_hub", label: "Composting" },
  { value: "park", label: "Parks" },
];

const TIME_PRESETS: Array<{
  value: TimePreset;
  label: string;
  startTime?: string;
  endTime?: string;
}> = [
  { value: "any", label: "Any time" },
  { value: "morning", label: "Morning", startTime: "06:00", endTime: "12:00" },
  { value: "afternoon", label: "Afternoon", startTime: "12:00", endTime: "17:00" },
  { value: "evening", label: "Evening", startTime: "17:00", endTime: "20:30" },
  { value: "custom", label: "Custom" },
];

const FRIENDLY_RECYCLABLE_LABELS: Partial<Record<RecyclableMaterial, string>> = {
  plastic_pet: "Plastic bottles (PET)",
  plastic_hdpe: "Hard plastic (HDPE)",
  e_waste: "Electronic waste",
  bulbs_cfl: "Bulbs & CFLs",
  aluminum_cans: "Aluminum cans",
  steel_cans: "Steel cans",
  metal_scrap: "Metal scrap",
};

const FRIENDLY_ORGANIC_LABELS: Partial<Record<OrganicWasteCategory, string>> = {
  vegetable_peels: "Vegetable peels",
  fruit_waste: "Fruit waste",
  kitchen_scraps: "Kitchen scraps",
  garden_trimmings: "Garden waste",
  dry_leaves: "Dry leaves",
  coffee_grounds: "Coffee grounds",
  tea_leaves: "Tea leaves",
  eggshells: "Eggshells",
  shredded_paper: "Shredded paper",
  coconut_shells: "Coconut shells",
};

const ACCESSIBILITY_OPTIONS = [
  [
    "requireWheelchairAccessible",
    "Wheelchair-friendly access",
    "Usable space and layout for wheelchair users",
  ],
  [
    "requireStepFreeEntry",
    "Step-free entrance",
    "No stairs required to enter the facility",
  ],
  [
    "requireAccessiblePathways",
    "Accessible pathways",
    "Smooth, unobstructed paths inside the site",
  ],
  [
    "requireAccessibleRestroom",
    "Accessible restroom",
    "Restroom designed for mobility access",
  ],
  [
    "requireAccessibleParking",
    "Accessible parking",
    "Designated nearby parking space",
  ],
  [
    "requireTactilePaving",
    "Tactile paving",
    "Textured guide strips for low-vision navigation",
  ],
  [
    "requireSeatingAvailable",
    "Seating available",
    "Benches or resting seats on site",
  ],
  [
    "requireAssistanceAvailable",
    "Staff assistance available",
    "On-site staff or helper if needed",
  ],
] as const;

const PRIORITY_HELP: Record<PreferencePriority, string> = {
  critical: "Must match (hard filter)",
  high: "Strong ranking weight",
  medium: "Balanced ranking weight",
  flexible: "Light ranking weight",
};

function getPrioritySelectBorder(level: PreferencePriority): string {
  if (level === "critical") return "border-error/50 bg-error-bg text-error-ink";
  if (level === "high") return "border-primary/50 bg-light-green text-primary";
  if (level === "medium") return "border-secondary/40 bg-surface text-ink";
  return "border-border-soft bg-canvas text-muted";
}

function toggleItem<T extends string>(list: T[], item: T): T[] {
  return list.includes(item)
    ? list.filter((entry) => entry !== item)
    : [...list, item];
}

export function RequirementsPanel({
  form,
  loading,
  validationError,
  onChange,
  onSubmit,
  onLoadSample,
  onReset,
}: RequirementsPanelProps) {
  const [showMorePrefs, setShowMorePrefs] = useState(false);

  const showRecyclables =
    form.category === "" || form.category === "recycling_point";
  const showOrganics =
    form.category === "" || form.category === "composting_hub";

  const selectedRecyclableCount = showRecyclables
    ? form.requiredRecyclableMaterials.length
    : 0;
  const selectedOrganicCount = showOrganics
    ? form.requiredOrganicWaste.length
    : 0;
  const totalWasteSelected = selectedRecyclableCount + selectedOrganicCount;

  function handleCategoryChange(nextCategory: ServiceCategory | "") {
    onChange({
      ...form,
      category: nextCategory,
      requiredRecyclableMaterials:
        nextCategory === "composting_hub" || nextCategory === "park"
          ? []
          : form.requiredRecyclableMaterials,
      requiredOrganicWaste:
        nextCategory === "recycling_point" || nextCategory === "park"
          ? []
          : form.requiredOrganicWaste,
    });
  }

  function handleTimePresetChange(preset: TimePreset) {
    const match = TIME_PRESETS.find((p) => p.value === preset);
    onChange({
      ...form,
      timePreset: preset,
      startTime: match?.startTime ?? form.startTime,
      endTime: match?.endTime ?? form.endTime,
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-7 rounded-2xl border border-border-soft bg-surface p-6 sm:p-8"
      aria-label="Find green services form"
    >
      {/* Section 1: Where do you live? */}
      <section className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-light-green text-primary">
            <MapPinIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">
              1. Where do you live?
            </h2>
            <p className="text-sm text-muted">
              Optional. We&apos;ll prioritize locations in your area first.
            </p>
          </div>
        </div>

        <label className="flex flex-col gap-1.5 sm:max-w-sm">
          <span className="text-sm font-medium text-ink">Choose your area</span>
          <select
            value={form.preferredLocality}
            onChange={(e) =>
              onChange({
                ...form,
                preferredLocality: e.target.value as Locality | "",
              })
            }
            className="min-h-[44px] rounded-xl border border-border-soft bg-surface px-4 py-2.5 text-sm text-ink transition hover:border-secondary"
          >
            <option value="">Any area in Visakhapatnam</option>
            {LOCALITIES.map((locality) => (
              <option key={locality} value={locality}>
                {locality}
              </option>
            ))}
          </select>
        </label>
      </section>

      <hr className="border-border-soft" />

      {/* Section 2: What do you want to dispose of? */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-light-green text-primary">
              <LeafIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-ink">
                2. What do you want to dispose of?
              </h2>
              <p className="text-sm text-muted">
                Choose items you have, or browse accessible parks.
              </p>
            </div>
          </div>

          {totalWasteSelected > 0 && (
            <span className="rounded-full border border-primary/25 bg-light-green px-3 py-1 text-xs font-medium text-primary">
              {totalWasteSelected} selected
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filter service type"
        >
          {SERVICE_FILTERS.map((opt) => {
            const active = form.category === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                aria-pressed={active}
                onClick={() => handleCategoryChange(opt.value)}
                className={`min-h-[40px] rounded-full border px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "border-primary bg-primary text-surface"
                    : "border-border-soft bg-canvas text-ink hover:border-secondary hover:bg-light-green"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {form.category === "park" && (
          <div className="rounded-xl border border-primary/20 bg-light-green px-4 py-3 text-sm text-ink">
            We&apos;ll show accessible green parks matching your area, schedule,
            and accessibility needs.
          </div>
        )}

        {showRecyclables && (
          <fieldset className="flex flex-col gap-2.5">
            <legend className="text-sm font-medium text-ink">
              Recyclable waste{" "}
              <span className="font-normal text-muted">
                (required when selected)
              </span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {RECYCLABLE_MATERIALS.map((mat) => {
                const active = form.requiredRecyclableMaterials.includes(mat);
                return (
                  <button
                    key={mat}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...form,
                        requiredRecyclableMaterials: toggleItem(
                          form.requiredRecyclableMaterials,
                          mat
                        ),
                      })
                    }
                    className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-sm transition ${
                      active
                        ? "border-primary bg-primary font-medium text-surface"
                        : "border-border-soft bg-surface text-ink hover:border-secondary hover:bg-light-green"
                    }`}
                  >
                    {FRIENDLY_RECYCLABLE_LABELS[mat] ?? formatTokenLabel(mat)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {showOrganics && (
          <fieldset className="flex flex-col gap-2.5">
            <legend className="text-sm font-medium text-ink">
              Organic waste{" "}
              <span className="font-normal text-muted">
                (required when selected)
              </span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {ORGANIC_WASTE_CATEGORIES.map((mat) => {
                const active = form.requiredOrganicWaste.includes(mat);
                return (
                  <button
                    key={mat}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...form,
                        requiredOrganicWaste: toggleItem(
                          form.requiredOrganicWaste,
                          mat
                        ),
                      })
                    }
                    className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-sm transition ${
                      active
                        ? "border-primary bg-primary font-medium text-surface"
                        : "border-border-soft bg-surface text-ink hover:border-secondary hover:bg-light-green"
                    }`}
                  >
                    {FRIENDLY_ORGANIC_LABELS[mat] ?? formatTokenLabel(mat)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </section>

      <hr className="border-border-soft" />

      {/* Section 3: When are you available? */}
      <section className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-light-green text-primary">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">
              3. When are you available?
            </h2>
            <p className="text-sm text-muted">
              Optional preferences. You can make days or hours Critical under
              More preferences.
            </p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-ink">
            Preferred days
          </legend>
          <div className="flex flex-wrap gap-2">
            {DAYS_OF_WEEK.map((day) => {
              const active = form.preferredDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      ...form,
                      preferredDays: toggleItem(form.preferredDays, day),
                    })
                  }
                  className={`min-h-[40px] min-w-[3.5rem] rounded-xl border px-3 py-2 text-sm font-medium capitalize transition ${
                    active
                      ? "border-primary bg-primary text-surface"
                      : "border-border-soft bg-surface text-ink hover:border-secondary hover:bg-light-green"
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-ink">
              Preferred time
            </legend>
            <div className="flex flex-wrap gap-2">
              {TIME_PRESETS.map((preset) => {
                const active = form.timePreset === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleTimePresetChange(preset.value)}
                    className={`min-h-[40px] rounded-xl border px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "border-primary bg-light-green text-primary"
                        : "border-border-soft bg-surface text-ink hover:border-secondary"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {form.timePreset === "custom" && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <span>From</span>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) =>
                      onChange({ ...form, startTime: e.target.value })
                    }
                    className="min-h-[40px] rounded-lg border border-border-soft bg-surface px-3 py-1.5 text-sm text-ink"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <span>To</span>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) =>
                      onChange({ ...form, endTime: e.target.value })
                    }
                    className="min-h-[40px] rounded-lg border border-border-soft bg-surface px-3 py-1.5 text-sm text-ink"
                  />
                </label>
              </div>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-ink">
              How often would you like to visit?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["weekly", "Weekly plan"],
                  ["monthly", "Monthly plan"],
                ] as const
              ).map(([cadence, label]) => {
                const active = form.cadence === cadence;
                return (
                  <button
                    key={cadence}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...form, cadence })}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "border-primary bg-light-green text-primary"
                        : "border-border-soft bg-surface text-ink hover:border-secondary"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      </section>

      <hr className="border-border-soft" />

      {/* Section 4: Accessibility requirements */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-light-green text-primary">
              <AccessibilityIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-ink">
                4. Any accessibility requirements?
              </h2>
              <p className="text-sm text-muted">
                {form.priorities.accessibility === "critical"
                  ? "Critical priority — checked options are mandatory and unverified locations are excluded."
                  : `${formatTokenLabel(form.priorities.accessibility)} priority — influences ranking without hiding other locations.`}
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-ink">
            <span>Priority</span>
            <select
              aria-label="Accessibility priority"
              value={form.priorities.accessibility}
              onChange={(e) =>
                onChange({
                  ...form,
                  priorities: {
                    ...form.priorities,
                    accessibility: e.target.value as PreferencePriority,
                  },
                })
              }
              className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize ${getPrioritySelectBorder(form.priorities.accessibility)}`}
            >
              {PRIORITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {ACCESSIBILITY_OPTIONS.map(([key, label, help]) => {
            const checked = form[key];
            return (
              <label
                key={key}
                className={`flex min-h-[54px] cursor-pointer items-start gap-3 rounded-xl border px-4 py-2.5 text-sm transition ${
                  checked
                    ? "border-primary bg-light-green font-medium text-ink"
                    : "border-border-soft bg-surface text-ink hover:border-secondary"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    onChange({ ...form, [key]: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 shrink-0 rounded border-border-soft accent-primary"
                />
                <span className="flex flex-col">
                  <span>{label}</span>
                  <span className="text-[11px] font-normal text-muted">
                    {help}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted">
          Accessibility statuses are tracked as <strong>Yes</strong>,{" "}
          <strong>No</strong>, or <strong>Unknown</strong>. Unknown (unverified)
          locations are never assumed to be accessible.
        </p>
      </section>

      {/* Expandable More preferences */}
      <div className="rounded-xl border border-border-soft bg-canvas">
        <button
          type="button"
          onClick={() => setShowMorePrefs((prev) => !prev)}
          aria-expanded={showMorePrefs}
          className="flex min-h-[46px] w-full items-center justify-between px-4 py-3 text-sm font-medium text-ink transition hover:text-primary"
        >
          <span>More preferences &amp; priority levels</span>
          <ChevronDownIcon
            className={`h-4 w-4 text-muted transition-transform ${
              showMorePrefs ? "rotate-180" : ""
            }`}
          />
        </button>

        {showMorePrefs && (
          <div className="flex flex-col gap-5 border-t border-border-soft px-4 py-5">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.allowNearbyLocalities}
                onChange={(e) =>
                  onChange({
                    ...form,
                    allowNearbyLocalities: e.target.checked,
                  })
                }
                className="mt-1 h-4 w-4 rounded border-border-soft accent-primary"
              />
              <span>
                <span className="font-medium text-ink">
                  Show nearby areas if my area has no exact match
                </span>
                <span className="block text-xs text-muted">
                  Suggests adjacent Visakhapatnam localities that still meet all
                  your Critical requirements.
                </span>
              </span>
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-ink">
                Additional supported preferences (optional)
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-border-soft bg-surface px-3 py-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.preferStaffedService}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferStaffedService: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-border-soft accent-primary"
                  />
                  <span>Staffed / assisted</span>
                </label>
                <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-border-soft bg-surface px-3 py-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.preferBulkDropOff}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferBulkDropOff: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-border-soft accent-primary"
                  />
                  <span>Bulk drop-off (recycling)</span>
                </label>
                <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-border-soft bg-surface px-3 py-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.preferShadedAreas}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferShadedAreas: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-border-soft accent-primary"
                  />
                  <span>Shaded areas (parks)</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-ink">
                Priority levels
              </span>
              <p className="text-xs text-muted">
                Critical excludes non-matching options. High, Medium, and
                Flexible control how eligible options are ranked.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ["waste", "Waste match"],
                    ["locality", "Area"],
                    ["preferredDays", "Preferred days"],
                    ["preferredHours", "Preferred hours"],
                    ["accessibility", "Accessibility"],
                    ["distance", "Distance (simulated)"],
                    ["extras", "Other preferences"],
                  ] as const
                ).map(([key, label]) => {
                  const val = form.priorities[key] ?? "medium";
                  return (
                    <label
                      key={key}
                      className="flex flex-col gap-1 text-xs font-medium text-ink"
                    >
                      <span>{label}</span>
                      <select
                        value={val}
                        onChange={(e) =>
                          onChange({
                            ...form,
                            priorities: {
                              ...form.priorities,
                              [key]: e.target.value as PreferencePriority,
                            },
                          })
                        }
                        className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize ${getPrioritySelectBorder(val)}`}
                      >
                        {PRIORITY_LEVELS.map((level) => (
                          <option key={level} value={level}>
                            {level}
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] font-normal text-muted">
                        {PRIORITY_HELP[val]}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="flex flex-col gap-1 text-sm sm:max-w-xs">
              <span className="font-medium text-ink">
                Max distance (km, simulated estimate)
              </span>
              <input
                type="number"
                min="1"
                max="50"
                step="0.5"
                value={form.maxSimulatedDistanceKm}
                onChange={(e) =>
                  onChange({
                    ...form,
                    maxSimulatedDistanceKm: e.target.value,
                  })
                }
                placeholder="Optional (e.g. 5)"
                className="min-h-[42px] rounded-xl border border-border-soft bg-surface px-3.5 py-2 text-sm text-ink"
              />
              <span className="text-[11px] text-muted">
                Illustrative only. Hard filter when Distance priority is
                Critical.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-ink">
                Extra notes (optional)
              </span>
              <textarea
                rows={3}
                value={form.userNotes}
                onChange={(e) =>
                  onChange({ ...form, userNotes: e.target.value })
                }
                placeholder="Anything else you'd like to keep in mind?"
                className="resize-none rounded-xl border border-border-soft bg-surface px-3.5 py-2.5 text-sm text-ink"
              />
            </label>
          </div>
        )}
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-error/35 bg-error-bg px-4 py-3 text-sm text-error-ink"
        >
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-error" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Primary action */}
      <div className="flex flex-col gap-3 pt-1">
        <button
          type="submit"
          disabled={loading}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-base font-semibold text-surface transition hover:bg-primary-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <span
                className="h-5 w-5 animate-spin rounded-full border-2 border-surface/35 border-t-surface"
                aria-hidden="true"
              />
              <span>Finding your green service options...</span>
            </>
          ) : (
            <span>Find Green Services</span>
          )}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
          <button
            type="button"
            onClick={onLoadSample}
            disabled={loading}
            className="min-h-[36px] font-medium text-primary underline decoration-secondary/50 underline-offset-4 transition hover:text-primary-hover disabled:opacity-50"
          >
            Try an Example
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={loading}
            className="min-h-[36px] text-muted transition hover:text-ink disabled:opacity-50"
          >
            Clear form
          </button>
        </div>
      </div>
    </form>
  );
}
