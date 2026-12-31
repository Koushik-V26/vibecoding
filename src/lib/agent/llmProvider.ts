import { getGroqConfig } from "@/lib/agent/groqClient";
import { getOpenRouterConfig } from "@/lib/agent/openRouterClient";

export type SupportedLlmProvider = "openrouter" | "groq";

export interface ActiveLlmConfig {
  provider: string; // "openrouter" | "groq" | unsupported raw name
  apiKey: string | null;
  model: string;
  configured: boolean;
  appUrl?: string;
  modeLabel:
    | "OpenRouter AI Connected"
    | "AI Agent Connected"
    | "Local Demo Mode — AI not connected";
}

/**
 * Centralized LLM provider selection.
 * - Default primary provider: OpenRouter (when LLM_PROVIDER is unset or "openrouter")
 * - Explicit rollback provider: Groq (when LLM_PROVIDER="groq")
 */
export function getActiveLlmConfig(
  env: NodeJS.ProcessEnv = process.env
): ActiveLlmConfig {
  const rawProvider = (env.LLM_PROVIDER || "openrouter").trim().toLowerCase();

  if (rawProvider === "openrouter") {
    const cfg = getOpenRouterConfig(env);
    return {
      provider: "openrouter",
      apiKey: cfg.apiKey,
      model: cfg.model,
      configured: cfg.configured,
      appUrl: cfg.appUrl,
      modeLabel: cfg.configured
        ? "OpenRouter AI Connected"
        : "Local Demo Mode — AI not connected",
    };
  }

  if (rawProvider === "groq") {
    const cfg = getGroqConfig(env);
    return {
      provider: "groq",
      apiKey: cfg.apiKey,
      model: cfg.model,
      configured: cfg.configured,
      modeLabel: cfg.configured
        ? "AI Agent Connected"
        : "Local Demo Mode — AI not connected",
    };
  }

  return {
    provider: rawProvider,
    apiKey: null,
    model: "",
    configured: false,
    modeLabel: "Local Demo Mode — AI not connected",
  };
}
