/*
 * Eksport CSV w formacie, który polski Excel otwiera poprawnie: separator ";" (przecinek jest separatorem dziesiętnym),
 * liczby z przecinkiem dziesiętnym i BOM UTF-8 na początku (żeby polskie litery się nie rozjechały).
 */

const BOM = '\uFEFF';

/** Pojedyncza komórka: liczby z przecinkiem, tekst w cudzysłowie, ochrona przed "wstrzykiwaniem formuł" w Excelu. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value).replace('.', ',');
  // komórka zaczynająca się od = + - @ mogłaby zostać wykonana jako formuła — dopisujemy apostrof
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv<T extends Record<string, string | number | null | undefined>>(
  rows: T[],
  columns: { key: keyof T; header: string }[],
): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(';')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c.key])).join(';'));
  return BOM + lines.join('\r\n') + '\r\n';
}
