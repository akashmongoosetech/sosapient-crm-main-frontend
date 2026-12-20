import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bell,
  Briefcase,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { apiFetch, downloadCsv } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { subscribeCrmSocketEvents } from '../services/socketClient';
import type {
  ArAgingBucketKey,
  BillingCommandCenterOverview,
  BillingCycle,
  BulkBillingActionResult,
  CommandCenterInvoice,
  ContractRenewal,
  ContractStatus,
  Deal,
  InvoiceStatus,
  PaymentMethod,
  PaymentTerms,
  QuoteDiscountType,
} from '../types/crm';
import { exportBillingReportPdf } from '../utils/exportBillingReportPdf';
import { exportInvoicePdf } from '../utils/exportInvoicePdf';
import {
  CRM_BTN_DANGER,
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
  FilterToolbar,
  FormSection,
  InfoSection,
  ModuleHeader,
  SummaryRibbon,
  ViewTabsBar,
} from '../components/ui/CrmDesignSystem';
import {
  Drawer,
  EmptyState,
  Modal,
  SkeletonRows,
  StatusLabel,
  formatDateTime,
  formatShortDate,
} from '../components/ui/Primitives';

type HubTab = 'overview' | 'invoices' | 'renewals' | 'overdue';
type RenewalWindowFilter = 'all' | 'past_due' | '30' | '60' | '90';

const INVOICE_STATUS_FILTERS: Array<'All' | InvoiceStatus> = [
  'All',
  'Draft',
  'Sent',
  'Viewed',
  'Partially Paid',
  'Overdue',
  'Paid',
  'Void',
];

const CONTRACT_STATUSES: ContractStatus[] = [
  'Active',
  'Upcoming Renewal',
  'Renewal In Progress',
  'Renewed',
  'Churned',
  'Expired',
];

const PAYMENT_TERMS_LIST: PaymentTerms[] = [
  'Due on Receipt',
  'Net 7',
  'Net 15',
  'Net 30',
  'Net 45',
  'Net 60',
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

const AGING_COLORS: Record<ArAgingBucketKey, string> = {
  current: '#10B981',
  days_1_30: '#F59E0B',
  days_31_60: '#F97316',
  days_61_90: '#EF4444',
  days_90_plus: '#991B1B',
};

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

function formatCompactMoney(amount: number, currency = 'INR'): string {
  const code = String(currency || 'INR').toUpperCase().trim() || 'INR';
  const num = Number(amount || 0);
  if (Math.abs(num) >= 1_000_000) return `${code} ${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${code} ${(num / 1_000).toFixed(0)}k`;
  return `${code} ${Math.round(num)}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeLinePreview(
  lineItems: Array<{ quantity: number; unit_price: number; discount_pct: number }>,
  discountType: QuoteDiscountType,
  discountValue: number,
  taxRatePct: number
) {
  const subtotal = lineItems.reduce((sum, item) => {
    const gross = Math.max(0, Number(item.quantity || 0)) * Math.max(0, Number(item.unit_price || 0));
    const disc = gross * (Math.min(100, Math.max(0, Number(item.discount_pct || 0))) / 100);
    return sum + Math.max(0, gross - disc);
  }, 0);
  const docDiscount =
    discountType === 'flat'
      ? Math.min(subtotal, Math.max(0, Number(discountValue || 0)))
      : subtotal * (Math.min(100, Math.max(0, Number(discountValue || 0))) / 100);
  const taxable = Math.max(0, subtotal - docDiscount);
  const tax = taxable * (Math.min(100, Math.max(0, Number(taxRatePct || 0))) / 100);
  return { subtotal, docDiscount, tax, total: taxable + tax };
}

export function BillingCommandCenterPage({
  externalSearch = '',
  onOpenAccount,
  onNavigateToDeals,
}: {
  externalSearch?: string;
  onOpenAccount?: (target: { accountId?: string | null; companyName?: string | null }) => void;
  onNavigateToDeals?: () => void;
}) {
  const { user, hasPermission } = useAuth();
  const canEdit = hasPermission('deals:update') || hasPermission('deals:create');
  const isLeader = user?.role === 'Admin' || user?.role === 'Manager';

  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [overview, setOverview] = useState<BillingCommandCenterOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Global scope filters
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Invoices filters
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [agingBucketFilter, setAgingBucketFilter] = useState<'All' | ArAgingBucketKey>('All');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);

  // Renewals filters
  const [renewalSearch, setRenewalSearch] = useState('');
  const [renewalStatusFilter, setRenewalStatusFilter] = useState<'All' | ContractStatus>('All');
  const [renewalWindowFilter, setRenewalWindowFilter] = useState<RenewalWindowFilter>('all');
  const [selectedContractIds, setSelectedContractIds] = useState<string[]>([]);
  const [bulkContractStatus, setBulkContractStatus] = useState<ContractStatus>('Renewal In Progress');

  // Action states
  const [busyAction, setBusyAction] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Active modals & drawers
  const [activeInvoice, setActiveInvoice] = useState<CommandCenterInvoice | null>(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<CommandCenterInvoice | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: 0,
    paid_at: todayIso(),
    method: 'Bank Transfer' as PaymentMethod,
    reference: '',
    notes: '',
    send_receipt: true,
    create_renewal: false,
    billing_cycle: 'Annual' as BillingCycle,
    contract_start_date: todayIso(),
    auto_renew: true,
  });

  const [remindModalState, setRemindModalState] = useState<{
    mode: 'single' | 'bulk';
    invoiceIds: string[];
    title: string;
    recipientEmail?: string;
    isReminder: boolean;
  } | null>(null);
  const [remindMessage, setRemindMessage] = useState('');

  const [voidModalState, setVoidModalState] = useState<{
    invoiceIds: string[];
    title: string;
  } | null>(null);
  const [voidReason, setVoidReason] = useState('');

  // Create invoice modal
  const [createOpen, setCreateOpen] = useState(false);
  const [dealsList, setDealsList] = useState<Deal[]>([]);
  const [dealsLoading, setDealsLoading] = useState(false);
  const [createForm, setCreateForm] = useState({
    deal_id: '',
    title: '',
    recipient_name: '',
    recipient_email: '',
    currency: 'INR',
    issue_date: todayIso(),
    payment_terms: 'Net 15' as PaymentTerms,
    discount_type: 'percent' as QuoteDiscountType,
    discount_value: 0,
    tax_rate_pct: 18,
    payment_instructions: '',
    notes: '',
    send_immediately: false,
    line_items: [
      {
        name: 'CRM Platform Subscription',
        description: '',
        quantity: 1,
        unit_price: 50000,
        discount_pct: 0,
      },
    ],
  });

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams();
        if (currencyFilter !== 'ALL') params.set('currency', currencyFilter);
        if (dateFrom) params.set('date_from', dateFrom);
        if (dateTo) params.set('date_to', dateTo);
        const qs = params.toString();
        const data = await apiFetch<BillingCommandCenterOverview>(
          `/billing/overview${qs ? `?${qs}` : ''}`
        );
        setOverview(data);
        setActiveInvoice((prev) => {
          if (!prev) return null;
          return data.invoices.find((i) => i.id === prev.id) || null;
        });
      } catch (err: any) {
        toast.error(err?.message || 'Unable to load Billing & AR Command Center.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currencyFilter, dateFrom, dateTo]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    const unsubscribe = subscribeCrmSocketEvents({
      onInvoiceSync: () => {
        void loadOverview(true);
      },
      onRenewalSync: () => {
        void loadOverview(true);
      },
    });
    return () => unsubscribe();
  }, [loadOverview]);

  // Keep global search synchronized when used
  const effectiveInvoiceQuery = (invoiceSearch || externalSearch).trim().toLowerCase();
  const effectiveRenewalQuery = (renewalSearch || externalSearch).trim().toLowerCase();

  const filteredInvoices = useMemo(() => {
    const list = overview?.invoices || [];
    return list.filter((inv) => {
      if (invoiceStatusFilter !== 'All' && inv.status !== invoiceStatusFilter) return false;
      if (agingBucketFilter !== 'All' && inv.aging_bucket !== agingBucketFilter) return false;
      if (!effectiveInvoiceQuery) return true;
      return [
        inv.invoice_number,
        inv.title,
        inv.company_name,
        inv.recipient_name,
        inv.recipient_email,
        inv.deal_code,
        inv.quote_number,
      ]
        .join(' ')
        .toLowerCase()
        .includes(effectiveInvoiceQuery);
    });
  }, [overview?.invoices, invoiceStatusFilter, agingBucketFilter, effectiveInvoiceQuery]);

  const filteredContracts = useMemo(() => {
    const list = overview?.contracts || [];
    return list.filter((ctr) => {
      if (renewalStatusFilter !== 'All' && ctr.status !== renewalStatusFilter) return false;
      const daysLeft = ctr.days_to_renewal ?? ctr.days_until_renewal;
      if (renewalWindowFilter === 'past_due' && !(daysLeft !== null && daysLeft < 0)) return false;
      if (
        renewalWindowFilter === '30' &&
        !(daysLeft !== null && daysLeft >= 0 && daysLeft <= 30)
      ) {
        return false;
      }
      if (
        renewalWindowFilter === '60' &&
        !(daysLeft !== null && daysLeft >= 0 && daysLeft <= 60)
      ) {
        return false;
      }
      if (
        renewalWindowFilter === '90' &&
        !(daysLeft !== null && daysLeft >= 0 && daysLeft <= 90)
      ) {
        return false;
      }
      if (!effectiveRenewalQuery) return true;
      return [
        ctr.contract_number,
        ctr.title,
        ctr.company_name,
        ctr.contact_name,
        ctr.deal_code,
        ctr.renewal_deal_code,
      ]
        .join(' ')
        .toLowerCase()
        .includes(effectiveRenewalQuery);
    });
  }, [overview?.contracts, renewalStatusFilter, renewalWindowFilter, effectiveRenewalQuery]);

  const currency = overview?.primaryCurrency || 'INR';

  const openCreateInvoiceModal = async () => {
    setCreateOpen(true);
    setDealsLoading(true);
    try {
      const res = await apiFetch<{ items?: Deal[] } | Deal[]>('/deals?limit=100');
      const items = Array.isArray(res) ? res : res?.items || [];
      setDealsList(items);
    } catch {
      toast.error('Unable to load deals for invoice creation.');
    } finally {
      setDealsLoading(false);
    }
  };

  const handleDealSelect = (dealId: string) => {
    const deal = dealsList.find((d) => d.id === dealId);
    setCreateForm((prev) => ({
      ...prev,
      deal_id: dealId,
      title: deal ? `${deal.deal_title} Invoice` : prev.title,
      recipient_name: deal?.contact_person || deal?.company_name || prev.recipient_name,
      currency: deal?.currency || prev.currency,
      line_items: deal
        ? [
            {
              name: deal.product_service || deal.deal_title,
              description: deal.company_name || '',
              quantity: 1,
              unit_price: Number(deal.deal_value || 0),
              discount_pct: 0,
            },
          ]
        : prev.line_items,
    }));
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.deal_id) {
      toast.error('Select a linked deal first.');
      return;
    }
    setBusyAction(true);
    try {
      await apiFetch('/billing/invoices', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      toast.success(
        createForm.send_immediately
          ? 'Invoice created and sent to client.'
          : 'Draft invoice created.'
      );
      setCreateOpen(false);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create invoice.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyPortalLink = async (inv: CommandCenterInvoice) => {
    const link =
      inv.share_url ||
      (typeof window !== 'undefined' ? `${window.location.origin}/invoice/${inv.share_token}` : '');
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(inv.id);
      toast.success(`Portal link copied for ${inv.invoice_number}.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 1800);
    } catch {
      toast.error('Unable to copy link.');
    }
  };

  const openPaymentModal = (inv: CommandCenterInvoice) => {
    setPaymentModalInvoice(inv);
    setPaymentForm({
      amount: Math.max(0, Number(inv.balance_due || 0)),
      paid_at: todayIso(),
      method: 'Bank Transfer',
      reference: '',
      notes: '',
      send_receipt: true,
      create_renewal: false,
      billing_cycle: 'Annual',
      contract_start_date: todayIso(),
      auto_renew: true,
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    setBusyAction(true);
    try {
      await apiFetch(`/billing/invoices/${paymentModalInvoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify(paymentForm),
      });
      toast.success(`Payment recorded for ${paymentModalInvoice.invoice_number}.`);
      setPaymentModalInvoice(null);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to record payment.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitRemind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remindModalState) return;
    setBusyAction(true);
    try {
      if (remindModalState.mode === 'single' && remindModalState.invoiceIds.length === 1) {
        const endpoint = remindModalState.isReminder
          ? `/billing/invoices/${remindModalState.invoiceIds[0]}/remind`
          : `/billing/invoices/${remindModalState.invoiceIds[0]}/send`;
        await apiFetch(endpoint, {
          method: 'POST',
          body: JSON.stringify({ custom_message: remindMessage }),
        });
        toast.success(
          remindModalState.isReminder ? 'Payment reminder sent.' : 'Invoice sent to client.'
        );
      } else {
        const result = await apiFetch<BulkBillingActionResult>('/billing/invoices/bulk-remind', {
          method: 'POST',
          body: JSON.stringify({
            invoice_ids: remindModalState.invoiceIds,
            custom_message: remindMessage,
          }),
        });
        const sent = result.succeeded.length;
        const skipped = result.skipped.length;
        toast.success(
          skipped > 0
            ? `Sent ${sent} reminder${sent === 1 ? '' : 's'} (${skipped} skipped).`
            : `Sent ${sent} payment reminder${sent === 1 ? '' : 's'}.`
        );
        setSelectedInvoiceIds([]);
      }
      setRemindModalState(null);
      setRemindMessage('');
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to dispatch payment reminder.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidModalState) return;
    setBusyAction(true);
    try {
      if (voidModalState.invoiceIds.length === 1) {
        await apiFetch(`/billing/invoices/${voidModalState.invoiceIds[0]}/void`, {
          method: 'POST',
          body: JSON.stringify({ reason: voidReason }),
        });
        toast.success('Invoice voided.');
      } else {
        const result = await apiFetch<BulkBillingActionResult>('/billing/invoices/bulk-void', {
          method: 'POST',
          body: JSON.stringify({ invoice_ids: voidModalState.invoiceIds, reason: voidReason }),
        });
        const voided = result.succeeded.length;
        const skipped = result.skipped.length;
        toast.success(
          skipped > 0
            ? `Voided ${voided} invoice${voided === 1 ? '' : 's'} (${skipped} skipped).`
            : `Voided ${voided} invoice${voided === 1 ? '' : 's'}.`
        );
        setSelectedInvoiceIds([]);
      }
      setVoidModalState(null);
      setVoidReason('');
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to void invoice(s).');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSpawnRenewalSingle = async (ctr: ContractRenewal) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ deal: { deal_code: string }; alreadyExisted: boolean }>(
        `/billing/contracts/${ctr.id}/spawn-renewal`,
        { method: 'POST' }
      );
      toast.success(
        res.alreadyExisted
          ? `Linked to existing renewal deal ${res.deal.deal_code}.`
          : `Created renewal deal ${res.deal.deal_code}.`
      );
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create renewal deal.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkSpawnRenewals = async () => {
    if (selectedContractIds.length === 0) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<BulkBillingActionResult>('/billing/contracts/bulk-spawn-renewals', {
        method: 'POST',
        body: JSON.stringify({ contract_ids: selectedContractIds }),
      });
      toast.success(`Processed ${res.succeeded.length} renewal deal${res.succeeded.length === 1 ? '' : 's'}.`);
      setSelectedContractIds([]);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Bulk renewal creation failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkUpdateContractStatus = async () => {
    if (selectedContractIds.length === 0) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<BulkBillingActionResult>('/billing/contracts/bulk-status', {
        method: 'POST',
        body: JSON.stringify({
          contract_ids: selectedContractIds,
          status: bulkContractStatus,
        }),
      });
      toast.success(`Updated ${res.succeeded.length} contract${res.succeeded.length === 1 ? '' : 's'} to ${bulkContractStatus}.`);
      setSelectedContractIds([]);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Bulk status update failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleInlineContractStatus = async (ctr: ContractRenewal, status: ContractStatus) => {
    try {
      await apiFetch(`/billing/contracts/${ctr.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`${ctr.contract_number} marked ${status}.`);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update contract status.');
    }
  };

  const handleRunAlertSweep = async () => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ overdueProcessed: number; renewalsProcessed: number }>(
        '/billing/alerts/run',
        { method: 'POST' }
      );
      toast.success(
        `Alert sweep complete: ${res.overdueProcessed} overdue invoice${res.overdueProcessed === 1 ? '' : 's'}, ${res.renewalsProcessed} renewal alert${res.renewalsProcessed === 1 ? '' : 's'}.`
      );
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to run billing alert sweep.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportCsv = async (type: 'invoices' | 'contracts', onlySelected = false) => {
    try {
      const params = new URLSearchParams();
      if (currencyFilter !== 'ALL') params.set('currency', currencyFilter);
      if (type === 'invoices') {
        if (invoiceStatusFilter !== 'All') params.set('status', invoiceStatusFilter);
        if (agingBucketFilter !== 'All') params.set('bucket', agingBucketFilter);
        if (effectiveInvoiceQuery) params.set('search', effectiveInvoiceQuery);
        if (onlySelected && selectedInvoiceIds.length > 0) {
          params.set('ids', selectedInvoiceIds.join(','));
        }
        await downloadCsv(
          `/billing/invoices/export?${params.toString()}`,
          `sosapient-invoices-ar-${todayIso()}.csv`
        );
      } else {
        if (renewalStatusFilter !== 'All') params.set('status', renewalStatusFilter);
        if (onlySelected && selectedContractIds.length > 0) {
          params.set('ids', selectedContractIds.join(','));
        }
        await downloadCsv(
          `/billing/contracts/export?${params.toString()}`,
          `sosapient-contract-renewals-${todayIso()}.csv`
        );
      }
      toast.success('CSV export downloaded.');
    } catch (err: any) {
      toast.error(err?.message || 'CSV export failed.');
    }
  };

  const handleExportPdfReport = () => {
    if (!overview) return;
    const rangeLabel =
      dateFrom || dateTo ? `Issued ${dateFrom || 'any'} to ${dateTo || 'today'}` : 'All issue dates';
    exportBillingReportPdf(overview, {
      currencyLabel: currencyFilter === 'ALL' ? `${currency} (primary)` : currencyFilter,
      dateRangeLabel: rangeLabel,
    });
    toast.success('Executive AR & renewal PDF report downloaded.');
  };

  const toggleInvoiceSelect = (id: string) => {
    setSelectedInvoiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllVisibleInvoices = () => {
    const visibleIds = filteredInvoices.map((i) => i.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedInvoiceIds.includes(id));
    setSelectedInvoiceIds(allSelected ? [] : visibleIds);
  };

  const toggleContractSelect = (id: string) => {
    setSelectedContractIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllVisibleContracts = () => {
    const visibleIds = filteredContracts.map((c) => c.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedContractIds.includes(id));
    setSelectedContractIds(allSelected ? [] : visibleIds);
  };

  const drillIntoBucket = (bucket: ArAgingBucketKey) => {
    setAgingBucketFilter(bucket);
    setInvoiceStatusFilter('All');
    setActiveTab('invoices');
  };

  const createPreview = useMemo(
    () =>
      computeLinePreview(
        createForm.line_items,
        createForm.discount_type,
        createForm.discount_value,
        createForm.tax_rate_pct
      ),
    [createForm]
  );

  const summary = overview?.summary;
  const multiCurrency = (overview?.multiCurrencyTotals?.length || 0) > 1 && currencyFilter === 'ALL';

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="Billing, AR Aging & Renewals"
        count={summary?.totalInvoices ?? 0}
        countLabel="invoices"
        subtitle="Cross-account cash collection, aging risk buckets, bulk reminders, contract renewal runway, and audit-ready exports."
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadOverview(true)}
              disabled={refreshing}
              className={CRM_BTN_SECONDARY}
              title="Refresh billing metrics"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {isLeader && (
              <button
                type="button"
                onClick={handleRunAlertSweep}
                disabled={busyAction}
                className={CRM_BTN_SECONDARY}
                title="Scan overdue invoices and upcoming renewals now"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Run Alert Sweep</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void handleExportCsv(activeTab === 'renewals' ? 'contracts' : 'invoices', false)
              }
              className={CRM_BTN_SECONDARY}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdfReport}
              disabled={!overview}
              className={CRM_BTN_SECONDARY}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Export PDF</span>
            </button>
            {canEdit && (
              <button type="button" onClick={openCreateInvoiceModal} className={CRM_BTN_PRIMARY}>
                <Plus className="h-3.5 w-3.5" />
                <span>New Invoice</span>
              </button>
            )}
          </>
        }
      />

      {/* Multi-currency scope bar & date range */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Currency Scope
          </span>
          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className={`${CRM_SELECT} h-8 text-xs`}
          >
            <option value="ALL">All Currencies</option>
            {(overview?.currencies || []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Issued Date
          </span>
          <input
            type="date"
            aria-label="Issue date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={`${CRM_INPUT} h-8 w-auto text-xs font-mono`}
          />
          <span className="text-slate-400 text-xs">to</span>
          <input
            type="date"
            aria-label="Issue date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={`${CRM_INPUT} h-8 w-auto text-xs font-mono`}
          />
          {(currencyFilter !== 'ALL' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setCurrencyFilter('ALL');
                setDateFrom('');
                setDateTo('');
              }}
              className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
            >
              Reset scope
            </button>
          )}
        </div>

        {multiCurrency && (
          <div className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
            Mixed currencies ({overview?.multiCurrencyTotals.map((t) => `${t.currency}: ${formatCompactMoney(t.outstanding, t.currency)} open`).join(' · ')})
          </div>
        )}
      </div>

      {/* Executive Summary KPI Ribbon */}
      <SummaryRibbon
        columns="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        items={[
          {
            label: 'Total Collected',
            value: summary ? formatMoney(summary.totalCollected, currency) : '—',
            subtext: summary ? `${summary.paidCount} paid invoice${summary.paidCount === 1 ? '' : 's'}` : undefined,
            tone: 'emerald',
          },
          {
            label: 'Outstanding AR',
            value: summary ? formatMoney(summary.totalOutstanding, currency) : '—',
            subtext: summary ? `${summary.sentCount + summary.partialCount + summary.overdueCount} open` : undefined,
            tone: 'brand',
            onClick: () => {
              setAgingBucketFilter('All');
              setInvoiceStatusFilter('All');
              setActiveTab('invoices');
            },
          },
          {
            label: 'Overdue Amount',
            value: summary ? formatMoney(summary.overdueAmount, currency) : '—',
            subtext: summary
              ? `${summary.overdueCount} past due · avg ${summary.avgDaysPastDue}d`
              : undefined,
            tone: summary && summary.overdueAmount > 0 ? 'rose' : 'default',
            onClick: () => setActiveTab('overdue'),
          },
          {
            label: 'Collection Rate',
            value: summary ? `${summary.collectionRatePct.toFixed(1)}%` : '—',
            subtext:
              summary && summary.avgDaysToPay !== null
                ? `Avg ${summary.avgDaysToPay}d to pay`
                : 'No settled baseline yet',
            tone: 'sky',
          },
          {
            label: 'Active Contract ARR',
            value: summary ? formatMoney(summary.activeArr, currency) : '—',
            subtext: summary
              ? `${summary.activeContractsCount} active contract${summary.activeContractsCount === 1 ? '' : 's'}`
              : undefined,
            tone: 'default',
            onClick: () => setActiveTab('renewals'),
          },
          {
            label: 'Renewals Due ≤60d',
            value: summary ? formatMoney(summary.renewals60Value, currency) : '—',
            subtext: summary
              ? `${summary.renewals60Count} due · ${summary.pastDueRenewalsCount} past due`
              : undefined,
            tone: summary && summary.renewals60Count > 0 ? 'amber' : 'default',
            onClick: () => {
              setRenewalWindowFilter('60');
              setActiveTab('renewals');
            },
          },
        ]}
      />

      {/* Workspace Tabs */}
      <ViewTabsBar
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as HubTab)}
        tabs={[
          { id: 'overview', label: 'Overview & AR Aging' },
          { id: 'invoices', label: 'All Invoices', count: overview?.invoices.length ?? 0 },
          { id: 'renewals', label: 'Contract Renewals', count: overview?.contracts.length ?? 0 },
          {
            id: 'overdue',
            label: 'Overdue Accounts',
            count: overview?.overdueAccounts.filter((a) => a.overdueAmount > 0).length ?? 0,
          },
        ]}
      />

      {/* Main Content */}
      {loading && !overview ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <SkeletonRows rows={6} cols={5} />
        </div>
      ) : activeTab === 'overview' && overview ? (
        <div className="space-y-4">
          {/* Row 1: AR Aging Chart + Bucket Drill-Down */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <section className="xl:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    AR Aging Distribution
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Click any bar to drill directly into invoices inside that aging window.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Open: {formatMoney(overview.summary.totalOutstanding, currency)}
                </span>
              </div>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.agingBuckets}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={76}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatMoney(Number(val), currency), 'Balance Due']}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="amount"
                      radius={[4, 4, 0, 0]}
                      className="cursor-pointer"
                      onClick={(data: any) => {
                        if (data?.key) drillIntoBucket(data.key as ArAgingBucketKey);
                      }}
                    >
                      {overview.agingBuckets.map((entry) => (
                        <Cell key={entry.key} fill={AGING_COLORS[entry.key]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Aging Breakdown
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Share of total open receivables by overdue tier
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                {overview.agingBuckets.map((bucket) => {
                  const pct =
                    overview.summary.totalOutstanding > 0
                      ? (bucket.amount / overview.summary.totalOutstanding) * 100
                      : 0;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      onClick={() => drillIntoBucket(bucket.key)}
                      className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {bucket.label}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatMoney(bucket.amount, currency)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 mt-1.5">
                        <div className="flex-1 h-1.5 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded transition-all"
                            style={{
                              width: `${Math.min(100, pct)}%`,
                              backgroundColor: AGING_COLORS[bucket.key],
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap w-24 text-right">
                          {bucket.count} inv · {pct.toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Row 2: 6-Month Cash Trend + Renewal Forecast Runway */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    6-Month Cash Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Invoices issued versus actual payments collected
                  </p>
                </div>
              </div>
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.cashTrend} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={76}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        formatMoney(Number(val), currency),
                        String(name),
                      ]}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="billed" name="Billed" fill="#635BDB" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    Renewal Forecast Runway (Next 6 Months)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Auto-renew vs manual contract value coming up for renewal
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  90d: {formatMoney(overview.summary.renewals90Value, currency)}
                </span>
              </div>
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.renewalRunway}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={76}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        formatMoney(Number(val), currency),
                        String(name),
                      ]}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="autoRenewValue"
                      name="Auto-Renew"
                      stackId="a"
                      fill="#0EA5E9"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="manualValue"
                      name="Manual Renewal"
                      stackId="a"
                      fill="#F59E0B"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Row 3: Priority Overdue Accounts Watchlist */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Priority Accounts with Open Balances
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ranked by overdue balance and longest days past due
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('overdue')}
                className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
              >
                View full aging matrix
              </button>
            </div>
            {overview.overdueAccounts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Check}
                  title="All receivables are settled"
                  description="No accounts have open or overdue invoice balances right now."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5">Account</th>
                      <th className="text-right font-medium px-3 py-2.5">Open Invoices</th>
                      <th className="text-right font-medium px-3 py-2.5">Max Past Due</th>
                      <th className="text-right font-medium px-3 py-2.5">Overdue</th>
                      <th className="text-right font-medium px-3 py-2.5">Total Open</th>
                      <th className="text-right font-medium px-4 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.overdueAccounts.slice(0, 6).map((acc) => (
                      <tr key={acc.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {acc.company_name}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {acc.openCount}
                          {acc.overdueCount > 0 && (
                            <span className="text-rose-600 dark:text-rose-400">
                              {' '}
                              · {acc.overdueCount} late
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {acc.maxDaysOverdue > 0 ? `${acc.maxDaysOverdue}d` : 'Current'}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold ${
                            acc.overdueAmount > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {formatMoney(acc.overdueAmount, acc.currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatMoney(acc.totalOutstanding, acc.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {canEdit && acc.overdueInvoiceIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRemindModalState({
                                    mode: 'bulk',
                                    invoiceIds: acc.overdueInvoiceIds,
                                    title: `Remind ${acc.company_name} (${acc.overdueInvoiceIds.length} overdue)`,
                                    isReminder: true,
                                  })
                                }
                                className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
                              >
                                Remind Late
                              </button>
                            )}
                            {onOpenAccount && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenAccount({
                                    accountId: acc.customer_id,
                                    companyName: acc.company_name,
                                  })
                                }
                                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
                              >
                                Open Account
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'invoices' ? (
        <div className="space-y-3">
          <FilterToolbar
            search={invoiceSearch}
            onSearchChange={setInvoiceSearch}
            searchPlaceholder="Search invoice #, account, deal, recipient..."
            hasActiveFilters={
              Boolean(invoiceSearch) || invoiceStatusFilter !== 'All' || agingBucketFilter !== 'All'
            }
            onResetFilters={() => {
              setInvoiceSearch('');
              setInvoiceStatusFilter('All');
              setAgingBucketFilter('All');
            }}
          >
            <select
              aria-label="Filter invoices by status"
              value={invoiceStatusFilter}
              onChange={(e) => setInvoiceStatusFilter(e.target.value as 'All' | InvoiceStatus)}
              className={`${CRM_SELECT} h-9 text-xs`}
            >
              {INVOICE_STATUS_FILTERS.map((st) => (
                <option key={st} value={st}>
                  {st === 'All' ? 'All Statuses' : st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter invoices by aging bucket"
              value={agingBucketFilter}
              onChange={(e) => setAgingBucketFilter(e.target.value as 'All' | ArAgingBucketKey)}
              className={`${CRM_SELECT} h-9 text-xs`}
            >
              <option value="All">All Aging Buckets</option>
              <option value="current">Current (Not Due)</option>
              <option value="days_1_30">1–30 Days Overdue</option>
              <option value="days_31_60">31–60 Days Overdue</option>
              <option value="days_61_90">61–90 Days Overdue</option>
              <option value="days_90_plus">90+ Days Overdue</option>
            </select>
          </FilterToolbar>

          {/* Bulk Action Bar */}
          {selectedInvoiceIds.length > 0 && (
            <div className="bg-[#635BDB]/8 dark:bg-[#635BDB]/20 border border-[#635BDB]/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {selectedInvoiceIds.length} invoice{selectedInvoiceIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setRemindModalState({
                        mode: 'bulk',
                        invoiceIds: selectedInvoiceIds,
                        title: `Send payment reminders (${selectedInvoiceIds.length} selected)`,
                        isReminder: true,
                      })
                    }
                    className={CRM_BTN_PRIMARY}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Bulk Remind</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportCsv('invoices', true)}
                  className={CRM_BTN_SECONDARY}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Selected</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setVoidModalState({
                        invoiceIds: selectedInvoiceIds,
                        title: `Void ${selectedInvoiceIds.length} selected invoices`,
                      })
                    }
                    className={CRM_BTN_DANGER}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Bulk Void</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedInvoiceIds([])}
                  className="text-xs text-slate-600 dark:text-slate-300 hover:underline px-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredInvoices.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={Receipt}
                  title="No matching invoices"
                  description="Adjust your filters or create a new invoice tied to a deal."
                  action={
                    canEdit ? (
                      <button
                        type="button"
                        onClick={openCreateInvoiceModal}
                        className={CRM_BTN_PRIMARY}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>New Invoice</span>
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 w-9">
                        <input
                          type="checkbox"
                          aria-label="Select all visible invoices"
                          checked={
                            filteredInvoices.length > 0 &&
                            filteredInvoices.every((i) => selectedInvoiceIds.includes(i.id))
                          }
                          onChange={toggleAllVisibleInvoices}
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                      </th>
                      <th className="text-left font-medium px-3 py-2.5">Invoice</th>
                      <th className="text-left font-medium px-3 py-2.5">Account & Deal</th>
                      <th className="text-left font-medium px-3 py-2.5">Status</th>
                      <th className="text-left font-medium px-3 py-2.5">Due / Aging</th>
                      <th className="text-right font-medium px-3 py-2.5">Total</th>
                      <th className="text-right font-medium px-3 py-2.5">Paid</th>
                      <th className="text-right font-medium px-3 py-2.5">Balance</th>
                      <th className="text-right font-medium px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select invoice ${inv.invoice_number}`}
                            checked={selectedInvoiceIds.includes(inv.id)}
                            onChange={() => toggleInvoiceSelect(inv.id)}
                            className="rounded border-slate-300 dark:border-slate-700"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setActiveInvoice(inv)}
                            className="text-left group"
                          >
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#635BDB] dark:group-hover:text-[#A5B4FC]">
                              {inv.invoice_number}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                              {inv.title}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                            {inv.company_name || inv.recipient_name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {[inv.deal_code, inv.quote_number].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <StatusLabel status={inv.status} />
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums">
                          <div className="text-slate-700 dark:text-slate-300">
                            {formatShortDate(inv.due_date)}
                          </div>
                          <div
                            className={`text-[11px] ${
                              inv.days_overdue > 0
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {inv.status === 'Paid'
                              ? 'Settled'
                              : inv.status === 'Void'
                                ? 'Voided'
                                : inv.days_overdue > 0
                                  ? `${inv.days_overdue}d overdue`
                                  : inv.payment_terms}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatMoney(inv.total_amount, inv.currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatMoney(inv.amount_paid, inv.currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatMoney(inv.balance_due, inv.currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && inv.status !== 'Paid' && inv.status !== 'Void' && (
                              <>
                                <button
                                  type="button"
                                  title="Record Payment"
                                  onClick={() => openPaymentModal(inv)}
                                  className="p-1.5 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                >
                                  <CreditCard className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title={inv.status === 'Draft' ? 'Send Invoice' : 'Send Reminder'}
                                  onClick={() =>
                                    setRemindModalState({
                                      mode: 'single',
                                      invoiceIds: [inv.id],
                                      title: `${inv.status === 'Draft' ? 'Send' : 'Remind'} ${inv.invoice_number}`,
                                      recipientEmail: inv.recipient_email,
                                      isReminder: inv.status !== 'Draft',
                                    })
                                  }
                                  className="p-1.5 rounded-md text-[#635BDB] dark:text-[#A5B4FC] hover:bg-[#635BDB]/10"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              title="Download PDF"
                              onClick={() => {
                                exportInvoicePdf(inv);
                                toast.success(`Downloaded ${inv.invoice_number}.pdf`);
                              }}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Copy Client Portal Link"
                              onClick={() => void handleCopyPortalLink(inv)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {copiedId === inv.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'renewals' ? (
        <div className="space-y-3">
          <FilterToolbar
            search={renewalSearch}
            onSearchChange={setRenewalSearch}
            searchPlaceholder="Search contract #, account, deal..."
            hasActiveFilters={
              Boolean(renewalSearch) ||
              renewalStatusFilter !== 'All' ||
              renewalWindowFilter !== 'all'
            }
            onResetFilters={() => {
              setRenewalSearch('');
              setRenewalStatusFilter('All');
              setRenewalWindowFilter('all');
            }}
          >
            <select
              aria-label="Filter renewals by status"
              value={renewalStatusFilter}
              onChange={(e) => setRenewalStatusFilter(e.target.value as 'All' | ContractStatus)}
              className={`${CRM_SELECT} h-9 text-xs`}
            >
              <option value="All">All Statuses</option>
              {CONTRACT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter renewals by window"
              value={renewalWindowFilter}
              onChange={(e) => setRenewalWindowFilter(e.target.value as RenewalWindowFilter)}
              className={`${CRM_SELECT} h-9 text-xs`}
            >
              <option value="all">All Windows</option>
              <option value="past_due">Past Due</option>
              <option value="30">Due in ≤30 days</option>
              <option value="60">Due in ≤60 days</option>
              <option value="90">Due in ≤90 days</option>
            </select>
          </FilterToolbar>

          {selectedContractIds.length > 0 && (
            <div className="bg-[#635BDB]/8 dark:bg-[#635BDB]/20 border border-[#635BDB]/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {selectedContractIds.length} contract{selectedContractIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBulkSpawnRenewals()}
                      disabled={busyAction}
                      className={CRM_BTN_PRIMARY}
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      <span>Spawn Renewal Deals</span>
                    </button>
                    <select
                      aria-label="Bulk contract status"
                      value={bulkContractStatus}
                      onChange={(e) => setBulkContractStatus(e.target.value as ContractStatus)}
                      className={`${CRM_SELECT} h-9 text-xs`}
                    >
                      {CONTRACT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleBulkUpdateContractStatus()}
                      disabled={busyAction}
                      className={CRM_BTN_SECONDARY}
                    >
                      <span>Apply Status</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportCsv('contracts', true)}
                  className={CRM_BTN_SECONDARY}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Selected</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedContractIds([])}
                  className="text-xs text-slate-600 dark:text-slate-300 hover:underline px-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredContracts.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  icon={RefreshCw}
                  title="No matching contract renewals"
                  description="Active contracts created when invoices are paid or added on Deals/Accounts will appear here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 w-9">
                        <input
                          type="checkbox"
                          aria-label="Select all visible contracts"
                          checked={
                            filteredContracts.length > 0 &&
                            filteredContracts.every((c) => selectedContractIds.includes(c.id))
                          }
                          onChange={toggleAllVisibleContracts}
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                      </th>
                      <th className="text-left font-medium px-3 py-2.5">Contract</th>
                      <th className="text-left font-medium px-3 py-2.5">Account</th>
                      <th className="text-left font-medium px-3 py-2.5">Cycle & Mode</th>
                      <th className="text-left font-medium px-3 py-2.5">Renewal Date</th>
                      <th className="text-right font-medium px-3 py-2.5">Contract Value</th>
                      <th className="text-left font-medium px-3 py-2.5">Status</th>
                      <th className="text-right font-medium px-4 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredContracts.map((ctr) => {
                      const dLeft = ctr.days_to_renewal ?? ctr.days_until_renewal;
                      return (
                        <tr key={ctr.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Select contract ${ctr.contract_number}`}
                              checked={selectedContractIds.includes(ctr.id)}
                              onChange={() => toggleContractSelect(ctr.id)}
                              className="rounded border-slate-300 dark:border-slate-700"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {ctr.contract_number}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                              {ctr.title}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                              {ctr.company_name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {ctr.deal_code || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {ctr.billing_cycle} · {ctr.auto_renew ? 'Auto-renew' : 'Manual'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums">
                            <div className="text-slate-800 dark:text-slate-200">
                              {formatShortDate(ctr.renewal_date)}
                            </div>
                            <div
                              className={`text-[11px] ${
                                dLeft !== null && dLeft < 0
                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                  : dLeft !== null && dLeft <= 30
                                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                    : 'text-slate-400'
                              }`}
                            >
                              {dLeft === null
                                ? '—'
                                : dLeft < 0
                                  ? `${Math.abs(dLeft)}d past due`
                                  : `${dLeft}d remaining`}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatMoney(ctr.contract_value, ctr.currency)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {canEdit ? (
                              <select
                                aria-label={`Status for ${ctr.contract_number}`}
                                value={ctr.status}
                                onChange={(e) =>
                                  void handleInlineContractStatus(
                                    ctr,
                                    e.target.value as ContractStatus
                                  )
                                }
                                className={`${CRM_SELECT} h-7 text-[11px] px-2`}
                              >
                                {CONTRACT_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <StatusLabel status={ctr.status} />
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {ctr.renewal_deal_code ? (
                              <button
                                type="button"
                                onClick={() => onNavigateToDeals?.()}
                                className="text-xs font-mono font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
                              >
                                {ctr.renewal_deal_code}
                              </button>
                            ) : canEdit ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleSpawnRenewalSingle(ctr)}
                                className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
                              >
                                Create Renewal Deal
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Overdue Accounts Aging Matrix */
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Account AR Aging Matrix
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Full open receivable exposure broken down by overdue tier for every account
              </p>
            </div>
          </div>
          {(overview?.overdueAccounts?.length || 0) === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={Building2}
                title="No open account receivables"
                description="All issued invoices are currently paid or drafted."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">Account</th>
                    <th className="text-right font-medium px-3 py-2.5">Current</th>
                    <th className="text-right font-medium px-3 py-2.5">1–30d</th>
                    <th className="text-right font-medium px-3 py-2.5">31–60d</th>
                    <th className="text-right font-medium px-3 py-2.5">61–90d</th>
                    <th className="text-right font-medium px-3 py-2.5">90+d</th>
                    <th className="text-right font-medium px-3 py-2.5">Total Open</th>
                    <th className="text-right font-medium px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(overview?.overdueAccounts || []).map((acc) => (
                    <tr key={acc.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {acc.company_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {acc.openCount} open · oldest due {formatShortDate(acc.oldestDueDate)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatMoney(acc.current, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {formatMoney(acc.days_1_30, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-orange-700 dark:text-orange-400 whitespace-nowrap">
                        {formatMoney(acc.days_31_60, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {formatMoney(acc.days_61_90, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                        {formatMoney(acc.days_90_plus, acc.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatMoney(acc.totalOutstanding, acc.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {canEdit && acc.overdueInvoiceIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setRemindModalState({
                                  mode: 'bulk',
                                  invoiceIds: acc.overdueInvoiceIds,
                                  title: `Remind ${acc.company_name} (${acc.overdueInvoiceIds.length} overdue)`,
                                  isReminder: true,
                                })
                              }
                              className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
                            >
                              Remind All Late
                            </button>
                          )}
                          {onOpenAccount && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAccount({
                                  accountId: acc.customer_id,
                                  companyName: acc.company_name,
                                })
                              }
                              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap"
                            >
                              Account 360
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Invoice Detail Drawer */}
      <Drawer
        open={Boolean(activeInvoice)}
        onClose={() => setActiveInvoice(null)}
        title={activeInvoice ? `${activeInvoice.invoice_number} — ${activeInvoice.title}` : ''}
        subtitle={
          activeInvoice
            ? `${activeInvoice.company_name || activeInvoice.recipient_name} · Due ${formatShortDate(activeInvoice.due_date)}`
            : ''
        }
        wide
      >
        {activeInvoice && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                <StatusLabel status={activeInvoice.status} />
                {activeInvoice.days_overdue > 0 && (
                  <span className="font-mono text-rose-600 dark:text-rose-400 font-semibold">
                    {activeInvoice.days_overdue} days overdue
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && activeInvoice.status !== 'Paid' && activeInvoice.status !== 'Void' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openPaymentModal(activeInvoice)}
                      className={CRM_BTN_PRIMARY}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>Record Payment</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRemindModalState({
                          mode: 'single',
                          invoiceIds: [activeInvoice.id],
                          title: `${activeInvoice.status === 'Draft' ? 'Send' : 'Remind'} ${activeInvoice.invoice_number}`,
                          recipientEmail: activeInvoice.recipient_email,
                          isReminder: activeInvoice.status !== 'Draft',
                        })
                      }
                      className={CRM_BTN_SECONDARY}
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{activeInvoice.status === 'Draft' ? 'Send' : 'Remind'}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => exportInvoicePdf(activeInvoice)}
                  className={CRM_BTN_SECONDARY}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PDF</span>
                </button>
                <a
                  href={`/invoice/${activeInvoice.share_token}`}
                  target="_blank"
                  rel="noreferrer"
                  className={CRM_BTN_SECONDARY}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Client Link</span>
                </a>
                {canEdit && activeInvoice.status !== 'Paid' && activeInvoice.status !== 'Void' && (
                  <button
                    type="button"
                    onClick={() =>
                      setVoidModalState({
                        invoiceIds: [activeInvoice.id],
                        title: `Void ${activeInvoice.invoice_number}`,
                      })
                    }
                    className={CRM_BTN_DANGER}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Void</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-slate-500 dark:text-slate-400">Invoice Total</p>
                <p className="text-base font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatMoney(activeInvoice.total_amount, activeInvoice.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-slate-500 dark:text-slate-400">Amount Paid</p>
                <p className="text-base font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatMoney(activeInvoice.amount_paid, activeInvoice.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <p className="text-slate-500 dark:text-slate-400">Balance Due</p>
                <p className="text-base font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                  {formatMoney(activeInvoice.balance_due, activeInvoice.currency)}
                </p>
              </div>
            </div>

            <InfoSection title="Line Items">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="text-left py-2">Item</th>
                      <th className="text-right py-2">Qty</th>
                      <th className="text-right py-2">Unit Price</th>
                      <th className="text-right py-2">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(activeInvoice.line_items || []).map((li, i) => (
                      <tr key={`${li.name}-${i}`}>
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {li.name}
                          </div>
                          {li.description && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {li.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">{li.quantity}</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {formatMoney(li.unit_price, activeInvoice.currency)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold">
                          {formatMoney(li.line_total, activeInvoice.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </InfoSection>

            <InfoSection title="Payment Ledger">
              {(activeInvoice.payments?.length || 0) === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No payments recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {activeInvoice.payments.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {p.method}
                          {p.reference ? ` · Ref: ${p.reference}` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {formatShortDate(p.paid_at)}
                          {p.recorded_by_name ? ` · ${p.recorded_by_name}` : ''}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(p.amount, activeInvoice.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </InfoSection>

            <InfoSection title="Client Tracking & Activity">
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 font-mono tabular-nums">
                <div>Recipient: {activeInvoice.recipient_name} ({activeInvoice.recipient_email})</div>
                <div>Sent: {activeInvoice.sent_at ? formatDateTime(activeInvoice.sent_at) : 'Not sent'}</div>
                <div>Views: {activeInvoice.view_count || 0}</div>
                <div>Reminders sent: {activeInvoice.reminder_count || 0}</div>
              </div>
            </InfoSection>
          </div>
        )}
      </Drawer>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        title={paymentModalInvoice ? `Record Payment — ${paymentModalInvoice.invoice_number}` : ''}
        size="md"
      >
        {paymentModalInvoice && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              Balance due: {formatMoney(paymentModalInvoice.balance_due, paymentModalInvoice.currency)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={CRM_LABEL}>Amount</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={paymentModalInvoice.balance_due}
                  required
                  value={paymentForm.amount}
                  onChange={(e) =>
                    setPaymentForm((p) => ({ ...p, amount: Number(e.target.value) }))
                  }
                  className={`${CRM_INPUT} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Payment Date</label>
                <input
                  type="date"
                  required
                  value={paymentForm.paid_at}
                  onChange={(e) => setPaymentForm((p) => ({ ...p, paid_at: e.target.value }))}
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Method</label>
                <select
                  value={paymentForm.method}
                  onChange={(e) =>
                    setPaymentForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))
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
                <label className={CRM_LABEL}>Reference / UTR</label>
                <input
                  type="text"
                  value={paymentForm.reference}
                  onChange={(e) => setPaymentForm((p) => ({ ...p, reference: e.target.value }))}
                  placeholder="UTR / Txn ID"
                  className={CRM_INPUT}
                />
              </div>
            </div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={paymentForm.send_receipt}
                  onChange={(e) =>
                    setPaymentForm((p) => ({ ...p, send_receipt: e.target.checked }))
                  }
                />
                <span>Email payment receipt to client</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={paymentForm.create_renewal}
                  onChange={(e) =>
                    setPaymentForm((p) => ({ ...p, create_renewal: e.target.checked }))
                  }
                />
                <span>Create contract renewal record when paid in full</span>
              </label>
              {paymentForm.create_renewal && (
                <div className="grid grid-cols-2 gap-3 pl-5 pt-1">
                  <div>
                    <label className={CRM_LABEL}>Billing Cycle</label>
                    <select
                      value={paymentForm.billing_cycle}
                      onChange={(e) =>
                        setPaymentForm((p) => ({
                          ...p,
                          billing_cycle: e.target.value as BillingCycle,
                        }))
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
                    <label className={CRM_LABEL}>Contract Start</label>
                    <input
                      type="date"
                      value={paymentForm.contract_start_date}
                      onChange={(e) =>
                        setPaymentForm((p) => ({ ...p, contract_start_date: e.target.value }))
                      }
                      className={`${CRM_INPUT} font-mono`}
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className={CRM_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={busyAction} className={CRM_BTN_PRIMARY}>
                {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Payment</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Send / Bulk Remind Modal */}
      <Modal
        open={Boolean(remindModalState)}
        onClose={() => setRemindModalState(null)}
        title={remindModalState?.title || 'Send Reminder'}
        size="sm"
      >
        <form onSubmit={handleSubmitRemind} className="space-y-4">
          {remindModalState?.recipientEmail && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Recipient: <span className="font-mono">{remindModalState.recipientEmail}</span>
            </p>
          )}
          <div>
            <label className={CRM_LABEL}>Optional Message</label>
            <textarea
              rows={4}
              value={remindMessage}
              onChange={(e) => setRemindMessage(e.target.value)}
              placeholder="Include a polite payment follow-up note or wire reference reminder..."
              className={CRM_TEXTAREA}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRemindModalState(null)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={busyAction} className={CRM_BTN_PRIMARY}>
              {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <Send className="h-3.5 w-3.5" />
              <span>{remindModalState?.isReminder ? 'Send Reminder' : 'Send Invoice'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Void Confirmation Modal */}
      <Modal
        open={Boolean(voidModalState)}
        onClose={() => setVoidModalState(null)}
        title={voidModalState?.title || 'Void Invoices'}
        size="sm"
      >
        <form onSubmit={handleConfirmVoid} className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Voided invoices are removed from open receivables and their public client portal links
            are disabled. Paid invoices are automatically skipped.
          </p>
          <div>
            <label className={CRM_LABEL}>Reason</label>
            <input
              type="text"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g., Superseded by revised invoice"
              className={CRM_INPUT}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVoidModalState(null)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={busyAction} className={CRM_BTN_DANGER}>
              {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Confirm Void</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Invoice"
        size="lg"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <FormSection title="Deal & Recipient">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Linked Deal</label>
                <select
                  required
                  value={createForm.deal_id}
                  onChange={(e) => handleDealSelect(e.target.value)}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="">
                    {dealsLoading ? 'Loading deals...' : 'Select a deal...'}
                  </option>
                  {dealsList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.deal_code} — {d.company_name} ({d.deal_title})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Invoice Title</label>
                <input
                  type="text"
                  required
                  value={createForm.title}
                  onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Annual Subscription Invoice"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Recipient Name</label>
                <input
                  type="text"
                  required
                  value={createForm.recipient_name}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, recipient_name: e.target.value }))
                  }
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Recipient Email</label>
                <input
                  type="email"
                  required
                  value={createForm.recipient_email}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, recipient_email: e.target.value }))
                  }
                  placeholder="ap@company.com"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Currency</label>
                <select
                  value={createForm.currency}
                  onChange={(e) => setCreateForm((f) => ({ ...f, currency: e.target.value }))}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Payment Terms</label>
                <select
                  value={createForm.payment_terms}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      payment_terms: e.target.value as PaymentTerms,
                    }))
                  }
                  className={`${CRM_SELECT} w-full`}
                >
                  {PAYMENT_TERMS_LIST.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </FormSection>

          <FormSection title="Line Items">
            <div className="space-y-2">
              {createForm.line_items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    placeholder="Item name"
                    value={item.name}
                    onChange={(e) =>
                      setCreateForm((f) => ({
                        ...f,
                        line_items: f.line_items.map((li, i) =>
                          i === idx ? { ...li, name: e.target.value } : li
                        ),
                      }))
                    }
                    className={`${CRM_INPUT} col-span-5`}
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) =>
                      setCreateForm((f) => ({
                        ...f,
                        line_items: f.line_items.map((li, i) =>
                          i === idx ? { ...li, quantity: Number(e.target.value) } : li
                        ),
                      }))
                    }
                    className={`${CRM_INPUT} col-span-2 font-mono tabular-nums`}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Rate"
                    value={item.unit_price}
                    onChange={(e) =>
                      setCreateForm((f) => ({
                        ...f,
                        line_items: f.line_items.map((li, i) =>
                          i === idx ? { ...li, unit_price: Number(e.target.value) } : li
                        ),
                      }))
                    }
                    className={`${CRM_INPUT} col-span-3 font-mono tabular-nums`}
                  />
                  <button
                    type="button"
                    disabled={createForm.line_items.length <= 1}
                    onClick={() =>
                      setCreateForm((f) => ({
                        ...f,
                        line_items: f.line_items.filter((_, i) => i !== idx),
                      }))
                    }
                    className="col-span-2 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 disabled:opacity-40"
                    aria-label="Remove line item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setCreateForm((f) => ({
                    ...f,
                    line_items: [
                      ...f.line_items,
                      { name: '', description: '', quantity: 1, unit_price: 0, discount_pct: 0 },
                    ],
                  }))
                }
                className="text-xs font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline"
              >
                + Add line item
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <label className={CRM_LABEL}>Tax Rate %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={createForm.tax_rate_pct}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, tax_rate_pct: Number(e.target.value) }))
                  }
                  className={`${CRM_INPUT} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Discount %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={createForm.discount_value}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      discount_type: 'percent',
                      discount_value: Number(e.target.value),
                    }))
                  }
                  className={`${CRM_INPUT} font-mono tabular-nums`}
                />
              </div>
              <div className="text-right self-end pb-1 font-mono tabular-nums">
                <div className="text-[11px] text-slate-500">Estimated Total</div>
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(createPreview.total, createForm.currency)}
                </div>
              </div>
            </div>
          </FormSection>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={createForm.send_immediately}
              onChange={(e) =>
                setCreateForm((f) => ({ ...f, send_immediately: e.target.checked }))
              }
            />
            <span>Send invoice email to client immediately after creation</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={busyAction} className={CRM_BTN_PRIMARY}>
              {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{createForm.send_immediately ? 'Create & Send' : 'Create Draft'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
