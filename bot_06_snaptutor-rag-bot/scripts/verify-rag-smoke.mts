/**
 * Optional RAG smoke: initRagIndex → confirm vectors.json.
 * Run: npx tsx scripts/verify-rag-smoke.mts
 */
import { existsSync, statSync } from "node:fs";
import {
  initRagIndex,
  getIndexSize,
  VECTORS_PATH,
} from "../src/rag/retriever.ts";

console.log(`[smoke] VECTORS_PATH=${VECTORS_PATH}`);
console.log(`[smoke] vectors exists before: ${existsSync(VECTORS_PATH)}`);

await initRagIndex();

const size = getIndexSize();
const exists = existsSync(VECTORS_PATH);
const bytes = exists ? statSync(VECTORS_PATH).size : 0;

console.log(`[smoke] index size=${size}`);
console.log(`[smoke] vectors exists after: ${exists} bytes=${bytes}`);

if (size <= 0 || !exists || bytes <= 2) {
  console.log("VERIFY-RAG RESULT: FAIL");
  process.exit(1);
}

console.log("VERIFY-RAG RESULT: PASS");
process.exit(0);
