/**
 * Excel helpers (docs/12 §3 CSV/Excel injection). Import: formulas rejected, values read as text.
 * Export: cells starting with = + - @ \t \r are prefixed with ' .
 */
import ExcelJS from 'exceljs';
import { DomainError } from '../core/errors';

const DANGEROUS = /^[=+\-@\t\r]/;

export function safeCell(v: unknown): string | number | Date | null {
  if (v == null) return null;
  if (typeof v === 'number' || v instanceof Date) return v;
  const s = String(v);
  return DANGEROUS.test(s) ? `'${s}` : s;
}

export interface SheetRow {
  row: number; // 1-based Excel row
  values: Record<string, string>;
}

/** Read the first worksheet into header-keyed text rows. Rejects formulas. Max rows guard. */
export async function readSheet(buf: ArrayBuffer | Buffer, maxRows = 5000): Promise<SheetRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as ArrayBuffer);
  } catch {
    throw new DomainError('invalidFile');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new DomainError('invalidFile');
  const headers: string[] = [];
  ws.getRow(1).eachCell((c, col) => (headers[col] = String(c.text ?? '').trim()));
  const out: SheetRow[] = [];
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n === 1) return;
    if (out.length >= maxRows) throw new DomainError('invalidFile');
    const values: Record<string, string> = {};
    r.eachCell({ includeEmpty: false }, (c, col) => {
      const key = headers[col];
      if (!key) return;
      if (c.type === ExcelJS.ValueType.Formula) throw new DomainError('invalidFile');
      values[key] = c.type === ExcelJS.ValueType.Date ? (c.value as Date).toISOString().slice(0, 10) : String(c.text ?? '').trim();
    });
    if (Object.values(values).some(Boolean)) out.push({ row: n, values });
  });
  return out;
}

export async function buildWorkbook(sheets: { name: string; columns: { header: string; key: string; width?: number }[]; rows: Record<string, unknown>[]; rtl?: boolean }[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LMS';
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name, { views: [{ rightToLeft: s.rtl ?? false, state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({ ...c, width: c.width ?? 20 }));
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows) ws.addRow(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)])));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
