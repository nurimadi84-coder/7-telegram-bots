import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { google } from "googleapis";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const credPath = path.join(root, "credentials.json");
const envPath = path.join(root, ".env");
const shareTo = process.env.SHARE_TO || "nurimadi84@gmail.com";

const HEADERS = [
  "ID заявки",
  "Дата/Время",
  "Username",
  "Имя",
  "Телефон",
  "Выбранная услуга",
  "Сумма",
  "Статус заказа",
];

const auth = new google.auth.GoogleAuth({
  keyFile: credPath,
  scopes: [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
  ],
});

const sheets = google.sheets({ version: "v4", auth });
const drive = google.drive({ version: "v3", auth });

const created = await sheets.spreadsheets.create({
  requestBody: {
    properties: { title: "CashPulse" },
    sheets: [{ properties: { title: "Операции" } }],
  },
});

const spreadsheetId = created.data.spreadsheetId;
if (!spreadsheetId) {
  throw new Error("spreadsheets.create returned no id");
}

await sheets.spreadsheets.values.update({
  spreadsheetId,
  range: "'Операции'!A1:H1",
  valueInputOption: "RAW",
  requestBody: { values: [HEADERS] },
});

let shareOk = false;
let shareError = null;
try {
  await drive.permissions.create({
    fileId: spreadsheetId,
    sendNotificationEmail: false,
    requestBody: {
      type: "user",
      role: "writer",
      emailAddress: shareTo,
    },
  });
  shareOk = true;
} catch (err) {
  shareError = err instanceof Error ? err.message : String(err);
}

const envRaw = fs.readFileSync(envPath, "utf8");
const nextEnv = envRaw.includes("GOOGLE_SPREADSHEET_ID=")
  ? envRaw.replace(
      /^GOOGLE_SPREADSHEET_ID=.*$/m,
      `GOOGLE_SPREADSHEET_ID=${spreadsheetId}`,
    )
  : `${envRaw.trimEnd()}\nGOOGLE_SPREADSHEET_ID=${spreadsheetId}\n`;
fs.writeFileSync(envPath, nextEnv, "utf8");

const probe = await sheets.spreadsheets.get({
  spreadsheetId,
  fields: "spreadsheetId,properties.title,sheets.properties.title",
});

console.log(
  JSON.stringify(
    {
      ok: true,
      spreadsheetId,
      title: probe.data.properties?.title ?? null,
      sheets: (probe.data.sheets ?? []).map((s) => s.properties?.title),
      sharedWith: shareOk ? shareTo : null,
      shareError,
      url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
      envUpdated: true,
    },
    null,
    2,
  ),
);
