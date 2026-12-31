/**
 * Format amount for display (with ₪ symbol and thousands separator)
 */
export function formatAmount(amount: number): string {
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Format a Date to YYYY-MM string
 */
export function formatYearMonth(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** Format a Date to YYYY-MM-DD in local time (toISOString would shift Israeli dates back a day). */
export function formatLocalDate(date: Date): string {
  return `${formatYearMonth(date)}-${String(date.getDate()).padStart(2, '0')}`;
}
