import ExcelJS from 'exceljs';
import { natureFlags } from './calculator';
import { resolveRates } from './fx';
import { symbolFor } from './currency';

const WN = 'Writing nature of Alt-txt';
const CX = 'Complexity';

const BASE_COLUMNS = [
  { header: 'Job Id', key: 'jobId', width: 22 },
  { header: 'Client', key: 'clientName', width: 26 },
  { header: 'Received Date', key: 'receivedDate', width: 14, type: 'date' },
  { header: 'Manual', key: 'manual', width: 12, center: true, group: WN },
  { header: 'AI Generated', key: 'ai', width: 14, center: true, group: WN },
  { header: 'Writer', key: 'writer', width: 18 },
  { header: 'QC Name', key: 'qcName', width: 18 },
  { header: 'Dispatch Date', key: 'dispatchDate', width: 14, type: 'date' },
  { header: 'Simple', key: 'simpleCount', width: 9, type: 'count', group: CX },
  { header: 'Price', key: 'simplePrice', width: 11, type: 'money', group: CX },
  { header: 'Medium', key: 'mediumCount', width: 9, type: 'count', group: CX },
  { header: 'Price', key: 'mediumPrice', width: 11, type: 'money', group: CX },
  { header: 'Complex', key: 'complexCount', width: 9, type: 'count', group: CX },
  { header: 'Price', key: 'complexPrice', width: 11, type: 'money', group: CX },
  { header: 'Extras', key: 'extrasPrice', width: 11, type: 'money' },
  { header: 'Total', key: 'totalPrice', width: 13, type: 'money', bold: true },
  { header: 'Currency', key: 'currency', width: 10, center: true },
  { header: 'Cost Spent', key: 'costSpent', width: 13, type: 'money' },
  { header: 'Utilisation (%)', key: 'utilisation', width: 15, type: 'pct' },
];

// Home-currency columns (e.g. INR), named from .env HOME_CURRENCY.
const BLUE = 'FF334155'; // header / title colour (charcoal grey)
const BORDER = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const ALL_BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };

const moneyFmt = (symbol) => `"${symbol}"#,##0.00`;

function toDate(s) {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return y ? new Date(Date.UTC(y, m - 1, d)) : null;
}

function buildColumns(home) {
  if (!home) return BASE_COLUMNS;
  const g = `Converted to ${home}`;
  return [
    ...BASE_COLUMNS,
    { header: 'Rate', key: 'fxRate', width: 10, type: 'rate', group: g },
    { header: 'Rate Date', key: 'fxDate', width: 17, type: 'datetime', group: g },
    { header: 'Rate Source', key: 'fxSourceText', width: 22, center: true, group: g },
    { header: 'Live Rate (then)', key: 'fxLiveThen', width: 16, type: 'rate', group: g },
    { header: `Total (${home})`, key: 'homeTotal', width: 15, type: 'home', bold: true, group: g },
    { header: `Cost (${home})`, key: 'homeCost', width: 15, type: 'home', group: g },
    { header: `Net (${home})`, key: 'homeNet', width: 15, type: 'home', bold: true, group: g },
  ];
}

export async function exportJobsToExcel(jobs, { month = null, monthName = '' } = {}) {
  const { home, rates } = await resolveRates(jobs);
  const COLUMNS = buildColumns(home);
  const homeSym = symbolFor(home);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Planning & Billing', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  // Leave room for the filter dropdown arrow so headers are never hidden.
  ws.columns = COLUMNS.map((c) => ({ key: c.key, width: Math.max(c.width, c.header.length + 6) }));
  const lastCol = COLUMNS.length;

  // Title rows
  ws.mergeCells(1, 1, 1, lastCol);
  const title = ws.getCell(1, 1);
  title.value = 'Alt-Text Billing & Planning Sheet';
  title.font = { bold: true, size: 15, color: { argb: BLUE } };
  ws.getRow(1).height = 24;
  ws.mergeCells(2, 1, 2, lastCol);
  const sub = ws.getCell(2, 1);
  sub.value = `${monthName ? `Month: ${monthName} · ` : 'All months · '}Exported ${new Date().toLocaleString()} · ${jobs.length} job(s)`;
  sub.font = { italic: true, size: 10, color: { argb: 'FF64748B' } };

  // Two-row header: group titles on row 3, column names on row 4.
  const styleHead = (cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { ...ALL_BORDERS, top: { style: 'thin', color: { argb: 'FFFFFFFF' } } };
  };
  let i = 0;
  while (i < COLUMNS.length) {
    const c = COLUMNS[i];
    const col = i + 1;
    if (c.group) {
      let end = i;
      while (end + 1 < COLUMNS.length && COLUMNS[end + 1].group === c.group) end++;
      ws.mergeCells(3, col, 3, end + 1);
      ws.getCell(3, col).value = c.group;
      for (let k = i; k <= end; k++) {
        ws.getCell(4, k + 1).value = COLUMNS[k].header;
        styleHead(ws.getCell(3, k + 1));
        styleHead(ws.getCell(4, k + 1));
      }
      i = end + 1;
    } else {
      ws.mergeCells(3, col, 4, col);
      ws.getCell(3, col).value = c.header;
      styleHead(ws.getCell(3, col));
      styleHead(ws.getCell(4, col));
      i++;
    }
  }
  ws.getRow(3).height = 20;
  ws.getRow(4).height = 20;

  // Data
  jobs.forEach((j, idx) => {
    const { rate, date } = rates[idx];
    const conv = (v) => (rate ? Math.round((Number(v) || 0) * rate * 100) / 100 : null);
    const row = ws.addRow({
      ...j,
      fxRate: rate,
      // Excel has no time zones: write the local clock time.
      fxDate: date ? new Date(date.getTime() - date.getTimezoneOffset() * 60000) : null,
      // Audit trail: was the rate typed by hand, and what was the market rate then?
      fxSourceText:
        Number(j.fxRate) > 0
          ? j.fxSource === 'manual'
            ? 'Manual'
            : j.fxSource === 'live'
              ? 'Live'
              : j.fxSource === 'same'
                ? 'Same currency'
                : 'Saved (source not recorded)'
          : rate
            ? 'Live at export'
            : 'No rate',
      fxLiveThen: j.fxSource === 'manual' && Number(j.fxLiveRate) > 0 ? Number(j.fxLiveRate) : null,
      homeTotal: conv(j.totalPrice),
      homeCost: conv(j.costSpent),
      homeNet: rate ? conv((Number(j.totalPrice) || 0) - (Number(j.costSpent) || 0)) : null,
      receivedDate: toDate(j.receivedDate),
      dispatchDate: toDate(j.dispatchDate),
      manual: natureFlags(j.writingNature).manual ? 'Yes' : 'No',
      ai: natureFlags(j.writingNature).ai ? 'Yes' : 'No',
      utilisation: (Number(j.utilisation) || 0) / 100,
    });
    COLUMNS.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.border = ALL_BORDERS;
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      if (c.type === 'money') cell.numFmt = moneyFmt(j.symbol || '$');
      if (c.type === 'pct') cell.numFmt = '0.0%';
      if (c.type === 'date') cell.numFmt = 'dd-mm-yyyy';
      if (c.type === 'datetime') cell.numFmt = 'dd-mm-yyyy hh:mm';
      if (c.type === 'rate') cell.numFmt = '0.0000';
      if (c.type === 'home') cell.numFmt = `"${homeSym}"#,##0.00`;
      if (c.type || c.center) {
        const centered = c.center || c.type === 'date' || c.type === 'datetime';
        cell.alignment = { horizontal: centered ? 'center' : 'right' };
      }
      if (c.bold) cell.font = { bold: true, color: { argb: 'FF15803D' } };
    });
  });

  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + jobs.length, column: lastCol } };

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = month
    ? `alt-text-planning-${month}.xlsx`
    : `alt-text-planning-all-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
