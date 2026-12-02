import OpenAI, { toFile } from "openai";
import { z } from "zod";
import { config } from "../config.js";
import type { ParsedOperation } from "../types/finance.js";
import { logApiCall } from "./localFallback.js";

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
  timeout: 90_000,
  maxRetries: 2,
});

const ParsedOperationSchema = z.object({
  service: z.string().min(1),
  amount: z.number().finite(),
  phone: z.string().min(1).default("—"),
  status: z.string().min(1),
});

const ParsedOperationsResponseSchema = z.object({
  operations: z.array(ParsedOperationSchema),
});

export class TranscriptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranscriptionError";
  }
}

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

const SYSTEM_PROMPT = `Ты — парсер финансовых операций для бота CashPulse (учёт денег микробизнеса в Казахстане).
Из свободного текста на русском извлекай отдельные финансовые операции и возвращай СТРОГО JSON-объект:

{
  "operations": [
    {
      "service": "Краткое описание операции",
      "amount": 45000,
      "phone": "+77015554433",
      "status": "Предоплата внесена"
    }
  ]
}

Правила:
1. Доходы, оплаты, поступления, предоплаты — всегда amount > 0. Статус по умолчанию «Оплачено» или «Предоплата внесена» (или статус из текста, например «В работе»).
2. Расходы, закупки, траты, зарплаты, такси, материалы — всегда amount < 0. Статус — «Расход учтен».
3. Если в тексте есть номер телефона клиента — положи его в phone (желательно в формате +7XXXXXXXXXX). Если телефона нет — phone = "—".
4. Суммы указывай числами без пробелов и символа валюты. Несколько операций в одной фразе — несколько элементов массива.
5. Если финансовых операций нет (приветствие, вопрос без сумм) — верни { "operations": [] }.
6. Не добавляй markdown, пояснения и лишние поля.`;

function whisperSafeFilename(filename: string): string {
  const lower = filename.toLowerCase();
  // Telegram отдаёт .oga — Whisper надёжнее принимает .ogg
  if (lower.endsWith(".oga") || lower.endsWith(".ogg") || lower.endsWith(".opus")) {
    return "voice.ogg";
  }
  if (lower.endsWith(".mp3")) return "voice.mp3";
  if (lower.endsWith(".m4a") || lower.endsWith(".mp4")) return "voice.m4a";
  if (lower.endsWith(".wav")) return "voice.wav";
  if (lower.endsWith(".webm")) return "voice.webm";
  return "voice.ogg";
}

function mimeForFilename(filename: string): string {
  if (filename.endsWith(".mp3")) return "audio/mpeg";
  if (filename.endsWith(".m4a")) return "audio/mp4";
  if (filename.endsWith(".wav")) return "audio/wav";
  if (filename.endsWith(".webm")) return "audio/webm";
  return "audio/ogg";
}

export async function transcribeVoiceBuffer(
  buffer: Buffer,
  filename = "voice.ogg",
): Promise<string> {
  if (!buffer || buffer.length < 64) {
    throw new TranscriptionError(
      "Голосовой файл пустой или слишком короткий. Запишите сообщение ещё раз.",
    );
  }

  const safeName = whisperSafeFilename(filename);
  const mime = mimeForFilename(safeName);
  const audioFile = await toFile(buffer, safeName, { type: mime });

  let transcription;
  try {
    transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "whisper-1",
      language: "ru",
      response_format: "json",
    });
    await logApiCall({
      method: "audio.transcriptions",
      ok: true,
      detail: `bytes=${buffer.length} file=${safeName}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "audio.transcriptions",
      ok: false,
      error: message,
      detail: `bytes=${buffer.length} file=${safeName}`,
    });

    // Повтор без language — иногда прокси/модели лучше без него
    try {
      const retryFile = await toFile(buffer, safeName, { type: mime });
      transcription = await openai.audio.transcriptions.create({
        file: retryFile,
        model: "whisper-1",
        response_format: "json",
      });
      await logApiCall({
        method: "audio.transcriptions.retry",
        ok: true,
        detail: `bytes=${buffer.length}`,
      });
    } catch (retryErr) {
      const retryMessage =
        retryErr instanceof Error ? retryErr.message : String(retryErr);
      await logApiCall({
        method: "audio.transcriptions.retry",
        ok: false,
        error: retryMessage,
      });
      throw new TranscriptionError(
        `Ошибка распознавания речи (Whisper API): ${retryMessage}`,
      );
    }
  }

  const text = transcription.text?.trim() ?? "";
  if (!text) {
    throw new TranscriptionError(
      "Не удалось разобрать речь. Запишите голосовое чуть громче в тихом месте.",
    );
  }

  return text;
}

function normalizeParsedOperation(
  op: z.infer<typeof ParsedOperationSchema>,
): ParsedOperation {
  let amount = op.amount;
  const statusLower = op.status.toLowerCase();

  const looksLikeExpense =
    /расход|закуп|трат|зарплат|такси|материал|минус|оплатил(а)?\s+(за|на)/i.test(
      `${op.service} ${op.status}`,
    ) || statusLower.includes("расход");

  if (looksLikeExpense && amount > 0) {
    amount = -Math.abs(amount);
  }

  const looksLikeIncome =
    /предоплат|оплат|доход|пришл|поступл|выручк|аванс/i.test(
      `${op.service} ${op.status}`,
    );

  if (!looksLikeExpense && looksLikeIncome && amount < 0) {
    amount = Math.abs(amount);
  }

  let phone = op.phone.trim() || "—";
  if (phone === "-" || phone.toLowerCase() === "null" || phone === "нет") {
    phone = "—";
  }

  let status = op.status.trim();
  if (amount < 0 && !status) {
    status = "Расход учтен";
  }
  if (amount > 0 && !status) {
    status = "Оплачено";
  }
  if (amount < 0 && !/расход/i.test(status)) {
    status = "Расход учтен";
  }

  return {
    service: op.service.trim(),
    amount,
    phone,
    status,
  };
}

export async function parseFinanceText(
  text: string,
): Promise<ParsedOperation[]> {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }

  let completion;
  try {
    completion = await openai.chat.completions.create({
      model: config.LLM_MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Разбери сообщение предпринимателя на финансовые операции:\n\n«${trimmed}»`,
        },
      ],
    });
    await logApiCall({
      method: "chat.completions.parseFinance",
      ok: true,
      detail: `model=${config.LLM_MODEL}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logApiCall({
      method: "chat.completions.parseFinance",
      ok: false,
      error: message,
    });
    throw new ParseError(`Ошибка LLM-парсинга: ${message}`);
  }

  const raw = completion.choices[0]?.message?.content?.trim() ?? "";
  if (!raw) {
    throw new ParseError("LLM вернул пустой ответ");
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ParseError("LLM вернул невалидный JSON");
  }

  const parsed = ParsedOperationsResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new ParseError(
      `LLM JSON не прошёл валидацию: ${parsed.error.issues
        .map((i) => i.message)
        .join("; ")}`,
    );
  }

  return parsed.data.operations
    .map(normalizeParsedOperation)
    .filter((op) => op.amount !== 0 && op.service.length > 0);
}

export async function parseVoiceOrText(input: {
  text?: string;
  voiceBuffer?: Buffer;
  voiceFilename?: string;
}): Promise<{ transcript: string; operations: ParsedOperation[] }> {
  let transcript = input.text?.trim() ?? "";

  if (input.voiceBuffer) {
    transcript = await transcribeVoiceBuffer(
      input.voiceBuffer,
      input.voiceFilename ?? "voice.ogg",
    );
  }

  const operations = await parseFinanceText(transcript);
  return { transcript, operations };
}
