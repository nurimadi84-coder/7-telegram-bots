import { google } from "googleapis";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, ".env"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const spreadsheetId = env.GOOGLE_SPREADSHEET_ID;
const sheetName = env.GOOGLE_SHEET_NAME || "Операции";
const auth = new google.auth.GoogleAuth({
  keyFile: path.join(root, env.GOOGLE_CREDENTIALS_PATH || "credentials.json"),
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

const meta = await sheets.spreadsheets.get({
  spreadsheetId,
  fields: "spreadsheetId,properties.title,sheets.properties.title",
});

const titles = (meta.data.sheets ?? []).map((s) => s.properties?.title);
let ensured = false;
if (!titles.includes(sheetName)) {
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: sheetName } } }],
    },
  });
  ensured = true;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${sheetName}'!A1:H1`,
    valueInputOption: "RAW",
    requestBody: {
      values: [[
        "ID заявки",
        "Дата/Время",
        "Username",
        "Имя",
        "Телефон",
        "Выбранная услуга",
        "Сумма",
        "Статус заказа",
      ]],
    },
  });
}

const probeId = `VERIFY-${Date.now()}`;
await sheets.spreadsheets.values.append({
  spreadsheetId,
  range: `'${sheetName}'!A:H`,
  valueInputOption: "USER_ENTERED",
  insertDataOption: "INSERT_ROWS",
  requestBody: {
    values: [[
      probeId,
      new Date().toISOString().replace("T", " ").slice(0, 19),
      "verify_script",
      "CashPulse",
      "7000000000",
      "verify",
      "1",
      "ok",
    ]],
  },
});

console.log(
  JSON.stringify(
    {
      ok: true,
      spreadsheetId,
      title: meta.data.properties?.title,
      sheets: titles,
      sheetEnsured: ensured,
      probeId,
      mode: "ONLINE",
    },
    null,
    2,
  ),
);
