import rawGreenServices from "@/data/green_services.json";
import rawLocalityMap from "@/data/locality_map.json";
import type {
  GreenService,
  Locality,
  LocalityMap,
  ServiceCategory,
} from "@/types/services";
import { LOCALITIES, SERVICE_CATEGORIES } from "@/types/services";
import {
  GreenServicesDatasetSchema,
  LocalityMapSchema,
} from "@/lib/validation/schemas";

export function getGreenServices(): GreenService[] {
  return GreenServicesDatasetSchema.parse(rawGreenServices);
}

export function getLocalityMap(): LocalityMap {
  return LocalityMapSchema.parse(rawLocalityMap);
}

export function getCategoryCounts(
  services: GreenService[]
): Record<ServiceCategory, number> {
  const counts: Record<ServiceCategory, number> = {
    recycling_point: 0,
    composting_hub: 0,
    park: 0,
  };
  for (const service of services) {
    if (SERVICE_CATEGORIES.includes(service.category)) {
      counts[service.category] += 1;
    }
  }
  return counts;
}

export function getLocalityCounts(
  services: GreenService[]
): Record<Locality, number> {
  const counts: Record<Locality, number> = {
    "MVP Colony": 0,
    Seethammadhara: 0,
    Madhurawada: 0,
    Gajuwaka: 0,
    "Dwaraka Nagar": 0,
    Pendurthi: 0,
  };
  for (const service of services) {
    if (LOCALITIES.includes(service.locality)) {
      counts[service.locality] += 1;
    }
  }
  return counts;
}
