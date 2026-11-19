import { strToU8, zipSync } from 'fflate';
export type ReportCell = string | number;
export interface ExportReport { title: string; headers: string[]; rows: ReportCell[][]; note: string }
const xml = (v: string) => v.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!).split('').filter(c => c.charCodeAt(0) >= 32 || ['\t', '\n', '\r'].includes(c)).join('');
export function reportCsv(report: ExportReport) {
  const cell = (v: ReportCell) => '"' + String(typeof v === 'string' && /^[\s]*[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
  return '\ufeff' + [[report.title], [report.note], report.headers, ...report.rows].map(row => row.map(cell).join(',')).join('\r\n');
}
// Minimal standards-based OOXML workbook: strings are inline text, never formulas.
export function reportXlsx(report: ExportReport): Uint8Array {
  const column = (n: number): string => n < 26 ? String.fromCharCode(65 + n) : column(Math.floor(n / 26) - 1) + column(n % 26);
  const rows = [[report.title], [report.note], report.headers, ...report.rows];
  const sheet = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => typeof v === 'number' && Number.isFinite(v) ? `<c r="${column(c)}${i + 1}" t="n"><v>${v}</v></c>` : `<c r="${column(c)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`).join('')}</row>`).join('') + '</sheetData></worksheet>';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
}
export async function reportPdf(report: ExportReport): Promise<Uint8Array> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: report.headers.length > 6 ? 'landscape' : 'portrait' });
  pdf.setFontSize(14); pdf.text(report.title, 14, 15);
  pdf.setFontSize(8); const note = pdf.splitTextToSize(report.note, pdf.internal.pageSize.getWidth() - 28); pdf.text(note, 14, 23);
  autoTable(pdf, { startY: 26 + note.length * 4, head: [report.headers], body: report.rows, styles: { fontSize: 8 }, margin: { bottom: 15 } });
  return new Uint8Array(pdf.output('arraybuffer'));
}
export function downloadFile(name: string, data: string | Uint8Array, type: string) {
  const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data).buffer], { type });
  const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
