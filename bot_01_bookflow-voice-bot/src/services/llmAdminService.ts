import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config.js";
import {
  formatKnowledgeForPrompt,
  PRICE_LIST,
} from "../data/knowledgeBase.js";
import {
  formatSlotsForPrompt,
  scheduleService,
  type ScheduleSlot,
} from "./scheduleService.js";

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
  timeout: 45_000,
});

export const AdminResponseSchema = z.object({
  intent: z.enum(["booking", "consultation", "booking_and_consultation"]),
  answer_text: z.string().min(1),
  service_name: z.string().nullable(),
  price: z.string().nullable(),
  client_name: z.string().min(1),
  booking_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "booking_date must be YYYY-MM-DD")
    .nullable(),
  booking_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "booking_time must be HH:MM")
    .nullable(),
  is_slot_available: z.boolean(),
  alternative_slots: z.array(z.string()),
  summary_tasks: z.array(z.string()),
});

export type AdminResponse = z.infer<typeof AdminResponseSchema>;

function buildSystemPrompt(
  nowIso: string,
  slotsText: string,
  knowledge: string,
): string {
  return `Ты — вежливый, точный ИИ-администратор BookFlow AI клиники эстетической стоматологии в Казахстане (Алматы).

Текущие дата и время: ${nowIso}
Валюта прайса: казахстанский тенге (₸). Никогда не называй рубли (₽) и другие валюты.

БАЗА ЗНАНИЙ (используй ТОЛЬКО эти данные):
${knowledge}

АКТУАЛЬНЫЕ СВОБОДНЫЕ СЛОТЫ:
${slotsText}

ИНСТРУКЦИИ:
1. Определи намерение клиента: вопрос по услугам/ценам (consultation), запрос на запись (booking) или оба сразу (booking_and_consultation).
2. Используй ТОЛЬКО услуги, цены и слоты из переданного контекста. Цены указывай строго в тенге (₸). Запрещено выдумывать несуществующие цены или записывать на занятое/нерабочее время.
3. Если клиент назвал услугу — сопоставь её с прайсом (учитывай синонимы: «чистка зубов» → AirFlow и т.п.).
4. Если запрошенное время занято или отсутствует в списке свободных — поставь is_slot_available=false, подбери ближайшее свободное окно в booking_date/booking_time и перечисли alternative_slots (до 3 вариантов HH:MM или «YYYY-MM-DD HH:MM»).
5. Если время свободно — is_slot_available=true и заполни booking_date / booking_time.
6. client_name: имя, если клиент назвал себя, иначе «Не указано».
7. answer_text — вежливый ответ на русском по услугам, ценам и FAQ.
8. summary_tasks — 2–4 коротких пункта итога для администратора.

Верни СТРОГО один JSON-объект без markdown:
{
  "intent": "booking | consultation | booking_and_consultation",
  "answer_text": "...",
  "service_name": "Название услуги из прайса или null",
  "price": "Стоимость из прайса или null",
  "client_name": "Имя или Не указано",
  "booking_date": "YYYY-MM-DD или null",
  "booking_time": "HH:MM или null",
  "is_slot_available": true,
  "alternative_slots": ["14:30", "16:30"],
  "summary_tasks": ["...", "..."]
}`;
}

/** Сверяет ответ LLM с прайсом и свободными слотами; при необходимости корректирует. */
async function reconcileWithFacts(
  raw: AdminResponse,
  freeSlots: ScheduleSlot[],
): Promise<AdminResponse> {
  let service_name = raw.service_name;
  let price = raw.price;

  if (service_name) {
    const matched = PRICE_LIST.find(
      (s) =>
        s.name.toLowerCase() === service_name!.toLowerCase() ||
        s.aliases.some((a) =>
          service_name!.toLowerCase().includes(a.toLowerCase()),
        ) ||
        service_name!.toLowerCase().includes(s.name.toLowerCase()),
    );
    if (matched) {
      service_name = matched.name;
      price = matched.price;
    } else {
      // Не выдуманная услуга — обнуляем, если не нашли в прайсе.
      const fuzzy = PRICE_LIST.find((s) =>
        s.aliases.some((a) =>
          service_name!.toLowerCase().includes(a.toLowerCase()),
        ),
      );
      if (fuzzy) {
        service_name = fuzzy.name;
        price = fuzzy.price;
      } else {
        service_name = null;
        price = null;
      }
    }
  }

  let booking_date = raw.booking_date;
  let booking_time = raw.booking_time;
  let is_slot_available = false;
  let alternative_slots = [...raw.alternative_slots];

  if (booking_date && booking_time) {
    const exact = freeSlots.find(
      (s) => s.date === booking_date && s.time === booking_time,
    );
    if (exact) {
      is_slot_available = true;
    } else {
      // Запрошенное время занято/не существует — только предлагаем альтернативы, без автоброни.
      is_slot_available = false;
      const nearest = await scheduleService.findNearestFree(
        booking_date,
        booking_time,
      );
      if (nearest) {
        alternative_slots = [
          `${nearest.date} ${nearest.time}`,
          ...freeSlots
            .filter((s) => s.id !== nearest.id)
            .slice(0, 2)
            .map((s) => `${s.date} ${s.time}`),
        ];
        booking_date = nearest.date;
        booking_time = nearest.time;
      } else {
        booking_date = null;
        booking_time = null;
        alternative_slots = freeSlots
          .slice(0, 3)
          .map((s) => `${s.date} ${s.time}`);
      }
    }
  } else if (
    raw.intent === "booking" ||
    raw.intent === "booking_and_consultation"
  ) {
    // Время не указано — предлагаем ближайшее окно, бронь только после явного выбора клиентом.
    const nearest = freeSlots[0] ?? null;
    is_slot_available = false;
    if (nearest) {
      booking_date = nearest.date;
      booking_time = nearest.time;
      alternative_slots = freeSlots
        .slice(0, 4)
        .map((s) => `${s.date} ${s.time}`);
    }
  }

  const client_name =
    !raw.client_name.trim() || raw.client_name.trim().toLowerCase() === "null"
      ? "Не указано"
      : raw.client_name.trim();

  return {
    ...raw,
    service_name,
    price,
    client_name,
    booking_date,
    booking_time,
    is_slot_available,
    alternative_slots,
  };
}

/**
 * Структурирует расшифровку голосового через GPT и сверяет с прайсом/слотами.
 */
export async function processAdminRequest(
  transcript: string,
): Promise<AdminResponse> {
  await scheduleService.ensureHorizon(7);
  const freeSlots = await scheduleService.listFreeSlots();
  const now = new Date();
  const nowIso = now.toISOString();
  const knowledge = formatKnowledgeForPrompt();
  const slotsText = formatSlotsForPrompt(freeSlots);

  let completion;
  try {
    completion = await openai.chat.completions.create({
      model: config.LLM_MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: buildSystemPrompt(nowIso, slotsText, knowledge),
        },
        {
          role: "user",
          content: `Расшифровка голосового сообщения клиента:\n«${transcript}»`,
        },
      ],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Ошибка LLM API: ${message}`);
  }

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("LLM вернул пустой ответ.");
  }

  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error("LLM вернул невалидный JSON.");
  }

  const parsed = AdminResponseSchema.safeParse(json);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Ответ LLM не прошёл валидацию: ${details}`);
  }

  return reconcileWithFacts(parsed.data, freeSlots);
}
