import { NextResponse } from "next/server";
import { runGreenServicesAgent } from "@/lib/agent/agentOrchestrator";
import type { AgentRequestPayload } from "@/types/agent";

export const maxDuration = 30;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  try {
    const result = await runGreenServicesAgent(body as AgentRequestPayload);
    const status = result.ok ? 200 : 400;
    return NextResponse.json(result, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    // Never leak credentials, internal errors, or stack traces.
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected server error occurred while processing the request.",
        },
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
