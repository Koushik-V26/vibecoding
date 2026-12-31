import { describe, expect, it, vi } from "vitest";
import { getGreenServices } from "@/lib/utils/dataset";
import { buildSimulatedDistanceMap } from "@/lib/utils/simulatedDistances";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { applyConversationalUpdate } from "@/lib/agent/conversationUpdater";
import { runGreenServicesAgent } from "@/lib/agent/agentOrchestrator";
import type { UserServiceRequirements } from "@/types/services";

describe("Final Polish: Independent Schedule Priorities, Distance Confirm, Extras & Groq 429", () => {
  const realServices = getGreenServices();

  it("enforces independent Critical preferredDays and preferredHours gates separately", () => {
    // REC-001 in MVP Colony is Mon-Sat 08:00-18:00 (Sat 09:00-15:00), closed Sunday.
    // REC-002 in MVP Colony is Tue-Sun 10:00-19:00.
    // Make preferredDays=Critical (Sunday), preferredHours=Flexible (08:00-09:00):
    // -> REC-001 MUST be excluded (closed Sunday), REC-002 MUST stay eligible (open Sunday, hours flexible!).
    const dayCriticalOnly = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["sunday"],
        preferredTimeWindow: { startTime: "08:00", endTime: "09:00" },
      },
      priorities: {
        waste: "critical",
        locality: "high",
        schedule: "medium",
        preferredDays: "critical",
        preferredHours: "flexible",
        accessibility: "critical",
        distance: "flexible",
      },
    });
    expect(dayCriticalOnly.recommendations.map((r) => r.serviceId)).toEqual([
      "REC-032",
      "REC-002",
    ]);
    expect(
      dayCriticalOnly.excludedServices.some((e) => e.serviceId === "REC-001")
    ).toBe(true);
    expect(
      dayCriticalOnly.excludedServices.some((e) => e.serviceId === "REC-031")
    ).toBe(true);

    // Flip: preferredDays=Flexible (Sunday), preferredHours=Critical (08:00-09:00):
    // -> REC-001 (08:00-18:00 Mon-Sat) and REC-032 (07:00-12:30 Sun) overlap 08:00-09:00 so stay eligible!
    // -> REC-002 (10:00-19:00) and REC-031 (16:30-20:30) do NOT overlap -> MUST be excluded!
    const hoursCriticalOnly = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: false,
        preferredDays: ["sunday"],
        preferredTimeWindow: { startTime: "08:00", endTime: "09:00" },
      },
      priorities: {
        waste: "critical",
        locality: "high",
        schedule: "medium",
        preferredDays: "flexible",
        preferredHours: "critical",
        accessibility: "critical",
        distance: "flexible",
      },
    });
    expect(hoursCriticalOnly.recommendations.map((r) => r.serviceId)).toEqual([
      "REC-032",
      "REC-001",
    ]);
    expect(
      hoursCriticalOnly.excludedServices.some((e) => e.serviceId === "REC-002")
    ).toBe(true);
    expect(
      hoursCriticalOnly.excludedServices.some((e) => e.serviceId === "REC-031")
    ).toBe(true);
  });

  it("requires explicit confirmation before relaxing a Critical distance limit", () => {
    const req: UserServiceRequirements = {
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        maxSimulatedDistanceKm: 2,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
      },
      priorities: {
        waste: "critical",
        locality: "high",
        schedule: "medium",
        accessibility: "critical",
        distance: "critical",
      },
    };

    const gated = applyConversationalUpdate(
      req,
      "weekly",
      "Relax distance limit"
    );
    expect(gated.applied).toBe(false);
    expect(gated.requiresConfirmation).toBe(true);
    expect(gated.pendingConfirmation?.constraint).toBe("distance");
    expect(gated.pendingConfirmation?.message).toBe(
      "Your maximum travel distance is a critical requirement. Relaxing it may show services beyond your selected limit. Continue?"
    );
    expect(gated.updatedRequirements.mandatory.maxSimulatedDistanceKm).toBe(2);

    const confirmed = applyConversationalUpdate(
      req,
      "weekly",
      "Relax distance limit",
      { confirmRelaxation: true }
    );
    expect(confirmed.applied).toBe(true);
    expect(
      confirmed.updatedRequirements.mandatory.maxSimulatedDistanceKm
    ).toBeUndefined();
    expect(confirmed.updatedRequirements.priorities?.distance).toBe("flexible");

    const distMap = buildSimulatedDistanceMap("MVP Colony", realServices);
    const before = matchGreenServices(req, { distanceMap: distMap });
    const after = matchGreenServices(confirmed.updatedRequirements, {
      distanceMap: distMap,
    });
    expect(after.recommendations.length).toBeGreaterThan(
      before.recommendations.length
    );
  });

  it("supports genuinely backed secondary preferences (staffed, bulk, shaded) with Critical or soft priority", () => {
    const soft = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferBulkDropOff: true,
      },
      priorities: {
        waste: "critical",
        locality: "medium",
        schedule: "flexible",
        accessibility: "critical",
        distance: "flexible",
        extras: "high",
      },
    });
    expect(soft.recommendations[0].scoreBreakdown.explanation).toMatch(
      /other prefs/i
    );

    const criticalBulk = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["paper"],
        requireWheelchairAccessible: true,
      },
      flexible: {
        preferredLocality: "MVP Colony",
        allowNearbyLocalities: true,
        preferBulkDropOff: true,
      },
      priorities: {
        waste: "critical",
        locality: "medium",
        schedule: "flexible",
        accessibility: "critical",
        distance: "flexible",
        extras: "critical",
      },
    });
    // REC-001 has bulkDropOffAvailable=false -> MUST be excluded when extras=critical!
    expect(
      criticalBulk.recommendations.some((r) => r.serviceId === "REC-001")
    ).toBe(false);
    expect(
      criticalBulk.excludedServices.some((e) => e.serviceId === "REC-001")
    ).toBe(true);
  });

  it("handles Groq HTTP 429 cleanly with friendly message, respects Retry-After, avoids retry loops, and falls back honestly", async () => {
    const longRetryFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Rate limit" } }), {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "retry-after": "15",
        },
      })
    );

    const result = await runGreenServicesAgent(
      {
        requirements: {
          mandatory: { requiredRecyclableMaterials: ["paper"] },
          flexible: { preferredLocality: "MVP Colony" },
        },
      },
      {
        groqConfig: {
          provider: "groq",
          apiKey: "gsk_test_fake",
          model: "openai/gpt-oss-120b",
          configured: true,
        },
        fetchImpl: longRetryFetch,
      }
    );

    // Must NOT loop/retry when Retry-After is long (15s > 3s cap).
    expect(longRetryFetch).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("local_demo");
    expect(result.modeLabel).toBe("Local Demo Mode — AI not connected");
    expect(result.connectionWarning).toMatch(/temporarily busy/i);
    expect(result.connectionWarning).toMatch(/15s/i);
    expect(result.toolCallsExecuted.every((t) => t.source === "local_demo")).toBe(
      true
    );
  });

  it("performs at most ONE bounded retry when Retry-After is short (<= 3s)", async () => {
    const shortRetryFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Rate limit" } }), {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "retry-after": "1",
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Still limited" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        })
      );

    const result = await runGreenServicesAgent(
      {
        requirements: {
          mandatory: { requiredRecyclableMaterials: ["paper"] },
          flexible: { preferredLocality: "MVP Colony" },
        },
      },
      {
        groqConfig: {
          provider: "groq",
          apiKey: "gsk_test_fake",
          model: "openai/gpt-oss-120b",
          configured: true,
        },
        fetchImpl: shortRetryFetch,
      }
    );

    expect(shortRetryFetch).toHaveBeenCalledTimes(2);
    expect(result.mode).toBe("local_demo");
    expect(result.connectionWarning).toMatch(/temporarily busy/i);
  });
});
