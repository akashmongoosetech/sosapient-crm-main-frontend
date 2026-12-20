import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  Receipt,
  ShieldCheck,
} from 'lucide-react';
import { API_BASE, unwrapApiPayload } from '../api/client';
import { BrandLogo } from '../components/ui/BrandLogo';
import { CRM_BTN_PRIMARY, CRM_BTN_SECONDARY } from '../components/ui/CrmDesignSystem';
import { StatusLabel, formatDateTime, formatShortDate } from '../components/ui/Primitives';
import type { PublicInvoicePayload } from '../types/crm';
import { exportInvoicePdf } from '../utils/exportInvoicePdf';

function formatMoney(amount: number, currency = 'INR'): string {
  const code = String(currency || 'INR').toUpperCase().trim() || 'INR';
  const num = Number(amount || 0);
  const safe = Number.isFinite(num) ? num : 0;
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    }).format(safe);
  } catch {
    return `${code} ${safe.toLocaleString()}`;
  }
}

export function PublicInvoicePage({
  token,
  onNavigate,
}: {
  token: string;
  onNavigate: (path: string) => void;
}) {
  const [invoice, setInvoice] = useState<PublicInvoicePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await fetch(`${API_BASE}/public/invoices/${encodeURIComponent(token)}`);
        const raw = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(raw?.error || 'Invoice link could not be loaded or is no longer active.');
        }
        const data = unwrapApiPayload<PublicInvoicePayload>(raw);
        if (active) setInvoice(data);
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || 'Unable to load invoice.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogo size="md" />
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading invoice &amp; payment status...</span>
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg || !invoice) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
          <div className="mx-auto h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100">
              Invoice Unavailable
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {errorMsg || 'This invoice link is invalid or has been disabled.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className={CRM_BTN_SECONDARY}
          >
            Return to Homepage
          </button>
        </div>
      </div>
    );
  }

  const isPaid = invoice.status === 'Paid';
  const isOverdue = invoice.status === 'Overdue';
  const isVoid = invoice.status === 'Void';
  const accentBar = isPaid
    ? 'bg-emerald-600'
    : isOverdue
      ? 'bg-rose-600'
      : isVoid
        ? 'bg-slate-400'
        : 'bg-[#635BDB]';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Utility Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <div className="flex items-center gap-2.5">
            <StatusLabel status={invoice.status} />
            <button
              type="button"
              onClick={() => exportInvoicePdf(invoice)}
              className={CRM_BTN_PRIMARY}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isPaid ? 'Download Receipt PDF' : 'Download PDF'}</span>
            </button>
          </div>
        </div>

        {/* Paid Banner */}
        {isPaid && (
          <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-display font-bold text-emerald-900 dark:text-emerald-200">
                  Paid in Full — Official Receipt
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                  Total collected {formatMoney(invoice.amount_paid, invoice.currency)}
                  {invoice.paid_at ? ` · Settled on ${formatDateTime(invoice.paid_at)}` : ''}.
                </p>
              </div>
            </div>
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 hidden sm:block" />
          </div>
        )}

        {/* Main Invoice Sheet */}
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className={`h-1.5 ${accentBar}`} />

          <div className="p-6 sm:p-8 space-y-6">
            {/* Title & Balance Due */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#635BDB] dark:text-[#A5B4FC] flex items-center gap-1.5">
                  <Receipt className="h-3.5 w-3.5" />
                  <span>
                    {isPaid ? 'Payment Receipt' : 'Commercial Invoice'} · {invoice.invoice_number}
                  </span>
                </p>
                <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {invoice.title}
                </h1>
                {(invoice.quote_number || invoice.deal_title) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {invoice.quote_number ? `Quote Ref: ${invoice.quote_number}` : ''}
                    {invoice.quote_number && invoice.deal_title ? ' · ' : ''}
                    {invoice.deal_title ? invoice.deal_title : ''}
                  </p>
                )}
              </div>

              <div className="sm:text-right space-y-1 shrink-0">
                <p className="text-[11px] uppercase tracking-wider font-medium text-slate-500 dark:text-slate-400">
                  {isPaid ? 'Balance Due (Settled)' : 'Balance Due'}
                </p>
                <p
                  className={`text-2xl font-display font-bold font-mono tabular-nums ${
                    isPaid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isOverdue
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {formatMoney(invoice.balance_due, invoice.currency)}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Due {formatShortDate(invoice.due_date)} ({invoice.payment_terms})
                </p>
              </div>
            </div>

            {/* Bill To / Seller / Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50/75 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Bill To
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {invoice.company_name || invoice.recipient_name}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {invoice.recipient_name} · {invoice.recipient_email}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Issued By
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {invoice.seller.company_name}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {invoice.seller.owner_name}
                  {invoice.seller.owner_email ? ` · ${invoice.seller.owner_email}` : ''}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Billing Schedule
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-1">
                  Issued: {formatShortDate(invoice.issue_date)}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">
                  Due: {formatShortDate(invoice.due_date)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Terms: {invoice.payment_terms}
                </p>
              </div>
            </div>

            {/* Line Items Table */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Invoice Breakdown
              </h2>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Item &amp; Description</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      <th className="py-2.5 px-4 text-right">Unit Price</th>
                      <th className="py-2.5 px-4 text-right">Disc %</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {invoice.line_items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </p>
                          {item.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.description}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.quantity}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatMoney(item.unit_price, invoice.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.discount_pct || 0}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatMoney(item.line_total, invoice.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="mt-4 flex justify-end">
                <div className="w-full sm:w-80 bg-slate-50/75 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(invoice.subtotal_amount, invoice.currency)}
                    </span>
                  </div>
                  {invoice.discount_amount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>
                        Discount
                        {invoice.discount_type === 'percent' ? ` (${invoice.discount_value}%)` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(invoice.discount_amount, invoice.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Tax ({invoice.tax_rate_pct}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(invoice.tax_amount, invoice.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-slate-100">
                    <span>Invoice Total</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(invoice.total_amount, invoice.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Payments Received</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(invoice.amount_paid, invoice.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <span>Balance Due</span>
                    <span
                      className={`font-mono tabular-nums ${
                        isPaid
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isOverdue
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#635BDB] dark:text-[#A5B4FC]'
                      }`}
                    >
                      {formatMoney(invoice.balance_due, invoice.currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Payments Received Ledger */}
            {invoice.payments.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5 flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Recorded Payments</span>
                </h2>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-900/60 text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        <th className="py-2 px-4">Date</th>
                        <th className="py-2 px-4">Method</th>
                        <th className="py-2 px-4">Reference / UTR</th>
                        <th className="py-2 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {invoice.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatShortDate(p.paid_at)}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                            {p.method}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                            {p.reference || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatMoney(p.amount, invoice.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Payment Instructions & Notes */}
            {(invoice.payment_instructions || invoice.notes) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                {invoice.payment_instructions && (
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Payment Instructions
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {invoice.payment_instructions}
                    </p>
                  </div>
                )}
                {invoice.notes && (
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Notes
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {invoice.notes}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
