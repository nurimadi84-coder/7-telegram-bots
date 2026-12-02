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
  WHISPER_MODEL: z.string().min(1).default("whisper-1"),
  LLM_MODEL: z.string().min(1).default("gpt-4o-mini"),
  ADMIN_CHAT_ID: z
    .string()
    .optional()
    .refine(
      (value) => value === undefined || value === "" || /^-?\d+$/.test(value),
      {
        message:
          "ADMIN_CHAT_ID must be a numeric chat id (e.g. 123456789 or -1001234567890)",
      },
    ),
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

const adminRaw = parsed.data.ADMIN_CHAT_ID?.trim();
/** Плейсхолдер из .env.example не считаем реальным чатом. */
const adminId =
  adminRaw && adminRaw.length > 0 && adminRaw !== "123456789"
    ? Number(adminRaw)
    : null;

export const config = {
  BOT_TOKEN: parsed.data.BOT_TOKEN,
  OPENAI_API_KEY: parsed.data.OPENAI_API_KEY,
  OPENAI_BASE_URL: parsed.data.OPENAI_BASE_URL,
  WHISPER_MODEL: parsed.data.WHISPER_MODEL,
  LLM_MODEL: parsed.data.LLM_MODEL,
  ADMIN_CHAT_ID:
    adminId !== null && Number.isFinite(adminId) ? adminId : null,
} as const;
