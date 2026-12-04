import { mkdir, writeFile } from "node:fs/promises";
import { assistantConfiguration } from "../apps/api/src/assistant.config";
import { GeminiClient } from "../packages/assistant/src/gemini";
async function main() {
  const cfg = assistantConfiguration();
  if (!cfg.gemini) throw new Error("GEMINI_NOT_CONFIGURED");
  const result = await new GeminiClient().generate(
    cfg.geminiKey,
    cfg.geminiModel,
    {
      task: "Giới thiệu ngắn phim theo nguồn.",
      avoidSpoilers: true,
      sources: [
        {
          id: "C1",
          label: "Interstellar",
          url: "",
          text: JSON.stringify({
            name: "Interstellar",
            year: 2014,
            director: "Christopher Nolan",
          }),
        },
      ],
    },
  );
  const report = {
    checkedAt: new Date().toISOString(),
    provider: "GEMINI",
    model: cfg.geminiModel,
    providerLive: true,
    status: result.reply ? "GENERATED" : "FALLBACK",
    reason: result.reason ?? null,
    httpStatus: result.httpStatus ?? null,
    sourceIdsValid: !!result.reply,
  };
  await mkdir(".local/assistant/tests/gemini", { recursive: true });
  await writeFile(
    ".local/assistant/tests/gemini/provider-live.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
  if (!result.reply) process.exitCode = 1;
}
main().catch(() => {
  console.error("GEMINI_SMOKE_CONFIGURATION_OR_RUNTIME_FAILED");
  process.exitCode = 1;
});
