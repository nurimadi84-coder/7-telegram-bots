/**
 * Config load smoke: must not exit if .env is valid.
 * Run: npx tsx scripts/verify-config.mts
 */
import { config } from "../src/config.ts";

const keys = [
  "BOT_TOKEN",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "EMBEDDING_MODEL",
  "LLM_MODEL",
  "ADMIN_CHAT_ID",
] as const;

let ok = true;
for (const k of keys) {
  const v = config[k];
  const present =
    k === "ADMIN_CHAT_ID"
      ? typeof v === "number" && Number.isFinite(v)
      : typeof v === "string" && v.length > 0;
  if (!present) {
    ok = false;
    console.log(`FAIL  config.${k} missing/invalid type`);
  } else {
    // Never print secret values — only type/length metadata.
    if (k === "ADMIN_CHAT_ID") {
      console.log(`PASS  config.${k} is finite number`);
    } else if (k === "BOT_TOKEN" || k === "OPENAI_API_KEY") {
      console.log(`PASS  config.${k} present (len=${String(v).length}, not printed)`);
    } else {
      console.log(`PASS  config.${k}=${JSON.stringify(v)}`);
    }
  }
}

console.log("---");
console.log(
  ok
    ? "VERIFY-CONFIG RESULT: PASS (config loaded without process.exit)"
    : "VERIFY-CONFIG RESULT: FAIL",
);
process.exit(ok ? 0 : 1);
