import {
  DAYS_OF_WEEK,
  LOCALITIES,
  type DayOfWeek,
  type Locality,
  type OrganicWasteCategory,
  type RecyclableMaterial,
  type UserServiceRequirements,
} from "@/types/services";
import {
  DEFAULT_PRIORITY_CONFIG,
  PRIORITY_LEVELS,
  type PendingRelaxationConfirmation,
  type PreferencePriority,
  type UserPriorityConfig,
} from "@/types/priorities";
import type { PlanCadence } from "@/types/tools";

export interface ConversationalUpdateOptions {
  confirmRelaxation?: boolean;
}

export interface ConversationalUpdateResult {
  applied: boolean;
  requiresConfirmation: boolean;
  pendingConfirmation?: PendingRelaxationConfirmation;
  updatedRequirements: UserServiceRequirements;
  updatedCadence: PlanCadence;
  changesApplied: string[];
  summary: string;
}

const RECYCLABLE_KEYWORDS: Array<{
  pattern: RegExp;
  material: RecyclableMaterial;
}> = [
  { pattern: /\be[-\s]?waste\b|\belectronics?\b/i, material: "e_waste" },
  { pattern: /\bbatter(?:y|ies)\b/i, material: "batteries" },
  { pattern: /\bbulbs?\b|\bcfls?\b/i, material: "bulbs_cfl" },
  { pattern: /\bcardboard\b|\bcartons?\b/i, material: "cardboard" },
  { pattern: /\bpaper\b|\bnewspapers?\b/i, material: "paper" },
  { pattern: /\bglass\b|\bjars?\b/i, material: "glass" },
  { pattern: /\bpet\b|\bplastic bottles?\b|\bplastic\b/i, material: "plastic_pet" },
  { pattern: /\bhdpe\b|\bhard plastic\b/i, material: "plastic_hdpe" },
  { pattern: /\baluminu?m\b|\bcans?\b/i, material: "aluminum_cans" },
  { pattern: /\bsteel\b/i, material: "steel_cans" },
  { pattern: /\bmetal\b|\bscrap\b/i, material: "metal_scrap" },
  { pattern: /\btextiles?\b|\bclothes?\b|\bclothing\b|\bfabric\b/i, material: "textiles" },
];

const ORGANIC_KEYWORDS: Array<{
  pattern: RegExp;
  material: OrganicWasteCategory;
}> = [
  { pattern: /\bkitchen\s+scraps?\b|\bfood\s+waste\b/i, material: "kitchen_scraps" },
  { pattern: /\bvegetable\s+peels?\b|\bveggies?\b/i, material: "vegetable_peels" },
  { pattern: /\bfruit\s+waste\b|\bfruits?\b/i, material: "fruit_waste" },
  { pattern: /\bcoffee\s+grounds?\b|\bcoffee\b/i, material: "coffee_grounds" },
  { pattern: /\btea\s+leaves?\b|\btea\b/i, material: "tea_leaves" },
  { pattern: /\bgarden\s+(?:waste|trimmings?)\b/i, material: "garden_trimmings" },
  { pattern: /\bdry\s+leaves?\b|\bleaves\b/i, material: "dry_leaves" },
  { pattern: /\begg\s*shells?\b/i, material: "eggshells" },
  { pattern: /\bshredded\s+paper\b/i, material: "shredded_paper" },
  { pattern: /\bcoconut\s+shells?\b|\bcoconut\b/i, material: "coconut_shells" },
];

function cloneRequirements(req: UserServiceRequirements): UserServiceRequirements {
  return {
    mandatory: {
      ...req.mandatory,
      ...(req.mandatory.requiredRecyclableMaterials
        ? {
            requiredRecyclableMaterials: [
              ...req.mandatory.requiredRecyclableMaterials,
            ],
          }
        : {}),
      ...(req.mandatory.requiredOrganicWaste
        ? { requiredOrganicWaste: [...req.mandatory.requiredOrganicWaste] }
        : {}),
      ...(req.mandatory.mustBeOpenOnDays
        ? { mustBeOpenOnDays: [...req.mandatory.mustBeOpenOnDays] }
        : {}),
    },
    flexible: {
      ...req.flexible,
      ...(req.flexible.preferredDays
        ? { preferredDays: [...req.flexible.preferredDays] }
        : {}),
      ...(req.flexible.preferredTimeWindow
        ? { preferredTimeWindow: { ...req.flexible.preferredTimeWindow } }
        : {}),
    },
    priorities: {
      ...DEFAULT_PRIORITY_CONFIG,
      ...(req.priorities ?? {}),
    },
    userNotes: req.userNotes,
  };
}

function detectRelaxAccessibilityIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const mentionsAccess =
    /\b(wheelchair|accessibility|accessible|step[-\s]?free)\b/.test(lower);
  const mentionsRelax =
    /\b(relax|remove|drop|skip|ignore|optional|flexible|medium|not\s+required|don'?t\s+need|without|turn\s+off|disable|any\s+access)\b/.test(
      lower
    );
  return mentionsAccess && mentionsRelax;
}

function detectRelaxDistanceIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const mentionsDistance = /\b(distance|max(?:imum)?\s+distance|travel\s+distance)\b/.test(lower);
  const mentionsRelax = /\b(relax|remove|drop|skip|ignore|optional|flexible|clear|without)\b/.test(lower);
  return mentionsDistance && mentionsRelax;
}

function detectPriorityUpdate(
  text: string
): Array<{ field: keyof UserPriorityConfig; level: PreferencePriority }> {
  const updates: Array<{
    field: keyof UserPriorityConfig;
    level: PreferencePriority;
  }> = [];

  const fieldPatterns: Array<{
    field: keyof UserPriorityConfig;
    regex: RegExp;
  }> = [
    { field: "waste", regex: /\b(waste|recycling|materials?|items?)\b/i },
    { field: "locality", regex: /\b(area|locality|location|neighborhood)\b/i },
    { field: "preferredDays", regex: /\b(days?)\b/i },
    { field: "preferredHours", regex: /\b(hours?|time|timing)\b/i },
    { field: "schedule", regex: /\b(schedule)\b/i },
    { field: "distance", regex: /\b(distance|travel|closer|nearness)\b/i },
    {
      field: "accessibility",
      regex: /\b(wheelchair|accessibility|accessible)\b/i,
    },
    { field: "extras", regex: /\b(staffed|bulk|shaded|other\s+preferences?|extras?)\b/i },
  ];

  // Split by comma/"and" clauses so multiple priority tweaks work cleanly.
  const clauses = text.split(/(?:,|\band\b|;)/i);
  for (const clause of clauses) {
    const matchedLevel = PRIORITY_LEVELS.find((lvl) =>
      new RegExp(`\\b${lvl}\\b`, "i").test(clause)
    );
    if (!matchedLevel) continue;

    for (const { field, regex } of fieldPatterns) {
      if (regex.test(clause)) {
        updates.push({ field, level: matchedLevel });
      }
    }
  }

  return updates;
}

/**
 * Pure, deterministic conversational requirement updater that preserves all
 * existing context and requires explicit user confirmation before relaxing
 * critical accessibility requirements.
 */
export function applyConversationalUpdate(
  currentRequirements: UserServiceRequirements,
  currentCadence: PlanCadence,
  message: string,
  options: ConversationalUpdateOptions = {}
): ConversationalUpdateResult {
  const trimmed = message.trim();
  const nextReq = cloneRequirements(currentRequirements);
  let nextCadence: PlanCadence = currentCadence;
  const changesApplied: string[] = [];

  if (!trimmed) {
    return {
      applied: false,
      requiresConfirmation: false,
      updatedRequirements: currentRequirements,
      updatedCadence: currentCadence,
      changesApplied: [],
      summary: "Please enter a short update, like \"Try Madhurawada\" or \"Monthly plan\".",
    };
  }

  // Gate 1: NEVER silently relax critical accessibility requirements!
  const isAccessibilityCurrentlyCritical =
    nextReq.mandatory.requireWheelchairAccessible === true ||
    nextReq.mandatory.requireStepFreeEntry === true ||
    nextReq.mandatory.requireAccessiblePathways === true ||
    nextReq.mandatory.requireAccessibleRestroom === true ||
    nextReq.mandatory.requireAccessibleParking === true ||
    nextReq.mandatory.requireTactilePaving === true ||
    nextReq.mandatory.requireSeatingAvailable === true ||
    nextReq.mandatory.requireAssistanceAvailable === true;

  if (
    isAccessibilityCurrentlyCritical &&
    detectRelaxAccessibilityIntent(trimmed) &&
    !options.confirmRelaxation
  ) {
    return {
      applied: false,
      requiresConfirmation: true,
      pendingConfirmation: {
        id: "relax-accessibility",
        constraint: "wheelchairAccessible",
        message:
          "Relaxing a critical accessibility requirement may show locations that are not wheelchair-friendly or have unverified access. Do you want to continue?",
        previousValue: "Critical (must-have)",
        proposedValue: "Flexible / not required",
      },
      updatedRequirements: currentRequirements,
      updatedCadence: currentCadence,
      changesApplied: [],
      summary:
        "Confirmation required before relaxing your critical accessibility requirement.",
    };
  }

  if (
    isAccessibilityCurrentlyCritical &&
    detectRelaxAccessibilityIntent(trimmed) &&
    options.confirmRelaxation
  ) {
    if (/\bwheelchair\b/i.test(trimmed)) {
      nextReq.mandatory.requireWheelchairAccessible = undefined;
      delete nextReq.mandatory.requireWheelchairAccessible;
      changesApplied.push("Wheelchair-friendly requirement relaxed (confirmed by user)");
    } else if (/\bstep[-\s]?free\b/i.test(trimmed)) {
      delete nextReq.mandatory.requireStepFreeEntry;
      changesApplied.push("Step-free entrance requirement relaxed (confirmed by user)");
    } else {
      delete nextReq.mandatory.requireWheelchairAccessible;
      delete nextReq.mandatory.requireStepFreeEntry;
      delete nextReq.mandatory.requireAccessiblePathways;
      delete nextReq.mandatory.requireAccessibleRestroom;
      delete nextReq.mandatory.requireAccessibleParking;
      delete nextReq.mandatory.requireTactilePaving;
      delete nextReq.mandatory.requireSeatingAvailable;
      delete nextReq.mandatory.requireAssistanceAvailable;
      if (nextReq.priorities) {
        nextReq.priorities.accessibility = "flexible";
      }
      changesApplied.push("Accessibility requirements relaxed to flexible (confirmed by user)");
    }
  } else if (
    /\b(require|must\s+be|need)\s+wheelchair\b|\bwheelchair\s+(?:is\s+)?critical\b/i.test(
      trimmed
    )
  ) {
    nextReq.mandatory.requireWheelchairAccessible = true;
    if (nextReq.priorities) {
      nextReq.priorities.accessibility = "critical";
    }
    changesApplied.push("Set wheelchair-friendly access as a critical requirement");
  }

  // Gate 2: NEVER silently relax a Critical maximum travel distance requirement!
  const isDistanceCurrentlyCritical =
    nextReq.mandatory.maxSimulatedDistanceKm !== undefined &&
    nextReq.priorities?.distance === "critical";

  if (
    isDistanceCurrentlyCritical &&
    detectRelaxDistanceIntent(trimmed) &&
    !options.confirmRelaxation
  ) {
    return {
      applied: false,
      requiresConfirmation: true,
      pendingConfirmation: {
        id: "relax-distance",
        constraint: "distance",
        message:
          "Your maximum travel distance is a critical requirement. Relaxing it may show services beyond your selected limit. Continue?",
        previousValue: `Critical (max ${nextReq.mandatory.maxSimulatedDistanceKm} km simulated)`,
        proposedValue: "Flexible (no hard distance limit)",
      },
      updatedRequirements: currentRequirements,
      updatedCadence: currentCadence,
      changesApplied: [],
      summary:
        "Confirmation required before relaxing your critical maximum travel distance.",
    };
  }

  if (
    isDistanceCurrentlyCritical &&
    detectRelaxDistanceIntent(trimmed) &&
    options.confirmRelaxation
  ) {
    delete nextReq.mandatory.maxSimulatedDistanceKm;
    if (nextReq.priorities) {
      nextReq.priorities.distance = "flexible";
    }
    changesApplied.push("Maximum travel distance relaxed to flexible (confirmed by user)");
  }

  // Locality update.
  if (/\bany\s+(?:area|locality|location)\b/i.test(trimmed)) {
    delete nextReq.flexible.preferredLocality;
    changesApplied.push("Expanded search to any Visakhapatnam area");
  } else {
    for (const loc of LOCALITIES) {
      if (new RegExp(`\\b${loc}\\b`, "i").test(trimmed)) {
        nextReq.flexible.preferredLocality = loc as Locality;
        changesApplied.push(`Changed preferred area to ${loc}`);
        break;
      }
    }
  }

  // Nearby areas toggle.
  if (/\bno\s+nearby\b|\bonly\s+(?:my|this)\s+area\b|\bexact\s+area\b/i.test(trimmed)) {
    nextReq.flexible.allowNearbyLocalities = false;
    changesApplied.push("Limited results to your selected area only");
  } else if (/\ballow\s+nearby\b|\binclude\s+nearby\b|\bnearby\s+ok\b/i.test(trimmed)) {
    nextReq.flexible.allowNearbyLocalities = true;
    changesApplied.push("Enabled nearby area alternatives");
  }

  // Plan cadence update.
  if (/\bmonthly\b/i.test(trimmed)) {
    nextCadence = "monthly";
    changesApplied.push("Switched to a monthly plan");
  } else if (/\bweekly\b/i.test(trimmed)) {
    nextCadence = "weekly";
    changesApplied.push("Switched to a weekly plan");
  }

  // Days update.
  const mentionedDays: DayOfWeek[] = DAYS_OF_WEEK.filter((day) =>
    new RegExp(`\\b${day}\\b|\\b${day.slice(0, 3)}\\b`, "i").test(trimmed)
  );
  if (/\bany\s+day\b/i.test(trimmed)) {
    delete nextReq.flexible.preferredDays;
    delete nextReq.mandatory.mustBeOpenOnDays;
    changesApplied.push("Cleared day restrictions (any open day)");
  } else if (mentionedDays.length > 0) {
    nextReq.flexible.preferredDays = mentionedDays;
    changesApplied.push(
      `Updated preferred day(s) to ${mentionedDays.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ")}`
    );
  }

  // Time preset update.
  if (/\bany\s+time\b/i.test(trimmed)) {
    delete nextReq.flexible.preferredTimeWindow;
    changesApplied.push("Cleared preferred time window");
  } else if (/\bmorning\b/i.test(trimmed)) {
    nextReq.flexible.preferredTimeWindow = {
      startTime: "06:00",
      endTime: "12:00",
    };
    changesApplied.push("Updated preferred time to Morning (06:00–12:00)");
  } else if (/\bafternoon\b/i.test(trimmed)) {
    nextReq.flexible.preferredTimeWindow = {
      startTime: "12:00",
      endTime: "17:00",
    };
    changesApplied.push("Updated preferred time to Afternoon (12:00–17:00)");
  } else if (/\bevening\b/i.test(trimmed)) {
    nextReq.flexible.preferredTimeWindow = {
      startTime: "17:00",
      endTime: "20:30",
    };
    changesApplied.push("Updated preferred time to Evening (17:00–20:30)");
  }

  // Max distance update (only used when simulated distance data is available).
  if (/\bno\s+distance\s+limit\b|\bclear\s+distance\b/i.test(trimmed)) {
    delete nextReq.mandatory.maxSimulatedDistanceKm;
    changesApplied.push("Removed maximum distance limit");
  } else {
    const distMatch = trimmed.match(
      /(?:within|max(?:imum)?|under)\s+(\d+(?:\.\d+)?)\s*km/i
    );
    if (distMatch) {
      const km = Number(distMatch[1]);
      if (Number.isFinite(km) && km > 0 && km <= 100) {
        nextReq.mandatory.maxSimulatedDistanceKm = km;
        changesApplied.push(`Set maximum simulated distance to ${km} km`);
      }
    }
  }

  // Waste material additions / removals (preserving existing items!).
  const isRemove = /\b(remove|without|exclude|drop)\b/i.test(trimmed);
  const currentRec = new Set<RecyclableMaterial>(
    nextReq.mandatory.requiredRecyclableMaterials ?? []
  );
  const currentOrg = new Set<OrganicWasteCategory>(
    nextReq.mandatory.requiredOrganicWaste ?? []
  );
  const wasteTouched: string[] = [];

  for (const { pattern, material } of RECYCLABLE_KEYWORDS) {
    if (pattern.test(trimmed)) {
      if (isRemove) {
        if (currentRec.delete(material)) {
          wasteTouched.push(`removed ${material}`);
        }
      } else if (!currentRec.has(material)) {
        currentRec.add(material);
        wasteTouched.push(`added ${material}`);
      }
    }
  }

  for (const { pattern, material } of ORGANIC_KEYWORDS) {
    if (pattern.test(trimmed)) {
      if (isRemove) {
        if (currentOrg.delete(material)) {
          wasteTouched.push(`removed ${material}`);
        }
      } else if (!currentOrg.has(material)) {
        currentOrg.add(material);
        wasteTouched.push(`added ${material}`);
      }
    }
  }

  if (wasteTouched.length > 0) {
    if (currentRec.size > 0) {
      nextReq.mandatory.requiredRecyclableMaterials = Array.from(currentRec);
    } else {
      delete nextReq.mandatory.requiredRecyclableMaterials;
    }
    if (currentOrg.size > 0) {
      nextReq.mandatory.requiredOrganicWaste = Array.from(currentOrg);
    } else {
      delete nextReq.mandatory.requiredOrganicWaste;
    }
    changesApplied.push(`Updated waste items (${wasteTouched.join(", ")})`);
  }

  // Priority level updates (excluding accessibility relaxation already gated above).
  const priorityUpdates = detectPriorityUpdate(trimmed);
  for (const upd of priorityUpdates) {
    if (upd.field === "accessibility" && upd.level !== "critical" && !options.confirmRelaxation && isAccessibilityCurrentlyCritical) {
      continue;
    }
    if (nextReq.priorities) {
      nextReq.priorities[upd.field] = upd.level;
      changesApplied.push(`Set ${upd.field} priority to ${upd.level}`);
    }
  }

  if (changesApplied.length === 0) {
    return {
      applied: false,
      requiresConfirmation: false,
      updatedRequirements: currentRequirements,
      updatedCadence: currentCadence,
      changesApplied: [],
      summary:
        "I didn't recognize a requirement change. Try phrases like \"Try Madhurawada\", \"Also recycle glass\", \"Only Sunday morning\", \"Make schedule critical\", or \"Monthly plan\".",
    };
  }

  return {
    applied: true,
    requiresConfirmation: false,
    updatedRequirements: nextReq,
    updatedCadence: nextCadence,
    changesApplied,
    summary: `Updated: ${changesApplied.join("; ")}.`,
  };
}
