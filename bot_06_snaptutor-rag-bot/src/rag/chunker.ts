import { readFileSync } from "node:fs";

export interface KnowledgeChunk {
  id: string;
  title: string;
  content: string;
}

const MAX_CHUNK_CHARS = 1200;
const HEADING_RE = /^##\s+(.+)$/gm;

/**
 * Загружает knowledge_base.md и разбивает на логические чанки по заголовкам ##.
 * Длинные разделы (>1200 символов) дополнительно режутся по абзацам.
 */
export function loadAndChunkKnowledgeBase(filePath: string): KnowledgeChunk[] {
  const raw = readFileSync(filePath, "utf-8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const sections = splitByH2(raw);
  const chunks: KnowledgeChunk[] = [];
  let counter = 0;

  for (const section of sections) {
    const title = section.title.trim();
    const body = section.body.trim();
    if (!title && !body) continue;

    const fullContent = body ? `## ${title}\n\n${body}` : `## ${title}`;

    if (fullContent.length <= MAX_CHUNK_CHARS) {
      if (fullContent.trim().length === 0) continue;
      chunks.push({
        id: `chunk-${String(++counter).padStart(3, "0")}`,
        title,
        content: fullContent.trim(),
      });
      continue;
    }

    const paragraphs = body.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
    let buffer = "";

    const flush = (): void => {
      const text = buffer.trim();
      if (!text) return;
      const content = `## ${title}\n\n${text}`.trim();
      if (!content) return;
      chunks.push({
        id: `chunk-${String(++counter).padStart(3, "0")}`,
        title,
        content,
      });
      buffer = "";
    };

    for (const paragraph of paragraphs) {
      const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
      const candidateFull = `## ${title}\n\n${candidate}`;
      if (candidateFull.length > MAX_CHUNK_CHARS && buffer) {
        flush();
        // Абзац сам по себе длиннее лимита — всё равно отдельный чанк с заголовком.
        if (`## ${title}\n\n${paragraph}`.length > MAX_CHUNK_CHARS) {
          buffer = paragraph;
          flush();
        } else {
          buffer = paragraph;
        }
      } else {
        buffer = candidate;
      }
    }
    flush();
  }

  return chunks.filter((c) => c.content.trim().length > 0);
}

interface Section {
  title: string;
  body: string;
}

function splitByH2(markdown: string): Section[] {
  const matches = [...markdown.matchAll(HEADING_RE)];
  if (matches.length === 0) {
    const trimmed = markdown.trim();
    return trimmed ? [{ title: "Документ", body: trimmed }] : [];
  }

  const sections: Section[] = [];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i]!;
    const title = (match[1] ?? "").trim();
    const start = (match.index ?? 0) + match[0].length;
    const end =
      i + 1 < matches.length
        ? (matches[i + 1]!.index ?? markdown.length)
        : markdown.length;
    const body = markdown.slice(start, end).trim();
    sections.push({ title, body });
  }

  return sections;
}
