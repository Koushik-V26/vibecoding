import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getGreenServices } from "@/lib/utils/dataset";
import { matchGreenServices } from "@/lib/tools/directoryMatcher";
import { getActiveLlmConfig } from "@/lib/agent/llmProvider";
import { runGreenServicesAgent } from "@/lib/agent/agentOrchestrator";
import type { AgentRequestPayload } from "@/types/agent";

const SAMPLE_REQ: AgentRequestPayload = {
  requirements: {
    mandatory: {
      category: "recycling_point",
      requiredRecyclableMaterials: ["paper"],
      requireWheelchairAccessible: true,
    },
    flexible: {
      preferredLocality: "MVP Colony",
      allowNearbyLocalities: true,
    },
  },
  planOptions: { cadence: "weekly" },
};

describe("UI Modification: Parks Disposal Filter Removal & Groq AI Status", () => {
  it("1. removes Parks from the disposal category selector while keeping All services, Recycling, and Composting", () => {
    const src = readFileSync(
      path.resolve(process.cwd(), "src/components/RequirementsPanel.tsx"),
      "utf8"
    );
    expect(src).toContain('label: "All services"');
    expect(src).toContain('label: "Recycling"');
    expect(src).toContain('label: "Composting"');
    expect(src).not.toContain('label: "Parks"');
    expect(src).not.toContain('value: "park"');
    expect(src).not.toContain('form.category === "park"');
  });

  it("2, 3 & 4. All services, Recycling, and Composting filters work accurately and exclude parks from waste disposal", () => {
    const allWaste = matchGreenServices({
      mandatory: { requiredRecyclableMaterials: ["paper"] },
      flexible: { preferredLocality: "MVP Colony", allowNearbyLocalities: true },
    });
    expect(allWaste.recommendations.length).toBeGreaterThan(0);
    expect(allWaste.recommendations.every((r) => r.category !== "park")).toBe(
      true
    );

    const recyclingOnly = matchGreenServices({
      mandatory: {
        category: "recycling_point",
        requiredRecyclableMaterials: ["plastic_pet"],
      },
      flexible: { preferredLocality: "MVP Colony", allowNearbyLocalities: true },
    });
    expect(recyclingOnly.recommendations.length).toBeGreaterThan(0);
    expect(
      recyclingOnly.recommendations.every((r) => r.category === "recycling_point")
    ).toBe(true);

    const compostingOnly = matchGreenServices({
      mandatory: {
        category: "composting_hub",
        requiredOrganicWaste: ["kitchen_scraps"],
      },
      flexible: { preferredLocality: "MVP Colony", allowNearbyLocalities: true },
    });
    expect(compostingOnly.recommendations.length).toBeGreaterThan(0);
    expect(
      compostingOnly.recommendations.every((r) => r.category === "composting_hub")
    ).toBe(true);
  });

  it("5. preserves all 15 park records in green_services.json and keeps park discovery intact", () => {
    const parks = getGreenServices().filter((s) => s.category === "park");
    expect(parks).toHaveLength(15);

    const parkSearch = matchGreenServices({
      mandatory: { category: "park", requireWheelchairAccessible: true },
      flexible: { preferredLocality: "MVP Colony" },
    });
    expect(parkSearch.recommendations.length).toBeGreaterThan(0);
    expect(parkSearch.recommendations.every((r) => r.category === "park")).toBe(
      true
    );
  });

  it("6, 7 & 10. defaults to Groq, displays 'Groq AI Configured' pre-call, and prevents ambient OpenRouter key from overriding Groq", () => {
    const cfg = getActiveLlmConfig({
      GROQ_API_KEY: "gsk_test_only",
      OPENROUTER_API_KEY: "sk-or-should-not-override",
    } as unknown as NodeJS.ProcessEnv);
    expect(cfg.provider).toBe("groq");
    expect(cfg.model).toBe("openai/gpt-oss-120b");
    expect(cfg.configured).toBe(true);
    expect(cfg.modeLabel).toBe("Groq AI Configured");
    // Must NEVER claim Connected from key presence alone!
    expect(cfg.modeLabel).not.toContain("Connected");

    const noProviderSet = getActiveLlmConfig({
      OPENROUTER_API_KEY: "sk-or-ambient-only",
    } as unknown as NodeJS.ProcessEnv);
    expect(noProviderSet.provider).toBe("groq");
    expect(noProviderSet.configured).toBe(false);
    expect(noProviderSet.modeLabel).toBe("Local Demo Mode — AI not connected");
  });

  it("8. displays 'Groq AI Connected' only after a genuine successful Groq tool-calling execution", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_m1",
                      type: "function",
                      function: {
                        name: "match_green_services",
                        arguments: JSON.stringify({
                          requirements: SAMPLE_REQ.requirements,
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_p1",
                      type: "function",
                      function: {
                        name: "build_service_plan",
                        arguments: JSON.stringify({
                          options: { cadence: "weekly" },
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: "Matched accessible paper recycling points.",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const res = await runGreenServicesAgent(SAMPLE_REQ, {
      groqConfig: {
        provider: "groq",
        apiKey: "gsk_fake_key",
        model: "openai/gpt-oss-120b",
        configured: true,
      },
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe("ai_connected");
    expect(res.provider).toBe("groq");
    expect(res.modeLabel).toBe("Groq AI Connected");
    expect(res.toolCallsExecuted.map((t) => t.source)).toEqual([
      "groq_tool_call",
      "groq_tool_call",
    ]);
  });

  it("9. displays 'Local Demo Mode — AI not connected' when Groq is missing or unavailable", async () => {
    const missing = await runGreenServicesAgent(SAMPLE_REQ, {
      groqConfig: {
        provider: "groq",
        apiKey: null,
        model: "openai/gpt-oss-120b",
        configured: false,
      },
    });
    expect(missing.mode).toBe("local_demo");
    expect(missing.modeLabel).toBe("Local Demo Mode — AI not connected");

    const failed = await runGreenServicesAgent(SAMPLE_REQ, {
      groqConfig: {
        provider: "groq",
        apiKey: "gsk_fake_key",
        model: "openai/gpt-oss-120b",
        configured: true,
      },
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response("{}", { status: 503 })),
    });
    expect(failed.mode).toBe("local_demo");
    expect(failed.modeLabel).toBe("Local Demo Mode — AI not connected");
  });
});
