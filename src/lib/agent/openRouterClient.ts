import type { GroqMessage, GroqToolCall } from "@/lib/agent/groqClient";
import type { GroqToolDefinition } from "@/lib/agent/agentToolDefinitions";

export const OPENROUTER_CHAT_COMPLETIONS_URL =
  "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_OPENROUTER_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_OPENROUTER_TIMEOUT_MS = 25_000;
export const OPENROUTER_APP_TITLE = "Green Services Assistant";

export type OpenRouterMessage = GroqMessage;
export type OpenRouterToolCall = GroqToolCall;

export interface OpenRouterConfig {
  provider: "openrouter";
  apiKey: string | null;
  model: string;
  configured: boolean;
  appUrl?: string;
}

function resolveAppUrl(env: NodeJS.ProcessEnv): string | undefined {
  const direct = env.APP_URL?.trim() || env.NEXT_PUBLIC_APP_URL?.trim();
  if (direct && /^https?:\/\//i.test(direct)) return direct;
  const vercel = env.VERCEL_URL?.trim();
  if (vercel) {
    return vercel.startsWith("http") ? vercel : `https://${vercel}`;
  }
  return undefined;
}

export function getOpenRouterConfig(
  env: NodeJS.ProcessEnv = process.env
): OpenRouterConfig {
  const rawKey = env.OPENROUTER_API_KEY?.trim() ?? "";
  const apiKey = rawKey.length > 0 ? rawKey : null;
  const model = env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
  return {
    provider: "openrouter",
    apiKey,
    model,
    configured: apiKey !== null,
    appUrl: resolveAppUrl(env),
  };
}

export type OpenRouterErrorCode =
  | "MISSING_API_KEY"
  | "AUTH_ERROR"
  | "INSUFFICIENT_CREDITS"
  | "PERMISSION_ERROR"
  | "MODEL_UNAVAILABLE"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE";

export class OpenRouterClientError extends Error {
  readonly code: OpenRouterErrorCode;
  readonly statusCode?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: OpenRouterErrorCode,
    message: string,
    statusCode?: number,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "OpenRouterClientError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface OpenRouterChatCompletionResponse {
  id?: string;
  model?: string;
  provider?: string;
  choices: Array<{
    index: number;
    finish_reason?: string | null;
    message: {
      role: "assistant";
      content: string | null;
      tool_calls?: OpenRouterToolCall[];
    };
  }>;
}

export interface OpenRouterRequestOptions {
  apiKey: string;
  model: string;
  messages: OpenRouterMessage[];
  tools?: GroqToolDefinition[];
  toolChoice?: "auto" | "none" | { type: "function"; function: { name: string } };
  temperature?: number;
  timeoutMs?: number;
  appUrl?: string;
  fetchImpl?: typeof fetch;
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

function classifyHttpError(
  status: number,
  retryAfterSeconds?: number
): OpenRouterClientError {
  if (status === 401) {
    return new OpenRouterClientError(
      "AUTH_ERROR",
      "OpenRouter API authentication failed. Please verify OPENROUTER_API_KEY on the server.",
      401
    );
  }
  if (status === 402) {
    return new OpenRouterClientError(
      "INSUFFICIENT_CREDITS",
      "OpenRouter account has insufficient balance or credits. Showing verified local results instead.",
      402
    );
  }
  if (status === 403) {
    return new OpenRouterClientError(
      "PERMISSION_ERROR",
      "OpenRouter access was denied for this request or model. Showing verified local results instead.",
      403
    );
  }
  if (status === 404) {
    return new OpenRouterClientError(
      "MODEL_UNAVAILABLE",
      "The configured OpenRouter model or endpoint is unavailable. Showing verified local results instead.",
      404
    );
  }
  if (status === 429) {
    const retryHint =
      retryAfterSeconds !== undefined
        ? ` Please wait about ${retryAfterSeconds}s before trying AI mode again.`
        : " Please wait a few seconds before trying AI mode again.";
    return new OpenRouterClientError(
      "RATE_LIMIT",
      `OpenRouter AI is temporarily busy (rate limit reached).${retryHint} Showing verified local results instead.`,
      429,
      retryAfterSeconds
    );
  }
  return new OpenRouterClientError(
    "PROVIDER_ERROR",
    `OpenRouter provider error (HTTP ${status}). Showing verified local results instead.`,
    status
  );
}

/**
 * Calls the OpenAI-compatible OpenRouter Chat Completions API via native fetch.
 * Enables `provider.require_parameters: true` for tool-calling requests so
 * OpenRouter routes only to endpoints supporting requested parameters.
 * Never logs or exposes API keys.
 */
export async function callOpenRouterChatCompletions(
  options: OpenRouterRequestOptions
): Promise<OpenRouterChatCompletionResponse> {
  if (!options.apiKey || options.apiKey.trim().length === 0) {
    throw new OpenRouterClientError(
      "MISSING_API_KEY",
      "OPENROUTER_API_KEY is not configured on the server."
    );
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_OPENROUTER_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${options.apiKey}`,
    "X-OpenRouter-Title": OPENROUTER_APP_TITLE,
  };
  if (options.appUrl) {
    headers["HTTP-Referer"] = options.appUrl;
  }

  const bodyPayload: Record<string, unknown> = {
    model: options.model,
    messages: options.messages,
    temperature: options.temperature ?? 0.1,
  };

  if (options.tools && options.tools.length > 0) {
    bodyPayload.tools = options.tools;
    bodyPayload.tool_choice = options.toolChoice ?? "auto";
    // Require routing only to compatible providers that support tool calling.
    bodyPayload.provider = {
      require_parameters: true,
    };
  }

  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await fetchFn(OPENROUTER_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (response.status === 429 && attempt === 0) {
        const retryAfter = parseRetryAfterSeconds(
          response.headers.get("retry-after")
        );
        if (
          retryAfter !== undefined &&
          retryAfter > 0 &&
          retryAfter <= MAX_AUTO_RETRY_SECONDS
        ) {
          await sleep(retryAfter * 1000);
          continue;
        }
        throw classifyHttpError(429, retryAfter);
      }
      break;
    }

    if (!response) {
      throw new OpenRouterClientError(
        "NETWORK_ERROR",
        "Unable to reach the OpenRouter API service."
      );
    }

    if (!response.ok) {
      const retryAfter =
        response.status === 429
          ? parseRetryAfterSeconds(response.headers.get("retry-after"))
          : undefined;
      throw classifyHttpError(response.status, retryAfter);
    }

    let data: Partial<OpenRouterChatCompletionResponse>;
    try {
      data = (await response.json()) as Partial<OpenRouterChatCompletionResponse>;
    } catch {
      throw new OpenRouterClientError(
        "INVALID_RESPONSE",
        "OpenRouter returned malformed JSON."
      );
    }

    if (
      !data ||
      !Array.isArray(data.choices) ||
      data.choices.length === 0 ||
      !data.choices[0]?.message ||
      data.choices[0].message.role !== "assistant"
    ) {
      throw new OpenRouterClientError(
        "INVALID_RESPONSE",
        "OpenRouter API returned an unexpected response structure."
      );
    }

    return data as OpenRouterChatCompletionResponse;
  } catch (err) {
    if (err instanceof OpenRouterClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new OpenRouterClientError(
        "TIMEOUT",
        `OpenRouter API request timed out after ${timeoutMs}ms.`
      );
    }
    throw new OpenRouterClientError(
      "NETWORK_ERROR",
      "Unable to reach the OpenRouter API service."
    );
  } finally {
    clearTimeout(timer);
  }
}
