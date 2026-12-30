import * as XLSX from 'xlsx';
import { rowsToCsv } from '@/lib/csvExport';
import { CATEGORY_LABELS, EMAIL_LABELS, REGISTRATION_LABELS, RETIRED_CATEGORY_LABELS, TEMPLATE_HEADERS, VERIFICATION_LABELS } from './statuses';

export function safeCsvCell(value) {
  const s = value == null ? '' : String(value);
  if (/^\+\d{8,15}$/.test(s)) return s;
  return /^[\s]*[=+\-@]|^[\t\r]/.test(s) ? `'${s}` : s;
}

function file(base, format, headers, rows, { textColumns = [] } = {}) {
  if (format === 'xlsx') {
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows.map((r) => r.map((v) => (v == null ? '' : String(v))))]);
    if (textColumns.length) {
      for (let r = 1; r <= 200; r += 1) for (const c of textColumns) sheet[XLSX.utils.encode_cell({ r, c })] = { t: 's', v: '', z: '@' };
      sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 200, c: headers.length - 1 } });
    }
    sheet['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Colleges');
    return { name: `${base}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
  }
  return { name: `${base}.csv`, type: 'text/csv; charset=utf-8', body: `\uFEFF${rowsToCsv(headers, rows.map((r) => r.map(safeCsvCell)))}` };
}

export const templateFile = (format) => file('bulk-college-registration-template', format, TEMPLATE_HEADERS, [], { textColumns: [3, 5] });

export function resultsFile(format, records) {
  const headers = ['File', 'Worksheet', 'Row', 'College Name', 'Contact Person', 'Email', 'Phone', 'Outreach Status', 'Validation',
    'Registration Status', 'Email Status', 'Last Triggered', 'Trigger Count', 'Verification Status', 'Error Details'];
  return file('bulk-college-registration-results', format, headers, records.map((r) => [
    r.fileName, r.sheetName || '', r.rowNumber, r.collegeName, r.contactName, r.email, r.phone, r.sourceStatus, CATEGORY_LABELS[r.category] || RETIRED_CATEGORY_LABELS[r.category] || r.category,
    REGISTRATION_LABELS[r.registrationStatus], EMAIL_LABELS[r.emailStatus], r.lastTriggeredAt || '', r.triggerCount,
    r.verification ? [VERIFICATION_LABELS[r.verification], r.verificationNote].filter(Boolean).join(' - ') : '', r.error,
  ]));
}
