import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  Check,
  Eye,
  FileText,
  Link2,
  Loader2,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type {
  AccountContact,
  CustomerAccountSummary,
  EmailTemplate,
  EmailTemplateCategory,
} from '../../types/crm';
import { formatINR } from '../../utils/currency';
import {
  EMAIL_TEMPLATE_CATEGORIES,
  interpolateEmailText,
} from '../leads/EmailComposerModal';
import {
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
} from '../ui/CrmDesignSystem';
import { Modal } from '../ui/Primitives';

const ACCOUNT_MERGE_VARIABLES = [
  { key: 'first_name', token: '{{first_name}}' },
  { key: 'company_name', token: '{{company_name}}' },
  { key: 'account_tier', token: '{{account_tier}}' },
  { key: 'industry', token: '{{industry}}' },
  { key: 'sender_name', token: '{{sender_name}}' },
  { key: 'sender_title', token: '{{sender_title}}' },
] as const;

interface AccountEmailComposerModalProps {
  open: boolean;
  onClose: () => void;
  account: CustomerAccountSummary;
  contacts: AccountContact[];
  initialRecipientEmail?: string;
  initialContactName?: string;
  onSent?: () => Promise<void> | void;
}

export function AccountEmailComposerModal({
  open,
  onClose,
  account,
  contacts,
  initialRecipientEmail,
  initialContactName,
  onSent,
}: AccountEmailComposerModalProps) {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [contactName, setContactName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [trackingEnabled, setTrackingEnabled] = useState(true);
  const [ctaUrl, setCtaUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateCategory, setNewTemplateCategory] =
    useState<EmailTemplateCategory>('Follow-up');
  const [sending, setSending] = useState(false);
  const [activeField, setActiveField] = useState<'subject' | 'body'>('body');

  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const fallbackEmail =
      initialRecipientEmail || account.primary_email || contacts[0]?.email || '';
    const matchedContact = contacts.find(
      (c) => c.email.toLowerCase() === fallbackEmail.toLowerCase()
    );
    setRecipientEmail(fallbackEmail);
    setContactName(
      initialContactName ||
        matchedContact?.name ||
        account.primary_contact_name ||
        ''
    );
    setSelectedTemplateId('');
    setSubject('');
    setBody('');
    setTrackingEnabled(true);
    setCtaUrl('');
    setCtaLabel('');
    setPreviewMode(false);
    setSaveAsTemplate(false);
    setNewTemplateName('');
    setNewTemplateCategory('Follow-up');

    let cancelled = false;
    setLoadingTemplates(true);
    apiFetch<{ items: EmailTemplate[] }>('/emails/templates')
      .then((res) => {
        if (!cancelled) setTemplates(res.items || []);
      })
      .catch((err: any) => {
        if (!cancelled) {
          toast.error(err?.message || 'Unable to load email templates.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTemplates(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, account.id, initialRecipientEmail, initialContactName]);

  const mergeVars = useMemo<Record<string, string>>(() => {
    const cleanName = contactName.trim() || account.primary_contact_name || 'Team';
    const [firstPart, ...restParts] = cleanName.split(/\s+/).filter(Boolean);
    return {
      first_name: firstPart || 'Team',
      last_name: restParts.join(' '),
      full_name: cleanName,
      primary_contact: account.primary_contact_name || cleanName,
      company_name: account.company_name || '',
      account_tier: account.account_tier || 'Mid-Market',
      industry: account.industry || 'Enterprise',
      interested_service: 'our enterprise solution',
      estimated_budget: account.annual_revenue
        ? formatINR(account.annual_revenue)
        : 'TBD',
      sender_name: user ? `${user.first_name} ${user.last_name}` : 'Sales Team',
      sender_title: user?.designation || user?.role || 'Account Executive',
    };
  }, [account, contactName, user]);

  const previewSubject = useMemo(
    () => interpolateEmailText(subject, mergeVars),
    [subject, mergeVars]
  );
  const previewBody = useMemo(
    () => interpolateEmailText(body, mergeVars),
    [body, mergeVars]
  );

  const handleSelectContact = (emailValue: string) => {
    setRecipientEmail(emailValue);
    const matched = contacts.find(
      (c) => c.email.toLowerCase() === emailValue.toLowerCase()
    );
    if (matched) {
      setContactName(matched.name);
    }
  };

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      setSubject(tpl.subject);
      setBody(tpl.body);
    }
  };

  const handleInsertVariable = (token: string) => {
    if (activeField === 'subject') {
      const el = subjectInputRef.current;
      if (el) {
        const start = el.selectionStart ?? subject.length;
        const end = el.selectionEnd ?? subject.length;
        const next = subject.slice(0, start) + token + subject.slice(end);
        setSubject(next);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(start + token.length, start + token.length);
        });
      } else {
        setSubject((prev) => prev + token);
      }
      return;
    }

    const el = bodyTextareaRef.current;
    if (el) {
      const start = el.selectionStart ?? body.length;
      const end = el.selectionEnd ?? body.length;
      const next = body.slice(0, start) + token + body.slice(end);
      setBody(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      setBody((prev) => prev + token);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim()) {
      toast.error('Recipient email is required.');
      return;
    }
    if (subject.trim().length < 2 || body.trim().length < 2) {
      toast.error('Subject and message body are required.');
      return;
    }
    if (ctaUrl.trim() && !/^https?:\/\/.+/i.test(ctaUrl.trim())) {
      toast.error('Tracked link URL must start with http:// or https://.');
      return;
    }
    if (saveAsTemplate && !newTemplateName.trim()) {
      toast.error('Provide a template name to save this draft as a reusable template.');
      return;
    }

    setSending(true);
    try {
      const response = await apiFetch(`/customers/${account.id}/emails`, {
        method: 'POST',
        body: JSON.stringify({
          recipient_email: recipientEmail.trim(),
          contact_name: contactName.trim() || account.primary_contact_name,
          subject: subject.trim(),
          body: body.trim(),
          template_id: selectedTemplateId || null,
          tracking_enabled: trackingEnabled,
          cta_url: ctaUrl.trim(),
          cta_label: ctaLabel.trim(),
          save_as_template: saveAsTemplate,
          new_template_name: saveAsTemplate ? newTemplateName.trim() : undefined,
          new_template_category: saveAsTemplate ? newTemplateCategory : undefined,
        }),
      });

      // Check delivery status from backend response
      const delivery = response.deliveryMode || response.delivery;
      if (delivery?.delivered) {
        toast.success(
          trackingEnabled
            ? `Tracked email sent & synced to ${account.company_name} timeline.`
            : `Email sent & synced to ${account.company_name} timeline.`
        );
      } else if (delivery?.mode === 'logged_only') {
        toast.warning(`Email logged but not sent (email provider not configured). Check Brevo settings.`);
      } else {
        toast.error(`Email failed to send: ${delivery?.error || 'Unknown error'}`);
      }
      await onSent?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to send email.');
    } finally {
      setSending(false);
    }
  };

  const quickTemplates = templates.slice(0, 4);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Compose Account Email · ${account.company_name}`}
      subtitle={`${account.customer_code} · Send templated client outreach with real-time open and click tracking`}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Top Controls: 1-Click Tracking Toggle + Preview Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTrackingEnabled((v) => !v)}
            aria-pressed={trackingEnabled}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
              trackingEnabled
                ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <ActivityIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              {trackingEnabled
                ? '1-Click Tracking: Enabled (Opens & Links)'
                : '1-Click Tracking: Off (Click to Enable)'}
            </span>
            {trackingEnabled && <Check className="h-3.5 w-3.5 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className={CRM_BTN_SECONDARY}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{previewMode ? 'Back to Editor' : 'Live Preview'}</span>
          </button>
        </div>

        {/* Stakeholder & Email Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={CRM_LABEL}>Buying Committee Contact</label>
            <select
              value={recipientEmail}
              onChange={(e) => handleSelectContact(e.target.value)}
              className={`${CRM_SELECT} w-full`}
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.email}>
                  {c.name} ({c.role})
                </option>
              ))}
              {contacts.every(
                (c) => c.email.toLowerCase() !== recipientEmail.toLowerCase()
              ) &&
                recipientEmail && (
                  <option value={recipientEmail}>{recipientEmail}</option>
                )}
            </select>
          </div>
          <div>
            <label className={CRM_LABEL}>Recipient Name</label>
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Client contact name"
              className={CRM_INPUT}
            />
          </div>
          <div>
            <label className={CRM_LABEL}>Recipient Email *</label>
            <input
              type="email"
              required
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="client@company.com"
              className={CRM_INPUT}
            />
          </div>
        </div>

        {/* Template Picker + Quick-Apply Row */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className={CRM_LABEL}>Email Template</label>
            {loadingTemplates && (
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading templates
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              aria-label="Select email template"
              value={selectedTemplateId}
              onChange={(e) => handleApplyTemplate(e.target.value)}
              className={`${CRM_SELECT} w-full`}
            >
              <option value="">Blank message (compose from scratch)</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  [{tpl.category}] {tpl.name}
                </option>
              ))}
            </select>
          </div>
          {quickTemplates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Quick apply:
              </span>
              {quickTemplates.map((tpl) => {
                const active = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      active
                        ? 'border-[#635BDB] bg-[#635BDB]/10 text-[#635BDB] dark:text-[#A5B4FC]'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:border-[#635BDB]'
                    }`}
                  >
                    {tpl.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {previewMode ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3 space-y-1 text-xs">
              <p className="text-slate-500 dark:text-slate-400">
                To:{' '}
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {contactName || account.primary_contact_name} &lt;
                  {recipientEmail || account.primary_email}&gt;
                </span>
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Subject:{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {previewSubject || '(No subject)'}
                </span>
              </p>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {trackingEnabled
                  ? 'Tracking armed · 1x1 open pixel + tracked click redirects active'
                  : 'Tracking disabled · Plain outbound delivery'}
              </p>
            </div>
            <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed min-h-[140px]">
              {previewBody || '(Empty message body)'}
            </div>
            {ctaUrl.trim() && (
              <div className="pt-2">
                <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#635BDB] text-white text-xs font-semibold">
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{ctaLabel.trim() || 'Open Shared Link'}</span>
                </span>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Merge Variable Chips */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Insert account merge field (auto-resolved on send):</span>
                <span className="font-mono">Cursor target: {activeField}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {ACCOUNT_MERGE_VARIABLES.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => handleInsertVariable(v.token)}
                    className="px-2 py-1 text-[11px] font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-[#635BDB] hover:text-[#635BDB] dark:hover:text-[#A5B4FC] transition-colors"
                  >
                    {v.token}
                  </button>
                ))}
              </div>
            </div>

            {/* Subject */}
            <div>
              <label className={CRM_LABEL}>Subject *</label>
              <input
                ref={subjectInputRef}
                required
                value={subject}
                onFocus={() => setActiveField('subject')}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={`Follow-up for {{company_name}} — {{account_tier}} review`}
                className={CRM_INPUT}
              />
            </div>

            {/* Body */}
            <div>
              <label className={CRM_LABEL}>Message Body *</label>
              <textarea
                ref={bodyTextareaRef}
                required
                rows={6}
                value={body}
                onFocus={() => setActiveField('body')}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Hi {{first_name}},\n\nSharing the updated commercial schedule for {{company_name}}. Let me know if Thursday works for a quick review.\n\nBest,\n{{sender_name}}`}
                className={CRM_TEXTAREA}
              />
            </div>

            {/* Optional 1-Click Tracked Call-to-Action Link */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className={CRM_LABEL}>
                  Tracked Resource URL (Optional)
                </label>
                <input
                  type="url"
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  placeholder="https://docs.company.com/proposal"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Tracked Button Label</label>
                <input
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Review Commercial Proposal"
                  className={CRM_INPUT}
                />
              </div>
            </div>
          </>
        )}

        {/* Save Draft as Team Template */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={saveAsTemplate}
              onChange={(e) => setSaveAsTemplate(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-[#635BDB]"
            />
            <span>Save this message as a shared team template</span>
          </label>
          {saveAsTemplate && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newTemplateName}
                onChange={(e) => setNewTemplateName(e.target.value)}
                placeholder="Template name (e.g. Executive QBR Check-in)"
                className={CRM_INPUT}
              />
              <select
                value={newTemplateCategory}
                onChange={(e) =>
                  setNewTemplateCategory(e.target.value as EmailTemplateCategory)
                }
                className={`${CRM_SELECT} w-full`}
              >
                {EMAIL_TEMPLATE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {trackingEnabled
              ? 'Open & link-click events sync automatically to this account timeline.'
              : 'Email will be sent and logged directly to this account timeline.'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className={CRM_BTN_PRIMARY}
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>
                {sending
                  ? 'Sending...'
                  : trackingEnabled
                    ? 'Send Tracked Email'
                    : 'Send Email'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
