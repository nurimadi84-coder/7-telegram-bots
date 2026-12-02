import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  BOT_TOKEN: z
    .string({ required_error: "BOT_TOKEN is required" })
    .min(1, "BOT_TOKEN must not be empty"),
  OPENAI_API_KEY: z
    .string({ required_error: "OPENAI_API_KEY is required" })
    .min(1, "OPENAI_API_KEY must not be empty"),
  OPENAI_BASE_URL: z
    .string()
    .url("OPENAI_BASE_URL must be a valid URL")
    .default("https://api.openai.com/v1"),
  LLM_MODEL: z.string().min(1).default("gpt-4o-mini"),
  GOOGLE_SPREADSHEET_ID: z.string().min(1).default("your_google_spreadsheet_id"),
  GOOGLE_CREDENTIALS_PATH: z
    .string()
    .min(1)
    .default("./credentials.json"),
  GOOGLE_SHEET_NAME: z.string().min(1).default("Операции"),
  CURRENCY_SYMBOL: z.string().min(1).default("₸"),
  ADMIN_CHAT_ID: z
    .string({ required_error: "ADMIN_CHAT_ID is required" })
    .min(1, "ADMIN_CHAT_ID must not be empty")
    .refine((value) => /^-?\d+$/.test(value), {
      message:
        "ADMIN_CHAT_ID must be a numeric chat id (e.g. 123456789 or -1001234567890)",
    }),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  • ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");

  console.error(
    "Invalid environment configuration. Check your .env file:\n" + details,
  );
  process.exit(1);
}

const adminId = Number(parsed.data.ADMIN_CHAT_ID);

if (!Number.isFinite(adminId)) {
  console.error("ADMIN_CHAT_ID must be a finite number");
  process.exit(1);
}

const spreadsheetId = parsed.data.GOOGLE_SPREADSHEET_ID.trim();
const spreadsheetConfigured =
  !/^your_/i.test(spreadsheetId) &&
  spreadsheetId !== "your_google_spreadsheet_id" &&
  /^[a-zA-Z0-9-_]{20,}$/.test(spreadsheetId);

export const config = {
  BOT_TOKEN: parsed.data.BOT_TOKEN,
  OPENAI_API_KEY: parsed.data.OPENAI_API_KEY,
  OPENAI_BASE_URL: parsed.data.OPENAI_BASE_URL,
  LLM_MODEL: parsed.data.LLM_MODEL,
  GOOGLE_SPREADSHEET_ID: spreadsheetId,
  GOOGLE_CREDENTIALS_PATH: parsed.data.GOOGLE_CREDENTIALS_PATH,
  GOOGLE_SHEET_NAME: parsed.data.GOOGLE_SHEET_NAME,
  CURRENCY_SYMBOL: parsed.data.CURRENCY_SYMBOL,
  ADMIN_CHAT_ID: adminId,
  /** false → бот стартует в degraded-режиме, пишет в локальный лог */
  SPREADSHEET_CONFIGURED: spreadsheetConfigured,
} as const;
