import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const envSchema = z.object({
  BOT_TOKEN: z
    .string()
    .min(1, "BOT_TOKEN is required")
    .refine((v) => v !== "your_telegram_bot_token", {
      message: "Replace BOT_TOKEN with a real token from @BotFather",
    }),
  WEBAPP_URL: z
    .string()
    .url("WEBAPP_URL must be a valid HTTPS URL")
    .refine((v) => v.startsWith("https://"), {
      message: "WEBAPP_URL must use HTTPS (Telegram Mini Apps require it)",
    }),
  ADMIN_CHAT_ID: z
    .string()
    .optional()
    .transform((v) => {
      if (!v || v.trim() === "" || v === "123456789") return undefined;
      const n = Number(v);
      if (Number.isNaN(n)) {
        throw new Error("ADMIN_CHAT_ID must be a numeric chat id");
      }
      return n;
    }),
});

export type AppConfig = {
  BOT_TOKEN: string;
  WEBAPP_URL: string;
  ADMIN_CHAT_ID?: number;
};

export const config: AppConfig = envSchema.parse({
  BOT_TOKEN: process.env.BOT_TOKEN,
  WEBAPP_URL: process.env.WEBAPP_URL,
  ADMIN_CHAT_ID: process.env.ADMIN_CHAT_ID,
});
