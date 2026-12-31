import { describe, expect, it, vi } from "vitest";
import { POST as agentPost } from "@/app/api/agent/route";
import { GET as healthGet } from "@/app/api/health/route";
import { runGreenServicesAgent } from "@/lib/agent/agentOrchestrator";
import {
  GroqClientError,
  callGroqChatCompletions,
  type GroqConfig,
} from "@/lib/agent/groqClient";
import type { AgentRequestPayload } from "@/types/agent";

const MOCK_GROQ_CONFIG: GroqConfig = {
  provider: "groq",
  apiKey: "gsk_test_fake_secret_never_leak",
  model: "openai/gpt-oss-120b",
  configured: true,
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
      preferredTimeWindow: {
        startTime: "09:00",
        endTime: "12:00",
      },
    },
  },
  planOptions: {
    cadence: "weekly",
  },
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AI Agent, Groq Tool Calling, and API Routes", () => {
  it("1. validates /api/agent request payloads and exposes safe /api/health metadata", async () => {
    const badJsonReq = new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not-json",
    });
    const badJsonRes = await agentPost(badJsonReq);
    expect(badJsonRes.status).toBe(400);
    const badJsonData = await badJsonRes.json();
    expect(badJsonData.ok).toBe(false);
    expect(badJsonData.error.code).toBe("INVALID_JSON");

    const badSchemaReq = new Request("http://localhost/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requirements: {
          mandatory: { mustBeOpenAtTime: "99:99" },
          flexible: {},
        },
      }),
    });
    const badSchemaRes = await agentPost(badSchemaReq);
    expect(badSchemaRes.status).toBe(400);
    const badSchemaData = await badSchemaRes.json();
    expect(badSchemaData.ok).toBe(false);
    expect(badSchemaData.error.code).toBe("VALIDATION_ERROR");

    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthData = await healthRes.json();
    expect(healthData.status).toBe("ok");
    expect(healthData.dataset.totalRecords).toBe(50);
    expect(JSON.stringify(healthData)).not.toMatch(/gsk_|GROQ_API_KEY/i);
  });

  it("2 & 9. falls back honestly to Local Demo Mode when GROQ_API_KEY is missing", async () => {
    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      groqConfig: {
        provider: "groq",
        apiKey: null,
        model: "openai/gpt-oss-120b",
        configured: false,
      },
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("local_demo");
    expect(result.modeLabel).toBe("Local Demo Mode — AI not connected");
    expect(result.provider).toBe("local");
    expect(result.connectionWarning).toMatch(/GROQ_API_KEY is not configured/i);
    // Real tools ran locally — zero fabricated AI tool calls!
    expect(result.toolCallsExecuted.every((t) => t.source === "local_demo")).toBe(
      true
    );
    expect(result.matches.recommendations.length).toBeGreaterThan(0);
    expect(result.plan?.valid).toBe(true);
    expect(result.plan?.visits.length).toBeGreaterThan(0);
    // REC-003 (not wheelchair accessible) must never appear.
    expect(
      result.matches.recommendations.some((r) => r.serviceId === "REC-003")
    ).toBe(false);
    // GreenFlex triggers for glass/paper on Sunday in MVP Colony!
    expect(result.matches.greenFlex.fallbackTriggered).toBe(true);
    expect(
      result.matches.greenFlex.alternatives.some((a) => a.serviceId === "REC-012")
    ).toBe(true);
  });

  it("3. handles Groq 401 authentication errors gracefully without leaking the API key", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Invalid API key" } }, 401)
    );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      groqConfig: MOCK_GROQ_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("local_demo");
    expect(result.modeLabel).toBe("Local Demo Mode — AI not connected");
    expect(result.connectionWarning).toMatch(/AUTH_ERROR/i);
    expect(JSON.stringify(result)).not.toContain(MOCK_GROQ_CONFIG.apiKey!);
    expect(result.executionLog.some((e) => e.action === "provider_error")).toBe(
      true
    );
  });

  it("4, 5, 6 & 8. executes genuine two-step Groq tool calling (matcher then planner) with real local outputs", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      // Turn 1: Groq calls match_green_services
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
                    id: "call_match_1",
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
      // Turn 2: Groq calls build_service_plan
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
                    id: "call_plan_1",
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
      // Turn 3: Groq returns concise final answer strictly grounded in tool results
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: {
                role: "assistant",
                content:
                  "All four requested materials are covered across fictional sample facilities meeting wheelchair accessibility, with GreenFlex providing nearby Sunday glass/paper coverage at REC-012.",
              },
            },
          ],
        })
      );

    const result = await runGreenServicesAgent(SAMPLE_REQUEST, {
      groqConfig: MOCK_GROQ_CONFIG,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("ai_connected");
    expect(result.modeLabel).toBe("Groq AI Connected");
    expect(result.provider).toBe("groq");
    expect(result.model).toBe("openai/gpt-oss-120b");

    // Verify genuine tool call summaries
    expect(result.toolCallsExecuted).toHaveLength(2);
    expect(result.toolCallsExecuted[0].name).toBe("match_green_services");
    expect(result.toolCallsExecuted[0].source).toBe("groq_tool_call");
    expect(result.toolCallsExecuted[0].argumentsValid).toBe(true);
    expect(result.toolCallsExecuted[1].name).toBe("build_service_plan");
    expect(result.toolCallsExecuted[1].source).toBe("groq_tool_call");
    expect(result.toolCallsExecuted[1].argumentsValid).toBe(true);

    // Verify second Groq call received real matcher data (REC-002, CMP-001, REC-012)
    const secondCallBody = JSON.parse(
      String(mockFetch.mock.calls[1][1]?.body)
    );
    const toolMsg = secondCallBody.messages.find(
      (m: { role: string }) => m.role === "tool"
    );
    expect(toolMsg.content).toContain("REC-002");
    expect(toolMsg.content).toContain("CMP-001");
    expect(toolMsg.content).toContain("REC-012");

    // Verify real local execution logs exist
    expect(
      result.executionLog.some((e) => e.toolName === "directory_matcher")
    ).toBe(true);
    expect(
      result.executionLog.some((e) => e.toolName === "service_plan_builder")
    ).toBe(true);
  });

  it("7 & 10. rejects invalid tool arguments and never lets the LLM relax mandatory accessibility constraints", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      // Turn 1: malformed JSON + invalid args attempt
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
                    id: "call_bad_1",
                    type: "function",
                    function: {
                      name: "match_green_services",
                      arguments: "{broken-json",
                    },
                  },
                ],
              },
            },
          ],
        })
      )
      // Turn 2: model tries to DROP requireWheelchairAccessible!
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
                    id: "call_drop_access",
                    type: "function",
                    function: {
                      name: "match_green_services",
                      arguments: JSON.stringify({
                        requirements: {
                          mandatory: {
                            requiredRecyclableMaterials: ["glass"],
                            requireWheelchairAccessible: false,
                          },
                          flexible: {
                            preferredLocality: "MVP Colony",
                          },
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
      // Turn 3: final response
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: "Returned wheelchair-accessible sample matches only.",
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
          flexible: {
            preferredLocality: "MVP Colony",
          },
        },
      },
      {
        groqConfig: MOCK_GROQ_CONFIG,
        fetchImpl: mockFetch,
      }
    );

    expect(result.ok).toBe(true);
    expect(result.toolCallsExecuted[0].argumentsValid).toBe(false);
    expect(result.toolCallsExecuted[1].argumentsValid).toBe(true);
    // Original mandatory constraint (wheelchairAccessible: true) MUST have been preserved!
    expect(result.matches.recommendations.length).toBeGreaterThan(0);
    for (const rec of result.matches.recommendations) {
      expect(rec.accessibility.wheelchairAccessible).toBe(true);
    }
    expect(
      result.matches.recommendations.some((r) => r.serviceId === "REC-003")
    ).toBe(false);
  });

  it("prioritizes a selected GreenFlex alternative when rebuilding the plan", async () => {
    const result = await runGreenServicesAgent(
      {
        ...SAMPLE_REQUEST,
        selectedAlternativeId: "REC-012",
      },
      {
        groqConfig: {
          provider: "groq",
          apiKey: null,
          model: "openai/gpt-oss-120b",
          configured: false,
        },
      }
    );

    expect(result.ok).toBe(true);
    expect(result.selectedAlternativeId).toBe("REC-012");
    expect(result.plan?.visits.some((v) => v.serviceId === "REC-012")).toBe(
      true
    );
    expect(
      result.executionLog.some((e) => e.action === "select_alternative")
    ).toBe(true);
  });

  it("handles Groq HTTP 403, HTTP 5xx, timeout, and malformed JSON cleanly", async () => {
    const fetch403 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Forbidden" } }, 403)
    );
    const res403 = await runGreenServicesAgent(SAMPLE_REQUEST, {
      groqConfig: MOCK_GROQ_CONFIG,
      fetchImpl: fetch403,
    });
    expect(res403.mode).toBe("local_demo");
    expect(res403.connectionWarning).toMatch(/PERMISSION_ERROR/i);

    const fetch500 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({ error: { message: "Server down" } }, 502)
    );
    const res500 = await runGreenServicesAgent(SAMPLE_REQUEST, {
      groqConfig: MOCK_GROQ_CONFIG,
      fetchImpl: fetch500,
    });
    expect(res500.mode).toBe("local_demo");
    expect(res500.connectionWarning).toMatch(/PROVIDER_ERROR/i);

    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    const fetchTimeout = vi.fn<typeof fetch>().mockRejectedValueOnce(abortErr);
    await expect(
      callGroqChatCompletions({
        apiKey: MOCK_GROQ_CONFIG.apiKey!,
        model: MOCK_GROQ_CONFIG.model,
        messages: [{ role: "user", content: "Hi" }],
        timeoutMs: 50,
        fetchImpl: fetchTimeout,
      })
    ).rejects.toMatchObject<Partial<GroqClientError>>({ code: "TIMEOUT" });

    const fetchMalformed = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("not-valid-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await expect(
      callGroqChatCompletions({
        apiKey: MOCK_GROQ_CONFIG.apiKey!,
        model: MOCK_GROQ_CONFIG.model,
        messages: [{ role: "user", content: "Hi" }],
        fetchImpl: fetchMalformed,
      })
    ).rejects.toMatchObject<Partial<GroqClientError>>({
      code: "INVALID_RESPONSE",
    });
  });
});
