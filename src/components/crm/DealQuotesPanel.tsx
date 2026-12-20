import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/client';
import { subscribeCrmSocketEvents } from '../../services/socketClient';
import type { Deal, DealQuote, QuoteDiscountType, QuoteLineItem } from '../../types/crm';
import { exportQuotePdf } from '../../utils/exportQuotePdf';
import {
  CRM_BTN_DANGER,
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
  FormSection,
  InfoSection,
} from '../ui/CrmDesignSystem';
import {
  Modal,
  StatusLabel,
  formatDateTime,
  formatShortDate,
} from '../ui/Primitives';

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

function defaultValidUntilDate(): string {
  const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

interface QuoteDraftFormState {
  deal_id: string;
  title: string;
  recipient_name: string;
  recipient_email: string;
  currency: string;
  valid_until: string;
  discount_type: QuoteDiscountType;
  discount_value: number;
  tax_rate_pct: number;
  executive_summary: string;
  terms_and_conditions: string;
  sync_deal_value: boolean;
  custom_message: string;
  line_items: Array<{
    name: string;
    description: string;
    quantity: number;
    unit_price: number;
    discount_pct: number;
  }>;
}

export function DealQuotesPanel({
  dealId,
  customerId,
  deals = [],
  defaultDeal,
  defaultRecipientName = '',
  defaultRecipientEmail = '',
  contacts = [],
  canEdit = false,
  title = 'Quotes, Proposals & Approval Links',
  onQuoteChanged,
}: {
  dealId?: string | null;
  customerId?: string | null;
  deals?: Deal[];
  defaultDeal?: {
    id?: string;
    deal_title?: string;
    product_service?: string;
    deal_value?: number;
    company_name?: string;
    contact_person?: string;
    currency?: string;
  } | null;
  defaultRecipientName?: string;
  defaultRecipientEmail?: string;
  contacts?: Array<{ name: string; email: string; role?: string }>;
  canEdit?: boolean;
  title?: string;
  onQuoteChanged?: () => void | Promise<void>;
}) {
  const [quotes, setQuotes] = useState<DealQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<DealQuote | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [sendPromptQuote, setSendPromptQuote] = useState<DealQuote | null>(null);
  const [sendForm, setSendForm] = useState({
    recipient_name: '',
    recipient_email: '',
    custom_message: '',
  });

  const buildInitialForm = useCallback((): QuoteDraftFormState => {
    const selectedDeal =
      defaultDeal ||
      (dealId ? deals.find((d) => d.id === dealId) : deals[0]) ||
      null;
    const basePrice = Math.max(0, Number(selectedDeal?.deal_value || 25000));
    const itemName = selectedDeal?.product_service?.trim() || selectedDeal?.deal_title || 'CRM Enterprise License & Implementation';

    return {
      deal_id: selectedDeal?.id || dealId || '',
      title: selectedDeal?.deal_title
        ? `Commercial Proposal — ${selectedDeal.deal_title}`
        : 'Commercial Proposal & Pricing Schedule',
      recipient_name: defaultRecipientName || selectedDeal?.contact_person || contacts[0]?.name || '',
      recipient_email: defaultRecipientEmail || contacts[0]?.email || '',
      currency: selectedDeal?.currency || 'INR',
      valid_until: defaultValidUntilDate(),
      discount_type: 'percent',
      discount_value: 0,
      tax_rate_pct: 18,
      executive_summary:
        'Prepared commercial breakdown covering software licensing, onboarding implementation, and priority success support.',
      terms_and_conditions:
        '1. Pricing remains valid through the specified expiration date.\n2. Standard billing schedule: Net 15 upon electronic approval.\n3. Implementation kick-off begins within 3 business days of sign-off.',
      sync_deal_value: true,
      custom_message: '',
      line_items: [
        {
          name: itemName,
          description: 'Annual workspace subscription, setup & team enablement',
          quantity: 1,
          unit_price: basePrice,
          discount_pct: 0,
        },
      ],
    };
  }, [dealId, deals, defaultDeal, defaultRecipientName, defaultRecipientEmail, contacts]);

  const [form, setForm] = useState<QuoteDraftFormState>(buildInitialForm);

  const loadQuotes = useCallback(
    async (silent = false) => {
      if (!dealId && !customerId) {
        setQuotes([]);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (dealId) qs.set('deal_id', dealId);
        else if (customerId) qs.set('customer_id', customerId);
        const res = await apiFetch<{ items: DealQuote[] }>(`/quotes?${qs.toString()}`);
        setQuotes(res.items || []);
      } catch (err: any) {
        if (!silent) {
          toast.error(err?.message || 'Unable to load quotes.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [dealId, customerId]
  );

  useEffect(() => {
    void loadQuotes(false);
  }, [loadQuotes]);

  // Real-time refresh when client views, approves, or declines a proposal link
  useEffect(() => {
    const unsubscribe = subscribeCrmSocketEvents({
      onQuoteSync: (payload) => {
        const matchesDeal = Boolean(dealId && payload.dealId === dealId);
        const matchesCustomer = Boolean(customerId && payload.customerId === customerId);
        if (matchesDeal || matchesCustomer) {
          void loadQuotes(true);
          if (payload.action === 'approved' || payload.action === 'declined' || payload.action === 'sent') {
            void onQuoteChanged?.();
          }
        }
      },
    });
    return unsubscribe;
  }, [dealId, customerId, loadQuotes, onQuoteChanged]);

  const pricingPreview = useMemo(() => {
    const computedLines = form.line_items.map((item) => {
      const qty = Math.max(0.01, Number(item.quantity || 1));
      const price = Math.max(0, Number(item.unit_price || 0));
      const disc = Math.min(100, Math.max(0, Number(item.discount_pct || 0)));
      const lineTotal = Math.round((qty * price * (1 - disc / 100) + Number.EPSILON) * 100) / 100;
      return { ...item, line_total: lineTotal };
    });
    const subtotal =
      Math.round((computedLines.reduce((sum, i) => sum + i.line_total, 0) + Number.EPSILON) * 100) /
      100;
    const discVal = Math.max(0, Number(form.discount_value || 0));
    const discountAmount =
      form.discount_type === 'percent'
        ? Math.round((subtotal * (Math.min(100, discVal) / 100) + Number.EPSILON) * 100) / 100
        : Math.round((Math.min(subtotal, discVal) + Number.EPSILON) * 100) / 100;
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxRate = Math.min(100, Math.max(0, Number(form.tax_rate_pct || 0)));
    const taxAmount = Math.round((taxable * (taxRate / 100) + Number.EPSILON) * 100) / 100;
    const total = Math.round((taxable + taxAmount + Number.EPSILON) * 100) / 100;
    return { subtotal, discountAmount, taxAmount, total };
  }, [form.line_items, form.discount_type, form.discount_value, form.tax_rate_pct]);

  const openCreateModal = () => {
    setEditingQuote(null);
    setForm(buildInitialForm());
    setModalOpen(true);
  };

  const openEditModal = (q: DealQuote) => {
    setEditingQuote(q);
    setForm({
      deal_id: q.deal_id || dealId || '',
      title: q.title,
      recipient_name: q.recipient_name,
      recipient_email: q.recipient_email,
      currency: q.currency || 'INR',
      valid_until: q.valid_until || defaultValidUntilDate(),
      discount_type: q.discount_type || 'percent',
      discount_value: q.discount_value || 0,
      tax_rate_pct: q.tax_rate_pct ?? 18,
      executive_summary: q.executive_summary || '',
      terms_and_conditions: q.terms_and_conditions || '',
      sync_deal_value: q.sync_deal_value,
      custom_message: '',
      line_items: (q.line_items || []).map((li: QuoteLineItem) => ({
        name: li.name,
        description: li.description || '',
        quantity: li.quantity,
        unit_price: li.unit_price,
        discount_pct: li.discount_pct || 0,
      })),
    });
    setModalOpen(true);
  };

  const updateLineItem = (
    idx: number,
    patch: Partial<QuoteDraftFormState['line_items'][number]>
  ) => {
    setForm((prev) => ({
      ...prev,
      line_items: prev.line_items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const addLineItem = () => {
    setForm((prev) => ({
      ...prev,
      line_items: [
        ...prev.line_items,
        {
          name: '',
          description: '',
          quantity: 1,
          unit_price: 0,
          discount_pct: 0,
        },
      ],
    }));
  };

  const removeLineItem = (idx: number) => {
    setForm((prev) => {
      if (prev.line_items.length <= 1) return prev;
      return {
        ...prev,
        line_items: prev.line_items.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSaveQuote = async (sendImmediately: boolean) => {
    if (!form.deal_id) {
      toast.error('Please select a deal for this proposal.');
      return;
    }
    if (!form.title.trim() || !form.recipient_name.trim() || !form.recipient_email.trim()) {
      toast.error('Proposal title, recipient name, and recipient email are required.');
      return;
    }
    if (form.line_items.some((li) => !li.name.trim())) {
      toast.error('Every line item must have a name.');
      return;
    }

    setSaving(true);
    try {
      const cleanLines = form.line_items.map((li) => ({
        name: li.name.trim(),
        description: li.description.trim(),
        quantity: Math.max(0.01, Number(li.quantity || 1)),
        unit_price: Math.max(0, Number(li.unit_price || 0)),
        discount_pct: Math.min(100, Math.max(0, Number(li.discount_pct || 0))),
      }));

      if (editingQuote) {
        await apiFetch(`/quotes/${editingQuote.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: form.title.trim(),
            recipient_name: form.recipient_name.trim(),
            recipient_email: form.recipient_email.trim(),
            currency: form.currency,
            valid_until: form.valid_until,
            discount_type: form.discount_type,
            discount_value: Number(form.discount_value || 0),
            tax_rate_pct: Number(form.tax_rate_pct || 0),
            executive_summary: form.executive_summary.trim(),
            terms_and_conditions: form.terms_and_conditions.trim(),
            sync_deal_value: form.sync_deal_value,
            line_items: cleanLines,
          }),
        });
        if (sendImmediately) {
          await apiFetch(`/quotes/${editingQuote.id}/send`, {
            method: 'POST',
            body: JSON.stringify({
              recipient_name: form.recipient_name.trim(),
              recipient_email: form.recipient_email.trim(),
              custom_message: form.custom_message.trim(),
            }),
          });
          toast.success('Proposal updated and approval link emailed to client.');
        } else {
          toast.success('Proposal draft updated.');
        }
      } else {
        await apiFetch('/quotes', {
          method: 'POST',
          body: JSON.stringify({
            deal_id: form.deal_id,
            customer_id: customerId || undefined,
            title: form.title.trim(),
            recipient_name: form.recipient_name.trim(),
            recipient_email: form.recipient_email.trim(),
            currency: form.currency,
            valid_until: form.valid_until,
            discount_type: form.discount_type,
            discount_value: Number(form.discount_value || 0),
            tax_rate_pct: Number(form.tax_rate_pct || 0),
            executive_summary: form.executive_summary.trim(),
            terms_and_conditions: form.terms_and_conditions.trim(),
            sync_deal_value: form.sync_deal_value,
            send_immediately: sendImmediately,
            custom_message: form.custom_message.trim(),
            line_items: cleanLines,
          }),
        });
        toast.success(
          sendImmediately
            ? 'Proposal created and approval link sent to client.'
            : 'Quote draft saved with shareable approval link.'
        );
      }

      setModalOpen(false);
      await loadQuotes(true);
      await onQuoteChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save quote.');
    } finally {
      setSaving(false);
    }
  };

  const openSendModal = (q: DealQuote) => {
    setSendPromptQuote(q);
    setSendForm({
      recipient_name: q.recipient_name,
      recipient_email: q.recipient_email,
      custom_message: '',
    });
  };

  const handleDispatchProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendPromptQuote) return;
    setSendingId(sendPromptQuote.id);
    try {
      await apiFetch(`/quotes/${sendPromptQuote.id}/send`, {
        method: 'POST',
        body: JSON.stringify(sendForm),
      });
      toast.success(`Proposal ${sendPromptQuote.quote_number} sent to ${sendForm.recipient_email}.`);
      setSendPromptQuote(null);
      await loadQuotes(true);
      await onQuoteChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to send proposal.');
    } finally {
      setSendingId(null);
    }
  };

  const handleCopyShareLink = async (q: DealQuote) => {
    try {
      await navigator.clipboard.writeText(q.share_url);
      setCopiedId(q.id);
      toast.success('Client approval link copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === q.id ? null : prev)), 2000);
    } catch {
      toast.error('Clipboard copy unavailable.');
    }
  };

  const handleExportPdf = (q: DealQuote) => {
    try {
      const filename = exportQuotePdf(q);
      toast.success(`Downloaded ${filename}`);
    } catch {
      toast.error('Failed to generate quote PDF.');
    }
  };

  const handleDeleteQuote = async (id: string) => {
    try {
      await apiFetch(`/quotes/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      toast.success('Proposal deleted.');
      await loadQuotes(true);
      await onQuoteChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to delete proposal.');
    }
  };

  const handleConvertToInvoice = async (q: DealQuote) => {
    setConvertingId(q.id);
    try {
      const res = await apiFetch<{ invoice?: { invoice_number?: string } }>(
        `/billing/invoices/from-quote/${q.id}`,
        {
          method: 'POST',
          body: JSON.stringify({ payment_terms: 'Net 15' }),
        }
      );
      toast.success(
        `Draft invoice ${res?.invoice?.invoice_number || ''} created from ${q.quote_number}.`
      );
      await onQuoteChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to convert quote to invoice.');
    } finally {
      setConvertingId(null);
    }
  };

  const availableDeals = deals;
  const hasLinkedDeal = Boolean(dealId || availableDeals.length > 0);

  return (
    <>
      <InfoSection
        title={`${title} (${quotes.length})`}
        action={
          canEdit && hasLinkedDeal ? (
            <button
              type="button"
              onClick={openCreateModal}
              className={CRM_BTN_PRIMARY}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Proposal</span>
            </button>
          ) : undefined
        }
      >
        {loading ? (
          <div className="py-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading quotes &amp; proposals...</span>
          </div>
        ) : quotes.length === 0 ? (
          <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasLinkedDeal
                ? 'No commercial quotes created yet. Build an itemized proposal with a trackable client approval link and PDF export.'
                : 'Create a linked Deal on this Account first to generate commercial quotes and client approval links.'}
            </p>
            {canEdit && hasLinkedDeal && (
              <button type="button" onClick={openCreateModal} className={CRM_BTN_SECONDARY}>
                <FileText className="h-3.5 w-3.5" />
                <span>New Quote</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {quotes.map((q) => (
              <div key={q.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#635BDB] dark:text-[#A5B4FC]">
                        {q.quote_number}
                      </span>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {q.title}
                      </p>
                      <StatusLabel status={q.status} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      To: {q.recipient_name} ({q.recipient_email})
                      {q.deal_title && !dealId ? ` · Deal: ${q.deal_title}` : ''}
                      {q.valid_until ? ` · Valid until ${formatShortDate(q.valid_until)}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{q.line_items?.length || 0} line item(s)</span>
                      <span>·</span>
                      <span>
                        {q.view_count > 0
                          ? `Viewed ${q.view_count}× · Last ${formatDateTime(q.last_viewed_at)}`
                          : q.sent_at
                            ? `Sent ${formatDateTime(q.sent_at)} · Awaiting view`
                            : 'Draft · Not yet sent'}
                      </span>
                    </div>
                    {q.status === 'Approved' && q.approved_at && (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        Signed electronically by {q.approved_by_name} on {formatDateTime(q.approved_at)}
                        {q.approval_note ? ` · "${q.approval_note}"` : ''}
                      </p>
                    )}
                    {q.status === 'Declined' && q.decline_reason && (
                      <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
                        Client feedback: {q.decline_reason}
                      </p>
                    )}
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="text-base font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(q.total_amount, q.currency)}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Sub {formatMoney(q.subtotal_amount, q.currency)}
                      {q.discount_amount > 0 ? ` − ${formatMoney(q.discount_amount, q.currency)}` : ''}
                      {q.tax_amount > 0 ? ` + Tax ${q.tax_rate_pct}%` : ''}
                    </p>
                  </div>
                </div>

                {/* Action Strip */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportPdf(q)}
                    className={CRM_BTN_SECONDARY}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(q)}
                    className={CRM_BTN_SECONDARY}
                  >
                    {copiedId === q.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === q.id ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <a
                    href={q.share_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={CRM_BTN_SECONDARY}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Client Portal</span>
                  </a>
                  {canEdit && q.status !== 'Declined' && (
                    <button
                      type="button"
                      onClick={() => handleConvertToInvoice(q)}
                      disabled={convertingId === q.id}
                      className={q.status === 'Approved' ? CRM_BTN_PRIMARY : CRM_BTN_SECONDARY}
                    >
                      {convertingId === q.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Receipt className="h-3.5 w-3.5" />
                      )}
                      <span>Convert to Invoice</span>
                    </button>
                  )}
                  {canEdit && q.status !== 'Approved' && (
                    <button
                      type="button"
                      onClick={() => openSendModal(q)}
                      disabled={sendingId === q.id}
                      className={CRM_BTN_PRIMARY}
                    >
                      {sendingId === q.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>{q.sent_at ? 'Resend Link' : 'Send to Client'}</span>
                    </button>
                  )}
                  {canEdit && q.status !== 'Approved' && (
                    <button
                      type="button"
                      onClick={() => openEditModal(q)}
                      className={CRM_BTN_SECONDARY}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canEdit && q.status !== 'Approved' && (
                    confirmDeleteId === q.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteQuote(q.id)}
                          className={CRM_BTN_DANGER}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className={CRM_BTN_SECONDARY}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(q.id)}
                        className={CRM_BTN_DANGER}
                        aria-label={`Delete ${q.quote_number}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </InfoSection>

      {/* Quote & Proposal Builder Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingQuote ? `Edit Proposal · ${editingQuote.quote_number}` : 'Create Deal Quote & Proposal'}
        subtitle="Configure itemized pricing, commercial terms, and generate a client approval link."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <FormSection title="Proposal Header & Recipient">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {!dealId && availableDeals.length > 0 && (
                <div className="sm:col-span-2">
                  <label className={CRM_LABEL}>Linked Deal *</label>
                  <select
                    value={form.deal_id}
                    disabled={Boolean(editingQuote)}
                    onChange={(e) => {
                      const nextDeal = availableDeals.find((d) => d.id === e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        deal_id: e.target.value,
                        recipient_name: nextDeal?.contact_person || prev.recipient_name,
                      }));
                    }}
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="">Select a deal...</option>
                    {availableDeals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.deal_code} — {d.deal_title} ({formatMoney(d.deal_value, d.currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Proposal Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Q4 Enterprise Rollout Proposal"
                  className={CRM_INPUT}
                />
              </div>

              {contacts.length > 0 && (
                <div className="sm:col-span-2">
                  <label className={CRM_LABEL}>Quick Select Buying Committee Stakeholder</label>
                  <select
                    value={
                      contacts.some((c) => c.email === form.recipient_email)
                        ? form.recipient_email
                        : ''
                    }
                    onChange={(e) => {
                      const matched = contacts.find((c) => c.email === e.target.value);
                      if (matched) {
                        setForm((prev) => ({
                          ...prev,
                          recipient_name: matched.name,
                          recipient_email: matched.email,
                        }));
                      }
                    }}
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="">Choose contact or enter manually below...</option>
                    {contacts.map((c, i) => (
                      <option key={`${c.email}-${i}`} value={c.email}>
                        {c.name} ({c.email}){c.role ? ` — ${c.role}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={CRM_LABEL}>Recipient Name *</label>
                <input
                  required
                  value={form.recipient_name}
                  onChange={(e) => setForm({ ...form, recipient_name: e.target.value })}
                  placeholder="Priya Sharma"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Recipient Email *</label>
                <input
                  type="email"
                  required
                  value={form.recipient_email}
                  onChange={(e) => setForm({ ...form, recipient_email: e.target.value })}
                  placeholder="priya@acme.io"
                  className={CRM_INPUT}
                />
              </div>

              <div>
                <label className={CRM_LABEL}>Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="INR">INR (Indian Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="GBP">GBP (British Pound)</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Valid Until</label>
                <input
                  type="date"
                  value={form.valid_until}
                  onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Line Items & Pricing"
            action={
              <button type="button" onClick={addLineItem} className={CRM_BTN_SECONDARY}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add Line Item</span>
              </button>
            }
          >
            <div className="space-y-3">
              {form.line_items.map((item, idx) => {
                const rowAmt =
                  Math.max(0.01, Number(item.quantity || 1)) *
                  Math.max(0, Number(item.unit_price || 0)) *
                  (1 - Math.min(100, Math.max(0, Number(item.discount_pct || 0))) / 100);
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5">
                        <label className={CRM_LABEL}>Item / Service *</label>
                        <input
                          required
                          value={item.name}
                          onChange={(e) => updateLineItem(idx, { name: e.target.value })}
                          placeholder="e.g. CRM Pro Seats (Annual)"
                          className={CRM_INPUT}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={CRM_LABEL}>Qty</label>
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={item.quantity}
                          onChange={(e) =>
                            updateLineItem(idx, { quantity: Number(e.target.value) })
                          }
                          className={`${CRM_INPUT} font-mono`}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className={CRM_LABEL}>Unit Price</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={item.unit_price}
                          onChange={(e) =>
                            updateLineItem(idx, { unit_price: Number(e.target.value) })
                          }
                          className={`${CRM_INPUT} font-mono`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={CRM_LABEL}>Disc %</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={item.discount_pct}
                          onChange={(e) =>
                            updateLineItem(idx, { discount_pct: Number(e.target.value) })
                          }
                          className={`${CRM_INPUT} font-mono`}
                        />
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <input
                        value={item.description}
                        onChange={(e) => updateLineItem(idx, { description: e.target.value })}
                        placeholder="Optional deliverable scope or billing notes..."
                        className={`${CRM_INPUT} flex-1`}
                      />
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {formatMoney(rowAmt, form.currency)}
                        </span>
                        {form.line_items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLineItem(idx)}
                            className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            aria-label="Remove line item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Discount & Tax + Live Summary */}
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className={CRM_LABEL}>Disc Type</label>
                  <select
                    value={form.discount_type}
                    onChange={(e) =>
                      setForm({ ...form, discount_type: e.target.value as QuoteDiscountType })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="percent">Percent %</option>
                    <option value="flat">Flat Amount</option>
                  </select>
                </div>
                <div>
                  <label className={CRM_LABEL}>Discount</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.discount_value}
                    onChange={(e) =>
                      setForm({ ...form, discount_value: Number(e.target.value) })
                    }
                    className={`${CRM_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Tax Rate %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={form.tax_rate_pct}
                    onChange={(e) =>
                      setForm({ ...form, tax_rate_pct: Number(e.target.value) })
                    }
                    className={`${CRM_INPUT} font-mono`}
                  />
                </div>
                <label className="col-span-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.sync_deal_value}
                    onChange={(e) => setForm({ ...form, sync_deal_value: e.target.checked })}
                    className="rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                  />
                  <span>Sync quote total to Deal value automatically on send/approval</span>
                </label>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(pricingPreview.subtotal, form.currency)}
                  </span>
                </div>
                {pricingPreview.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(pricingPreview.discountAmount, form.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Tax ({Number(form.tax_rate_pct || 0)}%)</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(pricingPreview.taxAmount, form.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span>Total Proposal Value</span>
                  <span className="font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC]">
                    {formatMoney(pricingPreview.total, form.currency)}
                  </span>
                </div>
              </div>
            </div>
          </FormSection>

          <FormSection title="Summary & Commercial Terms">
            <div className="space-y-3">
              <div>
                <label className={CRM_LABEL}>Executive Summary</label>
                <textarea
                  rows={2}
                  value={form.executive_summary}
                  onChange={(e) => setForm({ ...form, executive_summary: e.target.value })}
                  className={CRM_TEXTAREA}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Terms &amp; Conditions</label>
                <textarea
                  rows={3}
                  value={form.terms_and_conditions}
                  onChange={(e) => setForm({ ...form, terms_and_conditions: e.target.value })}
                  className={CRM_TEXTAREA}
                />
              </div>
            </div>
          </FormSection>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveQuote(false)}
              className={CRM_BTN_SECONDARY}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveQuote(true)}
              className={CRM_BTN_PRIMARY}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Save &amp; Send Approval Link</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Send / Resend Proposal Email Modal */}
      <Modal
        open={Boolean(sendPromptQuote)}
        onClose={() => setSendPromptQuote(null)}
        title={`Send Proposal · ${sendPromptQuote?.quote_number || ''}`}
        subtitle="Dispatch the itemized commercial proposal and unique approval portal link via email."
      >
        <form onSubmit={handleDispatchProposal} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={CRM_LABEL}>Recipient Name *</label>
              <input
                required
                value={sendForm.recipient_name}
                onChange={(e) => setSendForm({ ...sendForm, recipient_name: e.target.value })}
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Recipient Email *</label>
              <input
                type="email"
                required
                value={sendForm.recipient_email}
                onChange={(e) => setSendForm({ ...sendForm, recipient_email: e.target.value })}
                className={CRM_INPUT}
              />
            </div>
          </div>
          <div>
            <label className={CRM_LABEL}>Personal Cover Note (Optional)</label>
            <textarea
              rows={3}
              value={sendForm.custom_message}
              onChange={(e) => setSendForm({ ...sendForm, custom_message: e.target.value })}
              placeholder="Hi Priya, attached is the final commercial proposal reflecting our agreed rollout timeline..."
              className={CRM_TEXTAREA}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSendPromptQuote(null)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(sendingId)}
              className={CRM_BTN_PRIMARY}
            >
              {sendingId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Send Proposal Link</span>
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
