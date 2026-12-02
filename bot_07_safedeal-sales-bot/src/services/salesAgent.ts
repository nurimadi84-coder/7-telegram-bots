import OpenAI from "openai";
import { config } from "../config.js";
import { SALES_SYSTEM_PROMPT } from "../prompts/salesSystemPrompt.js";
import {
  appendToHistory,
  SalesDecisionSchema,
  type SalesDecision,
  type SessionData,
} from "../types/sales.js";

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
  timeout: 60_000,
});

const FALLBACK_OPEN_QUESTION =
  "Какой тип договора вы сейчас проверяете чаще всего?";

/** Фразы готовности к покупке (контур 2 детектора). */
const HOT_LEAD_PHRASES = [
  "хочу заказать",
  "куда платить",
  "выставляйте счет",
  "выставляйте счёт",
  "выставить счет",
  "выставить счёт",
  "готов оплатить",
  "готова оплатить",
  "беру тариф",
  "оформляем",
  "оставляю номер",
  "давайте начнем",
  "давайте начнём",
  "согласен на консультацию",
  "согласна на консультацию",
  "куда оплатить",
  "выставите счет",
  "выставите счёт",
] as const;

const PHONE_REGEX =
  /(?:\+7|8|7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}/;

export function extractPhone(text: string): string | null {
  const match = text.match(PHONE_REGEX);
  if (!match) return null;
  // Нормализуем пробелы/скобки, сохраняя читаемый вид для карточки менеджера.
  return match[0].replace(/[^\d+]/g, " ").replace(/\s+/g, " ").trim();
}

export function detectHotLeadTriggers(userText: string): {
  isHotByPhrase: boolean;
  phone: string | null;
  reason: string | null;
} {
  const normalized = userText.toLowerCase().replace(/\s+/g, " ").trim();
  const phone = extractPhone(userText);

  const matchedPhrase = HOT_LEAD_PHRASES.find((phrase) =>
    normalized.includes(phrase),
  );

  if (matchedPhrase && phone) {
    return {
      isHotByPhrase: true,
      phone,
      reason: `Клиент написал «${matchedPhrase}» и оставил номер телефона`,
    };
  }

  if (matchedPhrase) {
    return {
      isHotByPhrase: true,
      phone: null,
      reason: `Клиент выразил готовность («${matchedPhrase}»)`,
    };
  }

  if (phone) {
    return {
      isHotByPhrase: true,
      phone,
      reason: "Клиент оставил номер телефона",
    };
  }

  return { isHotByPhrase: false, phone: null, reason: null };
}

/**
 * Гарантирует, что ответ заканчивается одним открытым вопросом со знаком «?».
 */
export function ensureOpenQuestion(replyText: string): string {
  const trimmed = replyText.trim();
  if (!trimmed) {
    return FALLBACK_OPEN_QUESTION;
  }

  if (trimmed.endsWith("?")) {
    return trimmed;
  }

  const withoutTrailing = trimmed.replace(/[.!…]+$/u, "").trimEnd();
  return `${withoutTrailing}\n\n${FALLBACK_OPEN_QUESTION}`;
}

function buildDocumentDemoUserMessage(contractText: string): string {
  return [
    "Клиент прислал реальный договор (PDF/DOCX) на live-демо экспресс-оценки SafeDeal AI.",
    "Задача: за ~20 секунд подсвети РОВНО 1 самый опасный пункт для стороны клиента простым человеческим языком.",
    "Кратко поясни, что в файле есть ещё риски (штрафы / расторжение / подсудность / пролонгация).",
    "Предложи полный разбор (топ-3 риска + готовые формулировки правок) и мягко попроси номер телефона для бесплатной консультации / полного аудита.",
    "Соблюдай правило: закончи ровно одним простым открытым вопросом.",
    "",
    "Текст договора (обрезан до 12 000 символов):",
    "<<<CONTRACT>>>",
    contractText,
    "<<<END_CONTRACT>>>",
  ].join("\n");
}

export interface SalesAgentInput {
  session: SessionData;
  userText: string;
  /** Текст договора для live-демо (уже обрезан). */
  contractText?: string;
}

/**
 * Вызов gpt-4o-mini со Structured Outputs JSON + пост-процессинг открытого вопроса
 * и двойной контур детектора горячего лида.
 */
export async function runSalesAgent(
  input: SalesAgentInput,
): Promise<SalesDecision> {
  const { session, userText, contractText } = input;

  const userContent = contractText
    ? buildDocumentDemoUserMessage(contractText)
    : userText;

  const historyMessages: OpenAI.Chat.ChatCompletionMessageParam[] =
    session.history.map((m) => ({
      role: m.role,
      content: m.content,
    }));

  const completion = await openai.chat.completions.create({
    model: config.LLM_MODEL,
    temperature: 0.35,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SALES_SYSTEM_PROMPT },
      ...historyMessages,
      { role: "user", content: userContent },
    ],
  });

  const raw = completion.choices[0]?.message?.content?.trim() ?? "";
  if (!raw) {
    throw new Error("LLM вернул пустой ответ");
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("LLM вернул невалидный JSON");
  }

  const parsed = SalesDecisionSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `LLM JSON не прошёл валидацию: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    );
  }

  const decision: SalesDecision = {
    ...parsed.data,
    replyText: ensureOpenQuestion(parsed.data.replyText),
  };

  // Контур 2: регулярный детектор фраз и телефона
  const trigger = detectHotLeadTriggers(userText);
  if (trigger.isHotByPhrase) {
    decision.isHotLead = true;
    if (trigger.phone) {
      decision.extractedPhone = trigger.phone;
    }
    if (!decision.triggerReason) {
      decision.triggerReason = trigger.reason;
    }
    if (decision.spinStage !== "hot_lead") {
      decision.spinStage = "hot_lead";
    }
  }

  if (!decision.extractedPhone) {
    const fromReply = extractPhone(userText);
    if (fromReply) {
      decision.extractedPhone = fromReply;
    }
  }

  const historyUserText = contractText
    ? `[Документ договора] ${userText.trim() || "Клиент загрузил PDF/DOCX на демо-проверку"}`
    : userText.trim();

  appendToHistory(session, { role: "user", content: historyUserText });
  appendToHistory(session, {
    role: "assistant",
    content: decision.replyText,
  });

  if (decision.clientSummary) {
    session.clientSummary = decision.clientSummary;
  }
  if (decision.selectedPlan) {
    session.selectedPlan = decision.selectedPlan;
  }
  if (decision.extractedPhone) {
    session.phone = decision.extractedPhone;
  }

  return decision;
}
