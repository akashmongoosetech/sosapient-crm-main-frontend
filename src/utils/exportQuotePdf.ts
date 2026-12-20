import { jsPDF } from 'jspdf';
import type { DealQuote, PublicProposalPayload } from '../types/crm';

export type ExportableQuoteData = (Partial<DealQuote> & Partial<PublicProposalPayload>) & {
  quote_number: string;
  title: string;
  company_name: string;
  recipient_name: string;
  recipient_email: string;
  currency: string;
  status: string;
  line_items: DealQuote['line_items'];
  subtotal_amount: number;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  discount_amount: number;
  tax_rate_pct: number;
  tax_amount: number;
  total_amount: number;
};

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

function formatPdfDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function exportQuotePdf(quote: ExportableQuoteData): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage();
      y = 16;
    }
  };

  const sellerName = quote.seller?.company_name || 'SoSapient CRM';
  const ownerName = quote.seller?.owner_name || quote.owner_name || 'Account Executive';
  const ownerEmail = quote.seller?.owner_email || quote.owner_email || '';
  const currency = quote.currency || 'INR';

  // Branded Top Banner
  doc.setFillColor(99, 91, 219);
  doc.roundedRect(margin, y, contentWidth, 27, 2.5, 2.5, 'F');
  doc.setTextColor(224, 231, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `${sellerName.toUpperCase()}  ·  COMMERCIAL PROPOSAL  ·  ${quote.quote_number}`,
    margin + 5,
    y + 7
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(quote.title || 'Commercial Proposal', contentWidth - 46);
  doc.text(titleLines[0], margin + 5, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Status: ${quote.status || 'Draft'}   |   Issued: ${formatPdfDate(
      quote.sent_at || quote.created_at || new Date().toISOString()
    )}${quote.valid_until ? `   |   Valid Until: ${formatPdfDate(quote.valid_until)}` : ''}`,
    margin + 5,
    y + 22
  );
  y += 33;

  // Prepared For / Prepared By Two-Column Block
  const halfW = (contentWidth - 6) / 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, halfW, 24, 1.5, 1.5, 'FD');
  doc.roundedRect(margin + halfW + 6, y, halfW, 24, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PREPARED FOR', margin + 3.5, y + 5.5);
  doc.text('PREPARED BY', margin + halfW + 9.5, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(quote.company_name || quote.recipient_name || 'Client', margin + 3.5, y + 11.5);
  doc.text(ownerName, margin + halfW + 9.5, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${quote.recipient_name || ''}${quote.recipient_email ? ` · ${quote.recipient_email}` : ''}`,
    margin + 3.5,
    y + 17
  );
  doc.text(
    `${sellerName}${ownerEmail ? ` · ${ownerEmail}` : ''}`,
    margin + halfW + 9.5,
    y + 17
  );
  if (quote.deal_title) {
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Opportunity: ${quote.deal_title}`, margin + 3.5, y + 21.5);
  }
  y += 30;

  // Executive Summary
  if (quote.executive_summary && quote.executive_summary.trim()) {
    const summaryLines = doc.splitTextToSize(quote.executive_summary.trim(), contentWidth);
    ensureSpace(12 + summaryLines.length * 4.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Executive Summary', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.text(summaryLines, margin, y);
    y += summaryLines.length * 4.3 + 5;
  }

  // Line Items Table
  ensureSpace(28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Itemized Pricing Schedule', margin, y);
  y += 4;

  const colW = {
    item: 78,
    qty: 16,
    rate: 32,
    disc: 18,
    total: contentWidth - (78 + 16 + 32 + 18),
  };

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('ITEM & SCOPE', margin + 2.5, y + 5);
  doc.text('QTY', margin + colW.item + colW.qty - 2, y + 5, { align: 'right' });
  doc.text('UNIT RATE', margin + colW.item + colW.qty + colW.rate - 2, y + 5, { align: 'right' });
  doc.text('DISC %', margin + colW.item + colW.qty + colW.rate + colW.disc - 2, y + 5, {
    align: 'right',
  });
  doc.text('AMOUNT', margin + contentWidth - 2.5, y + 5, { align: 'right' });
  y += 7.5;

  const items = Array.isArray(quote.line_items) ? quote.line_items : [];
  for (const item of items) {
    const descLines = item.description
      ? doc.splitTextToSize(String(item.description).trim(), colW.item - 5)
      : [];
    const rowH = Math.max(8, 6.5 + descLines.length * 3.8);
    ensureSpace(rowH + 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.name || 'Line Item'), margin + 2.5, y + 4.8);

    if (descLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(descLines, margin + 2.5, y + 8.5);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(51, 65, 85);
    doc.text(String(item.quantity ?? 1), margin + colW.item + colW.qty - 2, y + 4.8, {
      align: 'right',
    });
    doc.text(
      formatPdfMoney(item.unit_price || 0, currency),
      margin + colW.item + colW.qty + colW.rate - 2,
      y + 4.8,
      { align: 'right' }
    );
    doc.text(
      `${Number(item.discount_pct || 0)}%`,
      margin + colW.item + colW.qty + colW.rate + colW.disc - 2,
      y + 4.8,
      { align: 'right' }
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(formatPdfMoney(item.line_total || 0, currency), margin + contentWidth - 2.5, y + 4.8, {
      align: 'right',
    });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH, margin + contentWidth, y + rowH);
    y += rowH;
  }

  y += 5;

  // Totals Summary Block (Right-aligned)
  const totalsW = 82;
  const totalsX = margin + contentWidth - totalsW;
  const summaryRows: Array<{ label: string; val: string; highlight?: boolean }> = [
    { label: 'Subtotal', val: formatPdfMoney(quote.subtotal_amount || 0, currency) },
  ];
  if (Number(quote.discount_amount || 0) > 0) {
    summaryRows.push({
      label:
        quote.discount_type === 'percent'
          ? `Discount (${Number(quote.discount_value || 0)}%)`
          : 'Discount',
      val: `-${formatPdfMoney(quote.discount_amount || 0, currency)}`,
    });
  }
  summaryRows.push({
    label: `Tax (${Number(quote.tax_rate_pct || 0)}%)`,
    val: formatPdfMoney(quote.tax_amount || 0, currency),
  });
  summaryRows.push({
    label: 'Total Proposed',
    val: formatPdfMoney(quote.total_amount || 0, currency),
    highlight: true,
  });

  ensureSpace(summaryRows.length * 6.5 + 10);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(totalsX, y, totalsW, summaryRows.length * 6.2 + 5, 1.5, 1.5, 'FD');

  let ty = y + 5.5;
  for (const row of summaryRows) {
    if (row.highlight) {
      doc.setDrawColor(203, 213, 225);
      doc.line(totalsX + 3, ty - 3.5, totalsX + totalsW - 3, ty - 3.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(99, 91, 219);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
    }
    doc.text(row.label, totalsX + 4, ty);
    doc.text(row.val, totalsX + totalsW - 4, ty, { align: 'right' });
    ty += 6.2;
  }
  y += summaryRows.length * 6.2 + 12;

  // Terms & Conditions
  if (quote.terms_and_conditions && quote.terms_and_conditions.trim()) {
    const termLines = doc.splitTextToSize(quote.terms_and_conditions.trim(), contentWidth);
    ensureSpace(14 + termLines.length * 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Commercial Terms & Conditions', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(termLines, margin, y);
    y += termLines.length * 4 + 6;
  }

  // Electronic Approval / Decline Receipt Block
  if (quote.status === 'Approved' && quote.approved_at) {
    ensureSpace(26);
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(margin, y, contentWidth, 22, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(4, 120, 87);
    doc.text('APPROVED & ELECTRONICALLY SIGNED', margin + 4, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(6, 95, 70);
    doc.text(
      `Signed by: ${quote.approved_by_name || quote.recipient_name}   |   Date: ${formatPdfDate(
        quote.approved_at
      )}`,
      margin + 4,
      y + 12.5
    );
    if (quote.approval_note) {
      doc.text(`Client Note: ${quote.approval_note}`, margin + 4, y + 18);
    }
  } else if (quote.status === 'Declined' && quote.declined_at) {
    ensureSpace(20);
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(254, 205, 211);
    doc.roundedRect(margin, y, contentWidth, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(190, 18, 60);
    doc.text(`PROPOSAL DECLINED (${formatPdfDate(quote.declined_at)})`, margin + 4, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Feedback: ${quote.decline_reason || 'Revision requested'}`, margin + 4, y + 12);
  }

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${sellerName} · ${quote.quote_number} · Commercial Proposal`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const safeNum = String(quote.quote_number || 'proposal').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeNum}_proposal.pdf`;
  doc.save(fileName);
  return fileName;
}
