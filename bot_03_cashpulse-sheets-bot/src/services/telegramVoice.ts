import type { Context } from "grammy";
import { config } from "../config.js";

export const MAX_VOICE_DURATION_SEC = 120;
export const MAX_VOICE_FILE_SIZE = 19 * 1024 * 1024;

export interface DownloadedVoice {
  buffer: Buffer;
  filename: string;
  bytes: number;
  telegramPath: string;
}

/**
 * Скачивает голосовое/аудио из Telegram API в Buffer (без записи на диск).
 * Имя файла всегда нормализуется под Whisper (voice.ogg / voice.m4a / …).
 */
export async function downloadTelegramVoice(
  ctx: Context,
  fileId: string,
): Promise<DownloadedVoice> {
  const file = await ctx.api.getFile(fileId);

  if (!file.file_path) {
    throw new Error(
      "Telegram не вернул путь к файлу (file_path отсутствует). Попробуйте записать голосовое ещё раз.",
    );
  }

  const url = `https://api.telegram.org/file/bot${config.BOT_TOKEN}/${file.file_path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Не удалось скачать голосовое из Telegram (таймаут или сеть): ${message}`,
    );
  }

  if (!response.ok) {
    throw new Error(
      `Ошибка скачивания файла из Telegram: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length < 64) {
    throw new Error(
      "Скачанный голосовой файл пустой. Попробуйте записать ещё раз.",
    );
  }

  if (buffer.length > MAX_VOICE_FILE_SIZE) {
    throw new Error(
      "Голосовое слишком большое (лимит 19 МБ). Запишите сообщение короче.",
    );
  }

  const pathLower = file.file_path.toLowerCase();
  let filename = "voice.ogg";
  if (pathLower.endsWith(".mp3")) filename = "voice.mp3";
  else if (pathLower.endsWith(".m4a") || pathLower.endsWith(".mp4")) {
    filename = "voice.m4a";
  } else if (pathLower.endsWith(".wav")) filename = "voice.wav";
  else if (pathLower.endsWith(".webm")) filename = "voice.webm";
  // .oga / .ogg / .opus → voice.ogg (Whisper стабильнее с .ogg)

  return {
    buffer,
    filename,
    bytes: buffer.length,
    telegramPath: file.file_path,
  };
}
