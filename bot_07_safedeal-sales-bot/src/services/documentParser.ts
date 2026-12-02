import { createRequire } from "node:module";
import mammoth from "mammoth";

const require = createRequire(import.meta.url);
// pdf-parse — CJS; прямой default-import ломается на test-файле пакета при ESM.
const pdfParse = require("pdf-parse") as (
  data: Buffer,
) => Promise<{ text: string }>;

const MAX_TEXT_LENGTH = 12_000;
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 МБ

export type SupportedDocKind = "pdf" | "docx";

export function detectDocumentKind(
  fileName: string | undefined,
  mimeType: string | undefined,
): SupportedDocKind | null {
  const lowerName = (fileName ?? "").toLowerCase();
  const mime = (mimeType ?? "").toLowerCase();

  if (lowerName.endsWith(".pdf") || mime === "application/pdf") {
    return "pdf";
  }

  if (
    lowerName.endsWith(".docx") ||
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }

  return null;
}

export function assertFileSizeOk(fileSize: number | undefined): void {
  if (fileSize !== undefined && fileSize > MAX_FILE_BYTES) {
    throw new Error(
      `Файл слишком большой (${Math.round(fileSize / 1024 / 1024)} МБ). Максимум — 10 МБ.`,
    );
  }
}

/**
 * Извлекает текст из PDF (pdf-parse) или DOCX (mammoth) и обрезает до 12 000 символов.
 */
export async function extractContractText(
  buffer: Buffer,
  kind: SupportedDocKind,
): Promise<string> {
  let text = "";

  if (kind === "pdf") {
    const result = await pdfParse(buffer);
    text = result.text ?? "";
  } else {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value ?? "";
  }

  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  if (!normalized) {
    throw new Error(
      "Не удалось извлечь текст из файла. Проверьте, что это текстовый PDF или DOCX, а не скан без OCR.",
    );
  }

  return normalized.slice(0, MAX_TEXT_LENGTH);
}

export { MAX_FILE_BYTES, MAX_TEXT_LENGTH };
