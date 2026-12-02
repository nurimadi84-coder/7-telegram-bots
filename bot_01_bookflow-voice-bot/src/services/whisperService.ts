import OpenAI, { toFile } from "openai";
import { config } from "../config.js";

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
  timeout: 25_000,
});

export class TranscriptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranscriptionError";
  }
}

/**
 * Отправляет Buffer голосового в Whisper и возвращает распознанный текст.
 */
export async function transcribeVoice(
  buffer: Buffer,
  filename: string,
): Promise<string> {
  const audioFile = await toFile(buffer, filename, { type: "audio/ogg" });

  let transcription;
  try {
    transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: config.WHISPER_MODEL,
      language: "ru",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new TranscriptionError(
      `Ошибка распознавания речи (Whisper API): ${message}`,
    );
  }

  const text = transcription.text?.trim() ?? "";

  if (!text) {
    throw new TranscriptionError(
      "Не удалось разобрать речь. Пожалуйста, запишите голосовое чуть громче в тихом месте.",
    );
  }

  return text;
}
