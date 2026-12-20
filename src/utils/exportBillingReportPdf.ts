import { jsPDF } from 'jspdf';
import type { BillingCommandCenterOverview } from '../types/crm';

function formatPdfMoney(amount: number, currency = 'INR'): string {
  const code = String(currency || 'INR').toUpperCase().trim() || 'INR';
  const num = Number(amount || 0);
  const safe = Number.isFinite(num) ? num : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}${code} ${formatted}`;
}

function truncateText(text: string, maxLen: number): string {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1))}…`;
}

export function exportBillingReportPdf(
  overview: BillingCommandCenterOverview,
  options?: { currencyLabel?: string; dateRangeLabel?: string }
): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const currency = overview.primaryCurrency || 'INR';
  const generatedOn = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  let y = 12;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 14;
    }
  };

  // Header Banner
  doc.setFillColor(23, 32, 51);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'F');

  doc.setTextColor(199, 210, 254);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('SOSAPIENT CRM  ·  EXECUTIVE BILLING, AR AGING & RENEWAL REPORT', margin + 6, y + 7);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Accounts Receivable & Contract Renewal Statement', margin + 6, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const scopeBits = [
    `Generated: ${generatedOn}`,
    `Primary Currency: ${options?.currencyLabel || currency}`,
    options?.dateRangeLabel || 'All issue dates',
  ];
  doc.text(scopeBits.join('   |   '), margin + 6, y + 20.5);
  y += 30;

  // KPI Strip
  const kpis = [
    { label: 'TOTAL BILLED', value: formatPdfMoney(overview.summary.totalBilled, currency) },
    { label: 'COLLECTED', value: formatPdfMoney(overview.summary.totalCollected, currency) },
    { label: 'OUTSTANDING AR', value: formatPdfMoney(overview.summary.totalOutstanding, currency) },
    { label: 'OVERDUE AR', value: formatPdfMoney(overview.summary.overdueAmount, currency) },
    { label: 'COLLECTION RATE', value: `${overview.summary.collectionRatePct.toFixed(1)}%` },
    { label: 'ACTIVE ARR', value: formatPdfMoney(overview.summary.activeArr, currency) },
  ];
  const gap = 3;
  const boxW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, boxW, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + 3, y + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(truncateText(k.value, 22), x + 3, y + 12);
  });
  y += 23;

  // Section 1: AR Aging Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Accounts Receivable Aging Buckets', margin, y);
  y += 4;

  const agingCols = [
    { label: 'Aging Bucket', w: 90, align: 'left' as const },
    { label: 'Open Invoices', w: 40, align: 'right' as const },
    { label: 'Balance Due', w: 70, align: 'right' as const },
    { label: '% of Open AR', w: contentWidth - 200, align: 'right' as const },
  ];
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  let cx = margin;
  agingCols.forEach((col) => {
    const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
    doc.text(col.label, tx, y + 4.8, { align: col.align });
    cx += col.w;
  });
  y += 7;

  doc.setFont('helvetica', 'normal');
  overview.agingBuckets.forEach((bucket, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(250, 251, 252);
      doc.rect(margin, y, contentWidth, 6.5, 'F');
    }
    const share =
      overview.summary.totalOutstanding > 0
        ? `${((bucket.amount / overview.summary.totalOutstanding) * 100).toFixed(1)}%`
        : '0.0%';
    const rowVals = [bucket.label, String(bucket.count), formatPdfMoney(bucket.amount, currency), share];
    cx = margin;
    doc.setTextColor(30, 41, 59);
    agingCols.forEach((col, ci) => {
      const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
      doc.text(rowVals[ci], tx, y + 4.5, { align: col.align });
      cx += col.w;
    });
    y += 6.5;
  });
  y += 7;

  // Section 2: Account Aging Rollup
  ensureSpace(32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Top Accounts by Open & Overdue Balance', margin, y);
  y += 4;

  const accCols = [
    { label: 'Account', w: 69, align: 'left' as const },
    { label: 'Current', w: 32, align: 'right' as const },
    { label: '1–30d', w: 32, align: 'right' as const },
    { label: '31–60d', w: 32, align: 'right' as const },
    { label: '61–90d', w: 32, align: 'right' as const },
    { label: '90+d', w: 32, align: 'right' as const },
    { label: 'Total Open', w: contentWidth - 229, align: 'right' as const },
  ];
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  cx = margin;
  accCols.forEach((col) => {
    const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
    doc.text(col.label, tx, y + 4.8, { align: col.align });
    cx += col.w;
  });
  y += 7;

  const topAccounts = overview.overdueAccounts.slice(0, 12);
  if (topAccounts.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('No open receivable balances across the selected scope.', margin + 3, y + 5);
    y += 10;
  } else {
    doc.setFont('helvetica', 'normal');
    topAccounts.forEach((acc, idx) => {
      ensureSpace(7);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 251, 252);
        doc.rect(margin, y, contentWidth, 6.2, 'F');
      }
      const c = acc.currency || currency;
      const vals = [
        truncateText(acc.company_name, 34),
        formatPdfMoney(acc.current, c),
        formatPdfMoney(acc.days_1_30, c),
        formatPdfMoney(acc.days_31_60, c),
        formatPdfMoney(acc.days_61_90, c),
        formatPdfMoney(acc.days_90_plus, c),
        formatPdfMoney(acc.totalOutstanding, c),
      ];
      cx = margin;
      doc.setTextColor(30, 41, 59);
      accCols.forEach((col, ci) => {
        const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
        doc.text(vals[ci], tx, y + 4.4, { align: col.align });
        cx += col.w;
      });
      y += 6.2;
    });
  }
  y += 8;

  // Section 3: Open & Overdue Invoice Ledger
  ensureSpace(32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Invoice Ledger Snapshot', margin, y);
  y += 4;

  const invCols = [
    { label: 'Invoice #', w: 32, align: 'left' as const },
    { label: 'Account', w: 58, align: 'left' as const },
    { label: 'Status', w: 28, align: 'left' as const },
    { label: 'Due Date', w: 26, align: 'left' as const },
    { label: 'Days Over', w: 20, align: 'right' as const },
    { label: 'Total', w: 34, align: 'right' as const },
    { label: 'Paid', w: 34, align: 'right' as const },
    { label: 'Balance', w: contentWidth - 232, align: 'right' as const },
  ];
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  cx = margin;
  invCols.forEach((col) => {
    const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
    doc.text(col.label, tx, y + 4.8, { align: col.align });
    cx += col.w;
  });
  y += 7;

  const invoiceSnapshot = overview.invoices.slice(0, 25);
  doc.setFont('helvetica', 'normal');
  invoiceSnapshot.forEach((inv, idx) => {
    ensureSpace(7);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 251, 252);
      doc.rect(margin, y, contentWidth, 6, 'F');
    }
    const vals = [
      inv.invoice_number,
      truncateText(inv.company_name || inv.recipient_name, 28),
      inv.status,
      inv.due_date || '—',
      inv.days_overdue > 0 ? `${inv.days_overdue}d` : '—',
      formatPdfMoney(inv.total_amount, inv.currency),
      formatPdfMoney(inv.amount_paid, inv.currency),
      formatPdfMoney(inv.balance_due, inv.currency),
    ];
    cx = margin;
    doc.setTextColor(30, 41, 59);
    invCols.forEach((col, ci) => {
      const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
      doc.text(vals[ci], tx, y + 4.2, { align: col.align });
      cx += col.w;
    });
    y += 6;
  });
  y += 8;

  // Section 4: Upcoming Contract Renewals
  ensureSpace(32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Contract Renewal Schedule', margin, y);
  y += 4;

  const ctrCols = [
    { label: 'Contract #', w: 32, align: 'left' as const },
    { label: 'Account', w: 58, align: 'left' as const },
    { label: 'Cycle', w: 26, align: 'left' as const },
    { label: 'Renewal Date', w: 28, align: 'left' as const },
    { label: 'Window', w: 24, align: 'right' as const },
    { label: 'Auto Renew', w: 24, align: 'left' as const },
    { label: 'Status', w: 36, align: 'left' as const },
    { label: 'Contract Value', w: contentWidth - 228, align: 'right' as const },
  ];
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  cx = margin;
  ctrCols.forEach((col) => {
    const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
    doc.text(col.label, tx, y + 4.8, { align: col.align });
    cx += col.w;
  });
  y += 7;

  const contractSnapshot = overview.contracts.slice(0, 20);
  if (contractSnapshot.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('No contract renewals found in the selected scope.', margin + 3, y + 5);
  } else {
    doc.setFont('helvetica', 'normal');
    contractSnapshot.forEach((ctr, idx) => {
      ensureSpace(7);
      if (idx % 2 === 1) {
        doc.setFillColor(250, 251, 252);
        doc.rect(margin, y, contentWidth, 6, 'F');
      }
      const dLeft = ctr.days_to_renewal ?? ctr.days_until_renewal;
      const winLabel =
        dLeft === null || dLeft === undefined
          ? '—'
          : dLeft < 0
            ? `${Math.abs(dLeft)}d past`
            : `${dLeft}d`;
      const vals = [
        ctr.contract_number,
        truncateText(ctr.company_name, 28),
        ctr.billing_cycle,
        ctr.renewal_date || '—',
        winLabel,
        ctr.auto_renew ? 'Yes' : 'Manual',
        ctr.status,
        formatPdfMoney(ctr.contract_value, ctr.currency),
      ];
      cx = margin;
      doc.setTextColor(30, 41, 59);
      ctrCols.forEach((col, ci) => {
        const tx = col.align === 'right' ? cx + col.w - 3 : cx + 3;
        doc.text(vals[ci], tx, y + 4.2, { align: col.align });
        cx += col.w;
      });
      y += 6;
    });
  }

  // Page footer numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `SoSapient CRM — Confidential Finance Report  ·  Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  const filename = `sosapient-ar-renewal-report-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}
