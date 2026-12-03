import { readFile, writeFile } from "node:fs/promises";
import { parse } from "dotenv";
const filename = ".env.assistant.local";
try {
  const current = await readFile(filename, "utf8");
  const values = {
    ASSISTANT_ENABLED: "true",
    ASSISTANT_ENGINE: "OLLAMA",
    ASSISTANT_MODEL: "qwen2.5:7b",
    ASSISTANT_OLLAMA_ORIGIN: "http://pj-flim-assistant-ollama:11434",
  };
  const seen = new Set();
  const lines = current.split(/\r?\n/).map((line) => {
    const key = line.match(/^\s*([A-Z_]+)\s*=/)?.[1];
    if (!Object.hasOwn(values, key)) return line;
    if (seen.has(key)) throw Error("DUPLICATE_ASSISTANT_SETTING");
    seen.add(key);
    return key + "=" + values[key];
  });
  for (const [key, value] of Object.entries(values))
    if (!seen.has(key)) lines.push(key + "=" + value);
  const updated = lines.join("\n").replace(/\n*$/, "\n");
  const old = parse(current),
    next = parse(updated);
  for (const key of ["ASSISTANT_WORKER_SECRET", "ASSISTANT_SERVICE_SECRET"])
    if (!old[key] || old[key].length < 64 || next[key] !== old[key])
      throw Error("ASSISTANT_SECRET_INVALID");
  await writeFile(filename, updated, { mode: 0o600 });
  console.log(
    JSON.stringify({
      event: "assistant.local_model.configured",
      engine: "OLLAMA",
      model: values.ASSISTANT_MODEL,
    }),
  );
} catch {
  console.error("ASSISTANT_LOCAL_MODEL_CONFIGURATION_FAILED");
  process.exitCode = 1;
}
