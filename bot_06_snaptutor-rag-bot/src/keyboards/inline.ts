import { InlineKeyboard } from "grammy";

export const callHumanKeyboard = new InlineKeyboard().text(
  "👤 Позвать человека",
  "escalation:call_human",
);
