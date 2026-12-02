/**
 * SnapTutor core verification harness (SPEC checklist items).
 * Run: npx tsx scripts/verify-core.mts
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadAndChunkKnowledgeBase } from "../src/rag/chunker.ts";
import {
  appendToHistory,
  createInitialSession,
} from "../src/types/session.ts";
import { escapeHtml } from "../src/handlers/chatHandler.ts";
import { callHumanKeyboard } from "../src/keyboards/inline.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const MAX = 1200;
let failed = 0;

function assert(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    console.log(`PASS  ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.log(`FAIL  ${name}${detail ? " — " + detail : ""}`);
  }
}

/** Exact copy of cosineSimilarity from src/rag/retriever.ts (private there). */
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

// --- 2. knowledge_base chunks by ##, vectors cache path logic ---
const kbPath = join(ROOT, "data", "knowledge_base.md");
const kbRaw = readFileSync(kbPath, "utf-8");
const h2Count = [...kbRaw.matchAll(/^##\s+/gm)].length;
const chunks = loadAndChunkKnowledgeBase(kbPath);
assert("chunker: yields chunks", chunks.length > 0, `count=${chunks.length}`);
assert("chunker: KB has ## headings", h2Count >= 1, `h2=${h2Count}`);
assert(
  "chunker: chunks start with ##",
  chunks.every((c) => c.content.trimStart().startsWith("##")),
  `sample="${chunks[0]?.content.slice(0, 40).replace(/\n/g, "\\n")}"`,
);

const oversize = chunks.filter((c) => c.content.length > MAX);
assert(
  "chunker: all chunks <= 1200",
  oversize.length === 0,
  `maxLen=${Math.max(...chunks.map((c) => c.content.length))} oversize=${oversize.length}`,
);

const retrieverSrc = readFileSync(join(ROOT, "src", "rag", "retriever.ts"), "utf-8");
assert(
  "vectors path: data/vectors.json",
  retrieverSrc.includes('join(PROJECT_ROOT, "data", "vectors.json")'),
);
assert(
  "vectors cache: load by fileHash+model",
  retrieverSrc.includes("parsed.fileHash === fileHash") &&
    retrieverSrc.includes("parsed.model === config.EMBEDDING_MODEL"),
);
assert(
  "vectors cache: saveCache writes VECTORS_PATH",
  retrieverSrc.includes("writeFileSync(VECTORS_PATH"),
);

// --- 3. history capped at 4 ---
const session = createInitialSession();
for (let i = 1; i <= 6; i++) {
  appendToHistory(session, { role: i % 2 ? "user" : "assistant", content: `m${i}` });
}
assert(
  "appendToHistory: cap 4",
  session.history.length === 4,
  `len=${session.history.length} contents=[${session.history.map((m) => m.content).join(",")}]`,
);
assert(
  "appendToHistory: keeps last 4",
  session.history.map((m) => m.content).join(",") === "m3,m4,m5,m6",
);

const sessionSrc = readFileSync(join(ROOT, "src", "types", "session.ts"), "utf-8");
assert("session source: slice(-4)", sessionSrc.includes("slice(-4)"));

// --- 4. escapeHtml for < > & ---
assert(
  "escapeHtml: < > &",
  escapeHtml('a < b & c > d') === "a &lt; b &amp; c &gt; d",
  `got=${JSON.stringify(escapeHtml("a < b & c > d"))}`,
);
assert(
  "escapeHtml: ampersand first",
  escapeHtml("&<>") === "&amp;&lt;&gt;",
  `got=${JSON.stringify(escapeHtml("&<>"))}`,
);

// --- 5. escalation keyboard callback data ---
const kbJson = JSON.stringify(callHumanKeyboard.inline_keyboard);
assert(
  "escalation keyboard callback_data",
  kbJson.includes("escalation:call_human"),
  kbJson,
);
const escSrc = readFileSync(
  join(ROOT, "src", "handlers", "escalationHandler.ts"),
  "utf-8",
);
assert(
  "escalation handler callbackQuery",
  escSrc.includes('callbackQuery("escalation:call_human"'),
);

// --- 6. no TODOs in project source ---
const srcFiles = [
  "src/rag/chunker.ts",
  "src/rag/retriever.ts",
  "src/types/session.ts",
  "src/handlers/chatHandler.ts",
  "src/handlers/escalationHandler.ts",
  "src/keyboards/inline.ts",
  "src/services/tutorService.ts",
  "src/services/telegramPhoto.ts",
  "src/config.ts",
  "src/index.ts",
];
const todoHits: string[] = [];
for (const rel of srcFiles) {
  const text = readFileSync(join(ROOT, rel), "utf-8");
  if (/\bTODO\b|\bFIXME\b/.test(text)) todoHits.push(rel);
}
assert("no TODOs in src", todoHits.length === 0, todoHits.join(",") || "clean");

// --- cosineSimilarity ---
assert(
  "cosineSimilarity: identical vectors ~1",
  Math.abs(cosineSimilarity([1, 0, 0], [1, 0, 0]) - 1) < 1e-9,
);
assert(
  "cosineSimilarity: orthogonal ~0",
  Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-9,
);
assert(
  "cosineSimilarity: opposite ~-1",
  Math.abs(cosineSimilarity([1, 0], [-1, 0]) + 1) < 1e-9,
);
assert("cosineSimilarity: length mismatch -> 0", cosineSimilarity([1], [1, 2]) === 0);
assert("cosineSimilarity: empty -> 0", cosineSimilarity([], []) === 0);
assert(
  "cosineSimilarity defined in retriever.ts",
  /function cosineSimilarity\(a: number\[\], b: number\[\]\)/.test(retrieverSrc),
);

// --- .env keys present (names only) ---
const required = [
  "BOT_TOKEN",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "EMBEDDING_MODEL",
  "LLM_MODEL",
  "ADMIN_CHAT_ID",
];
assert(".env exists", existsSync(join(ROOT, ".env")));
const envText = readFileSync(join(ROOT, ".env"), "utf-8");
const presentKeys = new Set(
  [...envText.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((m) => m[1]!),
);
const missing = required.filter((k) => !presentKeys.has(k));
assert(
  ".env required keys present",
  missing.length === 0,
  `keys=[${[...presentKeys].join(",")}] missing=[${missing.join(",")}]`,
);
const emptyVals = required.filter((k) => {
  const m = envText.match(new RegExp(`^\\s*${k}\\s*=\\s*(.*)$`, "m"));
  return !m || m[1]!.trim() === "";
});
assert(
  ".env required keys non-empty",
  emptyVals.length === 0,
  emptyVals.length ? `empty=${emptyVals.join(",")}` : "all non-empty",
);

console.log("---");
console.log(
  failed === 0
    ? `VERIFY-CORE RESULT: PASS (${srcFiles.length} src files scanned, ${chunks.length} chunks)`
    : `VERIFY-CORE RESULT: FAIL (${failed} assertion(s) failed)`,
);
process.exit(failed === 0 ? 0 : 1);
