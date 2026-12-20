import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  FileText,
  Loader2,
  Mail,
  MessageSquarePlus,
  Pause,
  PhoneCall,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/client';
import { subscribeCrmSocketEvents } from '../../services/socketClient';
import type { TimelineSyncCategory, TimelineSyncPayload } from '../../types/crm';
import {
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
} from '../ui/CrmDesignSystem';
import { SkeletonRows, StatusLabel, formatDateTime, formatShortDate } from '../ui/Primitives';

type TimelineFilter = 'all' | TimelineSyncCategory;

export function TimelineSyncPanel({
  title = 'Automated Timeline Sync',
  timeline,
  loading = false,
  entityType,
  entityId,
  defaultDealId,
  defaultLeadId,
  canWriteNote = false,
  canScheduleActivity = false,
  onComposeEmail,
  onScheduleMeeting,
  onSync,
}: {
  title?: string;
  timeline: TimelineSyncPayload | null | undefined;
  loading?: boolean;
  entityType: 'account' | 'deal';
  entityId: string;
  defaultDealId?: string | null;
  defaultLeadId?: string | null;
  canWriteNote?: boolean;
  canScheduleActivity?: boolean;
  onComposeEmail?: () => void;
  onScheduleMeeting?: () => void;
  onSync: (silent?: boolean) => Promise<void> | void;
}) {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [query, setQuery] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Inline composers for Meeting Notes or Scheduled Calls
  const [composerMode, setComposerMode] = useState<'none' | 'note' | 'call'>('none');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [activityForm, setActivityForm] = useState({
    activity_type: 'Phone Call' as 'Phone Call' | 'Meeting' | 'Demo' | 'Follow-up',
    title: '',
    due_date: new Date().toISOString().slice(0, 10),
    priority: 'High' as 'Low' | 'Medium' | 'High' | 'Urgent',
    description: '',
  });
  const [savingActivity, setSavingActivity] = useState(false);

  const runSync = async (silent = false) => {
    setSyncing(true);
    try {
      await onSync(silent);
    } finally {
      setSyncing(false);
    }
  };

  // Real-time WebSocket subscription for immediate timeline sync updates
  useEffect(() => {
    if (!entityId) return;
    const unsubscribe = subscribeCrmSocketEvents({
      onTimelineSync: (payload) => {
        const matchesAccount =
          entityType === 'account' &&
          (payload.customerId === entityId || payload.entityId === entityId || !payload.customerId);
        const matchesDeal =
          entityType === 'deal' &&
          (payload.dealId === entityId ||
            payload.entityId === entityId ||
            (defaultLeadId && payload.leadId === defaultLeadId) ||
            payload.entityType === 'activity' ||
            payload.entityType === 'email');
        if (matchesAccount || matchesDeal) {
          void runSync(true);
        }
      },
    });
    return unsubscribe;
  }, [entityId, entityType, defaultLeadId]);

  // Periodic background auto-sync while workspace panel is open & tab visible
  useEffect(() => {
    if (!autoSync || !entityId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSync(true);
      }
    }, 25000);
    return () => window.clearInterval(timer);
  }, [autoSync, entityId, entityType]);

  const counts = timeline?.counts || {
    total: 0,
    emails: 0,
    scheduledCalls: 0,
    upcomingCalls: 0,
    meetingNotes: 0,
  };

  const filteredItems = useMemo(() => {
    const items = timeline?.items || [];
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.actor_name.toLowerCase().includes(q) ||
        (item.contact_name || '').toLowerCase().includes(q) ||
        (item.recipient_email || '').toLowerCase().includes(q)
      );
    });
  }, [timeline?.items, filter, query]);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (noteText.trim().length < 2) return;
    setSavingNote(true);
    try {
      const endpoint =
        entityType === 'account' ? `/customers/${entityId}/notes` : `/deals/${entityId}/notes`;
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ text: noteText.trim() }),
      });
      setNoteText('');
      setComposerMode('none');
      toast.success('Meeting note synced to timeline.');
      await runSync(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save meeting note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleScheduleActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityForm.title.trim()) return;
    setSavingActivity(true);
    try {
      await apiFetch('/activities', {
        method: 'POST',
        body: JSON.stringify({
          activity_type: activityForm.activity_type,
          title: activityForm.title.trim(),
          due_date: activityForm.due_date,
          priority: activityForm.priority,
          status: 'Scheduled',
          description: activityForm.description.trim(),
          deal_id: defaultDealId || (entityType === 'deal' ? entityId : null),
          lead_id: defaultLeadId || null,
        }),
      });
      setActivityForm({
        activity_type: 'Phone Call',
        title: '',
        due_date: new Date().toISOString().slice(0, 10),
        priority: 'High',
        description: '',
      });
      setComposerMode('none');
      toast.success('Activity scheduled and synced to timeline.');
      await runSync(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to schedule call or meeting.');
    } finally {
      setSavingActivity(false);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
      {/* Header & Live Sync Controls */}
      <div className="px-4 py-3 bg-slate-50/75 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs sm:text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h4>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {autoSync ? 'Auto-sync active' : 'Auto-sync paused'}
              {timeline?.syncedAt ? ` · Last synced ${formatDateTime(timeline.syncedAt)}` : ''}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Aggregates recent emails, scheduled calls, and meeting notes in one chronological feed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`${CRM_BTN_SECONDARY} whitespace-nowrap`}
            aria-pressed={autoSync}
          >
            {autoSync ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{autoSync ? 'Pause Sync' : 'Resume Sync'}</span>
          </button>
          <button
            type="button"
            onClick={() => runSync(false)}
            disabled={syncing}
            className={`${CRM_BTN_SECONDARY} whitespace-nowrap`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync Now</span>
          </button>
        </div>
      </div>

      {/* Category Filter Bar + Inline Capture Triggers */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Filter synced timeline entries"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900"
        >
          {(
            [
              { id: 'all', label: 'All', count: counts.total },
              { id: 'email', label: 'Recent Emails', count: counts.emails },
              { id: 'call', label: 'Scheduled Calls', count: counts.scheduledCalls },
              { id: 'meeting_note', label: 'Meeting Notes', count: counts.meetingNotes },
            ] as Array<{ id: TimelineFilter; label: string; count: number }>
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-2xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:flex-initial">
            <Search
              className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter timeline..."
              aria-label="Filter synced timeline"
              className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#635BDB]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear timeline filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {onComposeEmail && (
            <button
              type="button"
              onClick={onComposeEmail}
              className={`${CRM_BTN_SECONDARY} whitespace-nowrap`}
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Compose Email</span>
            </button>
          )}
          {onScheduleMeeting && (
            <button
              type="button"
              onClick={onScheduleMeeting}
              className={`${CRM_BTN_SECONDARY} whitespace-nowrap`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Book Meeting</span>
            </button>
          )}
          {canWriteNote && (
            <button
              type="button"
              onClick={() => setComposerMode((m) => (m === 'note' ? 'none' : 'note'))}
              className={`${CRM_BTN_SECONDARY} whitespace-nowrap`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>Log Meeting Note</span>
            </button>
          )}
          {canScheduleActivity && (
            <button
              type="button"
              onClick={() => setComposerMode((m) => (m === 'call' ? 'none' : 'call'))}
              className={`${CRM_BTN_PRIMARY} whitespace-nowrap`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Schedule Call</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Meeting Note Composer */}
      {composerMode === 'note' && (
        <form
          onSubmit={handleSaveNote}
          className="p-4 bg-slate-50/60 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 space-y-2.5"
        >
          <label className={CRM_LABEL}>Meeting Note &amp; Summary *</label>
          <textarea
            rows={2}
            required
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Capture meeting attendees, decisions, pricing feedback, or next steps..."
            className={CRM_TEXTAREA}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposerMode('none')}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNote || noteText.trim().length < 2}
              className={CRM_BTN_PRIMARY}
            >
              {savingNote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Meeting Note</span>
            </button>
          </div>
        </form>
      )}

      {/* Inline Schedule Call / Meeting Composer */}
      {composerMode === 'call' && (
        <form
          onSubmit={handleScheduleActivity}
          className="p-4 bg-slate-50/60 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className={CRM_LABEL}>Type</label>
              <select
                value={activityForm.activity_type}
                onChange={(e) =>
                  setActivityForm({
                    ...activityForm,
                    activity_type: e.target.value as typeof activityForm.activity_type,
                  })
                }
                className={`${CRM_SELECT} w-full`}
              >
                <option value="Phone Call">Phone Call</option>
                <option value="Meeting">Meeting</option>
                <option value="Demo">Demo</option>
                <option value="Follow-up">Follow-up</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={CRM_LABEL}>Subject / Title *</label>
              <input
                required
                value={activityForm.title}
                onChange={(e) => setActivityForm({ ...activityForm, title: e.target.value })}
                placeholder="e.g. Executive procurement call"
                className={CRM_INPUT}
              />
            </div>
            <div>
              <label className={CRM_LABEL}>Scheduled Date *</label>
              <input
                type="date"
                required
                value={activityForm.due_date}
                onChange={(e) => setActivityForm({ ...activityForm, due_date: e.target.value })}
                className={`${CRM_INPUT} font-mono`}
              />
            </div>
          </div>
          <div>
            <label className={CRM_LABEL}>Agenda / Notes</label>
            <textarea
              rows={2}
              value={activityForm.description}
              onChange={(e) => setActivityForm({ ...activityForm, description: e.target.value })}
              placeholder="Call agenda, talking points, or participants..."
              className={CRM_TEXTAREA}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposerMode('none')}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingActivity} className={CRM_BTN_PRIMARY}>
              {savingActivity && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Schedule &amp; Sync</span>
            </button>
          </div>
        </form>
      )}

      {/* Timeline Items Feed */}
      <div className="p-4">
        {loading && !timeline ? (
          <SkeletonRows rows={4} />
        ) : filteredItems.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching timeline events synced
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recent emails, scheduled calls, and meeting notes linked to this record appear here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredItems.map((item) => {
              const isExpanded = Boolean(expandedIds[item.id]);
              const isLongBody = (item.body || '').length > 180;
              return (
                <div
                  key={item.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                      {item.category === 'email' ? (
                        <Mail className="h-3.5 w-3.5 text-[#635BDB] dark:text-[#A5B4FC]" />
                      ) : item.category === 'call' ? (
                        <PhoneCall className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        {item.status && <StatusLabel status={item.status} />}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        <span>{item.subtype}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.actor_name}</span>
                        {item.recipient_email && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{item.recipient_email}</span>
                          </>
                        )}
                        {item.category === 'email' && item.template_name && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Template: {item.template_name}</span>
                          </>
                        )}
                        {item.category === 'email' && item.tracking_enabled && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span
                              className={`font-mono tabular-nums ${
                                (item.open_count || 0) > 0 || (item.click_count || 0) > 0
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : ''
                              }`}
                            >
                              {(item.open_count || 0) > 0 || (item.click_count || 0) > 0
                                ? `Tracked: ${item.open_count || 0} open${
                                    (item.open_count || 0) === 1 ? '' : 's'
                                  } · ${item.click_count || 0} click${
                                    (item.click_count || 0) === 1 ? '' : 's'
                                  }`
                                : 'Tracking armed · 0 opens · 0 clicks'}
                            </span>
                          </>
                        )}
                        {item.category === 'call' && item.due_date && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">
                              Call date {formatShortDate(item.due_date)}
                            </span>
                          </>
                        )}
                      </p>

                      {item.body && (
                        <div className="mt-1">
                          <p
                            className={`text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed ${
                              !isExpanded && isLongBody ? 'line-clamp-2' : ''
                            }`}
                          >
                            {item.body}
                          </p>
                          {isLongBody && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(item.id)}
                              className="text-[11px] font-medium text-[#635BDB] dark:text-[#A5B4FC] hover:underline mt-0.5"
                            >
                              {isExpanded ? 'Show less' : 'Show full note'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                    {formatDateTime(item.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
