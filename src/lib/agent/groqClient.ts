import type { GroqToolDefinition } from "@/lib/agent/agentToolDefinitions";

export const GROQ_CHAT_COMPLETIONS_URL =
  "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GROQ_TIMEOUT_MS = 20_000;

export interface GroqToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export type GroqMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: GroqToolCall[];
    }
  | {
      role: "tool";
      tool_call_id: string;
      content: string;
    };

export interface GroqConfig {
  provider: string;
  apiKey: string | null;
  model: string;
  configured: boolean;
}

export function getGroqConfig(env: NodeJS.ProcessEnv = process.env): GroqConfig {
  const provider = (env.LLM_PROVIDER || "groq").trim().toLowerCase();
  const rawKey = env.GROQ_API_KEY?.trim() ?? "";
  const apiKey = rawKey.length > 0 ? rawKey : null;
  const model =
    (env.GROQ_MODEL?.trim() || env.LLM_MODEL?.trim() || DEFAULT_GROQ_MODEL);
  const configured = provider === "groq" && apiKey !== null;

  return { provider, apiKey, model, configured };
}

export type GroqClientErrorCode =
  | "MISSING_API_KEY"
  | "AUTH_ERROR"
  | "PERMISSION_ERROR"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE";

export class GroqClientError extends Error {
  readonly code: GroqClientErrorCode;
  readonly statusCode?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: GroqClientErrorCode,
    message: string,
    statusCode?: number,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "GroqClientError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const MAX_AUTO_RETRY_SECONDS = 3;

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const numeric = Number(headerValue.trim());
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.ceil(numeric);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const deltaSec = Math.ceil((dateMs - Date.now()) / 1000);
    return deltaSec > 0 ? deltaSec : undefined;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GroqChatCompletionResponse {
  id?: string;
  model?: string;
  choices: Array<{
    index: number;
    finish_reason?: string | null;
    message: {
      role: "assistant";
      content: string | null;
      tool_calls?: GroqToolCall[];
    };
  }>;
}

export interface GroqRequestOptions {
  apiKey: string;
  model: string;
  messages: GroqMessage[];
  tools?: GroqToolDefinition[];
  toolChoice?: "auto" | "none" | { type: "function"; function: { name: string } };
  temperature?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Calls the OpenAI-compatible Groq Chat Completions endpoint using native fetch.
 * Never logs or leaks API keys in thrown error messages.
 */
export async function callGroqChatCompletions(
  options: GroqRequestOptions
): Promise<GroqChatCompletionResponse> {
  if (!options.apiKey || options.apiKey.trim().length === 0) {
    throw new GroqClientError(
      "MISSING_API_KEY",
      "GROQ_API_KEY is not configured on the server."
    );
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_GROQ_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const bodyPayload: Record<string, unknown> = {
    model: options.model,
    messages: options.messages,
    temperature: options.temperature ?? 0.1,
  };

  if (options.tools && options.tools.length > 0) {
    bodyPayload.tools = options.tools;
    bodyPayload.tool_choice = options.toolChoice ?? "auto";
  }

  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await fetchFn(GROQ_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (response.status === 429 && attempt === 0) {
        const retryAfter = parseRetryAfterSeconds(
          response.headers.get("retry-after")
        );
        // Perform at most ONE bounded retry when Retry-After is short (<= 3s).
        if (retryAfter !== undefined && retryAfter > 0 && retryAfter <= MAX_AUTO_RETRY_SECONDS) {
          await sleep(retryAfter * 1000);
          continue;
        }
        const retryHint =
          retryAfter !== undefined
            ? ` Please wait about ${retryAfter}s before trying AI mode again.`
            : " Please wait a few seconds before trying AI mode again.";
        throw new GroqClientError(
          "RATE_LIMIT",
          `The AI assistant is temporarily busy (rate limit reached).${retryHint} Showing verified local results instead.`,
          429,
          retryAfter
        );
      }
      break;
    }

    if (!response) {
      throw new GroqClientError(
        "NETWORK_ERROR",
        "Unable to reach the Groq API service."
      );
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new GroqClientError(
          "AUTH_ERROR",
          "Groq API authentication failed. Please verify GROQ_API_KEY on the server.",
          401
        );
      }
      if (response.status === 403) {
        throw new GroqClientError(
          "PERMISSION_ERROR",
          "Groq API access was denied for this request or model. Showing verified local results instead.",
          403
        );
      }
      if (response.status === 429) {
        const retryAfter = parseRetryAfterSeconds(
          response.headers.get("retry-after")
        );
        const retryHint =
          retryAfter !== undefined
            ? ` Please wait about ${retryAfter}s before trying AI mode again.`
            : " Please wait a few seconds before trying AI mode again.";
        throw new GroqClientError(
          "RATE_LIMIT",
          `The AI assistant is temporarily busy (rate limit reached).${retryHint} Showing verified local results instead.`,
          429,
          retryAfter
        );
      }
      throw new GroqClientError(
        "PROVIDER_ERROR",
        `Groq API returned HTTP ${response.status}. Showing verified local results instead.`,
        response.status
      );
    }

    let data: Partial<GroqChatCompletionResponse>;
    try {
      data = (await response.json()) as Partial<GroqChatCompletionResponse>;
    } catch {
      throw new GroqClientError(
        "INVALID_RESPONSE",
        "Groq API returned malformed JSON."
      );
    }

    if (
      !data ||
      !Array.isArray(data.choices) ||
      data.choices.length === 0 ||
      !data.choices[0]?.message ||
      data.choices[0].message.role !== "assistant"
    ) {
      throw new GroqClientError(
        "INVALID_RESPONSE",
        "Groq API returned an unexpected response structure."
      );
    }

    return data as GroqChatCompletionResponse;
  } catch (err) {
    if (err instanceof GroqClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new GroqClientError(
        "TIMEOUT",
        `Groq API request timed out after ${timeoutMs}ms.`
      );
    }
    throw new GroqClientError(
      "NETWORK_ERROR",
      "Unable to reach the Groq API service."
    );
  } finally {
    clearTimeout(timer);
  }
}
