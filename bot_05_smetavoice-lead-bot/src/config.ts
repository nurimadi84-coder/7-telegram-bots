import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  BOT_TOKEN: z
    .string({ error: "BOT_TOKEN is required" })
    .min(1, "BOT_TOKEN must not be empty"),
  TELEGRAM_ADMIN_CHAT_ID: z
    .string({ error: "TELEGRAM_ADMIN_CHAT_ID is required" })
    .min(1, "TELEGRAM_ADMIN_CHAT_ID must not be empty")
    .refine((value) => /^-?\d+$/.test(value), {
      message:
        "TELEGRAM_ADMIN_CHAT_ID must be a numeric chat id (e.g. -1001234567890)",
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

export const config = {
  BOT_TOKEN: parsed.data.BOT_TOKEN,
  TELEGRAM_ADMIN_CHAT_ID: Number(parsed.data.TELEGRAM_ADMIN_CHAT_ID),
} as const;
