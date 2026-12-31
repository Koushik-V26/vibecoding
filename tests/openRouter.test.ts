import { describe, expect, it, vi } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import {
  OPENROUTER_APP_TITLE,
  OPENROUTER_CHAT_COMPLETIONS_URL,
  OpenRouterClientError,
  callOpenRouterChatCompletions,
  type OpenRouterConfig,
} from "@/lib/agent/openRouterClient";
import { getActiveLlmConfig } from "@/lib/agent/llmProvider";
import { runGreenServicesAgent } from "@/lib/agent/agentOrchestrator";
import type { AgentRequestPayload } from "@/types/agent";

const MOCK_OPENROUTER_CONFIG: OpenRouterConfig = {
  provider: "openrouter",
  apiKey: "sk-or-v1-test-fake-secret-never-leak",
  model: "openai/gpt-oss-120b",
  configured: true,
  appUrl: "https://green-services.example",
};

const SAMPLE_REQUEST: AgentRequestPayload = {
  requirements: {
    mandatory: {
      requiredRecyclableMaterials: ["paper", "glass", "e_waste"],
      requiredOrganicWaste: ["kitchen_scraps"],
      requireWheelchairAccessible: true,
    },
    flexible: {
      preferredLocality: "MVP Colony",
      allowNearbyLocalities: true,
      preferredDays: ["sunday"],
      preferredTimeWindow: { startTime: "09:00", endTime: "12:00" },
    },
  },
  planOptions: { cadence: "weekly" },
};

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("OpenRouter Provider Migration & Tool Calling", () => {
  it("1 & 2. sends Authorization Bearer, attribution headers, provider.require_parameters, and handles ordinary completion", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        model: "openai/gpt-oss-120b",
        choices: [
          {
            index: 0,
            finish_reason: "stop",
            message: { role: "assistant", content: "Hello from OpenRouter." },
          },
        ],
      })
    );

    const res = await callOpenRouterChatCompletions({
      apiKey: MOCK_OPENROUTER_CONFIG.apiKey!,
      model: MOCK_OPENROUTER_CONFIG.model,
      messages: [{ role: "user", content: "Hi" }],
      appUrl: MOCK_OPENROUTER_CONFIG.appUrl,
      fetchImpl: mockFetch,
    });

    expect(res.choices[0].message.content).toBe("Hello from OpenRouter.");
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(OPENROUTER_CHAT_COMPLETIONS_URL);
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${MOCK_OPENROUTER_CONFIG.apiKey}`);
    expect(headers["X-OpenRouter-Title"]).toBe(OPENROUTER_APP_TITLE);
    expect(headers["HTTP-Referer"]).toBe("https://green-services.example");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("3, 4, 5 & 6. executes match_green_services and build_service_plan with exact tool_call_id matching and require_parameters", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      // Turn 1: matcher tool call
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "or_call_match_001",
                    type: "function",
                    function: {
                      name: "match_green_services",
                      arguments: JSON.stringify({
                        requirements: SAMPLE_REQUEST.requirements,
                      }),
                    },
                  },
                ],
              },
            },
          ],
        })
      )
      // Turn 2: planner tool call
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "or_call_plan_002",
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
        })
      )
      // Turn 3: grounded final answer
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: {
                role: "assistant",
                content:
                  "Found eligible wheelchair-accessible fictional sample options and built a 2-visit weekly Sunday plan.",
              },
            },
          ],
        })
      );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      openRouterConfig: MOCK_OPENROUTER_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    // Verify provider.require_parameters was requested for tool calling.
    const firstBody = JSON.parse(String(mockFetch.mock.calls[0][1]?.body));
    expect(firstBody.provider).toEqual({ require_parameters: true });
    expect(firstBody.model).toBe("openai/gpt-oss-120b");

    // Verify tool_call_id matching in turn 2 and turn 3.
    const secondBody = JSON.parse(String(mockFetch.mock.calls[1][1]?.body));
    const matchToolReply = secondBody.messages.find(
      (m: { role: string; tool_call_id?: string }) =>
        m.role === "tool" && m.tool_call_id === "or_call_match_001"
    );
    expect(matchToolReply).toBeDefined();
    expect(matchToolReply.content).toContain("REC-012");
    expect(matchToolReply.content).toContain("CMP-001");

    const thirdBody = JSON.parse(String(mockFetch.mock.calls[2][1]?.body));
    const planToolReply = thirdBody.messages.find(
      (m: { role: string; tool_call_id?: string }) =>
        m.role === "tool" && m.tool_call_id === "or_call_plan_002"
    );
    expect(planToolReply).toBeDefined();

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("ai_connected");
    expect(result.modeLabel).toBe("OpenRouter AI Connected");
    expect(result.provider).toBe("openrouter");
    expect(result.model).toBe("openai/gpt-oss-120b");
    expect(result.toolCallsExecuted).toHaveLength(2);
    expect(result.toolCallsExecuted[0].source).toBe("openrouter_tool_call");
    expect(result.toolCallsExecuted[1].source).toBe("openrouter_tool_call");
  });

  it("7 & 16. rejects invalid tool arguments and preserves mandatory accessibility constraints", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "or_bad_1",
                    type: "function",
                    function: {
                      name: "match_green_services",
                      arguments: "{bad-json",
                    },
                  },
                ],
              },
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "or_drop_wc",
                    type: "function",
                    function: {
                      name: "match_green_services",
                      arguments: JSON.stringify({
                        requirements: {
                          mandatory: {
                            requiredRecyclableMaterials: ["glass"],
                            requireWheelchairAccessible: false,
                          },
                          flexible: { preferredLocality: "MVP Colony" },
                        },
                      }),
                    },
                  },
                ],
              },
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: "Returned accessible sample results only.",
              },
            },
          ],
        })
      );

    const result = await runGreenServicesAgent(
      {
        requirements: {
          mandatory: {
            requiredRecyclableMaterials: ["glass"],
            requireWheelchairAccessible: true,
          },
          flexible: { preferredLocality: "MVP Colony" },
        },
      },
      { openRouterConfig: MOCK_OPENROUTER_CONFIG, fetchImpl: mockFetch }
    );

    expect(result.toolCallsExecuted[0].argumentsValid).toBe(false);
    expect(result.toolCallsExecuted[1].argumentsValid).toBe(true);
    expect(
      result.matches.recommendations.every(
        (r) => r.accessibility.wheelchairAccessible === true
      )
    ).toBe(true);
    expect(
      result.matches.recommendations.some((r) => r.serviceId === "REC-003")
    ).toBe(false);
  });

  it("8, 14 & 15. falls back honestly to Local Demo Mode when OPENROUTER_API_KEY is missing without fabricating AI logs", async () => {
    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      openRouterConfig: {
        provider: "openrouter",
        apiKey: null,
        model: "openai/gpt-oss-120b",
        configured: false,
      },
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("local_demo");
    expect(result.modeLabel).toBe("Local Demo Mode — AI not connected");
    expect(result.provider).toBe("local");
    expect(result.connectionWarning).toMatch(/OPENROUTER_API_KEY/i);
    expect(
      result.toolCallsExecuted.every((t) => t.source === "local_demo")
    ).toBe(true);
  });

  it("9. handles HTTP 401 authentication failure cleanly without leaking key", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Unauthorized" } }, 401)
    );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      openRouterConfig: MOCK_OPENROUTER_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(result.mode).toBe("local_demo");
    expect(result.connectionWarning).toMatch(/AUTH_ERROR/i);
    expect(JSON.stringify(result)).not.toContain(
      MOCK_OPENROUTER_CONFIG.apiKey!
    );
  });

  it("10. handles HTTP 402 insufficient credits cleanly with fallback", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Insufficient credits" } }, 402)
    );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      openRouterConfig: MOCK_OPENROUTER_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(result.mode).toBe("local_demo");
    expect(result.connectionWarning).toMatch(/INSUFFICIENT_CREDITS/i);
  });

  it("11. handles HTTP 429 with Retry-After and avoids uncontrolled retry loops", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse(
        { error: { message: "Rate limited" } },
        429,
        { "retry-after": "12" }
      )
    );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      openRouterConfig: MOCK_OPENROUTER_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.mode).toBe("local_demo");
    expect(result.connectionWarning).toMatch(/RATE_LIMIT/i);
    expect(result.connectionWarning).toMatch(/12s/i);
  });

  it("12. handles provider timeout cleanly", async () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValueOnce(abortErr);

    await expect(
      callOpenRouterChatCompletions({
        apiKey: MOCK_OPENROUTER_CONFIG.apiKey!,
        model: MOCK_OPENROUTER_CONFIG.model,
        messages: [{ role: "user", content: "Hi" }],
        timeoutMs: 50,
        fetchImpl: mockFetch,
      })
    ).rejects.toMatchObject<Partial<OpenRouterClientError>>({
      code: "TIMEOUT",
    });
  });

  it("13. handles malformed API responses cleanly", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("not-json-at-all", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await expect(
      callOpenRouterChatCompletions({
        apiKey: MOCK_OPENROUTER_CONFIG.apiKey!,
        model: MOCK_OPENROUTER_CONFIG.model,
        messages: [{ role: "user", content: "Hi" }],
        fetchImpl: mockFetch,
      })
    ).rejects.toMatchObject<Partial<OpenRouterClientError>>({
      code: "INVALID_RESPONSE",
    });
  });

  it("17. defaults to Groq (ignoring ambient OpenRouter key) and keeps OpenRouter optional via explicit LLM_PROVIDER=openrouter", () => {
    const defaultCfg = getActiveLlmConfig({
      GROQ_API_KEY: "gsk-test",
      OPENROUTER_API_KEY: "sk-or-should-not-override",
    } as unknown as NodeJS.ProcessEnv);
    expect(defaultCfg.provider).toBe("groq");
    expect(defaultCfg.model).toBe("openai/gpt-oss-120b");
    expect(defaultCfg.configured).toBe(true);
    expect(defaultCfg.modeLabel).toBe("Groq AI Configured");

    const optionalOrCfg = getActiveLlmConfig({
      LLM_PROVIDER: "openrouter",
      OPENROUTER_API_KEY: "sk-or-test",
    } as unknown as NodeJS.ProcessEnv);
    expect(optionalOrCfg.provider).toBe("openrouter");
    expect(optionalOrCfg.configured).toBe(true);
    expect(optionalOrCfg.modeLabel).toBe("OpenRouter AI Configured");
  });

  it("18. reports provider status safely in /api/health without exposing secrets", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.dataset.totalRecords).toBe(70);
    expect(data.dataset.categories).toEqual({
      recycling_point: 40,
      composting_hub: 15,
      park: 15,
    });
    expect(data.llm.verified).toBe(false);
    expect(["groq", "openrouter"]).toContain(data.llm.provider);
    expect(JSON.stringify(data)).not.toMatch(/sk-or-|gsk_|API_KEY/i);
  });
});
