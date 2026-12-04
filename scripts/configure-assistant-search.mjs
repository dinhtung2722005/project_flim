import { readFile, writeFile, mkdir } from "node:fs/promises";
import { parse } from "dotenv";
const path = ".env.assistant.local";
let text = await readFile(path, "utf8");
const values = parse(text);
if ((values.ASSISTANT_SERVICE_SECRET ?? "").length < 64)
  throw Error("Configure assistant credentials first");
function set(key, value) {
  const pattern = new RegExp("^" + key + "=.*$", "m");
  text = pattern.test(text)
    ? text.replace(pattern, key + "=" + value)
    : text.replace(/\s*$/, "") + "\n" + key + "=" + value + "\n";
}
set("ASSISTANT_FAST_PATH", "true");
set("ASSISTANT_SEMANTIC_SEARCH", "true");
set("ASSISTANT_SEMANTIC_ORIGIN", "http://127.0.0.1:8011");
await writeFile(path, text);
await mkdir(".local/assistant", { recursive: true });
await writeFile(
  ".local/assistant/semantic.env",
  "ASSISTANT_SERVICE_SECRET=" +
    values.ASSISTANT_SERVICE_SECRET +
    "\nHF_HOME=/models\nHF_HUB_OFFLINE=1\nHF_HUB_DISABLE_TELEMETRY=1\nHF_HUB_DISABLE_PROGRESS_BARS=1\nTOKENIZERS_PARALLELISM=false\nPYTHONDONTWRITEBYTECODE=1\n",
);
console.log(
  JSON.stringify({
    event: "assistant.search.configured",
    fast: true,
    semantic: true,
    privatePort: 8011,
  }),
);
