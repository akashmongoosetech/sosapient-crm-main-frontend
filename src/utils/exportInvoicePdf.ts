import { jsPDF } from 'jspdf';
import type { Invoice, PublicInvoicePayload } from '../types/crm';

export type ExportableInvoiceData = (Partial<Invoice> & Partial<PublicInvoicePayload>) & {
  invoice_number: string;
  title: string;
  company_name: string;
  recipient_name: string;
  recipient_email: string;
  currency: string;
  issue_date?: string;
  due_date?: string;
  payment_terms?: string;
  status: string;
  line_items: Invoice['line_items'];
  discount_type: 'percent' | 'flat';
  discount_value: number;
  discount_amount: number;
  tax_rate_pct: number;
  tax_amount: number;
  subtotal_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  payments?: Array<{
    id?: string;
    amount: number;
    paid_at: string;
    method: string;
    reference?: string;
  }>;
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

export function exportInvoicePdf(invoice: ExportableInvoiceData): string {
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

  const sellerName = invoice.seller?.company_name || 'SoSapient CRM';
  const ownerName = invoice.seller?.owner_name || invoice.owner_name || 'Finance & Accounts';
  const ownerEmail = invoice.seller?.owner_email || invoice.owner_email || '';
  const currency = invoice.currency || 'INR';
  const isPaid = invoice.status === 'Paid';
  const isVoid = invoice.status === 'Void';
  const isOverdue = invoice.status === 'Overdue';

  // Branded Top Banner
  if (isPaid) {
    doc.setFillColor(5, 150, 105);
  } else if (isOverdue) {
    doc.setFillColor(220, 38, 38);
  } else if (isVoid) {
    doc.setFillColor(100, 116, 139);
  } else {
    doc.setFillColor(99, 91, 219);
  }
  doc.roundedRect(margin, y, contentWidth, 27, 2.5, 2.5, 'F');

  doc.setTextColor(238, 242, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const docLabel = isPaid ? 'TAX INVOICE & PAYMENT RECEIPT' : 'COMMERCIAL INVOICE';
  doc.text(
    `${sellerName.toUpperCase()}  ·  ${docLabel}  ·  ${invoice.invoice_number}`,
    margin + 5,
    y + 7
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(invoice.title || 'Invoice', contentWidth - 48);
  doc.text(titleLines[0], margin + 5, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.text(
    `Status: ${invoice.status}   |   Issued: ${formatPdfDate(invoice.issue_date)}   |   Due: ${formatPdfDate(
      invoice.due_date
    )} (${invoice.payment_terms || 'Net 15'})`,
    margin + 5,
    y + 22
  );

  // Corner Stamp for PAID IN FULL / VOID
  if (isPaid || isVoid) {
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin + contentWidth - 38, y + 7.5, 33, 10, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(isPaid ? 'PAID IN FULL' : 'VOIDED', margin + contentWidth - 21.5, y + 13.8, {
      align: 'center',
    });
  }

  y += 33;

  // Bill To / Issued By Two-Column Block
  const halfW = (contentWidth - 6) / 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin, y, halfW, 25, 1.5, 1.5, 'FD');
  doc.roundedRect(margin + halfW + 6, y, halfW, 25, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILL TO', margin + 3.5, y + 5.5);
  doc.text('ISSUED BY', margin + halfW + 9.5, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.company_name || invoice.recipient_name || 'Client', margin + 3.5, y + 11.5);
  doc.text(sellerName, margin + halfW + 9.5, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${invoice.recipient_name || ''}${invoice.recipient_email ? ` · ${invoice.recipient_email}` : ''}`,
    margin + 3.5,
    y + 17
  );
  doc.text(
    `${ownerName}${ownerEmail ? ` · ${ownerEmail}` : ''}`,
    margin + halfW + 9.5,
    y + 17
  );
  if (invoice.quote_number || invoice.deal_title) {
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const refText = [
      invoice.quote_number ? `Quote Ref: ${invoice.quote_number}` : '',
      invoice.deal_title ? `Deal: ${invoice.deal_title}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    doc.text(refText, margin + 3.5, y + 22);
  }
  y += 31;

  // Line Items Table
  ensureSpace(28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Invoice Line Items', margin, y);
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
  doc.text('ITEM & DESCRIPTION', margin + 2.5, y + 5);
  doc.text('QTY', margin + colW.item + colW.qty - 2, y + 5, { align: 'right' });
  doc.text('UNIT RATE', margin + colW.item + colW.qty + colW.rate - 2, y + 5, { align: 'right' });
  doc.text('DISC %', margin + colW.item + colW.qty + colW.rate + colW.disc - 2, y + 5, {
    align: 'right',
  });
  doc.text('AMOUNT', margin + contentWidth - 2.5, y + 5, { align: 'right' });
  y += 7.5;

  const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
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

  y += 6;

  // Totals & Balance Summary Block (Right-aligned)
  const totalsW = 86;
  const totalsX = margin + contentWidth - totalsW;
  const summaryRows: Array<{ label: string; val: string; color?: [number, number, number]; bold?: boolean; divider?: boolean }> = [
    { label: 'Subtotal', val: formatPdfMoney(invoice.subtotal_amount || 0, currency) },
  ];
  if (Number(invoice.discount_amount || 0) > 0) {
    summaryRows.push({
      label:
        invoice.discount_type === 'percent'
          ? `Discount (${Number(invoice.discount_value || 0)}%)`
          : 'Discount',
      val: `-${formatPdfMoney(invoice.discount_amount || 0, currency)}`,
      color: [5, 150, 105],
    });
  }
  summaryRows.push({
    label: `Tax (${Number(invoice.tax_rate_pct || 0)}%)`,
    val: formatPdfMoney(invoice.tax_amount || 0, currency),
  });
  summaryRows.push({
    label: 'Invoice Total',
    val: formatPdfMoney(invoice.total_amount || 0, currency),
    bold: true,
    divider: true,
  });
  summaryRows.push({
    label: 'Payments Received',
    val: `-${formatPdfMoney(invoice.amount_paid || 0, currency)}`,
    color: [5, 150, 105],
  });
  summaryRows.push({
    label: isPaid ? 'Balance Due (Settled)' : 'Balance Due',
    val: formatPdfMoney(invoice.balance_due || 0, currency),
    bold: true,
    divider: true,
    color: isPaid ? [5, 150, 105] : isOverdue ? [220, 38, 38] : [99, 91, 219],
  });

  ensureSpace(summaryRows.length * 6.5 + 10);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(totalsX, y, totalsW, summaryRows.length * 6.3 + 5, 1.5, 1.5, 'FD');

  let ty = y + 5.5;
  for (const row of summaryRows) {
    if (row.divider) {
      doc.setDrawColor(203, 213, 225);
      doc.line(totalsX + 3, ty - 3.6, totalsX + totalsW - 3, ty - 3.6);
    }
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 9.5 : 8.3);
    if (row.color) {
      doc.setTextColor(row.color[0], row.color[1], row.color[2]);
    } else if (row.bold) {
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    doc.text(row.label, totalsX + 4, ty);
    doc.text(row.val, totalsX + totalsW - 4, ty, { align: 'right' });
    ty += 6.3;
  }

  y += summaryRows.length * 6.3 + 12;

  // Payments Ledger Table (if any recorded payments)
  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  if (payments.length > 0) {
    ensureSpace(16 + payments.length * 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Recorded Payments & Receipts', margin, y);
    y += 3.5;

    doc.setFillColor(236, 253, 245);
    doc.rect(margin, y, contentWidth, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(6, 95, 70);
    doc.text('DATE', margin + 2.5, y + 4.6);
    doc.text('METHOD', margin + 36, y + 4.6);
    doc.text('REFERENCE / UTR', margin + 78, y + 4.6);
    doc.text('AMOUNT RECEIVED', margin + contentWidth - 2.5, y + 4.6, { align: 'right' });
    y += 6.8;

    for (const p of payments) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(51, 65, 85);
      doc.text(formatPdfDate(p.paid_at), margin + 2.5, y + 4.8);
      doc.text(String(p.method || 'Bank Transfer'), margin + 36, y + 4.8);
      doc.text(String(p.reference || '—'), margin + 78, y + 4.8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(formatPdfMoney(p.amount || 0, currency), margin + contentWidth - 2.5, y + 4.8, {
        align: 'right',
      });
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 7, margin + contentWidth, y + 7);
      y += 7;
    }
    y += 6;
  }

  // Payment Instructions & Notes
  if (invoice.payment_instructions && invoice.payment_instructions.trim()) {
    const instLines = doc.splitTextToSize(invoice.payment_instructions.trim(), contentWidth);
    ensureSpace(14 + instLines.length * 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Payment Instructions', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(instLines, margin, y);
    y += instLines.length * 4 + 5;
  }

  if (invoice.notes && invoice.notes.trim()) {
    const noteLines = doc.splitTextToSize(invoice.notes.trim(), contentWidth);
    ensureSpace(12 + noteLines.length * 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Notes', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(noteLines, margin, y);
  }

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${sellerName} · ${invoice.invoice_number} · ${isPaid ? 'Official Payment Receipt' : 'Commercial Invoice'}`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const safeNum = String(invoice.invoice_number || 'invoice').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeNum}_${isPaid ? 'receipt' : 'invoice'}.pdf`;
  doc.save(fileName);
  return fileName;
}
