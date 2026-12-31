import { getGroqConfig } from "@/lib/agent/groqClient";
import { getOpenRouterConfig } from "@/lib/agent/openRouterClient";

export type SupportedLlmProvider = "groq" | "openrouter";

export interface ActiveLlmConfig {
  provider: string; // "groq" | "openrouter" | unsupported raw name
  apiKey: string | null;
  model: string;
  configured: boolean;
  appUrl?: string;
  modeLabel:
    | "Groq AI Configured"
    | "OpenRouter AI Configured"
    | "Local Demo Mode — AI not connected";
}

/**
 * Centralized LLM provider selection.
 * - Default primary provider: Groq (when LLM_PROVIDER is unset or "groq")
 * - Optional alternative provider: OpenRouter (only when LLM_PROVIDER="openrouter")
 */
export function getActiveLlmConfig(
  env: NodeJS.ProcessEnv = process.env
): ActiveLlmConfig {
  const rawProvider = (env.LLM_PROVIDER || "groq").trim().toLowerCase();

  if (rawProvider === "groq") {
    const cfg = getGroqConfig(env);
    return {
      provider: "groq",
      apiKey: cfg.apiKey,
      model: cfg.model,
      configured: cfg.configured,
      modeLabel: cfg.configured
        ? "Groq AI Configured"
        : "Local Demo Mode — AI not connected",
    };
  }

  if (rawProvider === "openrouter") {
    const cfg = getOpenRouterConfig(env);
    return {
      provider: "openrouter",
      apiKey: cfg.apiKey,
      model: cfg.model,
      configured: cfg.configured,
      appUrl: cfg.appUrl,
      modeLabel: cfg.configured
        ? "OpenRouter AI Configured"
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
