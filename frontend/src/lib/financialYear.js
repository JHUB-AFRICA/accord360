// JKUAT's financial year runs July to June. "2025" means 2025/26:
// 1 July 2025 to 30 June 2026.
export function financialYearOf(value) {
  const day = new Date(value);
  if (Number.isNaN(day.getTime())) return null;
  return day.getMonth() >= 6 ? day.getFullYear() : day.getFullYear() - 1;
}

export function financialYearLabel(startYear) {
  return `${startYear}/${String((Number(startYear) + 1) % 100).padStart(2, "0")}`;
}

// The current financial year and the ones before it, newest first.
export function recentFinancialYears(count = 12, today = new Date()) {
  const current = financialYearOf(today);
  return Array.from({ length: count }, (_, index) => current - index);
}
