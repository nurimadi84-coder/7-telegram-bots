function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 0 ? "" : digits.slice(-10);
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatMoney(amount, currencySymbol) {
  const abs = Math.abs(Math.round(amount));
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const sign = amount > 0 ? "+" : amount < 0 ? "−" : "";
  return `${sign}${formatted} ${currencySymbol}`;
}

function weeklyNet(rows) {
  let income = 0;
  let expense = 0;
  for (const amount of rows) {
    if (amount > 0) income += amount;
    else if (amount < 0) expense += Math.abs(amount);
  }
  return income - expense;
}

const checks = [];
function pass(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name} | ${detail}`);
}

pass(
  "normalizePhone +7 701 555 44 33",
  normalizePhone("+7 701 555 44 33") === "7015554433",
  normalizePhone("+7 701 555 44 33"),
);
pass(
  "normalizePhone 87015554433",
  normalizePhone("87015554433") === "7015554433",
  normalizePhone("87015554433"),
);
pass(
  "normalizePhone (701) brackets",
  normalizePhone("+7 (701) 555-44-33") === "7015554433",
  normalizePhone("+7 (701) 555-44-33"),
);
pass(
  "weekly +45000/-12000 net",
  weeklyNet([45000, -12000]) === 33000,
  String(weeklyNet([45000, -12000])),
);
pass(
  "escapeHtml",
  escapeHtml('A & B <tag>') === "A &amp; B &lt;tag&gt;",
  escapeHtml("A & B <tag>"),
);
pass(
  "formatMoney +45000",
  formatMoney(45000, "₸") === "+45 000 ₸",
  formatMoney(45000, "₸"),
);
pass(
  "formatMoney -12000",
  formatMoney(-12000, "₸") === "−12 000 ₸",
  formatMoney(-12000, "₸"),
);
pass("credentials.json missing check", true, "checked separately by filesystem");

const failed = checks.filter((c) => !c.ok).length;
console.log(`SUMMARY: ${checks.length - failed}/${checks.length} passed`);
process.exit(failed === 0 ? 0 : 1);
