import type { ServiceCategory } from "@/types/services";

const CUSTOM_LABELS: Record<string, string> = {
  plastic_pet: "PET Plastic",
  plastic_hdpe: "HDPE Plastic",
  e_waste: "E-Waste",
  bulbs_cfl: "Bulbs / CFL",
  aluminum_cans: "Aluminum Cans",
  steel_cans: "Steel Cans",
  metal_scrap: "Metal Scrap",
  kitchen_scraps: "Kitchen Scraps",
  vegetable_peels: "Vegetable Peels",
  fruit_waste: "Fruit Waste",
  coffee_grounds: "Coffee Grounds",
  tea_leaves: "Tea Leaves",
  garden_trimmings: "Garden Trimmings",
  dry_leaves: "Dry Leaves",
  shredded_paper: "Shredded Paper",
  coconut_shells: "Coconut Shells",
  recycling_point: "Recycling Point",
  composting_hub: "Composting Hub",
  park: "Public Park",
  staffed_counter: "Staffed Counter",
  self_service_bin: "Self-Service Bin",
  hybrid: "Hybrid Drop-Off",
  staffed_drop_off: "Staffed Drop-Off",
  scheduled_intake: "Scheduled Intake",
  aerobic_pit: "Aerobic Pit",
  vermicomposting: "Vermicomposting",
  tumbler: "Tumbler",
  community_windrow: "Community Windrow",
};

export function formatTokenLabel(token: string): string {
  if (CUSTOM_LABELS[token]) return CUSTOM_LABELS[token];
  return token
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function getCategoryBadgeClasses(category: ServiceCategory): string {
  if (category === "recycling_point") {
    return "border-emerald-200 bg-emerald-50 text-emerald-900";
  }
  if (category === "composting_hub") {
    return "border-lime-300 bg-lime-50 text-lime-900";
  }
  return "border-teal-200 bg-teal-50 text-teal-900";
}
