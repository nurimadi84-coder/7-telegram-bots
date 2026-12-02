import { z } from "zod";

export const SalesDecisionSchema = z.object({
  replyText: z.string().min(1),
  spinStage: z.enum([
    "situation",
    "problem",
    "implication",
    "need_payoff",
    "objection",
    "closing",
    "hot_lead",
  ]),
  isHotLead: z.boolean(),
  triggerReason: z.string().nullable(),
  extractedPhone: z.string().nullable(),
  selectedPlan: z.string().nullable(),
  clientSummary: z.string(),
});

export type SalesDecision = z.infer<typeof SalesDecisionSchema>;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SessionData {
  /** Скользящая история диалога (последние 10 сообщений). */
  history: ChatMessage[];
  /** Карточка горячего лида уже отправлена админу. */
  leadNotified: boolean;
  /** Последний известный телефон клиента. */
  phone: string | null;
  /** Последний выбранный тариф / запрос. */
  selectedPlan: string | null;
  /** Краткое СПИН-резюме клиента. */
  clientSummary: string;
}

export function createInitialSession(): SessionData {
  return {
    history: [],
    leadNotified: false,
    phone: null,
    selectedPlan: null,
    clientSummary: "",
  };
}

export function clearSession(session: SessionData): void {
  session.history = [];
  session.leadNotified = false;
  session.phone = null;
  session.selectedPlan = null;
  session.clientSummary = "";
}

/** Добавляет сообщение и обрезает историю до последних 10. */
export function appendToHistory(
  session: SessionData,
  message: ChatMessage,
): void {
  session.history.push(message);
  session.history = session.history.slice(-10);
}
