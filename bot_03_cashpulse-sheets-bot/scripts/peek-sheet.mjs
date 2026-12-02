import { google } from "googleapis";
import fs from "node:fs";

const env = Object.fromEntries(
  fs
    .readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const auth = new google.auth.GoogleAuth({
  keyFile: "credentials.json",
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });
const id = env.GOOGLE_SPREADSHEET_ID;
const meta = await sheets.spreadsheets.get({
  spreadsheetId: id,
  fields: "properties.title,sheets.properties.title",
});
const values = await sheets.spreadsheets.values.get({
  spreadsheetId: id,
  range: "'Операции'!A1:H5",
});
console.log(
  JSON.stringify(
    {
      title: meta.data.properties?.title,
      sheets: (meta.data.sheets ?? []).map((s) => s.properties?.title),
      rows: values.data.values ?? [],
    },
    null,
    2,
  ),
);
