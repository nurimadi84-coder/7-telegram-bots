import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Isolate from real .env side-effects by testing localFallback directly via dynamic import after build
const root = path.resolve(".");
const mod = await import(
  pathToFileURL(path.join(root, "dist/services/localFallback.js")).href
);

const order = {
  id: "CP-TEST01",
  dateTime: "01.12.2026 12:00",
  username: "tg:1088569773",
  firstName: "Test",
  phone: "+77015554433",
  service: "Предоплата за заказ",
  amount: 45000,
  status: "Новый",
};

const logPath = await mod.saveOrderFallback(order, "simulated sheets outage");
const raw = await readFile(logPath, "utf8");
const last = raw.trim().split("\n").at(-1);
const parsed = JSON.parse(last);

console.log("FALLBACK_PATH", logPath);
console.log("FALLBACK_EVENT", parsed.event);
console.log("FALLBACK_ORDER_ID", parsed.order?.id);
console.log("FALLBACK_REASON", parsed.reason);
console.log(
  "FALLBACK_OK",
  parsed.event === "order_fallback" && parsed.order?.id === "CP-TEST01",
);

await mod.logApiCall({
  method: "verify_report_test",
  ok: false,
  error: "no credentials.json (expected in current env)",
});
const apiPath = mod.getApiLogPath();
const apiRaw = await readFile(apiPath, "utf8");
console.log("API_LOG_PATH", apiPath);
console.log("API_LOG_LAST_LINE_PRESENT", apiRaw.trim().length > 0);
