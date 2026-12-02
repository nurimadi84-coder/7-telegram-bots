import { google, type sheets_v4 } from "googleapis";
import path from "node:path";
import { config } from "../config.js";
import type { OrderRow, WeeklyBalanceSummary } from "../types/finance.js";
import { logApiCall } from "./localFallback.js";

const SHEET_HEADERS = [
  "ID заявки",
  "Дата/Время",
  "Username",
  "Имя",
  "Телефон",
  "Выбранная услуга",
  "Сумма",
  "Статус заказа",
] as const;

let sheetsClient: sheets_v4.Sheets | null = null;
let sheetsReady = false;

export function isSheetsReady(): boolean {
  return sheetsReady;
}

export class SheetsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetsUnavailableError";
  }
}

function getCredentialsPath(): string {
  return path.isAbsolute(config.GOOGLE_CREDENTIALS_PATH)
    ? config.GOOGLE_CREDENTIALS_PATH
    : path.resolve(process.cwd(), config.GOOGLE_CREDENTIALS_PATH);
}

function getSheets(): sheets_v4.Sheets {
  if (sheetsClient) {
    return sheetsClient;
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: getCredentialsPath(),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  sheetsClient = google.sheets({ version: "v4", auth });
  return sheetsClient;
}

function sheetRange(range: string): string {
  // Always quote: Cyrillic titles like «Операции» break unquoted A1 ranges.
  const name = config.GOOGLE_SHEET_NAME.replace(/'/g, "''");
  return `'${name}'!${range}`;
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) {
    return "";
  }
  return digits.slice(-10);
}

function parseAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  const text = String(raw ?? "")
    .replace(/\s/g, "")
    .replace(",", ".")
    .replace(/[^\d.+-]/g, "");
  const value = Number(text);
  return Number.isFinite(value) ? value : 0;
}

function parseSheetDateTime(raw: string): Date | null {
  const match = raw
    .trim()
    .match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?$/);
  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hours = Number(match[4] ?? "0");
  const minutes = Number(match[5] ?? "0");
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function rowToOrder(values: string[]): OrderRow | null {
  if (!values[0]) {
    return null;
  }

  return {
    id: String(values[0] ?? "").trim(),
    dateTime: String(values[1] ?? "").trim(),
    username: String(values[2] ?? "").trim(),
    firstName: String(values[3] ?? "").trim(),
    phone: String(values[4] ?? "").trim(),
    service: String(values[5] ?? "").trim(),
    amount: parseAmount(values[6]),
    status: String(values[7] ?? "").trim(),
  };
}

async function readAllOrderRows(): Promise<OrderRow[]> {
  const sheets = getSheets();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
    range: sheetRange("A2:H"),
  });

  const rows = response.data.values ?? [];
  const result: OrderRow[] = [];

  for (const row of rows) {
    const order = rowToOrder(row.map((cell) => String(cell ?? "")));
    if (order) {
      result.push(order);
    }
  }

  return result;
}

export function formatDateTime(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

export function generateOrderId(): string {
  // CP- + time fragment + random → collision-resistant, still human-readable
  const timePart = Date.now().toString().slice(-6);
  const rand = Math.floor(10 + Math.random() * 90);
  return `CP-${timePart}${rand}`;
}

export async function ensureSheetExists(): Promise<void> {
  const sheets = getSheets();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
    fields: "sheets.properties.title",
  });

  const titles =
    meta.data.sheets
      ?.map((sheet) => sheet.properties?.title)
      .filter((title): title is string => Boolean(title)) ?? [];

  if (titles.includes(config.GOOGLE_SHEET_NAME)) {
    return;
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title: config.GOOGLE_SHEET_NAME,
            },
          },
        },
      ],
    },
  });
}

export async function ensureSheetHeader(): Promise<void> {
  const sheets = getSheets();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
    range: sheetRange("A1:H1"),
  });

  const firstRow = response.data.values?.[0] ?? [];
  const hasHeader = firstRow.some(
    (cell) => String(cell ?? "").trim().length > 0,
  );

  if (hasHeader) {
    return;
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
    range: sheetRange("A1:H1"),
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [Array.from(SHEET_HEADERS)],
    },
  });
}

function assertSheetsReady(): void {
  if (!sheetsReady) {
    throw new SheetsUnavailableError(
      "Google Sheets недоступен (нет credentials / spreadsheet id / сеть).",
    );
  }
}

export async function appendOrderToSheet(
  orderData: OrderRow,
): Promise<OrderRow> {
  assertSheetsReady();
  const sheets = getSheets();
  const row = [
    orderData.id,
    orderData.dateTime,
    orderData.username,
    orderData.firstName,
    orderData.phone,
    orderData.service,
    orderData.amount,
    orderData.status,
  ];

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
      range: sheetRange("A:H"),
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [row],
      },
    });
    await logApiCall({
      method: "spreadsheets.values.append",
      ok: true,
      detail: `id=${orderData.id} amount=${orderData.amount}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "spreadsheets.values.append",
      ok: false,
      error: message,
    });
    throw err;
  }

  return orderData;
}

export async function appendOrdersToSheet(
  rows: OrderRow[],
): Promise<OrderRow[]> {
  if (rows.length === 0) {
    return [];
  }

  assertSheetsReady();
  const sheets = getSheets();
  const values = rows.map((orderData) => [
    orderData.id,
    orderData.dateTime,
    orderData.username,
    orderData.firstName,
    orderData.phone,
    orderData.service,
    orderData.amount,
    orderData.status,
  ]);

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
      range: sheetRange("A:H"),
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values,
      },
    });
    await logApiCall({
      method: "spreadsheets.values.append.batch",
      ok: true,
      detail: `rows=${rows.length} ids=${rows.map((r) => r.id).join(",")}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "spreadsheets.values.append.batch",
      ok: false,
      error: message,
    });
    throw err;
  }

  return rows;
}

export async function getOrderStatusByPhone(
  phone: string,
): Promise<OrderRow[]> {
  assertSheetsReady();
  const normalized = normalizePhone(phone);
  if (normalized.length < 7) {
    return [];
  }

  try {
    const rows = await readAllOrderRows();
    const found = rows.filter(
      (row) =>
        normalizePhone(row.phone).length >= 7 &&
        normalizePhone(row.phone) === normalized,
    );
    await logApiCall({
      method: "getOrderStatusByPhone",
      ok: true,
      detail: `phone_norm=${normalized} found=${found.length}`,
    });
    return found;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "getOrderStatusByPhone",
      ok: false,
      error: message,
    });
    throw err;
  }
}

export async function getWeeklyBalanceSummary(): Promise<WeeklyBalanceSummary> {
  assertSheetsReady();
  const rows = await readAllOrderRows();
  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 7);
  weekAgo.setHours(0, 0, 0, 0);

  const recent = rows.filter((row) => {
    const date = parseSheetDateTime(row.dateTime);
    if (!date) {
      return false;
    }
    return date >= weekAgo && date <= now;
  });

  let income = 0;
  let expense = 0;
  const categoryTotals = new Map<string, number>();

  for (const row of recent) {
    if (row.amount > 0) {
      income += row.amount;
    } else if (row.amount < 0) {
      expense += Math.abs(row.amount);
    }

    const category = row.service.trim() || "Без категории";
    const prev = categoryTotals.get(category) ?? 0;
    categoryTotals.set(category, prev + row.amount);
  }

  const topCategories = [...categoryTotals.entries()]
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
    .slice(0, 5);

  return {
    income,
    expense,
    net: income - expense,
    operationsCount: recent.length,
    topCategories,
  };
}

export async function verifySheetsAccess(): Promise<void> {
  if (!config.SPREADSHEET_CONFIGURED) {
    sheetsReady = false;
    await logApiCall({
      method: "verifySheetsAccess",
      ok: false,
      error: "GOOGLE_SPREADSHEET_ID is placeholder / not configured",
    });
    throw new SheetsUnavailableError(
      "GOOGLE_SPREADSHEET_ID не настроен (placeholder).",
    );
  }

  try {
    const sheets = getSheets();
    await sheets.spreadsheets.get({
      spreadsheetId: config.GOOGLE_SPREADSHEET_ID,
      fields: "spreadsheetId,properties.title",
    });
    await ensureSheetExists();
    await ensureSheetHeader();
    sheetsReady = true;
    await logApiCall({
      method: "verifySheetsAccess",
      ok: true,
      detail: `spreadsheet=${config.GOOGLE_SPREADSHEET_ID}`,
    });
  } catch (err) {
    sheetsReady = false;
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "verifySheetsAccess",
      ok: false,
      error: message,
    });
    throw err;
  }
}
