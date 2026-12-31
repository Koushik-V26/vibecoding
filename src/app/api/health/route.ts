import { NextResponse } from "next/server";
import { getActiveLlmConfig } from "@/lib/agent/llmProvider";
import { getOpenRouterConfig } from "@/lib/agent/openRouterClient";
import {
  getCategoryCounts,
  getGreenServices,
  getLocalityCounts,
} from "@/lib/utils/dataset";

export async function GET() {
  try {
    const services = getGreenServices();
    const activeLlm = getActiveLlmConfig();
    const openRouterOptional = getOpenRouterConfig();
    const optionalProviders =
      activeLlm.provider === "groq" && openRouterOptional.configured
        ? ["openrouter"]
        : [];

    return NextResponse.json(
      {
        status: "ok",
        app: "Green Services Assistant (PS075)",
        syntheticDataset: true,
        dataset: {
          totalRecords: services.length,
          categories: getCategoryCounts(services),
          localities: getLocalityCounts(services),
        },
        llm: {
          provider: activeLlm.provider,
          model: activeLlm.model,
          configured: activeLlm.configured,
          verified: false,
          modeLabel: activeLlm.modeLabel,
          fallbackProviders: optionalProviders,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        message: "Unable to read application health metadata.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
