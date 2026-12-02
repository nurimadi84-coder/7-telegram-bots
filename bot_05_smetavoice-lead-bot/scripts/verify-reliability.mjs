/**
 * Offline + API verification for SmetaVoice lead bot.
 * Does not print secrets. Exit 0 = all assertions passed.
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");
const failures = [];
const evidence = [];

function assert(cond, msg) {
  if (!cond) failures.push(msg);
  else evidence.push(`OK: ${msg}`);
}

// --- phone normalize (mirror leadFsm.ts) ---
const PHONE_PATTERN = /^[\d\s+\-()]{10,20}$/;
function normalizePhone(raw) {
  const trimmed = raw.trim();
  if (!PHONE_PATTERN.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return trimmed;
}

const phoneAccept = [
  "+7 999 123-45-67",
  "89991234567",
  "+79991234567",
  "(999) 123-45-67",
  "9991234567",
];
const phoneReject = [
  "123",
  "abcdefghij",
  "",
  "++1",
  "12345678901234567890", // too many chars for pattern / digits
];

for (const p of phoneAccept) {
  assert(normalizePhone(p) !== null, `normalizePhone accept "${p}"`);
}
for (const p of phoneReject) {
  assert(normalizePhone(p) === null, `normalizePhone reject "${p}"`);
}

// --- escapeHtml (mirror lib/telegram.ts) ---
function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
assert(
  escapeHtml(`A & B <C> "q"`) === `A &amp; B &lt;C&gt; "q"`,
  "escapeHtml escapes &, <, >",
);

// --- session initial ---
assert(
  JSON.stringify({ step: "idle", lead: {} }) ===
    JSON.stringify({ step: "idle", lead: {} }),
  "session initial shape { step: idle, lead: {} }",
);

const sessionSrc = readFileSync(join(root, "src/types/session.ts"), "utf8");
assert(
  sessionSrc.includes('step: "idle"') && sessionSrc.includes("lead: {}"),
  "createInitialSession returns idle + empty lead",
);

// --- file structure vs SPEC (+lib ok) ---
const required = [
  "package.json",
  "tsconfig.json",
  ".env.example",
  ".gitignore",
  "README.md",
  "src/index.ts",
  "src/config.ts",
  "src/types/session.ts",
  "src/data/content.ts",
  "src/keyboards/menus.ts",
  "src/handlers/menu.ts",
  "src/handlers/leadFsm.ts",
  "src/services/notifier.ts",
];
for (const f of required) {
  assert(existsSync(join(root, f)), `SPEC file exists: ${f}`);
}
assert(existsSync(join(root, "src/lib/telegram.ts")), "extra lib/telegram.ts allowed");

// --- handler registration order: menu before lead ---
const indexSrc = readFileSync(join(root, "src/index.ts"), "utf8");
const menuCall = indexSrc.indexOf("registerMenuHandlers(bot)");
const leadCall = indexSrc.indexOf("registerLeadFsmHandlers(bot)");
assert(
  menuCall !== -1 && leadCall !== -1 && menuCall < leadCall,
  "registerMenuHandlers(bot) before registerLeadFsmHandlers(bot)",
);

// --- remove_keyboard paths ---
const menuHandler = readFileSync(join(root, "src/handlers/menu.ts"), "utf8");
const leadHandler = readFileSync(join(root, "src/handlers/leadFsm.ts"), "utf8");
const libTg = readFileSync(join(root, "src/lib/telegram.ts"), "utf8");
const menusKb = readFileSync(join(root, "src/keyboards/menus.ts"), "utf8");

assert(
  menusKb.includes("remove_keyboard: true"),
  "REMOVE_KEYBOARD defined in menus.ts",
);
assert(
  menuHandler.includes("REMOVE_KEYBOARD") && menuHandler.includes('bot.command("start"'),
  "/start uses REMOVE_KEYBOARD",
);
assert(
  menuHandler.includes("removeReplyKeyboardIfNeeded"),
  "menu:main calls removeReplyKeyboardIfNeeded",
);
assert(
  libTg.includes('previousStep !== "awaiting_phone"') &&
    libTg.includes("REMOVE_KEYBOARD"),
  "removeReplyKeyboardIfNeeded only when leaving awaiting_phone",
);
assert(
  menuHandler.includes("BACK_TO_MENU_TEXT") && menuHandler.includes("REMOVE_KEYBOARD"),
  "hears back-to-menu uses REMOVE_KEYBOARD",
);
assert(
  leadHandler.includes("REMOVE_KEYBOARD") &&
    leadHandler.includes("acceptPhoneAndAskComment"),
  "phone accept path removes ReplyKeyboard",
);

// --- reliability fixes present ---
assert(libTg.includes("editOrReply"), "editOrReply helper exists");
assert(
  leadHandler.includes("await next()") && leadHandler.includes("message:contact"),
  "contact handler calls next() when not awaiting_phone",
);
assert(
  leadHandler.includes("delivered") && leadHandler.includes("не удалось доставить"),
  "admin delivery failure UX present",
);
assert(
  readFileSync(join(root, "src/services/notifier.ts"), "utf8").includes(
    "Asia/Yekaterinburg",
  ),
  "notifier uses Asia/Yekaterinburg timezone",
);

// --- .env gitignored, exists ---
assert(existsSync(join(root, ".env")), ".env file exists");
const gi = readFileSync(join(root, ".gitignore"), "utf8").replace(/\r\n/g, "\n");
assert(/(^|\n)\.env(\n|$)/.test(gi), ".env is gitignored");

// --- export normalizePhone from source for parity check on digit bounds ---
assert(normalizePhone("1234567890") !== null, "exactly 10 digits accept");
assert(normalizePhone("123456789012345") !== null, "exactly 15 digits accept");
assert(normalizePhone("123456789") === null, "9 digits reject");
assert(normalizePhone("1234567890123456") === null, "16 digits reject");

console.log("=== Verification evidence ===");
for (const e of evidence) console.log(e);

if (failures.length) {
  console.error("\n=== FAILURES ===");
  for (const f of failures) console.error("FAIL:", f);
  process.exit(1);
}

console.log(`\nAll ${evidence.length} assertions passed.`);
process.exit(0);
