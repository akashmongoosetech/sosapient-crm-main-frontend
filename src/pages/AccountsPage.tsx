import React, { useEffect, useState } from 'react';
import {
  Building2,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquarePlus,
  Pencil,
  Plus,
  Receipt,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadCsv } from '../api/client';
import { AccountEmailComposerModal } from '../components/crm/AccountEmailComposerModal';
import { BillingInvoicesPanel } from '../components/crm/BillingInvoicesPanel';
import { ClientMeetingSchedulerModal } from '../components/crm/ClientMeetingSchedulerWidget';
import { DealQuotesPanel } from '../components/crm/DealQuotesPanel';
import { TimelineSyncPanel } from '../components/crm/TimelineSyncPanel';
import {
  CRM_BTN_DANGER,
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
  DataTableShell,
  FilterToolbar,
  FormSection,
  InfoField,
  InfoSection,
  ModuleHeader,
  RecordDetailBanner,
  RecordTabs,
  SummaryRibbon,
} from '../components/ui/CrmDesignSystem';
import {
  Avatar,
  Drawer,
  EmptyState,
  Modal,
  SkeletonRows,
  StatusLabel,
  formatCurrency,
  formatDateTime,
  formatShortDate,
} from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import type {
  AccountStatus,
  AccountTier,
  CustomerAccountDetail,
  CustomerAccountSummary,
  DealStage,
  TimelineSyncPayload,
} from '../types/crm';

const ACCOUNT_TIERS: AccountTier[] = ['Enterprise', 'Strategic', 'Mid-Market', 'SMB'];
const ACCOUNT_STATUSES: AccountStatus[] = ['Active', 'Expansion', 'Prospect', 'At Risk', 'Churned'];
const DEAL_STAGES: DealStage[] = [
  'Qualification',
  'Needs Analysis',
  'Proposal',
  'Negotiation',
  'Contract Sent',
  'Closed Won',
  'Closed Lost',
];

const EMPTY_ACCOUNT_FORM = {
  company_name: '',
  primary_contact_name: '',
  primary_email: '',
  phone: '',
  industry: '',
  website: '',
  city: '',
  country: 'United States',
  account_tier: 'Mid-Market' as AccountTier,
  account_status: 'Active' as AccountStatus,
  annual_revenue: 0,
  employee_count: 0,
  owner_id: '',
  account_summary: '',
};

const EMPTY_DEAL_FORM = {
  deal_title: '',
  contact_person: '',
  deal_value: 50000,
  pipeline_stage: 'Qualification' as DealStage,
  probability: 25,
  expected_closing_date: '',
  product_service: '',
  priority: 'High' as 'Low' | 'Medium' | 'High' | 'Urgent',
  description: '',
};

const EMPTY_CONTACT_FORM = {
  name: '',
  email: '',
  phone: '',
  role: 'Decision Maker',
  is_primary: false,
};

function safeWebsiteUrl(raw?: string): string | null {
  const val = String(raw || '').trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(val)) return `https://${val}`;
  return null;
}

export function AccountsPage({
  externalSearch,
  focusedAccountTarget,
  onOpenLead,
  onOpenBilling,
}: {
  externalSearch?: string;
  focusedAccountTarget?: {
    accountId?: string | null;
    companyName?: string | null;
    signal: number;
  } | null;
  onOpenLead?: (leadId: string) => void;
  onOpenBilling?: () => void;
}) {
  const { user, assignableUsers, hasPermission } = useAuth();
  const canCreate = hasPermission('customers:create') || hasPermission('deals:create');
  const canUpdate = hasPermission('customers:update') || hasPermission('deals:update');
  const canDelete = hasPermission('customers:delete') || hasPermission('deals:delete');

  const [accounts, setAccounts] = useState<CustomerAccountSummary[]>([]);
  const [summary, setSummary] = useState({
    totalAccounts: 0,
    totalWonRevenue: 0,
    totalOpenPipeline: 0,
    expansionAccounts: 0,
    atRiskAccounts: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'revenue' | 'pipeline' | 'recent' | 'name'>('revenue');
  const [exportingCsv, setExportingCsv] = useState(false);

  // Account Form Modal (Create / Edit)
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CustomerAccountSummary | null>(null);
  const [accountForm, setAccountForm] = useState({ ...EMPTY_ACCOUNT_FORM });
  const [savingAccount, setSavingAccount] = useState(false);

  // Account 360 Detail Drawer
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerAccountDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'deals' | 'quotes' | 'billing' | 'contacts' | 'emails'>('overview');
  const [billingRefreshSignal, setBillingRefreshSignal] = useState(0);

  // Interactive Account 360 Sub-actions
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ ...EMPTY_CONTACT_FORM });
  const [savingContact, setSavingContact] = useState(false);

  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [dealForm, setDealForm] = useState({ ...EMPTY_DEAL_FORM });
  const [savingDeal, setSavingDeal] = useState(false);

  const [emailForm, setEmailForm] = useState({
    recipient_email: '',
    contact_name: '',
    subject: '',
    body: '',
  });
  const [sendingEmail, setSendingEmail] = useState(false);

  const [emailComposerOpen, setEmailComposerOpen] = useState(false);
  const [emailComposerTarget, setEmailComposerTarget] = useState<{
    recipientEmail?: string;
    contactName?: string;
  } | null>(null);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);

  useEffect(() => {
    if (externalSearch !== undefined && externalSearch !== search) {
      setSearch(externalSearch);
    }
  }, [externalSearch]);

  const loadAccounts = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (tierFilter !== 'All') qs.set('tier', tierFilter);
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      qs.set('sort', sortBy);

      const res = await apiFetch<{
        items: CustomerAccountSummary[];
        summary: typeof summary;
      }>(`/customers?${qs.toString()}`);

      setAccounts(res.items || []);
      if (res.summary) setSummary(res.summary);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load customer accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadAccounts();
    }, 150);
    return () => clearTimeout(t);
  }, [search, tierFilter, statusFilter, sortBy]);

  const loadAccountDetail = async (id: string, preserveTab = false) => {
    setSelectedAccountId(id);
    if (!preserveTab) setActiveTab('overview');
    setDetailLoading(true);
    try {
      const res = await apiFetch<CustomerAccountDetail>(`/customers/${id}`);
      setDetail(res);
      setEmailForm((prev) => ({
        ...prev,
        recipient_email: res.account.primary_email || res.contacts[0]?.email || '',
        contact_name: res.account.primary_contact_name || res.contacts[0]?.name || '',
      }));
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load Account 360 details.');
      setSelectedAccountId(null);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  // Deep link handler from DealsPage or Notifications
  useEffect(() => {
    if (!focusedAccountTarget || focusedAccountTarget.signal <= 0) return;

    const resolveTarget = async () => {
      if (focusedAccountTarget.accountId) {
        await loadAccountDetail(focusedAccountTarget.accountId);
        return;
      }
      if (focusedAccountTarget.companyName) {
        try {
          const qs = new URLSearchParams({ search: focusedAccountTarget.companyName });
          const res = await apiFetch<{ items: CustomerAccountSummary[] }>(`/customers?${qs.toString()}`);
          const exact = (res.items || []).find(
            (a) =>
              a.company_name.toLowerCase() === focusedAccountTarget.companyName!.trim().toLowerCase()
          );
          const match = exact || res.items?.[0];
          if (match) {
            await loadAccountDetail(match.id);
          } else {
            setSearch(focusedAccountTarget.companyName);
            toast.info(`Filtered accounts by "${focusedAccountTarget.companyName}".`);
          }
        } catch {
          // ignore
        }
      }
    };

    resolveTarget();
  }, [focusedAccountTarget?.signal]);

  const openCreateModal = () => {
    setEditingAccount(null);
    setAccountForm({
      ...EMPTY_ACCOUNT_FORM,
      owner_id: user?.id || '',
    });
    setAccountModalOpen(true);
  };

  const openEditModal = (acct: CustomerAccountSummary) => {
    setEditingAccount(acct);
    setAccountForm({
      company_name: acct.company_name,
      primary_contact_name: acct.primary_contact_name,
      primary_email: acct.primary_email,
      phone: acct.phone || '',
      industry: acct.industry || '',
      website: acct.website || '',
      city: acct.city || '',
      country: acct.country || 'United States',
      account_tier: acct.account_tier || 'Mid-Market',
      account_status: acct.account_status || 'Active',
      annual_revenue: acct.annual_revenue || 0,
      employee_count: acct.employee_count || 0,
      owner_id: acct.owner_id || '',
      account_summary: acct.account_summary || '',
    });
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const payload = {
        ...accountForm,
        annual_revenue: Number(accountForm.annual_revenue || 0),
        employee_count: Number(accountForm.employee_count || 0),
        owner_id: accountForm.owner_id || null,
      };
      if (editingAccount) {
        await apiFetch(`/customers/${editingAccount.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Account updated.');
        setAccountModalOpen(false);
        await loadAccounts();
        if (selectedAccountId === editingAccount.id) {
          await loadAccountDetail(editingAccount.id, true);
        }
      } else {
        const created = await apiFetch<CustomerAccountSummary>('/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Customer account created.');
        setAccountModalOpen(false);
        await loadAccounts();
        if (created?.id) {
          await loadAccountDetail(created.id);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save customer account.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    try {
      await apiFetch(`/customers/${id}`, { method: 'DELETE' });
      toast.success('Account archived.');
      setSelectedAccountId(null);
      setDetail(null);
      await loadAccounts();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to remove account.');
    }
  };

  const handleQuickStatusUpdate = async (nextStatus: AccountStatus) => {
    if (!detail) return;
    try {
      await apiFetch(`/customers/${detail.account.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status: nextStatus }),
      });
      toast.success(`Account status updated to ${nextStatus}.`);
      await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update status.');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || noteText.trim().length < 2) return;
    setSavingNote(true);
    try {
      await apiFetch(`/customers/${detail.account.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ text: noteText.trim() }),
      });
      setNoteText('');
      toast.success('Account note added.');
      await loadAccountDetail(detail.account.id, true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to add note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingContact(true);
    try {
      await apiFetch(`/customers/${detail.account.id}/contacts`, {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactForm({ ...EMPTY_CONTACT_FORM });
      setContactFormOpen(false);
      toast.success('Stakeholder added to buying committee.');
      await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to add stakeholder.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleRemoveContact = async (contactId: string) => {
    if (!detail) return;
    try {
      await apiFetch(`/customers/${detail.account.id}/contacts/${contactId}`, {
        method: 'DELETE',
      });
      toast.success('Stakeholder removed.');
      await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to remove stakeholder.');
    }
  };

  const openExpansionDealModal = () => {
    if (!detail) return;
    setDealForm({
      ...EMPTY_DEAL_FORM,
      deal_title: `${detail.account.company_name} — Expansion`,
      contact_person: detail.account.primary_contact_name,
    });
    setDealModalOpen(true);
  };

  const handleCreateExpansionDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingDeal(true);
    try {
      await apiFetch(`/customers/${detail.account.id}/deals`, {
        method: 'POST',
        body: JSON.stringify({
          ...dealForm,
          deal_value: Number(dealForm.deal_value || 0),
        }),
      });
      setDealModalOpen(false);
      toast.success('Expansion deal created & linked to Account 360.');
      await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create deal.');
    } finally {
      setSavingDeal(false);
    }
  };

  const handleSendAccountEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSendingEmail(true);
    try {
      await apiFetch(`/customers/${detail.account.id}/emails`, {
        method: 'POST',
        body: JSON.stringify(emailForm),
      });
      toast.success('Email sent and logged to Account 360 timeline.');
      setEmailForm((prev) => ({ ...prev, subject: '', body: '' }));
      await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to send email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      await downloadCsv('/customers/export', 'sosapient_accounts_360.csv');
      toast.success('Accounts CSV exported.');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to export accounts CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  const openEmailComposer = (target?: {
    recipientEmail?: string;
    contactName?: string;
  }) => {
    setEmailComposerTarget(target || null);
    setEmailComposerOpen(true);
  };

  const syncAccountTimeline = async (silent = false) => {
    if (!detail?.account?.id) return;
    try {
      const timelineSync = await apiFetch<TimelineSyncPayload>(
        `/customers/${detail.account.id}/timeline`
      );
      setDetail((prev) => (prev ? { ...prev, timelineSync } : prev));
      if (!silent) {
        await loadAccountDetail(detail.account.id, true);
      }
    } catch (err: any) {
      if (!silent) {
        toast.error(err?.message || 'Unable to sync account timeline.');
      }
    }
  };

  const hasFilters =
    Boolean(search.trim()) || tierFilter !== 'All' || statusFilter !== 'All' || sortBy !== 'revenue';

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="Customer Accounts 360"
        count={accounts.length}
        countLabel={accounts.length === 1 ? 'account' : 'accounts'}
        subtitle="Unified company portfolio linking buying committees, revenue deals, and omnichannel emails."
        actions={
          <>
            {onOpenBilling && hasPermission('deals:read') && (
              <button
                type="button"
                onClick={onOpenBilling}
                className={CRM_BTN_SECONDARY}
                title="Open global Billing, AR Aging & Renewals Command Center"
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>Billing & AR Hub</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportingCsv}
              className={CRM_BTN_SECONDARY}
            >
              {exportingCsv ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export CSV</span>
            </button>
            {canCreate && (
              <button type="button" onClick={openCreateModal} className={CRM_BTN_PRIMARY}>
                <Plus className="h-3.5 w-3.5" />
                <span>New Account</span>
              </button>
            )}
          </>
        }
      />

      <SummaryRibbon
        items={[
          {
            label: 'Total Accounts',
            value: summary.totalAccounts,
            subtext: 'Scoped portfolio companies',
            onClick: () => setStatusFilter('All'),
            active: statusFilter === 'All',
          },
          {
            label: 'Closed Won ARR',
            value: formatCurrency(summary.totalWonRevenue, true),
            subtext: 'Realized account revenue',
            tone: 'emerald',
          },
          {
            label: 'Open Pipeline',
            value: formatCurrency(summary.totalOpenPipeline, true),
            subtext: 'Active & expansion deals',
            tone: 'brand',
          },
          {
            label: 'Expansion Ready',
            value: summary.expansionAccounts,
            subtext: 'Upsell / multi-deal accounts',
            tone: 'sky',
            onClick: () =>
              setStatusFilter((prev) => (prev === 'Expansion' ? 'All' : 'Expansion')),
            active: statusFilter === 'Expansion',
          },
          {
            label: 'At Risk',
            value: summary.atRiskAccounts,
            subtext: 'Needs executive attention',
            tone: 'rose',
            onClick: () =>
              setStatusFilter((prev) => (prev === 'At Risk' ? 'All' : 'At Risk')),
            active: statusFilter === 'At Risk',
          },
        ]}
      />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search company, account ID, primary contact, email, or industry..."
        hasActiveFilters={hasFilters}
        onResetFilters={() => {
          setSearch('');
          setTierFilter('All');
          setStatusFilter('All');
          setSortBy('revenue');
        }}
      >
        <select
          aria-label="Filter by account tier"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className={CRM_SELECT}
        >
          <option value="All">All Tiers</option>
          {ACCOUNT_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {tier}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by account status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={CRM_SELECT}
        >
          <option value="All">All Statuses</option>
          {ACCOUNT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort accounts"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className={CRM_SELECT}
        >
          <option value="revenue">Sort: Total Value</option>
          <option value="pipeline">Sort: Open Pipeline</option>
          <option value="recent">Sort: Last Activity</option>
          <option value="name">Sort: Company A–Z</option>
        </select>
      </FilterToolbar>

      <DataTableShell>
        {loading ? (
          <SkeletonRows rows={6} />
        ) : accounts.length === 0 ? (
          <EmptyState
            title="No customer accounts found"
            description="Accounts are automatically created when leads convert or when you register a company manually."
            actionLabel={canCreate ? 'New Account' : undefined}
            onAction={canCreate ? openCreateModal : undefined}
          />
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Company &amp; Tier</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Primary Contact</th>
                <th className="py-3 px-4 text-right">Closed Won</th>
                <th className="py-3 px-4 text-right">Open Pipeline</th>
                <th className="py-3 px-4 text-right">Touchpoints</th>
                <th className="py-3 px-4">Account Owner</th>
                <th className="py-3 px-4 text-right">Last Touch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs sm:text-sm">
              {accounts.map((acct) => (
                <tr
                  key={acct.id}
                  onClick={() => loadAccountDetail(acct.id)}
                  className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 min-w-[210px]">
                    <div className="flex items-center gap-2.5">
                      <span className="h-8 w-8 rounded-lg bg-[#635BDB]/10 dark:bg-[#635BDB]/20 text-[#635BDB] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {acct.company_name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                          {acct.customer_code} · {acct.account_tier}
                          {acct.industry ? ` · ${acct.industry}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusLabel status={acct.account_status} />
                  </td>
                  <td className="py-3 px-4 min-w-[170px]">
                    <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {acct.primary_contact_name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {acct.primary_email}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {formatCurrency(acct.metrics.wonRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(acct.metrics.openPipeline)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {acct.metrics.openDealsCount} open deal{acct.metrics.openDealsCount === 1 ? '' : 's'}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {acct.metrics.contactsCount} contacts · {acct.metrics.emailsCount} emails
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Avatar name={acct.owner_name} color={acct.owner_color} size="xs" />
                      <span className="text-xs text-slate-700 dark:text-slate-300">
                        {acct.owner_name}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatShortDate(acct.metrics.lastActivityAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataTableShell>

      {/* Account 360 Workspace Drawer */}
      <Drawer
        open={Boolean(selectedAccountId)}
        onClose={() => {
          setSelectedAccountId(null);
          setDetail(null);
        }}
        title={detail?.account.company_name || 'Account 360 Workspace'}
        subtitle={
          detail
            ? `${detail.account.customer_code} · ${detail.account.account_tier}${
                detail.account.industry ? ` · ${detail.account.industry}` : ''
              }`
            : 'Loading unified customer record...'
        }
        maxWidth="max-w-4xl"
        headerActions={
          detail && canCreate ? (
            <button
              type="button"
              onClick={openExpansionDealModal}
              className={CRM_BTN_PRIMARY}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Expansion Deal</span>
            </button>
          ) : undefined
        }
      >
        {detailLoading || !detail ? (
          <SkeletonRows rows={6} />
        ) : (
          <div className="space-y-5">
            <RecordDetailBanner
              leading={
                <span className="h-11 w-11 rounded-xl bg-[#635BDB] text-white flex items-center justify-center shrink-0">
                  <Building2 className="h-5 w-5" />
                </span>
              }
              title={detail.account.company_name}
              meta={
                <>
                  <StatusLabel status={detail.account.account_status} />
                  <span>·</span>
                  <span>{detail.account.account_tier}</span>
                  {(detail.account.city || detail.account.country) && (
                    <>
                      <span>·</span>
                      <span>
                        {[detail.account.city, detail.account.country].filter(Boolean).join(', ')}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>Owner: {detail.account.owner_name}</span>
                </>
              }
              actions={
                <>
                  {canUpdate && (
                    <select
                      aria-label="Update account status"
                      value={detail.account.account_status}
                      onChange={(e) => handleQuickStatusUpdate(e.target.value as AccountStatus)}
                      className={CRM_SELECT}
                    >
                      {ACCOUNT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          Status: {st}
                        </option>
                      ))}
                    </select>
                  )}
                  {canUpdate ? (
                    <button
                      type="button"
                      onClick={() => openEmailComposer()}
                      className={CRM_BTN_SECONDARY}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Email Account</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('emails')}
                      className={CRM_BTN_SECONDARY}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Email History</span>
                    </button>
                  )}
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => openEditModal(detail.account)}
                      className={CRM_BTN_SECONDARY}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(detail.account.id)}
                      className={CRM_BTN_DANGER}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </>
              }
            />

            {/* Hairline Account 360 KPI Strip */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Closed Won
                </p>
                <p className="text-base sm:text-lg font-display font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(detail.metrics.wonRevenue)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {detail.metrics.wonDealsCount} won deal{detail.metrics.wonDealsCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Open Pipeline
                </p>
                <p className="text-base sm:text-lg font-display font-bold font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC] mt-0.5">
                  {formatCurrency(detail.metrics.openPipeline)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatCurrency(detail.metrics.weightedPipeline)} weighted
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Win Rate
                </p>
                <p className="text-base sm:text-lg font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.metrics.winRate}%
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {detail.metrics.dealsCount} total deals
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Engagement
                </p>
                <p className="text-base sm:text-lg font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.metrics.contactsCount} · {detail.metrics.emailsCount}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Contacts &amp; emails logged
                </p>
              </div>
            </div>

            <RecordTabs
              activeId={activeTab}
              onChange={(id) => setActiveTab(id as typeof activeTab)}
              tabs={[
                { id: 'overview', label: 'Overview & Timeline' },
                { id: 'deals', label: 'Deals & Expansion', count: detail.deals.length },
                { id: 'quotes', label: 'Quotes & Proposals' },
                { id: 'billing', label: 'Billing & Renewals' },
                { id: 'contacts', label: 'Contacts & Buying Committee', count: detail.contacts.length },
                {
                  id: 'emails',
                  label: 'Emails & Activities',
                  count: detail.emails.length + detail.activities.length,
                },
              ]}
            />

            {activeTab === 'overview' && (
              <div className="space-y-4">
                <InfoSection title="Firmographics & Account Profile">
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <InfoField label="Primary Contact" value={detail.account.primary_contact_name} />
                    <InfoField label="Primary Email" value={detail.account.primary_email} />
                    <InfoField label="Phone" value={detail.account.phone || '—'} />
                    <InfoField label="Industry" value={detail.account.industry || '—'} />
                    <InfoField
                      label="Website"
                      value={
                        safeWebsiteUrl(detail.account.website) ? (
                          <a
                            href={safeWebsiteUrl(detail.account.website)!}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#635BDB] dark:text-[#A5B4FC] hover:underline"
                          >
                            <span>{detail.account.website}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          '—'
                        )
                      }
                    />
                    <InfoField
                      label="Annual Revenue"
                      value={
                        detail.account.annual_revenue > 0
                          ? formatCurrency(detail.account.annual_revenue)
                          : '—'
                      }
                      mono
                    />
                    <InfoField
                      label="Employees"
                      value={
                        detail.account.employee_count > 0
                          ? detail.account.employee_count.toLocaleString()
                          : '—'
                      }
                      mono
                    />
                    <InfoField label="Account Tier" value={detail.account.account_tier} />
                    <InfoField label="Owner" value={detail.account.owner_name} />
                  </dl>
                  {detail.account.account_summary && (
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Account Executive Brief
                      </p>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                        {detail.account.account_summary}
                      </p>
                    </div>
                  )}
                </InfoSection>

                <InfoSection title={`Account Notes (${detail.notes.length})`}>
                  {canUpdate && (
                    <form onSubmit={handleAddNote} className="mb-4 space-y-2">
                      <textarea
                        rows={2}
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Capture executive QBR notes, procurement blockers, or expansion context..."
                        className={CRM_TEXTAREA}
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingNote || noteText.trim().length < 2}
                          className={CRM_BTN_PRIMARY}
                        >
                          {savingNote ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <MessageSquarePlus className="h-3.5 w-3.5" />
                          )}
                          <span>Save Account Note</span>
                        </button>
                      </div>
                    </form>
                  )}
                  {detail.notes.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No strategy notes recorded for this account yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.notes.map((n) => (
                        <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {n.author}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatDateTime(n.created_at)}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                            {n.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </InfoSection>

                <TimelineSyncPanel
                  title="Automated Account Timeline Sync"
                  timeline={detail.timelineSync}
                  loading={detailLoading}
                  entityType="account"
                  entityId={detail.account.id}
                  defaultDealId={detail.deals[0]?.id || null}
                  defaultLeadId={detail.contacts.find((c) => c.lead_id)?.lead_id || null}
                  canWriteNote={canUpdate}
                  canScheduleActivity={hasPermission('activities:create')}
                  onComposeEmail={canUpdate ? () => openEmailComposer() : undefined}
                  onScheduleMeeting={
                    hasPermission('activities:create') ? () => setMeetingModalOpen(true) : undefined
                  }
                  onSync={syncAccountTimeline}
                />
              </div>
            )}

            {activeTab === 'deals' && (
              <InfoSection
                title={`Account Revenue & Expansion Deals (${detail.deals.length})`}
                action={
                  canCreate ? (
                    <button
                      type="button"
                      onClick={openExpansionDealModal}
                      className={CRM_BTN_PRIMARY}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>New Expansion Deal</span>
                    </button>
                  ) : undefined
                }
              >
                {detail.deals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No deals associated with this account yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detail.deals.map((d) => (
                      <div
                        key={d.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              {d.deal_code}
                            </span>
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {d.deal_title}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
                            <StatusLabel status={d.pipeline_stage} />
                            <span>·</span>
                            <StatusLabel status={d.health_status} />
                            {d.telemetry_signals?.is_stalled && (
                              <>
                                <span>·</span>
                                <StatusLabel status="At Risk" />
                              </>
                            )}
                            <span>·</span>
                            <span>Contact: {d.contact_person}</span>
                            {d.expected_closing_date && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">
                                  Close {formatShortDate(d.expected_closing_date)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <p className="text-sm font-display font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatCurrency(d.deal_value)}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {d.probability}% prob · {d.owner_name}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </InfoSection>
            )}

            {activeTab === 'quotes' && (
              <DealQuotesPanel
                customerId={detail.account.id}
                deals={detail.deals}
                defaultDeal={detail.deals[0] || null}
                defaultRecipientName={detail.account.primary_contact_name}
                defaultRecipientEmail={detail.account.primary_email}
                contacts={detail.contacts}
                canEdit={canUpdate}
                title="Account Quotes, Proposals & Approval Links"
                onQuoteChanged={async () => {
                  setBillingRefreshSignal((n) => n + 1);
                  await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
                }}
              />
            )}

            {activeTab === 'billing' && (
              <div className="space-y-3">
                {onOpenBilling && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      Viewing billing records scoped to {detail.account.company_name}.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenBilling}
                      className="inline-flex items-center gap-1.5 font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline whitespace-nowrap"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>Open Global Billing & AR Hub</span>
                    </button>
                  </div>
                )}
                <BillingInvoicesPanel
                  customerId={detail.account.id}
                  deals={detail.deals}
                  defaultDeal={detail.deals[0] || null}
                  defaultRecipientName={detail.account.primary_contact_name}
                  defaultRecipientEmail={detail.account.primary_email}
                  contacts={detail.contacts}
                  canEdit={canUpdate}
                  refreshSignal={billingRefreshSignal}
                  onBillingChanged={async () => {
                    await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
                  }}
                />
              </div>
            )}

            {activeTab === 'contacts' && (
              <div className="space-y-4">
                <InfoSection
                  title={`Stakeholders & Buying Committee (${detail.contacts.length})`}
                  action={
                    canUpdate ? (
                      <button
                        type="button"
                        onClick={() => setContactFormOpen((v) => !v)}
                        className={CRM_BTN_SECONDARY}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>{contactFormOpen ? 'Cancel' : 'Add Stakeholder'}</span>
                      </button>
                    ) : undefined
                  }
                >
                  {contactFormOpen && (
                    <form
                      onSubmit={handleAddContact}
                      className="mb-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={CRM_LABEL}>Full Name *</label>
                          <input
                            required
                            value={contactForm.name}
                            onChange={(e) =>
                              setContactForm({ ...contactForm, name: e.target.value })
                            }
                            placeholder="e.g. Elena Vance"
                            className={CRM_INPUT}
                          />
                        </div>
                        <div>
                          <label className={CRM_LABEL}>Email *</label>
                          <input
                            type="email"
                            required
                            value={contactForm.email}
                            onChange={(e) =>
                              setContactForm({ ...contactForm, email: e.target.value })
                            }
                            placeholder="elena@company.com"
                            className={CRM_INPUT}
                          />
                        </div>
                        <div>
                          <label className={CRM_LABEL}>Buying Role</label>
                          <input
                            value={contactForm.role}
                            onChange={(e) =>
                              setContactForm({ ...contactForm, role: e.target.value })
                            }
                            placeholder="Decision Maker, Champion, Legal..."
                            className={CRM_INPUT}
                          />
                        </div>
                        <div>
                          <label className={CRM_LABEL}>Phone</label>
                          <input
                            value={contactForm.phone}
                            onChange={(e) =>
                              setContactForm({ ...contactForm, phone: e.target.value })
                            }
                            className={CRM_INPUT}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="submit"
                          disabled={savingContact}
                          className={CRM_BTN_PRIMARY}
                        >
                          {savingContact && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Save Stakeholder</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {detail.contacts.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No contacts linked yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.contacts.map((c) => (
                        <div
                          key={c.id}
                          className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Avatar name={c.name} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {c.name}
                                </p>
                                {c.is_primary && (
                                  <span className="text-[11px] font-medium text-[#635BDB] dark:text-[#A5B4FC]">
                                    Primary
                                  </span>
                                )}
                                {c.lead_status && <StatusLabel status={c.lead_status} />}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {c.role} · {c.email}
                                {c.phone ? ` · ${c.phone}` : ''}
                              </p>
                              {c.lead_code && (
                                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                  Linked Lead {c.lead_code} · Score {c.lead_score ?? 0}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (canUpdate) {
                                  openEmailComposer({
                                    recipientEmail: c.email,
                                    contactName: c.name,
                                  });
                                } else {
                                  setEmailForm((prev) => ({
                                    ...prev,
                                    recipient_email: c.email,
                                    contact_name: c.name,
                                  }));
                                  setActiveTab('emails');
                                }
                              }}
                              className={CRM_BTN_SECONDARY}
                            >
                              <Mail className="h-3.5 w-3.5" />
                              <span>Email</span>
                            </button>
                            {c.lead_id && onOpenLead && (
                              <button
                                type="button"
                                onClick={() => onOpenLead(c.lead_id!)}
                                className={CRM_BTN_SECONDARY}
                              >
                                <Users className="h-3.5 w-3.5" />
                                <span>Open Lead</span>
                              </button>
                            )}
                            {c.removable && canUpdate && (
                              <button
                                type="button"
                                onClick={() => handleRemoveContact(c.id)}
                                aria-label={`Remove ${c.name}`}
                                className={CRM_BTN_DANGER}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </InfoSection>
              </div>
            )}

            {activeTab === 'emails' && (
              <div className="space-y-4">
                <InfoSection title="Send Account Email">
                  <form onSubmit={handleSendAccountEmail} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={CRM_LABEL}>Select Stakeholder</label>
                        <select
                          value={emailForm.recipient_email}
                          onChange={(e) => {
                            const matched = detail.contacts.find(
                              (c) => c.email === e.target.value
                            );
                            setEmailForm({
                              ...emailForm,
                              recipient_email: e.target.value,
                              contact_name: matched?.name || emailForm.contact_name,
                            });
                          }}
                          className={`${CRM_SELECT} w-full`}
                        >
                          {detail.contacts.map((c) => (
                            <option key={c.id} value={c.email}>
                              {c.name} ({c.email})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={CRM_LABEL}>Recipient Email *</label>
                        <input
                          type="email"
                          required
                          value={emailForm.recipient_email}
                          onChange={(e) =>
                            setEmailForm({ ...emailForm, recipient_email: e.target.value })
                          }
                          className={CRM_INPUT}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={CRM_LABEL}>Subject *</label>
                      <input
                        required
                        value={emailForm.subject}
                        onChange={(e) =>
                          setEmailForm({ ...emailForm, subject: e.target.value })
                        }
                        placeholder={`Follow-up with ${detail.account.company_name}`}
                        className={CRM_INPUT}
                      />
                    </div>
                    <div>
                      <label className={CRM_LABEL}>Message Body *</label>
                      <textarea
                        rows={4}
                        required
                        value={emailForm.body}
                        onChange={(e) =>
                          setEmailForm({ ...emailForm, body: e.target.value })
                        }
                        placeholder="Write your personalized update, renewal review, or expansion proposal..."
                        className={CRM_TEXTAREA}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button type="submit" disabled={sendingEmail} className={CRM_BTN_PRIMARY}>
                        {sendingEmail ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Send &amp; Log Email</span>
                      </button>
                    </div>
                  </form>
                </InfoSection>

                <InfoSection title={`Email History (${detail.emails.length})`}>
                  {detail.emails.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No emails recorded for this account yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.emails.map((em) => (
                        <div key={em.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <StatusLabel status={em.direction} />
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {em.subject}
                              </p>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatDateTime(em.sent_at)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {em.contact_name} ({em.recipient_email}) · By {em.sent_by_name} ·{' '}
                            <StatusLabel status={em.status} />
                            {em.template_name && (
                              <>
                                {' · '}
                                <span>Template: {em.template_name}</span>
                              </>
                            )}
                            {em.tracking_enabled && (
                              <>
                                {' · '}
                                <span
                                  className={`font-mono tabular-nums ${
                                    (em.open_count || 0) > 0 || (em.click_count || 0) > 0
                                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                      : ''
                                  }`}
                                >
                                  {(em.open_count || 0) > 0 || (em.click_count || 0) > 0
                                    ? `Tracked: ${em.open_count || 0} open${
                                        (em.open_count || 0) === 1 ? '' : 's'
                                      } · ${em.click_count || 0} click${
                                        (em.click_count || 0) === 1 ? '' : 's'
                                      }`
                                    : 'Tracking armed · 0 opens · 0 clicks'}
                                </span>
                              </>
                            )}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line pt-1">
                            {em.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </InfoSection>

                <InfoSection title={`Linked Activities (${detail.activities.length})`}>
                  {detail.activities.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No follow-up tasks or meetings scheduled on this account's deals or leads.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {detail.activities.map((a) => (
                        <div
                          key={a.id}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                              {a.activity_type}: {a.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Owner: {a.owner_name} · Priority: {a.priority}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <StatusLabel status={a.status} />
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatShortDate(a.due_date)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </InfoSection>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Create / Edit Account Modal */}
      <Modal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        title={
          editingAccount
            ? `Edit Account · ${editingAccount.customer_code}`
            : 'Create Customer Account'
        }
        subtitle="Manage company profile, tier, status, and primary stakeholder."
      >
        <form onSubmit={handleSaveAccount} className="space-y-5">
          <FormSection title="Company Firmographics">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Company Name *</label>
                <input
                  required
                  value={accountForm.company_name}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, company_name: e.target.value })
                  }
                  placeholder="e.g. Meridian Health Systems"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Account Tier</label>
                <select
                  value={accountForm.account_tier}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      account_tier: e.target.value as AccountTier,
                    })
                  }
                  className={`${CRM_SELECT} w-full`}
                >
                  {ACCOUNT_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Account Status</label>
                <select
                  value={accountForm.account_status}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      account_status: e.target.value as AccountStatus,
                    })
                  }
                  className={`${CRM_SELECT} w-full`}
                >
                  {ACCOUNT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Industry</label>
                <input
                  value={accountForm.industry}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, industry: e.target.value })
                  }
                  placeholder="SaaS, Logistics, Healthcare..."
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Website</label>
                <input
                  value={accountForm.website}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, website: e.target.value })
                  }
                  placeholder="https://company.com"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>City</label>
                <input
                  value={accountForm.city}
                  onChange={(e) => setAccountForm({ ...accountForm, city: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Country</label>
                <input
                  value={accountForm.country}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, country: e.target.value })
                  }
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Annual Revenue (INR ₹)</label>
                <input
                  type="number"
                  min={0}
                  value={accountForm.annual_revenue}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      annual_revenue: Number(e.target.value),
                    })
                  }
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Employee Count</label>
                <input
                  type="number"
                  min={0}
                  value={accountForm.employee_count}
                  onChange={(e) =>
                    setAccountForm({
                      ...accountForm,
                      employee_count: Number(e.target.value),
                    })
                  }
                  className={`${CRM_INPUT} font-mono`}
                />
              </div>
            </div>
          </FormSection>

          <FormSection title="Primary Contact & Ownership">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={CRM_LABEL}>Primary Contact Name *</label>
                <input
                  required
                  value={accountForm.primary_contact_name}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, primary_contact_name: e.target.value })
                  }
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Primary Email *</label>
                <input
                  type="email"
                  required
                  value={accountForm.primary_email}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, primary_email: e.target.value })
                  }
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Phone</label>
                <input
                  value={accountForm.phone}
                  onChange={(e) => setAccountForm({ ...accountForm, phone: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              {assignableUsers.length > 1 && (
                <div>
                  <label className={CRM_LABEL}>Account Owner</label>
                  <select
                    value={accountForm.owner_id}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, owner_id: e.target.value })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    <option value="">Assign to me</option>
                    {assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.first_name} {u.last_name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className={CRM_LABEL}>Account Summary</label>
                <textarea
                  rows={2}
                  value={accountForm.account_summary}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, account_summary: e.target.value })
                  }
                  placeholder="Strategic initiatives, renewal timeline, or expansion potential..."
                  className={CRM_TEXTAREA}
                />
              </div>
            </div>
          </FormSection>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAccountModalOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingAccount} className={CRM_BTN_PRIMARY}>
              {savingAccount && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editingAccount ? 'Save Changes' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* New Expansion Deal Modal */}
      <Modal
        open={dealModalOpen}
        onClose={() => setDealModalOpen(false)}
        title={`New Expansion Deal · ${detail?.account.company_name || ''}`}
        subtitle="Create a linked renewal or upsell deal directly under this customer account."
      >
        <form onSubmit={handleCreateExpansionDeal} className="space-y-4">
          <div>
            <label className={CRM_LABEL}>Deal Title *</label>
            <input
              required
              value={dealForm.deal_title}
              onChange={(e) => setDealForm({ ...dealForm, deal_title: e.target.value })}
              className={CRM_INPUT}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={CRM_LABEL}>Deal Value (INR ₹) *</label>
              <input
                type="number"
                min={0}
                required
                value={dealForm.deal_value}
                onChange={(e) =>
                  setDealForm({ ...dealForm, deal_value: Number(e.target.value) })
                }
                className={`${CRM_INPUT} font-mono`}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Pipeline Stage</label>
              <select
                value={dealForm.pipeline_stage}
                onChange={(e) =>
                  setDealForm({ ...dealForm, pipeline_stage: e.target.value as DealStage })
                }
                className={`${CRM_SELECT} w-full`}
              >
                {DEAL_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={CRM_LABEL}>Contact Person</label>
              <input
                value={dealForm.contact_person}
                onChange={(e) =>
                  setDealForm({ ...dealForm, contact_person: e.target.value })
                }
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Expected Closing Date</label>
              <input
                type="date"
                value={dealForm.expected_closing_date}
                onChange={(e) =>
                  setDealForm({ ...dealForm, expected_closing_date: e.target.value })
                }
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Product / Service</label>
              <input
                value={dealForm.product_service}
                onChange={(e) =>
                  setDealForm({ ...dealForm, product_service: e.target.value })
                }
                placeholder="Seat expansion, Analytics add-on..."
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Priority</label>
              <select
                value={dealForm.priority}
                onChange={(e) =>
                  setDealForm({
                    ...dealForm,
                    priority: e.target.value as typeof dealForm.priority,
                  })
                }
                className={`${CRM_SELECT} w-full`}
              >
                {['Low', 'Medium', 'High', 'Urgent'].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={CRM_LABEL}>Expansion Notes</label>
            <textarea
              rows={2}
              value={dealForm.description}
              onChange={(e) => setDealForm({ ...dealForm, description: e.target.value })}
              className={CRM_TEXTAREA}
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setDealModalOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingDeal} className={CRM_BTN_PRIMARY}>
              {savingDeal && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Create Expansion Deal</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Direct Account Email Composer Modal with Templates & 1-Click Tracking */}
      {detail && (
        <AccountEmailComposerModal
          open={emailComposerOpen}
          onClose={() => setEmailComposerOpen(false)}
          account={detail.account}
          contacts={detail.contacts}
          initialRecipientEmail={emailComposerTarget?.recipientEmail}
          initialContactName={emailComposerTarget?.contactName}
          onSent={async () => {
            await Promise.all([loadAccounts(), loadAccountDetail(detail.account.id, true)]);
          }}
        />
      )}

      {detail && (
        <ClientMeetingSchedulerModal
          open={meetingModalOpen}
          onClose={() => setMeetingModalOpen(false)}
          presetContext={{
            customer_id: detail.account.id,
            deal_id: detail.deals[0]?.id || null,
            lead_id: detail.contacts.find((c) => c.lead_id)?.lead_id || null,
            company_name: detail.account.company_name,
            attendee_name:
              detail.account.primary_contact_name || detail.contacts[0]?.name || '',
            attendee_email: detail.account.primary_email || detail.contacts[0]?.email || '',
            title: `${detail.account.company_name} — Account Sync Meeting`,
          }}
          onMeetingChanged={async () => {
            await syncAccountTimeline(true);
            await loadAccountDetail(detail.account.id, true);
          }}
        />
      )}
    </div>
  );
}
