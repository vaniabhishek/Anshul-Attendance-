export function formatDateDDMMYY(value?: string | Date | null): string {
  if (!value) return '--';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const yy = value.slice(2, 4);
    const mm = value.slice(5, 7);
    const dd = value.slice(8, 10);
    return `${dd}-${mm}-${yy}`;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

export function formatTime24(value?: string | Date | null): string {
  if (!value) return '--:--';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDateTimeDDMMYY24(value?: string | Date | null): string {
  if (!value) return '--';
  return `${formatDateDDMMYY(value)} ${formatTime24(value)}`;
}
