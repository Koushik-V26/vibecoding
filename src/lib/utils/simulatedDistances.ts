import type { GreenService, Locality } from "@/types/services";

export const SIMULATED_DISTANCE_DISCLAIMER =
  "Illustrative simulated distance metadata for demonstration only — not measured, GPS-derived, or verified real-world distances.";

/**
 * Deterministic, purely illustrative distance offsets between supported localities.
 * Zero real-world GPS coordinates, street addresses, or travel times are represented.
 */
const ILLUSTRATIVE_LOCALITY_BANDS_KM: Record<Locality, Record<Locality, number>> = {
  "MVP Colony": {
    "MVP Colony": 1.2,
    Seethammadhara: 3.1,
    "Dwaraka Nagar": 4.0,
    Madhurawada: 7.4,
    Gajuwaka: 9.8,
    Pendurthi: 11.2,
  },
  Seethammadhara: {
    Seethammadhara: 1.3,
    "MVP Colony": 3.1,
    "Dwaraka Nagar": 2.9,
    Madhurawada: 6.8,
    Gajuwaka: 8.9,
    Pendurthi: 10.4,
  },
  Madhurawada: {
    Madhurawada: 1.5,
    "MVP Colony": 7.4,
    Seethammadhara: 6.8,
    Pendurthi: 8.6,
    "Dwaraka Nagar": 8.8,
    Gajuwaka: 13.5,
  },
  Gajuwaka: {
    Gajuwaka: 1.4,
    "Dwaraka Nagar": 6.4,
    Pendurthi: 7.9,
    Seethammadhara: 8.9,
    "MVP Colony": 9.8,
    Madhurawada: 13.5,
  },
  "Dwaraka Nagar": {
    "Dwaraka Nagar": 1.1,
    Seethammadhara: 2.9,
    "MVP Colony": 4.0,
    Gajuwaka: 6.4,
    Madhurawada: 8.8,
    Pendurthi: 9.5,
  },
  Pendurthi: {
    Pendurthi: 1.6,
    Gajuwaka: 7.9,
    Madhurawada: 8.6,
    "Dwaraka Nagar": 9.5,
    Seethammadhara: 10.4,
    "MVP Colony": 11.2,
  },
};

function getDeterministicOffsetKm(serviceId: string): number {
  const digits = Number(serviceId.replace(/\D/g, "")) || 0;
  // Deterministic 0.0–0.9 km variation so services within the same area differ cleanly.
  return ((digits * 3) % 10) * 0.1;
}

/**
 * Generates deterministic illustrative `simulatedDistanceKm` values keyed by
 * service ID relative to a preferred locality. Always clearly flagged as simulated.
 */
export function buildSimulatedDistanceMap(
  preferredLocality: Locality,
  services: GreenService[]
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const service of services) {
    const base =
      ILLUSTRATIVE_LOCALITY_BANDS_KM[preferredLocality]?.[service.locality] ??
      5.0;
    const value = Number((base + getDeterministicOffsetKm(service.id)).toFixed(1));
    map[service.id] = value;
  }
  return map;
}
