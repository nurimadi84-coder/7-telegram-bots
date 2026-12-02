import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import { config } from "../config.js";
import {
  loadAndChunkKnowledgeBase,
  type KnowledgeChunk,
} from "./chunker.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = join(__dirname, "..", "..");
export const KNOWLEDGE_BASE_PATH = join(PROJECT_ROOT, "data", "knowledge_base.md");
export const VECTORS_PATH = join(PROJECT_ROOT, "data", "vectors.json");

export interface IndexedChunk extends KnowledgeChunk {
  embedding: number[];
}

export interface RetrievedChunk extends KnowledgeChunk {
  score: number;
}

interface VectorsCacheFile {
  fileHash: string;
  model: string;
  chunks: IndexedChunk[];
}

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
});

let index: IndexedChunk[] = [];

function sha256File(filePath: string): string {
  const data = readFileSync(filePath);
  return createHash("sha256").update(data).digest("hex");
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const BATCH = 64;
  const result: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH);
    const response = await openai.embeddings.create({
      model: config.EMBEDDING_MODEL,
      input: batch,
    });
    const sorted = [...response.data].sort((a, b) => a.index - b.index);
    for (const item of sorted) {
      result.push(item.embedding);
    }
  }

  return result;
}

function loadCache(fileHash: string): IndexedChunk[] | null {
  if (!existsSync(VECTORS_PATH)) return null;
  try {
    const raw = readFileSync(VECTORS_PATH, "utf-8");
    const parsed = JSON.parse(raw) as VectorsCacheFile;
    if (
      parsed.fileHash === fileHash &&
      parsed.model === config.EMBEDDING_MODEL &&
      Array.isArray(parsed.chunks) &&
      parsed.chunks.length > 0
    ) {
      return parsed.chunks;
    }
  } catch {
    return null;
  }
  return null;
}

function saveCache(fileHash: string, chunks: IndexedChunk[]): void {
  mkdirSync(dirname(VECTORS_PATH), { recursive: true });
  const payload: VectorsCacheFile = {
    fileHash,
    model: config.EMBEDDING_MODEL,
    chunks,
  };
  writeFileSync(VECTORS_PATH, JSON.stringify(payload), "utf-8");
}

/**
 * Индексация RAG при старте: кэш vectors.json по SHA-256 knowledge_base.md.
 */
export async function initRagIndex(): Promise<void> {
  const fileHash = sha256File(KNOWLEDGE_BASE_PATH);
  const cached = loadCache(fileHash);

  if (cached) {
    index = cached;
    console.log(
      `[RAG] Loaded ${index.length} chunks from cache (hash=${fileHash.slice(0, 12)}…)`,
    );
    return;
  }

  const chunks = loadAndChunkKnowledgeBase(KNOWLEDGE_BASE_PATH);
  if (chunks.length === 0) {
    throw new Error("Knowledge base produced zero chunks — check data/knowledge_base.md");
  }

  console.log(`[RAG] Embedding ${chunks.length} chunks…`);
  const embeddings = await embedTexts(chunks.map((c) => c.content));

  index = chunks.map((chunk, i) => ({
    ...chunk,
    embedding: embeddings[i]!,
  }));

  saveCache(fileHash, index);
  console.log(
    `[RAG] Indexed ${index.length} chunks and saved vectors.json (hash=${fileHash.slice(0, 12)}…)`,
  );
}

/**
 * Top-K чанков по косинусному сходству с запросом.
 */
export async function retrieveRelevantChunks(
  query: string,
  topK = 2,
  minScore = 0.30,
): Promise<RetrievedChunk[]> {
  if (index.length === 0) {
    throw new Error("RAG index is empty — call initRagIndex() first");
  }

  const trimmed = query.trim();
  if (!trimmed) return [];

  const [queryEmbedding] = await embedTexts([trimmed]);
  if (!queryEmbedding) return [];

  const scored: RetrievedChunk[] = index.map((chunk) => ({
    id: chunk.id,
    title: chunk.title,
    content: chunk.content,
    score: cosineSimilarity(queryEmbedding, chunk.embedding),
  }));

  return scored
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function getIndexSize(): number {
  return index.length;
}
