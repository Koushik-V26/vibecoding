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
  requireAccessibleRestroom: boolean;
  requireAccessibleParking: boolean;
  requireTactilePaving: boolean;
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
  ["requireWheelchairAccessible", "Wheelchair-friendly access"],
  ["requireStepFreeEntry", "Step-free entrance"],
  ["requireAccessibleRestroom", "Accessible restroom"],
  ["requireAccessibleParking", "Accessible parking"],
  ["requireTactilePaving", "Tactile paving"],
] as const;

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
      className="flex flex-col gap-6 rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm sm:p-8"
      aria-label="Find green services form"
    >
      {/* Section 1: Where do you live? */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <MapPinIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              1. Where do you live?
            </h2>
            <p className="text-sm text-stone-500">
              We&apos;ll prioritize options in your area first.
            </p>
          </div>
        </div>

        <label className="flex flex-col gap-1.5 sm:max-w-sm">
          <span className="text-sm font-medium text-stone-700">
            Choose your area
          </span>
          <select
            value={form.preferredLocality}
            onChange={(e) =>
              onChange({
                ...form,
                preferredLocality: e.target.value as Locality | "",
              })
            }
            className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 outline-none transition hover:border-emerald-400 focus:border-emerald-600 focus:ring-3 focus:ring-emerald-600/15"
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

      <hr className="border-stone-100" />

      {/* Section 2: What do you want to dispose of? */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <LeafIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                2. What do you want to dispose of?
              </h2>
              <p className="text-sm text-stone-500">
                Pick the items you have, or browse accessible parks.
              </p>
            </div>
          </div>

          {totalWasteSelected > 0 && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              {totalWasteSelected} selected
            </span>
          )}
        </div>

        {/* Service type filter pills */}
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
                className={`rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                  active
                    ? "bg-emerald-800 text-white shadow-xs"
                    : "bg-stone-100 text-stone-700 hover:bg-emerald-50 hover:text-emerald-900"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {form.category === "park" && (
          <div className="rounded-2xl bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
            We&apos;ll show accessible green parks matching your area, schedule,
            and accessibility needs.
          </div>
        )}

        {showRecyclables && (
          <fieldset className="flex flex-col gap-2.5">
            <legend className="text-sm font-medium text-stone-800">
              Recyclable waste{" "}
              <span className="font-normal text-stone-500">(must-have)</span>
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
                    className={`rounded-full border px-3.5 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                      active
                        ? "border-emerald-700 bg-emerald-700 font-medium text-white shadow-xs"
                        : "border-stone-200 bg-white text-stone-700 hover:border-emerald-400 hover:bg-emerald-50/60"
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
            <legend className="text-sm font-medium text-stone-800">
              Organic waste{" "}
              <span className="font-normal text-stone-500">(must-have)</span>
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
                    className={`rounded-full border px-3.5 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                      active
                        ? "border-emerald-700 bg-emerald-700 font-medium text-white shadow-xs"
                        : "border-stone-200 bg-white text-stone-700 hover:border-emerald-400 hover:bg-emerald-50/60"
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

      <hr className="border-stone-100" />

      {/* Section 3: When are you available? */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              3. When are you available?
            </h2>
            <p className="text-sm text-stone-500">
              These are preferences — we can suggest other open times if needed.
            </p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-stone-700">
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
                  className={`min-w-[3.4rem] rounded-xl border px-3 py-2 text-sm font-medium capitalize transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                    active
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-stone-200 bg-white text-stone-700 hover:border-emerald-400 hover:bg-emerald-50/60"
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-stone-700">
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
                    className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                        : "border-stone-200 bg-white text-stone-700 hover:border-emerald-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {form.timePreset === "custom" && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-stone-700">
                  <span>From</span>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) =>
                      onChange({ ...form, startTime: e.target.value })
                    }
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-900"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-stone-700">
                  <span>To</span>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) =>
                      onChange({ ...form, endTime: e.target.value })
                    }
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-900"
                  />
                </label>
              </div>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-stone-700">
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
                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                        : "border-stone-200 bg-white text-stone-700 hover:border-emerald-300"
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

      <hr className="border-stone-100" />

      {/* Section 4: Accessibility requirements */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <AccessibilityIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                4. Any accessibility requirements?
              </h2>
              <p className="text-sm text-stone-500">
                {form.priorities.accessibility === "critical"
                  ? "Marked as Critical — checked options are mandatory and never skipped."
                  : `Marked as ${form.priorities.accessibility} — influences ranking without hiding other options.`}
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-stone-600">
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
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs capitalize text-stone-900"
            >
              {PRIORITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {ACCESSIBILITY_OPTIONS.map(([key, label]) => {
            const checked = form[key];
            return (
              <label
                key={key}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                  checked
                    ? "border-emerald-600 bg-emerald-50/70 font-medium text-emerald-950"
                    : "border-stone-200 bg-white text-stone-700 hover:border-emerald-300"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    onChange({ ...form, [key]: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-stone-300 accent-emerald-700"
                />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Expandable More preferences */}
      <div className="rounded-2xl border border-stone-200 bg-stone-50/60">
        <button
          type="button"
          onClick={() => setShowMorePrefs((prev) => !prev)}
          aria-expanded={showMorePrefs}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-stone-700 transition hover:text-emerald-900"
        >
          <span>More preferences</span>
          <ChevronDownIcon
            className={`h-4 w-4 transition-transform ${
              showMorePrefs ? "rotate-180" : ""
            }`}
          />
        </button>

        {showMorePrefs && (
          <div className="flex flex-col gap-4 border-t border-stone-200 px-4 py-4">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-stone-700">
              <input
                type="checkbox"
                checked={form.allowNearbyLocalities}
                onChange={(e) =>
                  onChange({
                    ...form,
                    allowNearbyLocalities: e.target.checked,
                  })
                }
                className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-emerald-700"
              />
              <span>
                <span className="font-medium text-stone-900">
                  Show nearby areas if my area has no exact match
                </span>
                <span className="block text-xs text-stone-500">
                  When enabled, we&apos;ll suggest adjacent Visakhapatnam
                  localities that still meet all your must-have requirements.
                </span>
              </span>
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-stone-800">
                Additional supported preferences
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={form.preferStaffedService}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferStaffedService: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-stone-300 accent-emerald-700"
                  />
                  <span>Staffed / assisted</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={form.preferBulkDropOff}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferBulkDropOff: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-stone-300 accent-emerald-700"
                  />
                  <span>Bulk drop-off (recycling)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={form.preferShadedAreas}
                    onChange={(e) =>
                      onChange({
                        ...form,
                        preferShadedAreas: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-stone-300 accent-emerald-700"
                  />
                  <span>Shaded areas (parks)</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-stone-800">
                Priority levels
              </span>
              <p className="text-xs text-stone-500">
                Critical excludes conflicting locations. High, Medium, and
                Flexible adjust ranking order.
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex flex-col gap-1 text-xs font-medium text-stone-700"
                  >
                    <span>{label}</span>
                    <select
                      value={form.priorities[key] ?? "medium"}
                      onChange={(e) =>
                        onChange({
                          ...form,
                          priorities: {
                            ...form.priorities,
                            [key]: e.target.value as PreferencePriority,
                          },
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
            </div>

            <label className="flex flex-col gap-1 text-sm sm:max-w-xs">
              <span className="font-medium text-stone-800">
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
                className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
              <span className="text-[11px] text-stone-500">
                Illustrative only. Acts as a hard limit when Distance priority
                is set to Critical.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-stone-800">
                Extra notes (optional)
              </span>
              <textarea
                rows={3}
                value={form.userNotes}
                onChange={(e) =>
                  onChange({ ...form, userNotes: e.target.value })
                }
                placeholder="Anything else you'd like to keep in mind?"
                className="resize-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </label>
          </div>
        )}
      </div>

      {validationError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {validationError}
        </div>
      )}

      {/* Primary action */}
      <div className="flex flex-col gap-3 pt-1">
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-6 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <span
                className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white"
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
            className="font-medium text-emerald-800 underline decoration-emerald-300 underline-offset-4 transition hover:text-emerald-950 disabled:opacity-50"
          >
            Try an Example
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={loading}
            className="text-stone-500 transition hover:text-stone-800 disabled:opacity-50"
          >
            Clear form
          </button>
        </div>
      </div>
    </form>
  );
}
