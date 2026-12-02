import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { OrderRow } from "../types/finance.js";

const DATA_DIR = path.resolve(process.cwd(), "data");
const FALLBACK_LOG = path.join(DATA_DIR, "sheets-fallback.jsonl");
const API_LOG = path.join(DATA_DIR, "api-calls.jsonl");

async function appendJsonl(
  filePath: string,
  entry: Record<string, unknown>,
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await appendFile(
    filePath,
    `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
    "utf8",
  );
}

/** Сохраняет заявку локально, если Google Sheets недоступен. */
export async function saveOrderFallback(
  order: OrderRow,
  reason: string,
): Promise<string> {
  await appendJsonl(FALLBACK_LOG, {
    event: "order_fallback",
    reason,
    order,
  });
  return FALLBACK_LOG;
}

export async function saveOrdersFallback(
  orders: OrderRow[],
  reason: string,
): Promise<string> {
  for (const order of orders) {
    await saveOrderFallback(order, reason);
  }
  return FALLBACK_LOG;
}

/** Журнал вызовов Google Sheets / критичных API для отчёта проверок. */
export async function logApiCall(entry: {
  method: string;
  ok: boolean;
  detail?: string;
  error?: string;
}): Promise<void> {
  try {
    await appendJsonl(API_LOG, {
      event: "api_call",
      ...entry,
    });
  } catch (err) {
    console.error("[api-log] Failed to write:", err);
  }
}

export function getFallbackLogPath(): string {
  return FALLBACK_LOG;
}

export function getApiLogPath(): string {
  return API_LOG;
}
