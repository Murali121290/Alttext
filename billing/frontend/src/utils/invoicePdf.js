import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { loadConfig } from './fx';

// The built-in PDF fonts have no ₹ glyph, so amounts use a symbol only where the
// font has one and the currency code otherwise (e.g. "INR 1,234.00").
const PDF_SYMBOLS = { USD: '$', GBP: '£', EUR: '€' };
const INK = [30, 41, 59];
const MUTED = [100, 116, 139];
const HEAD = [51, 65, 85];

function money(value, currency) {
  const n = (Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sym = PDF_SYMBOLS[currency];
  return sym ? `${sym}${n}` : `${currency} ${n}`;
}

/** Loads an image URL as a data URL plus its size, or null if it can't be loaded. */
async function loadImage(url) {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    // Shrink to print size (keeps invoices small) on a white background.
    const scale = Math.min(1, 600 / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), w: canvas.width, h: canvas.height, type: 'JPEG' };
  } catch {
    return null;
  }
}

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Works out GST for an invoice.
 * export   -> 0% (zero-rated under LUT)
 * domestic -> GST_RATE %; same state as us = CGST + SGST (half each), other state = IGST.
 * A client with no state code is treated as same state.
 */
export function gstFor(client, subtotal, inv) {
  const rate = Number(inv.gstRate) || 0;
  if ((client.gstType || (client.currency === 'INR' ? 'domestic' : 'export')) !== 'domestic') {
    return { type: 'export', lines: [[`IGST 0% (export)`, 0]], tax: 0 };
  }
  const ours = String(inv.stateCode || '');
  const theirs = String(client.stateCode || '');
  if (!theirs || !ours || theirs === ours) {
    const half = round2((subtotal * rate) / 200);
    return { type: 'intra', lines: [[`CGST ${rate / 2}%`, half], [`SGST ${rate / 2}%`, half]], tax: half * 2 };
  }
  const igst = round2((subtotal * rate) / 100);
  return { type: 'inter', lines: [[`IGST ${rate}%`, igst]], tax: igst };
}

const fmtDate = (s) => {
  if (!s) return '-';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return d ? `${d}-${m}-${y}` : s;
};

/**
 * Builds and downloads an invoice for one client and one month.
 * @param {object} p
 * @param {object} p.client      client record (name, currency, id)
 * @param {Array}  p.jobs        that client's jobs for the month (with homeTotal etc.)
 * @param {string} p.month       "YYYY-MM"
 * @param {string} p.monthName   e.g. "December 2026"
 * @param {string} p.home        home currency code (e.g. "INR")
 */
export async function downloadInvoicePdf({ client, jobs, month, monthName, home }) {
  const cfg = await loadConfig();
  const inv = cfg.invoice || {};
  const currency = client.currency || jobs[0]?.currency || 'USD';
  const invoiceNo = `${inv.prefix || 'INV'}-${month.replace('-', '')}-${String(client.id || client.name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')}`;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;

  // Header: logo + company (left), invoice details (right)
  const logo = await loadImage(inv.logo);
  let leftY = 50;
  if (logo) {
    const lw = 150;
    const lh = (lw * logo.h) / logo.w;
    doc.addImage(logo.dataUrl, logo.type || 'PNG', M, 28, lw, lh);
    leftY = 28 + lh + 16;
  }
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(logo ? 12 : 16);
  doc.text(inv.companyName || 'Company name not set (.env INVOICE_COMPANY_NAME)', M, leftY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const address = (inv.companyAddress || '').split('\n').filter(Boolean);
  if (inv.gstEnabled && inv.gstin) address.push(`GSTIN: ${inv.gstin}`);
  address.forEach((line, i) => doc.text(line, M, leftY + 15 + i * 12));
  const headerBottom = Math.max(leftY + 15 + address.length * 12, 125);

  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('INVOICE', W - M, 52, { align: 'right' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  const details = [
    ['Invoice No', invoiceNo],
    ['Invoice Date', fmtDate(new Date().toISOString())],
    ['Period', monthName],
    ['Currency', currency],
    ...(inv.gstEnabled && inv.sac ? [['SAC', inv.sac]] : []),
  ];
  details.forEach(([k, v], i) => {
    doc.setTextColor(...MUTED);
    doc.text(k, W - M - 150, 72 + i * 13);
    doc.setTextColor(...INK);
    doc.text(String(v), W - M, 72 + i * 13, { align: 'right' });
  });

  // Bill to
  const billY = headerBottom + 24;
  doc.setDrawColor(226, 232, 240);
  doc.line(M, billY - 14, W - M, billY - 14);
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('BILL TO', M, billY);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.text(client.name, M, billY + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const billLines = String(client.address || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (inv.gstEnabled && client.gstType === 'domestic' && client.gstin) billLines.push(`GSTIN: ${client.gstin}`);
  if (inv.gstEnabled && client.gstType === 'domestic' && client.stateCode) billLines.push(`State code: ${client.stateCode}`);
  billLines.forEach((l, i) => doc.text(l, M, billY + 30 + i * 12));
  const billExtra = billLines.length * 12;

  // Line items: one row per job
  const sorted = [...jobs].sort((a, b) => String(a.receivedDate).localeCompare(String(b.receivedDate)));
  const body = sorted.map((j, i) => [
    i + 1,
    j.jobId,
    fmtDate(j.receivedDate),
    fmtDate(j.dispatchDate),
    j.simpleCount || 0,
    j.mediumCount || 0,
    j.complexCount || 0,
    (j.simpleCount || 0) + (j.mediumCount || 0) + (j.complexCount || 0),
    money(j.extrasPrice, currency),
    money(j.totalPrice, currency),
  ]);
  const sum = (k) => sorted.reduce((s, j) => s + (Number(j[k]) || 0), 0);
  const images = sum('simpleCount') + sum('mediumCount') + sum('complexCount');

  autoTable(doc, {
    startY: billY + 34 + billExtra,
    margin: { left: M, right: M },
    head: [['#', 'Job ID', 'Received', 'Dispatched', 'Simple', 'Medium', 'Complex', 'Images', 'Extras', 'Amount']],
    body,
    foot: [[
      '', 'Total', '', '',
      sum('simpleCount'), sum('mediumCount'), sum('complexCount'), images,
      money(sum('extrasPrice'), currency),
      money(sum('totalPrice'), currency),
    ]],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4, textColor: INK, lineColor: [226, 232, 240] },
    headStyles: { fillColor: HEAD, textColor: 255, fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [241, 245, 249], textColor: INK, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
    },
    didParseCell: (d) => {
      if (d.section === 'foot' && d.column.index >= 4) d.cell.styles.halign = 'right';
    },
  });

  // Totals box
  let y = doc.lastAutoTable.finalY + 24;
  const boxX = W - M - 230;
  const line = (label, value, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 12 : 9.5);
    doc.setTextColor(...(bold ? INK : MUTED));
    doc.text(label, boxX, y);
    doc.setTextColor(...INK);
    doc.text(value, W - M, y, { align: 'right' });
    y += bold ? 20 : 15;
  };
  const subtotal = round2(sum('totalPrice'));
  const gst = inv.gstEnabled ? gstFor(client, subtotal, inv) : { type: 'off', lines: [], tax: 0 };
  const grand = round2(subtotal + gst.tax);
  line('Images billed', String(images));
  line('Extras', money(sum('extrasPrice'), currency));
  if (inv.gstEnabled) line('Subtotal', money(subtotal, currency));
  gst.lines.forEach(([label, v]) => line(label, money(v, currency)));
  doc.setDrawColor(203, 213, 225);
  doc.line(boxX, y - 8, W - M, y - 8);
  y += 4;
  line(`Total Due (${currency})`, money(grand, currency), true);
  if (gst.type === 'export' && inv.lutNote) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(inv.lutNote, W - M, y, { align: 'right' });
    y += 14;
  }

  // Home-currency equivalent, for reference only
  const homeTotal = sorted.every((j) => j.homeTotal != null) ? sum('homeTotal') * (subtotal ? grand / subtotal : 1) : null;
  if (home && currency !== home && homeTotal != null) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`Approx. ${money(homeTotal, home)} at the exchange rates recorded for each job.`, W - M, y, {
      align: 'right',
    });
    y += 14;
  }

  // Payment terms + footer
  if (inv.paymentTerms) {
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(inv.paymentTerms, M, y);
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`${invoiceNo} · Page ${p} of ${pages}`, W / 2, doc.internal.pageSize.getHeight() - 20, {
      align: 'center',
    });
  }

  doc.save(`Invoice-${invoiceNo}.pdf`);
}
