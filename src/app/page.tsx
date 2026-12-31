import { GreenServicesApp } from "@/components/GreenServicesApp";
import { getActiveLlmConfig } from "@/lib/agent/llmProvider";
import { getGreenServices } from "@/lib/utils/dataset";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const activeLlm = getActiveLlmConfig();
  const totalRecords = getGreenServices().length;

  return (
    <GreenServicesApp
      initialHealth={{
        totalRecords,
        aiConfigured: activeLlm.configured,
        modeLabel: activeLlm.modeLabel,
        provider: activeLlm.provider,
        model: activeLlm.model,
      }}
    />
  );
}
