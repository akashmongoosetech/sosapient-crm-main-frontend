import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSignature,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { API_BASE, unwrapApiPayload } from '../api/client';
import { BrandLogo } from '../components/ui/BrandLogo';
import {
  CRM_BTN_DANGER,
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_TEXTAREA,
} from '../components/ui/CrmDesignSystem';
import { StatusLabel, formatDateTime, formatShortDate } from '../components/ui/Primitives';
import type { PublicProposalPayload } from '../types/crm';
import { exportQuotePdf } from '../utils/exportQuotePdf';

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

export function PublicProposalPage({
  token,
  onNavigate,
}: {
  token: string;
  onNavigate: (path: string) => void;
}) {
  const [proposal, setProposal] = useState<PublicProposalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [decisionMode, setDecisionMode] = useState<'approve' | 'decline'>('approve');
  const [signerName, setSignerName] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await fetch(`${API_BASE}/public/proposals/${encodeURIComponent(token)}`);
        const raw = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(raw?.error || 'Proposal link could not be loaded or has expired.');
        }
        const data = unwrapApiPayload<PublicProposalPayload>(raw);
        if (!active) return;
        setProposal(data);
        setSignerName(data.recipient_name || '');
        setSignerEmail(data.recipient_email || '');
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || 'Unable to load proposal.');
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

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposal) return;
    if (!signerName.trim() || !signerEmail.trim()) {
      toast.error('Please confirm your full name and email address.');
      return;
    }
    if (decisionMode === 'decline' && note.trim().length < 2) {
      toast.error('Please enter brief feedback so our team can revise the proposal.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `${API_BASE}/public/proposals/${encodeURIComponent(token)}/decision`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision: decisionMode,
            signer_name: signerName.trim(),
            signer_email: signerEmail.trim(),
            note: note.trim(),
          }),
        }
      );
      const raw = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(raw?.error || 'Unable to submit proposal response.');
      }
      const updated = unwrapApiPayload<PublicProposalPayload>(raw);
      setProposal(updated);
      toast.success(
        decisionMode === 'approve'
          ? 'Proposal approved and electronically signed.'
          : 'Revision feedback recorded and sent to the account executive.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record proposal response.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogo size="md" />
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading commercial proposal...</span>
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg || !proposal) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
          <div className="mx-auto h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100">
              Proposal Unavailable
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {errorMsg || 'This proposal link is invalid or has been revoked.'}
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

  const canRespond =
    proposal.status !== 'Approved' &&
    proposal.status !== 'Declined' &&
    proposal.status !== 'Expired';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Header Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <div className="flex items-center gap-2.5">
            <StatusLabel status={proposal.status} />
            <button
              type="button"
              onClick={() => exportQuotePdf(proposal)}
              className={CRM_BTN_SECONDARY}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>

        {/* Main Proposal Sheet */}
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="h-1.5 bg-[#635BDB]" />

          <div className="p-6 sm:p-8 space-y-6">
            {/* Title & Quote Meta */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#635BDB] dark:text-[#A5B4FC]">
                  Commercial Proposal · {proposal.quote_number}
                </p>
                <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {proposal.title}
                </h1>
                {proposal.deal_title && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Opportunity: {proposal.deal_title}
                  </p>
                )}
              </div>
              <div className="sm:text-right space-y-1 shrink-0">
                <p className="text-[11px] uppercase tracking-wider font-medium text-slate-500 dark:text-slate-400">
                  Total Investment
                </p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatMoney(proposal.total_amount, proposal.currency)}
                </p>
                {proposal.valid_until && (
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Valid until {formatShortDate(proposal.valid_until)}
                  </p>
                )}
              </div>
            </div>

            {/* Client & Seller Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/75 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Prepared For
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {proposal.company_name || proposal.recipient_name}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {proposal.recipient_name} · {proposal.recipient_email}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Prepared By
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {proposal.seller.company_name}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {proposal.seller.owner_name}
                  {proposal.seller.owner_email ? ` · ${proposal.seller.owner_email}` : ''}
                </p>
              </div>
            </div>

            {/* Executive Summary */}
            {proposal.executive_summary && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Executive Summary
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {proposal.executive_summary}
                </p>
              </div>
            )}

            {/* Itemized Pricing Table */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Itemized Pricing Schedule
              </h2>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Item &amp; Scope</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      <th className="py-2.5 px-4 text-right">Unit Price</th>
                      <th className="py-2.5 px-4 text-right">Disc %</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {proposal.line_items.map((item, idx) => (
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
                          {formatMoney(item.unit_price, proposal.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.discount_pct || 0}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatMoney(item.line_total, proposal.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Block */}
              <div className="mt-4 flex justify-end">
                <div className="w-full sm:w-80 bg-slate-50/75 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(proposal.subtotal_amount, proposal.currency)}
                    </span>
                  </div>
                  {proposal.discount_amount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>
                        Discount
                        {proposal.discount_type === 'percent' ? ` (${proposal.discount_value}%)` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(proposal.discount_amount, proposal.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Tax ({proposal.tax_rate_pct}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(proposal.tax_amount, proposal.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <span>Total Proposed</span>
                    <span className="font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC]">
                      {formatMoney(proposal.total_amount, proposal.currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Terms & Conditions */}
            {proposal.terms_and_conditions && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Commercial Terms &amp; Conditions
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {proposal.terms_and_conditions}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Client Approval / E-Sign Section */}
        {proposal.status === 'Approved' ? (
          <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm sm:text-base font-display font-bold text-emerald-900 dark:text-emerald-200">
                  Proposal Approved &amp; Electronically Signed
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                  Signed by <strong>{proposal.approved_by_name}</strong> on{' '}
                  {formatDateTime(proposal.approved_at)}.
                  {proposal.approval_note ? ` Note: "${proposal.approval_note}"` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => exportQuotePdf(proposal)}
              className={CRM_BTN_SECONDARY}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Signed PDF</span>
            </button>
          </div>
        ) : proposal.status === 'Declined' ? (
          <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-xl p-6 flex items-start gap-3">
            <XCircle className="h-6 w-6 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm sm:text-base font-display font-bold text-rose-900 dark:text-rose-200">
                Revisions Requested / Proposal Declined
              </h3>
              <p className="text-xs text-rose-800 dark:text-rose-300 mt-0.5">
                Recorded on {formatDateTime(proposal.declined_at)}.
                {proposal.decline_reason ? ` Feedback: ${proposal.decline_reason}` : ''}
              </p>
            </div>
          </div>
        ) : proposal.status === 'Expired' ? (
          <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-6 flex items-start gap-3">
            <AlertCircle className="h-6 w-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm sm:text-base font-display font-bold text-amber-900 dark:text-amber-200">
                This Proposal Has Expired
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Validity ended on {formatShortDate(proposal.valid_until)}. Contact{' '}
                {proposal.seller.owner_name} ({proposal.seller.owner_email}) for an updated quote.
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <FileSignature className="h-5 w-5 text-[#635BDB]" />
                <div>
                  <h2 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-slate-100">
                    Electronic Approval &amp; Sign-Off
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Approve this commercial schedule directly or request revisions from{' '}
                    {proposal.seller.owner_name}.
                  </p>
                </div>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setDecisionMode('approve')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    decisionMode === 'approve'
                      ? 'bg-white dark:bg-slate-800 text-[#635BDB] dark:text-[#A5B4FC] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Approve &amp; Sign
                </button>
                <button
                  type="button"
                  onClick={() => setDecisionMode('decline')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    decisionMode === 'decline'
                      ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Request Revisions
                </button>
              </div>
            </div>

            {canRespond && (
              <form onSubmit={handleSubmitDecision} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={CRM_LABEL}>
                      {decisionMode === 'approve'
                        ? 'Authorized Signer Full Name *'
                        : 'Your Full Name *'}
                    </label>
                    <input
                      required
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Full legal name"
                      className={CRM_INPUT}
                    />
                  </div>
                  <div>
                    <label className={CRM_LABEL}>Business Email *</label>
                    <input
                      type="email"
                      required
                      value={signerEmail}
                      onChange={(e) => setSignerEmail(e.target.value)}
                      placeholder="name@company.com"
                      className={CRM_INPUT}
                    />
                  </div>
                </div>
                <div>
                  <label className={CRM_LABEL}>
                    {decisionMode === 'approve'
                      ? 'PO Number or Onboarding Note (Optional)'
                      : 'Requested Changes or Feedback *'}
                  </label>
                  <textarea
                    rows={3}
                    required={decisionMode === 'decline'}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      decisionMode === 'approve'
                        ? 'Optional PO reference or target kickoff date...'
                        : 'Let us know what pricing, seats, or terms you would like adjusted...'
                    }
                    className={CRM_TEXTAREA}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Instant confirmation copy &amp; audit receipt recorded automatically.</span>
                  </p>
                  {decisionMode === 'approve' ? (
                    <button
                      type="submit"
                      disabled={submitting}
                      className={CRM_BTN_PRIMARY}
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        Approve &amp; Sign ({formatMoney(proposal.total_amount, proposal.currency)})
                      </span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting}
                      className={CRM_BTN_DANGER}
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      <span>Submit Revision Feedback</span>
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
