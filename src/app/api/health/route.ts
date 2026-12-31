import { NextResponse } from "next/server";
import { getActiveLlmConfig } from "@/lib/agent/llmProvider";
import { getGroqConfig } from "@/lib/agent/groqClient";
import {
  getCategoryCounts,
  getGreenServices,
  getLocalityCounts,
} from "@/lib/utils/dataset";

export async function GET() {
  try {
    const services = getGreenServices();
    const activeLlm = getActiveLlmConfig();
    const groqRollback = getGroqConfig();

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
          modeLabel: activeLlm.modeLabel,
          fallbackProviders: groqRollback.configured ? ["groq"] : [],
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
