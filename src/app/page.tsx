import { GreenServicesApp } from "@/components/GreenServicesApp";
import { getGroqConfig } from "@/lib/agent/groqClient";
import { getGreenServices } from "@/lib/utils/dataset";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const groqConfig = getGroqConfig();
  const totalRecords = getGreenServices().length;

  return (
    <GreenServicesApp
      initialHealth={{
        totalRecords,
        aiConfigured: groqConfig.configured,
        modeLabel: groqConfig.configured
          ? "AI Agent Connected"
          : "Local Demo Mode — AI not connected",
        provider: groqConfig.provider,
        model: groqConfig.model,
      }}
    />
  );
}
