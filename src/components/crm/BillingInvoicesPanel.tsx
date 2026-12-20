import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bell,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/client';
import { subscribeCrmSocketEvents } from '../../services/socketClient';
import type {
  BillingCycle,
  ContractRenewal,
  ContractStatus,
  Deal,
  Invoice,
  InvoiceStatus,
  PaymentMethod,
  PaymentTerms,
  QuoteDiscountType,
} from '../../types/crm';
import { exportInvoicePdf } from '../../utils/exportInvoicePdf';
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

const PAYMENT_TERMS_LIST: PaymentTerms[] = [
  'Due on Receipt',
  'Net 7',
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
  'Custom',
];

const PAYMENT_METHODS_LIST: PaymentMethod[] = [
  'Bank Transfer',
  'UPI',
  'Credit Card',
  'Wire',
  'Cheque',
  'Cash',
  'Other',
];

const BILLING_CYCLES: BillingCycle[] = ['Monthly', 'Quarterly', 'Semi-Annual', 'Annual'];

const CONTRACT_STATUSES: ContractStatus[] = [
  'Active',
  'Upcoming Renewal',
  'Renewal In Progress',
  'Renewed',
  'Churned',
  'Expired',
];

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

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(baseIso: string, days: number): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
    ? new Date(`${baseIso}T00:00:00.000Z`)
    : new Date();
  return new Date(d.getTime() + days * 86400000).toISOString().slice(0, 10);
}

function termsOffsetDays(terms: PaymentTerms): number | null {
  switch (terms) {
    case 'Due on Receipt':
      return 0;
    case 'Net 7':
      return 7;
    case 'Net 15':
      return 15;
    case 'Net 30':
      return 30;
    case 'Net 45':
      return 45;
    case 'Net 60':
      return 60;
    default:
      return null;
  }
}

interface InvoiceFormState {
  deal_id: string;
  title: string;
  recipient_name: string;
  recipient_email: string;
  currency: string;
  issue_date: string;
  due_date: string;
  payment_terms: PaymentTerms;
  discount_type: QuoteDiscountType;
  discount_value: number;
  tax_rate_pct: number;
  payment_instructions: string;
  notes: string;
  line_items: Array<{
    name: string;
    description: string;
    quantity: number;
    unit_price: number;
    discount_pct: number;
  }>;
}

interface ContractFormState {
  deal_id: string;
  title: string;
  contact_name: string;
  contact_email: string;
  currency: string;
  contract_value: number;
  billing_cycle: BillingCycle;
  start_date: string;
  auto_renew: boolean;
  notice_days: number;
  notes: string;
}

export function BillingInvoicesPanel({
  dealId,
  customerId,
  deals = [],
  defaultDeal,
  defaultRecipientName = '',
  defaultRecipientEmail = '',
  contacts = [],
  canEdit = false,
  refreshSignal = 0,
  onBillingChanged,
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
  refreshSignal?: number;
  onBillingChanged?: () => void | Promise<void>;
}) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [contracts, setContracts] = useState<ContractRenewal[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'All'>('All');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Invoice create/edit modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [editingInv, setEditingInv] = useState<Invoice | null>(null);
  const [savingInv, setSavingInv] = useState(false);

  // Record Payment modal
  const [payModalInv, setPayModalInv] = useState<Invoice | null>(null);
  const [recordingPay, setRecordingPay] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: 0,
    paid_at: todayIsoDate(),
    method: 'Bank Transfer' as PaymentMethod,
    reference: '',
    notes: '',
    send_receipt: true,
    create_renewal: false,
    billing_cycle: 'Annual' as BillingCycle,
    contract_start_date: todayIsoDate(),
    auto_renew: true,
  });

  // Send / Reminder modal
  const [sendModal, setSendModal] = useState<{ invoice: Invoice; isReminder: boolean } | null>(null);
  const [sendForm, setSendForm] = useState({
    recipient_name: '',
    recipient_email: '',
    custom_message: '',
  });
  const [sendingInv, setSendingInv] = useState(false);

  // Inline Void confirm
  const [voidTargetId, setVoidTargetId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');

  // Contract Renewal create/edit modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<ContractRenewal | null>(null);
  const [savingContract, setSavingContract] = useState(false);
  const [spawningContractId, setSpawningContractId] = useState<string | null>(null);
  const [confirmDeleteContractId, setConfirmDeleteContractId] = useState<string | null>(null);

  const buildInitialInvoiceForm = useCallback((): InvoiceFormState => {
    const selectedDeal =
      defaultDeal || (dealId ? deals.find((d) => d.id === dealId) : deals[0]) || null;
    const today = todayIsoDate();
    return {
      deal_id: selectedDeal?.id || dealId || '',
      title: selectedDeal?.deal_title
        ? `Invoice — ${selectedDeal.deal_title}`
        : 'Commercial Invoice',
      recipient_name: defaultRecipientName || selectedDeal?.contact_person || contacts[0]?.name || '',
      recipient_email: defaultRecipientEmail || contacts[0]?.email || '',
      currency: selectedDeal?.currency || 'INR',
      issue_date: today,
      due_date: addDaysIso(today, 15),
      payment_terms: 'Net 15',
      discount_type: 'percent',
      discount_value: 0,
      tax_rate_pct: 18,
      payment_instructions:
        'Please remit payment via bank transfer or UPI referencing the invoice number above.',
      notes: '',
      line_items: [
        {
          name:
            selectedDeal?.product_service?.trim() ||
            selectedDeal?.deal_title ||
            'CRM Subscription & Implementation',
          description: '',
          quantity: 1,
          unit_price: Math.max(0, Number(selectedDeal?.deal_value || 25000)),
          discount_pct: 0,
        },
      ],
    };
  }, [dealId, deals, defaultDeal, defaultRecipientName, defaultRecipientEmail, contacts]);

  const buildInitialContractForm = useCallback((): ContractFormState => {
    const selectedDeal =
      defaultDeal || (dealId ? deals.find((d) => d.id === dealId) : deals[0]) || null;
    return {
      deal_id: selectedDeal?.id || dealId || '',
      title: selectedDeal?.company_name
        ? `${selectedDeal.company_name} — Annual Contract`
        : 'Recurring Service Agreement',
      contact_name: defaultRecipientName || selectedDeal?.contact_person || contacts[0]?.name || '',
      contact_email: defaultRecipientEmail || contacts[0]?.email || '',
      currency: selectedDeal?.currency || 'INR',
      contract_value: Math.max(0, Number(selectedDeal?.deal_value || 0)),
      billing_cycle: 'Annual',
      start_date: todayIsoDate(),
      auto_renew: true,
      notice_days: 30,
      notes: '',
    };
  }, [dealId, deals, defaultDeal, defaultRecipientName, defaultRecipientEmail, contacts]);

  const [invForm, setInvForm] = useState<InvoiceFormState>(buildInitialInvoiceForm);
  const [contractForm, setContractForm] = useState<ContractFormState>(buildInitialContractForm);

  const loadBilling = useCallback(
    async (silent = false) => {
      if (!dealId && !customerId) {
        setInvoices([]);
        setContracts([]);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (dealId) qs.set('deal_id', dealId);
        else if (customerId) qs.set('customer_id', customerId);
        const [invRes, ctrRes] = await Promise.all([
          apiFetch<{ items: Invoice[] }>(`/billing/invoices?${qs.toString()}`),
          apiFetch<{ items: ContractRenewal[] }>(`/billing/contracts?${qs.toString()}`),
        ]);
        setInvoices(invRes.items || []);
        setContracts(ctrRes.items || []);
      } catch (err: any) {
        if (!silent) {
          toast.error(err?.message || 'Unable to load billing & renewals.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [dealId, customerId]
  );

  useEffect(() => {
    void loadBilling(false);
  }, [loadBilling, refreshSignal]);

  // Real-time refresh on invoice & renewal sync events
  useEffect(() => {
    const unsubscribe = subscribeCrmSocketEvents({
      onInvoiceSync: (payload) => {
        const matchesDeal = Boolean(dealId && payload.dealId === dealId);
        const matchesCustomer = Boolean(customerId && payload.customerId === customerId);
        if (matchesDeal || matchesCustomer) {
          void loadBilling(true);
        }
      },
      onRenewalSync: (payload) => {
        const matchesDeal = Boolean(dealId && payload.dealId === dealId);
        const matchesCustomer = Boolean(customerId && payload.customerId === customerId);
        if (matchesDeal || matchesCustomer) {
          void loadBilling(true);
        }
      },
    });
    return unsubscribe;
  }, [dealId, customerId, loadBilling]);

  const primaryCurrency = invoices[0]?.currency || contracts[0]?.currency || defaultDeal?.currency || 'INR';

  const metrics = useMemo(() => {
    let collected = 0;
    let outstanding = 0;
    let overdue = 0;
    for (const inv of invoices) {
      if (inv.status === 'Void') continue;
      collected += Number(inv.amount_paid || 0);
      outstanding += Number(inv.balance_due || 0);
      if (inv.status === 'Overdue') {
        overdue += Number(inv.balance_due || 0);
      }
    }
    let activeArr = 0;
    const cycleMultiplier: Record<BillingCycle, number> = {
      Monthly: 12,
      Quarterly: 4,
      'Semi-Annual': 2,
      Annual: 1,
    };
    for (const ctr of contracts) {
      if (ctr.status === 'Churned' || ctr.status === 'Expired') continue;
      activeArr += Number(ctr.contract_value || 0) * (cycleMultiplier[ctr.billing_cycle] || 1);
    }
    return { collected, outstanding, overdue, activeArr };
  }, [invoices, contracts]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoice_number.toLowerCase().includes(q) ||
        inv.title.toLowerCase().includes(q) ||
        inv.recipient_name.toLowerCase().includes(q) ||
        inv.recipient_email.toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, search]);

  const invPreview = useMemo(() => {
    const sub =
      Math.round(
        (invForm.line_items.reduce((s, li) => {
          const qty = Math.max(0.01, Number(li.quantity || 1));
          const price = Math.max(0, Number(li.unit_price || 0));
          const disc = Math.min(100, Math.max(0, Number(li.discount_pct || 0)));
          return s + qty * price * (1 - disc / 100);
        }, 0) +
          Number.EPSILON) *
          100
      ) / 100;
    const dVal = Math.max(0, Number(invForm.discount_value || 0));
    const disc =
      invForm.discount_type === 'percent'
        ? Math.round((sub * (Math.min(100, dVal) / 100) + Number.EPSILON) * 100) / 100
        : Math.round((Math.min(sub, dVal) + Number.EPSILON) * 100) / 100;
    const taxable = Math.max(0, sub - disc);
    const tax =
      Math.round((taxable * (Math.min(100, Math.max(0, Number(invForm.tax_rate_pct || 0))) / 100) + Number.EPSILON) * 100) /
      100;
    return { subtotal: sub, discount: disc, tax, total: Math.round((taxable + tax + Number.EPSILON) * 100) / 100 };
  }, [invForm.line_items, invForm.discount_type, invForm.discount_value, invForm.tax_rate_pct]);

  const hasLinkedDeal = Boolean(dealId || deals.length > 0);

  // Invoice Handlers
  const openCreateInvoice = () => {
    setEditingInv(null);
    setInvForm(buildInitialInvoiceForm());
    setInvModalOpen(true);
  };

  const openEditInvoice = (inv: Invoice) => {
    setEditingInv(inv);
    setInvForm({
      deal_id: inv.deal_id || dealId || '',
      title: inv.title,
      recipient_name: inv.recipient_name,
      recipient_email: inv.recipient_email,
      currency: inv.currency || 'INR',
      issue_date: inv.issue_date || todayIsoDate(),
      due_date: inv.due_date || addDaysIso(todayIsoDate(), 15),
      payment_terms: inv.payment_terms || 'Net 15',
      discount_type: inv.discount_type || 'percent',
      discount_value: inv.discount_value || 0,
      tax_rate_pct: inv.tax_rate_pct ?? 18,
      payment_instructions: inv.payment_instructions || '',
      notes: inv.notes || '',
      line_items: (inv.line_items || []).map((li) => ({
        name: li.name,
        description: li.description || '',
        quantity: li.quantity,
        unit_price: li.unit_price,
        discount_pct: li.discount_pct || 0,
      })),
    });
    setInvModalOpen(true);
  };

  const handleSaveInvoice = async (sendImmediately: boolean) => {
    if (!invForm.deal_id) {
      toast.error('Please select a linked deal.');
      return;
    }
    if (!invForm.title.trim() || !invForm.recipient_name.trim() || !invForm.recipient_email.trim()) {
      toast.error('Invoice title, recipient name, and recipient email are required.');
      return;
    }
    if (invForm.line_items.some((li) => !li.name.trim())) {
      toast.error('Every line item requires a name.');
      return;
    }

    setSavingInv(true);
    try {
      const cleanLines = invForm.line_items.map((li) => ({
        name: li.name.trim(),
        description: li.description.trim(),
        quantity: Math.max(0.01, Number(li.quantity || 1)),
        unit_price: Math.max(0, Number(li.unit_price || 0)),
        discount_pct: Math.min(100, Math.max(0, Number(li.discount_pct || 0))),
      }));

      if (editingInv) {
        await apiFetch(`/billing/invoices/${editingInv.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: invForm.title.trim(),
            recipient_name: invForm.recipient_name.trim(),
            recipient_email: invForm.recipient_email.trim(),
            currency: invForm.currency,
            issue_date: invForm.issue_date,
            due_date: invForm.due_date,
            payment_terms: invForm.payment_terms,
            discount_type: invForm.discount_type,
            discount_value: Number(invForm.discount_value || 0),
            tax_rate_pct: Number(invForm.tax_rate_pct || 0),
            payment_instructions: invForm.payment_instructions.trim(),
            notes: invForm.notes.trim(),
            line_items: cleanLines,
          }),
        });
        if (sendImmediately) {
          await apiFetch(`/billing/invoices/${editingInv.id}/send`, {
            method: 'POST',
            body: JSON.stringify({
              recipient_name: invForm.recipient_name.trim(),
              recipient_email: invForm.recipient_email.trim(),
            }),
          });
          toast.success('Invoice updated and emailed to client.');
        } else {
          toast.success('Invoice updated.');
        }
      } else {
        await apiFetch('/billing/invoices', {
          method: 'POST',
          body: JSON.stringify({
            deal_id: invForm.deal_id,
            customer_id: customerId || undefined,
            title: invForm.title.trim(),
            recipient_name: invForm.recipient_name.trim(),
            recipient_email: invForm.recipient_email.trim(),
            currency: invForm.currency,
            issue_date: invForm.issue_date,
            due_date: invForm.due_date,
            payment_terms: invForm.payment_terms,
            discount_type: invForm.discount_type,
            discount_value: Number(invForm.discount_value || 0),
            tax_rate_pct: Number(invForm.tax_rate_pct || 0),
            payment_instructions: invForm.payment_instructions.trim(),
            notes: invForm.notes.trim(),
            send_immediately: sendImmediately,
            line_items: cleanLines,
          }),
        });
        toast.success(
          sendImmediately ? 'Invoice created and dispatched to client.' : 'Draft invoice created.'
        );
      }

      setInvModalOpen(false);
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save invoice.');
    } finally {
      setSavingInv(false);
    }
  };

  const openRecordPayment = (inv: Invoice) => {
    setPayModalInv(inv);
    setPayForm({
      amount: inv.balance_due,
      paid_at: todayIsoDate(),
      method: 'Bank Transfer',
      reference: '',
      notes: '',
      send_receipt: true,
      create_renewal: !inv.contract_id,
      billing_cycle: 'Annual',
      contract_start_date: todayIsoDate(),
      auto_renew: true,
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalInv) return;
    if (Number(payForm.amount) <= 0) {
      toast.error('Payment amount must be greater than zero.');
      return;
    }
    setRecordingPay(true);
    try {
      const res = await apiFetch<{ invoice: Invoice; contract?: ContractRenewal | null }>(
        `/billing/invoices/${payModalInv.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(payForm.amount),
            paid_at: payForm.paid_at,
            method: payForm.method,
            reference: payForm.reference.trim(),
            notes: payForm.notes.trim(),
            send_receipt: payForm.send_receipt,
            create_renewal: payForm.create_renewal,
            billing_cycle: payForm.billing_cycle,
            contract_start_date: payForm.contract_start_date,
            auto_renew: payForm.auto_renew,
          }),
        }
      );
      if (res.invoice?.status === 'Paid') {
        toast.success(
          res.contract
            ? 'Invoice paid in full. Deal marked Closed Won & contract renewal scheduled.'
            : 'Invoice paid in full. Deal marked Closed Won.'
        );
      } else {
        toast.success('Partial payment recorded and receipt logged.');
      }
      setPayModalInv(null);
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to record payment.');
    } finally {
      setRecordingPay(false);
    }
  };

  const openSendModal = (invoice: Invoice, isReminder: boolean) => {
    setSendModal({ invoice, isReminder });
    setSendForm({
      recipient_name: invoice.recipient_name,
      recipient_email: invoice.recipient_email,
      custom_message: '',
    });
  };

  const handleDispatchInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendModal) return;
    setSendingInv(true);
    try {
      const endpoint = sendModal.isReminder
        ? `/billing/invoices/${sendModal.invoice.id}/remind`
        : `/billing/invoices/${sendModal.invoice.id}/send`;
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(sendForm),
      });
      toast.success(
        sendModal.isReminder
          ? `Payment reminder sent for ${sendModal.invoice.invoice_number}.`
          : `Invoice ${sendModal.invoice.invoice_number} sent to ${sendForm.recipient_email}.`
      );
      setSendModal(null);
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to send invoice email.');
    } finally {
      setSendingInv(false);
    }
  };

  const handleVoidInvoice = async (id: string) => {
    try {
      await apiFetch(`/billing/invoices/${id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() || 'Voided by team' }),
      });
      toast.success('Invoice voided.');
      setVoidTargetId(null);
      setVoidReason('');
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to void invoice.');
    }
  };

  const handleCopyInvoiceLink = async (inv: Invoice) => {
    try {
      await navigator.clipboard.writeText(inv.share_url);
      setCopiedId(inv.id);
      toast.success('Client invoice link copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 2000);
    } catch {
      toast.error('Clipboard copy unavailable.');
    }
  };

  // Contract Renewal Handlers
  const openCreateContract = () => {
    setEditingContract(null);
    setContractForm(buildInitialContractForm());
    setContractModalOpen(true);
  };

  const openEditContract = (ctr: ContractRenewal) => {
    setEditingContract(ctr);
    setContractForm({
      deal_id: ctr.deal_id || dealId || '',
      title: ctr.title,
      contact_name: ctr.contact_name || '',
      contact_email: ctr.contact_email || '',
      currency: ctr.currency || 'INR',
      contract_value: ctr.contract_value,
      billing_cycle: ctr.billing_cycle,
      start_date: ctr.start_date,
      auto_renew: ctr.auto_renew,
      notice_days: ctr.notice_days || 30,
      notes: ctr.notes || '',
    });
    setContractModalOpen(true);
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractForm.deal_id) {
      toast.error('Please select a linked deal.');
      return;
    }
    setSavingContract(true);
    try {
      const payload = {
        ...contractForm,
        contract_value: Number(contractForm.contract_value || 0),
        notice_days: Number(contractForm.notice_days || 30),
        customer_id: customerId || undefined,
      };
      if (editingContract) {
        const { deal_id: _ignored, customer_id: _ignoredCust, ...patchPayload } = payload;
        await apiFetch(`/billing/contracts/${editingContract.id}`, {
          method: 'PATCH',
          body: JSON.stringify(patchPayload),
        });
        toast.success('Contract renewal updated.');
      } else {
        await apiFetch('/billing/contracts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Contract renewal scheduled.');
      }
      setContractModalOpen(false);
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save contract renewal.');
    } finally {
      setSavingContract(false);
    }
  };

  const handleContractStatusChange = async (ctrId: string, status: ContractStatus) => {
    try {
      await apiFetch(`/billing/contracts/${ctrId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Contract status set to ${status}.`);
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update contract status.');
    }
  };

  const handleSpawnRenewalDeal = async (ctr: ContractRenewal) => {
    setSpawningContractId(ctr.id);
    try {
      const res = await apiFetch<{ deal: { deal_code: string }; alreadyExisted?: boolean }>(
        `/billing/contracts/${ctr.id}/spawn-renewal`,
        { method: 'POST' }
      );
      toast.success(
        res.alreadyExisted
          ? `Linked renewal deal ${res.deal.deal_code} already exists.`
          : `Renewal deal ${res.deal.deal_code} created in pipeline.`
      );
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create renewal deal.');
    } finally {
      setSpawningContractId(null);
    }
  };

  const handleDeleteContract = async (id: string) => {
    try {
      await apiFetch(`/billing/contracts/${id}`, { method: 'DELETE' });
      setConfirmDeleteContractId(null);
      toast.success('Contract renewal removed.');
      await loadBilling(true);
      await onBillingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to remove contract.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Hairline Billing KPI Summary Ribbon */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Collected
          </p>
          <p className="text-base font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
            {formatMoney(metrics.collected, primaryCurrency)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Outstanding Balance
          </p>
          <p className="text-base font-display font-bold font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC] mt-0.5">
            {formatMoney(metrics.outstanding, primaryCurrency)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Overdue Amount
          </p>
          <p
            className={`text-base font-display font-bold font-mono tabular-nums mt-0.5 ${
              metrics.overdue > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatMoney(metrics.overdue, primaryCurrency)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Active Contract ARR
          </p>
          <p className="text-base font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatMoney(metrics.activeArr, primaryCurrency)}
          </p>
        </div>
      </div>

      {/* Invoices & Payment Tracking Section */}
      <InfoSection
        title={`Invoices & Payments (${invoices.length})`}
        action={
          canEdit && hasLinkedDeal ? (
            <button type="button" onClick={openCreateInvoice} className={CRM_BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />
              <span>Create Invoice</span>
            </button>
          ) : undefined
        }
      >
        {invoices.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-3.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by invoice #, title, or recipient..."
              className={`${CRM_INPUT} sm:max-w-xs`}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as InvoiceStatus | 'All')}
              aria-label="Filter invoices by status"
              className={CRM_SELECT}
            >
              <option value="All">All Statuses</option>
              {(['Draft', 'Sent', 'Viewed', 'Partially Paid', 'Paid', 'Overdue', 'Void'] as InvoiceStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                )
              )}
            </select>
          </div>
        )}

        {loading ? (
          <div className="py-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading invoices &amp; renewals...</span>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {invoices.length > 0
                ? 'No invoices match the current filter.'
                : 'No invoices generated yet. Convert an approved proposal or create an invoice directly to track payments and receipts.'}
            </p>
            {canEdit && hasLinkedDeal && invoices.length === 0 && (
              <button type="button" onClick={openCreateInvoice} className={CRM_BTN_SECONDARY}>
                <Receipt className="h-3.5 w-3.5" />
                <span>New Invoice</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredInvoices.map((inv) => {
              const canPay = inv.status !== 'Paid' && inv.status !== 'Void' && inv.balance_due > 0;
              const canEditInv = inv.status !== 'Paid' && inv.status !== 'Void' && inv.amount_paid === 0;
              return (
                <div key={inv.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[#635BDB] dark:text-[#A5B4FC]">
                          {inv.invoice_number}
                        </span>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {inv.title}
                        </p>
                        <StatusLabel status={inv.status} />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        To: {inv.recipient_name} ({inv.recipient_email})
                        {inv.quote_number ? ` · From ${inv.quote_number}` : ''}
                        {inv.deal_title && !dealId ? ` · Deal: ${inv.deal_title}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>Issued {formatShortDate(inv.issue_date)}</span>
                        <span>·</span>
                        <span
                          className={
                            inv.status === 'Overdue' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
                          }
                        >
                          Due {formatShortDate(inv.due_date)} ({inv.payment_terms})
                        </span>
                        <span>·</span>
                        <span>
                          {inv.view_count > 0
                            ? `Viewed ${inv.view_count}× · Last ${formatDateTime(inv.last_viewed_at)}`
                            : inv.sent_at
                              ? `Sent ${formatDateTime(inv.sent_at)}`
                              : 'Draft'}
                        </span>
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <p className="text-base font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(inv.total_amount, inv.currency)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        Paid {formatMoney(inv.amount_paid, inv.currency)}
                      </p>
                      <p
                        className={`text-[11px] font-mono tabular-nums font-semibold ${
                          inv.balance_due <= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : inv.status === 'Overdue'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Balance {formatMoney(inv.balance_due, inv.currency)}
                      </p>
                    </div>
                  </div>

                  {/* Action Strip */}
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && canPay && (
                      <button
                        type="button"
                        onClick={() => openRecordPayment(inv)}
                        className={CRM_BTN_PRIMARY}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Record Payment</span>
                      </button>
                    )}
                    {canEdit && canPay && (
                      <button
                        type="button"
                        onClick={() => openSendModal(inv, Boolean(inv.sent_at))}
                        className={CRM_BTN_SECONDARY}
                      >
                        {inv.sent_at ? (
                          <Bell className="h-3.5 w-3.5" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>{inv.sent_at ? 'Send Reminder' : 'Send Invoice'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const fn = exportInvoicePdf(inv);
                          toast.success(`Downloaded ${fn}`);
                        } catch {
                          toast.error('Failed to generate invoice PDF.');
                        }
                      }}
                      className={CRM_BTN_SECONDARY}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{inv.status === 'Paid' ? 'Receipt PDF' : 'Export PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyInvoiceLink(inv)}
                      className={CRM_BTN_SECONDARY}
                    >
                      {copiedId === inv.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === inv.id ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <a
                      href={inv.share_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={CRM_BTN_SECONDARY}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Client Portal</span>
                    </a>
                    {canEdit && canEditInv && (
                      <button
                        type="button"
                        onClick={() => openEditInvoice(inv)}
                        className={CRM_BTN_SECONDARY}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                    {canEdit && canEditInv && (
                      voidTargetId === inv.id ? (
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          <input
                            value={voidReason}
                            onChange={(e) => setVoidReason(e.target.value)}
                            placeholder="Reason (optional)"
                            className="h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleVoidInvoice(inv.id)}
                            className={CRM_BTN_DANGER}
                          >
                            Confirm Void
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVoidTargetId(null);
                              setVoidReason('');
                            }}
                            className={CRM_BTN_SECONDARY}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setVoidTargetId(inv.id)}
                          className={CRM_BTN_DANGER}
                          aria-label={`Void ${inv.invoice_number}`}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Void</span>
                        </button>
                      )
                    )}
                  </div>

                  {/* Mini Payment History */}
                  {inv.payments && inv.payments.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70 space-y-1">
                      {inv.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400"
                        >
                          <span className="font-mono tabular-nums">
                            {formatShortDate(p.paid_at)} · {p.method}
                            {p.reference ? ` · Ref ${p.reference}` : ''}
                            {p.recorded_by_name ? ` · logged by ${p.recorded_by_name}` : ''}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            +{formatMoney(p.amount, inv.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </InfoSection>

      {/* Contract Renewals Section */}
      <InfoSection
        title={`Contract Renewals (${contracts.length})`}
        action={
          canEdit && hasLinkedDeal ? (
            <button type="button" onClick={openCreateContract} className={CRM_BTN_SECONDARY}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add Contract Renewal</span>
            </button>
          ) : undefined
        }
      >
        {contracts.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No recurring contracts tracked yet. Automatically generate one when settling an invoice in full or add a contract manually.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {contracts.map((ctr) => {
              const days = ctr.days_until_renewal;
              const renewalUrgency =
                days === null
                  ? '—'
                  : days < 0
                    ? `${Math.abs(days)}d overdue`
                    : days === 0
                      ? 'Renews today'
                      : `Due in ${days}d`;
              return (
                <div key={ctr.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[#635BDB] dark:text-[#A5B4FC]">
                          {ctr.contract_number}
                        </span>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {ctr.title}
                        </p>
                        <StatusLabel status={ctr.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{ctr.billing_cycle}</span>
                        <span>·</span>
                        <span>
                          {formatShortDate(ctr.start_date)} → {formatShortDate(ctr.end_date)}
                        </span>
                        <span>·</span>
                        <span
                          className={
                            days !== null && days <= 30 && ctr.status !== 'Renewed'
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : ''
                          }
                        >
                          {renewalUrgency}
                        </span>
                        <span>·</span>
                        <span>{ctr.auto_renew ? 'Auto-renew on' : 'Manual renewal'}</span>
                      </div>
                      {ctr.renewal_deal_code && (
                        <p className="text-xs text-[#635BDB] dark:text-[#A5B4FC] font-mono tabular-nums">
                          Linked renewal deal: {ctr.renewal_deal_code} — {ctr.renewal_deal_title}
                          {ctr.renewal_deal_stage ? ` (${ctr.renewal_deal_stage})` : ''}
                        </p>
                      )}
                    </div>
                    <div className="sm:text-right shrink-0">
                      <p className="text-base font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(ctr.contract_value, ctr.currency)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        per {ctr.billing_cycle.toLowerCase()} term
                      </p>
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!ctr.renewal_deal_id && (
                        <button
                          type="button"
                          disabled={spawningContractId === ctr.id}
                          onClick={() => handleSpawnRenewalDeal(ctr)}
                          className={CRM_BTN_PRIMARY}
                        >
                          {spawningContractId === ctr.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>Create Renewal Deal</span>
                        </button>
                      )}
                      <select
                        value={ctr.status}
                        onChange={(e) =>
                          handleContractStatusChange(ctr.id, e.target.value as ContractStatus)
                        }
                        aria-label={`Status for ${ctr.contract_number}`}
                        className="h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                      >
                        {CONTRACT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => openEditContract(ctr)}
                        className={CRM_BTN_SECONDARY}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      {confirmDeleteContractId === ctr.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteContract(ctr.id)}
                            className={CRM_BTN_DANGER}
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteContractId(null)}
                            className={CRM_BTN_SECONDARY}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteContractId(ctr.id)}
                          className={CRM_BTN_DANGER}
                          aria-label={`Delete ${ctr.contract_number}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </InfoSection>

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={invModalOpen}
        onClose={() => setInvModalOpen(false)}
        title={editingInv ? `Edit Invoice · ${editingInv.invoice_number}` : 'Create Invoice'}
        subtitle="Generate an itemized commercial invoice with a trackable client link and PDF receipt."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <FormSection title="Invoice Header & Terms">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {!dealId && deals.length > 0 && (
                <div className="sm:col-span-2">
                  <label className={CRM_LABEL}>Linked Deal *</label>
                  <select
                    value={invForm.deal_id}
                    disabled={Boolean(editingInv)}
                    onChange={(e) => {
                      const d = deals.find((item) => item.id === e.target.value);
                      setInvForm((prev) => ({
                        ...prev,
                        deal_id: e.target.value,
                        title: d ? `Invoice — ${d.deal_title}` : prev.title,
                        recipient_name: d?.contact_person || prev.recipient_name,
                      }));
                    }}
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="">Select a deal...</option>
                    {deals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.deal_code} — {d.deal_title} ({formatMoney(d.deal_value, d.currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Invoice Title *</label>
                <input
                  required
                  value={invForm.title}
                  onChange={(e) => setInvForm({ ...invForm, title: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Recipient Name *</label>
                <input
                  required
                  value={invForm.recipient_name}
                  onChange={(e) => setInvForm({ ...invForm, recipient_name: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Recipient Email *</label>
                <input
                  type="email"
                  required
                  value={invForm.recipient_email}
                  onChange={(e) => setInvForm({ ...invForm, recipient_email: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Currency</label>
                <select
                  value={invForm.currency}
                  onChange={(e) => setInvForm({ ...invForm, currency: e.target.value })}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="INR">INR (Indian Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="GBP">GBP (British Pound)</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Payment Terms</label>
                <select
                  value={invForm.payment_terms}
                  onChange={(e) => {
                    const nextTerms = e.target.value as PaymentTerms;
                    const offset = termsOffsetDays(nextTerms);
                    setInvForm((prev) => ({
                      ...prev,
                      payment_terms: nextTerms,
                      due_date:
                        offset !== null ? addDaysIso(prev.issue_date, offset) : prev.due_date,
                    }));
                  }}
                  className={`${CRM_SELECT} w-full`}
                >
                  {PAYMENT_TERMS_LIST.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Issue Date</label>
                <input
                  type="date"
                  value={invForm.issue_date}
                  onChange={(e) => {
                    const nextIssue = e.target.value;
                    const offset = termsOffsetDays(invForm.payment_terms);
                    setInvForm((prev) => ({
                      ...prev,
                      issue_date: nextIssue,
                      due_date: offset !== null ? addDaysIso(nextIssue, offset) : prev.due_date,
                    }));
                  }}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Due Date</label>
                <input
                  type="date"
                  value={invForm.due_date}
                  onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Line Items"
            action={
              <button
                type="button"
                onClick={() =>
                  setInvForm((prev) => ({
                    ...prev,
                    line_items: [
                      ...prev.line_items,
                      { name: '', description: '', quantity: 1, unit_price: 0, discount_pct: 0 },
                    ],
                  }))
                }
                className={CRM_BTN_SECONDARY}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Item</span>
              </button>
            }
          >
            <div className="space-y-3">
              {invForm.line_items.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5">
                      <label className={CRM_LABEL}>Item *</label>
                      <input
                        value={item.name}
                        onChange={(e) =>
                          setInvForm((prev) => ({
                            ...prev,
                            line_items: prev.line_items.map((li, i) =>
                              i === idx ? { ...li, name: e.target.value } : li
                            ),
                          }))
                        }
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
                          setInvForm((prev) => ({
                            ...prev,
                            line_items: prev.line_items.map((li, i) =>
                              i === idx ? { ...li, quantity: Number(e.target.value) } : li
                            ),
                          }))
                        }
                        className={`${CRM_INPUT} font-mono`}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className={CRM_LABEL}>Rate</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={item.unit_price}
                        onChange={(e) =>
                          setInvForm((prev) => ({
                            ...prev,
                            line_items: prev.line_items.map((li, i) =>
                              i === idx ? { ...li, unit_price: Number(e.target.value) } : li
                            ),
                          }))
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
                          setInvForm((prev) => ({
                            ...prev,
                            line_items: prev.line_items.map((li, i) =>
                              i === idx ? { ...li, discount_pct: Number(e.target.value) } : li
                            ),
                          }))
                        }
                        className={`${CRM_INPUT} font-mono`}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={item.description}
                      onChange={(e) =>
                        setInvForm((prev) => ({
                          ...prev,
                          line_items: prev.line_items.map((li, i) =>
                            i === idx ? { ...li, description: e.target.value } : li
                          ),
                        }))
                      }
                      placeholder="Optional line description..."
                      className={`${CRM_INPUT} flex-1`}
                    />
                    {invForm.line_items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setInvForm((prev) => ({
                            ...prev,
                            line_items: prev.line_items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className={CRM_LABEL}>Disc Type</label>
                  <select
                    value={invForm.discount_type}
                    onChange={(e) =>
                      setInvForm({ ...invForm, discount_type: e.target.value as QuoteDiscountType })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="percent">%</option>
                    <option value="flat">Flat</option>
                  </select>
                </div>
                <div>
                  <label className={CRM_LABEL}>Discount</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={invForm.discount_value}
                    onChange={(e) =>
                      setInvForm({ ...invForm, discount_value: Number(e.target.value) })
                    }
                    className={`${CRM_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Tax %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={invForm.tax_rate_pct}
                    onChange={(e) =>
                      setInvForm({ ...invForm, tax_rate_pct: Number(e.target.value) })
                    }
                    className={`${CRM_INPUT} font-mono`}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-3.5 space-y-1 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(invPreview.subtotal, invForm.currency)}
                  </span>
                </div>
                {invPreview.discount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(invPreview.discount, invForm.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Tax ({invForm.tax_rate_pct}%)</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(invPreview.tax, invForm.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span>Invoice Total</span>
                  <span className="font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC]">
                    {formatMoney(invPreview.total, invForm.currency)}
                  </span>
                </div>
              </div>
            </div>
          </FormSection>

          <FormSection title="Payment Instructions & Notes">
            <div className="space-y-3">
              <div>
                <label className={CRM_LABEL}>Payment Instructions</label>
                <textarea
                  rows={2}
                  value={invForm.payment_instructions}
                  onChange={(e) =>
                    setInvForm({ ...invForm, payment_instructions: e.target.value })
                  }
                  className={CRM_TEXTAREA}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Notes</label>
                <textarea
                  rows={2}
                  value={invForm.notes}
                  onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
                  className={CRM_TEXTAREA}
                />
              </div>
            </div>
          </FormSection>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setInvModalOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingInv}
              onClick={() => handleSaveInvoice(false)}
              className={CRM_BTN_SECONDARY}
            >
              {savingInv && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              disabled={savingInv}
              onClick={() => handleSaveInvoice(true)}
              className={CRM_BTN_PRIMARY}
            >
              {savingInv ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Save &amp; Send Invoice</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payModalInv)}
        onClose={() => setPayModalInv(null)}
        title={`Record Payment · ${payModalInv?.invoice_number || ''}`}
        subtitle={
          payModalInv
            ? `Remaining balance due: ${formatMoney(payModalInv.balance_due, payModalInv.currency)}`
            : ''
        }
      >
        {payModalInv && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={CRM_LABEL}>Amount Received ({payModalInv.currency}) *</label>
                <input
                  type="number"
                  required
                  min={0.01}
                  max={payModalInv.balance_due}
                  step="any"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Payment Date *</label>
                <input
                  type="date"
                  required
                  value={payForm.paid_at}
                  onChange={(e) => setPayForm({ ...payForm, paid_at: e.target.value })}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Payment Method</label>
                <select
                  value={payForm.method}
                  onChange={(e) =>
                    setPayForm({ ...payForm, method: e.target.value as PaymentMethod })
                  }
                  className={`${CRM_SELECT} w-full`}
                >
                  {PAYMENT_METHODS_LIST.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Reference / UTR / Txn ID</label>
                <input
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  placeholder="e.g. UTR-4239012"
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
            </div>

            <div>
              <label className={CRM_LABEL}>Notes (Optional)</label>
              <textarea
                rows={2}
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                className={CRM_TEXTAREA}
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payForm.send_receipt}
                  onChange={(e) => setPayForm({ ...payForm, send_receipt: e.target.checked })}
                  className="rounded border-slate-300 text-[#635BDB]"
                />
                <span>Email official payment receipt link to {payModalInv.recipient_email}</span>
              </label>

              {!payModalInv.contract_id && (
                <div className="space-y-2.5">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payForm.create_renewal}
                      onChange={(e) =>
                        setPayForm({ ...payForm, create_renewal: e.target.checked })
                      }
                      className="rounded border-slate-300 text-[#635BDB]"
                    />
                    <span>Auto-create Contract Renewal when paid in full</span>
                  </label>
                  {payForm.create_renewal && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-6">
                      <div>
                        <label className={CRM_LABEL}>Billing Cycle</label>
                        <select
                          value={payForm.billing_cycle}
                          onChange={(e) =>
                            setPayForm({
                              ...payForm,
                              billing_cycle: e.target.value as BillingCycle,
                            })
                          }
                          className={`${CRM_SELECT} w-full`}
                        >
                          {BILLING_CYCLES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={CRM_LABEL}>Contract Start Date</label>
                        <input
                          type="date"
                          value={payForm.contract_start_date}
                          onChange={(e) =>
                            setPayForm({ ...payForm, contract_start_date: e.target.value })
                          }
                          className={`${CRM_INPUT} font-mono`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPayModalInv(null)}
                className={CRM_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={recordingPay} className={CRM_BTN_PRIMARY}>
                {recordingPay ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5" />
                )}
                <span>Record {formatMoney(payForm.amount, payModalInv.currency)}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Send Invoice / Payment Reminder Modal */}
      <Modal
        open={Boolean(sendModal)}
        onClose={() => setSendModal(null)}
        title={
          sendModal?.isReminder
            ? `Send Payment Reminder · ${sendModal.invoice.invoice_number}`
            : `Send Invoice · ${sendModal?.invoice.invoice_number || ''}`
        }
        subtitle="Dispatch a branded email with balance breakdown and secure client invoice portal link."
      >
        <form onSubmit={handleDispatchInvoice} className="space-y-4">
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
            <label className={CRM_LABEL}>Cover Message (Optional)</label>
            <textarea
              rows={3}
              value={sendForm.custom_message}
              onChange={(e) => setSendForm({ ...sendForm, custom_message: e.target.value })}
              className={CRM_TEXTAREA}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSendModal(null)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={sendingInv} className={CRM_BTN_PRIMARY}>
              {sendingInv ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>{sendModal?.isReminder ? 'Send Reminder' : 'Send Invoice'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Contract Renewal Modal */}
      <Modal
        open={contractModalOpen}
        onClose={() => setContractModalOpen(false)}
        title={
          editingContract
            ? `Edit Contract · ${editingContract.contract_number}`
            : 'Schedule Contract Renewal'
        }
        subtitle="Track recurring contract value, term dates, notice windows, and automated renewal alerts."
      >
        <form onSubmit={handleSaveContract} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {!dealId && deals.length > 0 && !editingContract && (
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Linked Deal *</label>
                <select
                  required
                  value={contractForm.deal_id}
                  onChange={(e) => {
                    const d = deals.find((item) => item.id === e.target.value);
                    setContractForm((prev) => ({
                      ...prev,
                      deal_id: e.target.value,
                      contract_value: d ? d.deal_value : prev.contract_value,
                    }));
                  }}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="">Select a deal...</option>
                  {deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deal_code} — {d.deal_title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className={CRM_LABEL}>Contract Title *</label>
              <input
                required
                value={contractForm.title}
                onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })}
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Contract Value *</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={contractForm.contract_value}
                onChange={(e) =>
                  setContractForm({ ...contractForm, contract_value: Number(e.target.value) })
                }
                className={`${CRM_INPUT} font-mono`}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Billing Cycle</label>
              <select
                value={contractForm.billing_cycle}
                onChange={(e) =>
                  setContractForm({
                    ...contractForm,
                    billing_cycle: e.target.value as BillingCycle,
                  })
                }
                className={`${CRM_SELECT} w-full`}
              >
                {BILLING_CYCLES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={CRM_LABEL}>Start Date *</label>
              <input
                type="date"
                required
                value={contractForm.start_date}
                onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })}
                className={`${CRM_INPUT} font-mono`}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Notice Window (Days)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={contractForm.notice_days}
                onChange={(e) =>
                  setContractForm({ ...contractForm, notice_days: Number(e.target.value) })
                }
                className={`${CRM_INPUT} font-mono`}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Renewal Contact Name</label>
              <input
                value={contractForm.contact_name}
                onChange={(e) => setContractForm({ ...contractForm, contact_name: e.target.value })}
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Renewal Contact Email</label>
              <input
                type="email"
                value={contractForm.contact_email}
                onChange={(e) =>
                  setContractForm({ ...contractForm, contact_email: e.target.value })
                }
                className={CRM_INPUT}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={contractForm.auto_renew}
              onChange={(e) => setContractForm({ ...contractForm, auto_renew: e.target.checked })}
              className="rounded border-slate-300 text-[#635BDB]"
            />
            <span>Auto-renew contract term at renewal date</span>
          </label>

          <div>
            <label className={CRM_LABEL}>Notes</label>
            <textarea
              rows={2}
              value={contractForm.notes}
              onChange={(e) => setContractForm({ ...contractForm, notes: e.target.value })}
              className={CRM_TEXTAREA}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setContractModalOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingContract} className={CRM_BTN_PRIMARY}>
              {savingContract && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editingContract ? 'Save Changes' : 'Create Contract Renewal'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
