export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Форматирует сумму с пробелами тысяч: +45 000 ₸ */
export function formatMoney(amount: number, currencySymbol: string): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const sign = amount > 0 ? "+" : amount < 0 ? "−" : "";
  return `${sign}${formatted} ${currencySymbol}`;
}
