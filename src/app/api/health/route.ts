import { NextResponse } from "next/server";
import { getGroqConfig } from "@/lib/agent/groqClient";
import {
  getCategoryCounts,
  getGreenServices,
  getLocalityCounts,
} from "@/lib/utils/dataset";

export async function GET() {
  try {
    const services = getGreenServices();
    const groqConfig = getGroqConfig();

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
          provider: groqConfig.provider,
          model: groqConfig.model,
          configured: groqConfig.configured,
          modeLabel: groqConfig.configured
            ? "AI Agent Connected"
            : "Local Demo Mode — AI not connected",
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
