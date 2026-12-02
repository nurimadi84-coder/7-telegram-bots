import type { Context } from "grammy";
import { config } from "../config.js";

export interface DownloadedVoice {
  buffer: Buffer;
  filename: string;
}

/**
 * Скачивает голосовое сообщение из Telegram API в Buffer (без записи на диск).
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
      signal: AbortSignal.timeout(15_000),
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

  const ext = file.file_path.toLowerCase().endsWith(".oga") ? "oga" : "ogg";
  const filename = `voice.${ext}`;

  return { buffer, filename };
}
