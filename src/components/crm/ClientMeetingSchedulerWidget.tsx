import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MailCheck,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadProtectedFile } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { subscribeCrmSocketEvents } from '../../services/socketClient';
import type {
  ClientMeeting,
  MeetingAvailabilityResponse,
  MeetingMode,
  MeetingType,
  SchedulerOptionsPayload,
} from '../../types/crm';
import {
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  CRM_TEXTAREA,
} from '../ui/CrmDesignSystem';
import { Modal, SkeletonRows, StatusLabel } from '../ui/Primitives';

export interface MeetingSchedulerPresetContext {
  customer_id?: string | null;
  deal_id?: string | null;
  lead_id?: string | null;
  company_name?: string;
  attendee_name?: string;
  attendee_email?: string;
  title?: string;
}

const MEETING_TYPES: MeetingType[] = [
  'Discovery Call',
  'Product Demo',
  'Proposal Review',
  'Executive Check-in',
  'Onboarding',
];

const MEETING_MODES: MeetingMode[] = ['Video Call', 'Phone Call', 'In-Person'];
const DURATIONS = [15, 30, 45, 60];
const REMINDER_OPTIONS = [
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
  { value: 60, label: '1 hour before' },
  { value: 1440, label: '24 hours before' },
  { value: 0, label: 'No auto-reminder' },
];

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'UTC',
];

function detectLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function toLocalYyyyMmDd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDefaultBookingDate(): string {
  const now = new Date();
  if (now.getHours() >= 17) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return toLocalYyyyMmDd(tomorrow);
  }
  return toLocalYyyyMmDd(now);
}

function buildDayStrip(anchorDateStr: string): Array<{ date: string; dayShort: string; dayNum: string }> {
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr)
    ? new Date(`${anchorDateStr}T12:00:00`)
    : new Date();
  const today = new Date();
  const start = anchor < today ? today : new Date();
  const days: Array<{ date: string; dayShort: string; dayNum: string }> = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push({
      date: toLocalYyyyMmDd(d),
      dayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNum: String(d.getDate()),
    });
  }
  return days;
}

function formatMeetingWindow(startIso: string, durationMins: number, tz: string): string {
  try {
    const d = new Date(startIso);
    const datePart = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(d);
    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'UTC',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
    return `${datePart} · ${timePart} (${durationMins}m)`;
  } catch {
    return `${startIso.slice(0, 16)} (${durationMins}m)`;
  }
}

export function ClientMeetingSchedulerWidget({
  presetContext,
  compact = false,
  onMeetingChanged,
}: {
  presetContext?: MeetingSchedulerPresetContext | null;
  compact?: boolean;
  onMeetingChanged?: () => void;
}) {
  const { user, assignableUsers, hasPermission } = useAuth();
  const canCreate = hasPermission('activities:create');
  const canUpdate = hasPermission('activities:update');

  const detectedTz = useMemo(() => detectLocalTimeZone(), []);
  const timezoneChoices = useMemo(
    () => Array.from(new Set([detectedTz, ...COMMON_TIMEZONES])),
    [detectedTz]
  );

  const [selectedDate, setSelectedDate] = useState<string>(() => getDefaultBookingDate());
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [timezone, setTimezone] = useState<string>(detectedTz);
  const [hostUserId, setHostUserId] = useState<string>(() => user?.id || '');
  const [selectedStartAt, setSelectedStartAt] = useState<string>('');

  const [availability, setAvailability] = useState<MeetingAvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);

  const [meetings, setMeetings] = useState<ClientMeeting[]>([]);
  const [meetingSummary, setMeetingSummary] = useState({
    total: 0,
    confirmedUpcoming: 0,
    remindersPending: 0,
    remindersSent: 0,
    completed: 0,
  });
  const [loadingMeetings, setLoadingMeetings] = useState<boolean>(true);
  const [listFilter, setListFilter] = useState<'upcoming' | 'all' | 'past'>('upcoming');
  const [options, setOptions] = useState<SchedulerOptionsPayload>({
    accounts: [],
    deals: [],
    leads: [],
  });

  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [form, setForm] = useState({
    title: presetContext?.title || '',
    meeting_type: 'Discovery Call' as MeetingType,
    meeting_mode: 'Video Call' as MeetingMode,
    meeting_url: '',
    location: '',
    agenda: '',
    customer_id: presetContext?.customer_id || '',
    deal_id: presetContext?.deal_id || '',
    lead_id: presetContext?.lead_id || '',
    company_name: presetContext?.company_name || '',
    attendee_name: presetContext?.attendee_name || '',
    attendee_email: presetContext?.attendee_email || '',
    reminder_minutes_before: 60,
    send_confirmation: true,
  });

  useEffect(() => {
    if (!presetContext) return;
    setForm((prev) => ({
      ...prev,
      customer_id: presetContext.customer_id ?? prev.customer_id,
      deal_id: presetContext.deal_id ?? prev.deal_id,
      lead_id: presetContext.lead_id ?? prev.lead_id,
      company_name: presetContext.company_name ?? prev.company_name,
      attendee_name: presetContext.attendee_name ?? prev.attendee_name,
      attendee_email: presetContext.attendee_email ?? prev.attendee_email,
      title: presetContext.title ?? prev.title,
    }));
  }, [
    presetContext?.customer_id,
    presetContext?.deal_id,
    presetContext?.lead_id,
    presetContext?.company_name,
    presetContext?.attendee_name,
    presetContext?.attendee_email,
    presetContext?.title,
  ]);

  const loadMeetings = async (silent = false) => {
    if (!silent) setLoadingMeetings(true);
    try {
      const qs = new URLSearchParams();
      if (presetContext?.customer_id) qs.set('customer_id', presetContext.customer_id);
      else if (presetContext?.deal_id) qs.set('deal_id', presetContext.deal_id);
      else if (presetContext?.lead_id) qs.set('lead_id', presetContext.lead_id);
      const res = await apiFetch<{
        items: ClientMeeting[];
        summary: typeof meetingSummary;
      }>(`/meetings?${qs.toString()}`);
      setMeetings(res.items || []);
      if (res.summary) setMeetingSummary(res.summary);
    } catch (err: any) {
      if (!silent) toast.error(err?.message || 'Unable to load scheduled meetings.');
    } finally {
      if (!silent) setLoadingMeetings(false);
    }
  };

  const loadAvailability = async () => {
    if (!selectedDate) return;
    setLoadingSlots(true);
    try {
      const qs = new URLSearchParams({
        date: selectedDate,
        duration_minutes: String(durationMinutes),
        timezone,
      });
      if (hostUserId) qs.set('host_user_id', hostUserId);
      if (editingMeetingId) qs.set('exclude_meeting_id', editingMeetingId);
      const res = await apiFetch<MeetingAvailabilityResponse>(
        `/meetings/availability?${qs.toString()}`
      );
      setAvailability(res);
      setSelectedStartAt((prev) => {
        if (prev && res.slots.some((s) => s.startAt === prev && s.available)) {
          return prev;
        }
        const firstOpen = res.slots.find((s) => s.available);
        return firstOpen ? firstOpen.startAt : '';
      });
    } catch {
      setAvailability(null);
    } finally {
      setLoadingSlots(false);
    }
  };

  const loadOptions = async () => {
    try {
      const res = await apiFetch<SchedulerOptionsPayload>('/meetings/scheduler-options');
      setOptions(res);
    } catch {
      // ignore optional entity picker error
    }
  };

  useEffect(() => {
    void loadMeetings();
    void loadOptions();
  }, [presetContext?.customer_id, presetContext?.deal_id, presetContext?.lead_id]);

  useEffect(() => {
    void loadAvailability();
  }, [selectedDate, durationMinutes, timezone, hostUserId, editingMeetingId]);

  useEffect(() => {
    const unsubscribe = subscribeCrmSocketEvents({
      onMeetingSync: () => {
        void loadMeetings(true);
        void loadAvailability();
      },
    });
    return unsubscribe;
  }, [selectedDate, durationMinutes, timezone, hostUserId]);

  const dayStrip = useMemo(() => buildDayStrip(selectedDate), [selectedDate]);

  const filteredMeetings = useMemo(() => {
    const nowMs = Date.now();
    return meetings.filter((m) => {
      if (listFilter === 'upcoming') {
        return m.status === 'Confirmed' && new Date(m.end_at).getTime() >= nowMs - 1800000;
      }
      if (listFilter === 'past') {
        return m.status !== 'Confirmed' || new Date(m.end_at).getTime() < nowMs - 1800000;
      }
      return true;
    });
  }, [meetings, listFilter]);

  const handleSelectAccount = (customerId: string) => {
    const acc = options.accounts.find((a) => a.id === customerId);
    if (!acc) {
      setForm((prev) => ({ ...prev, customer_id: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      customer_id: acc.id,
      company_name: acc.company_name,
      attendee_name: acc.primary_contact_name || prev.attendee_name,
      attendee_email: acc.primary_email || prev.attendee_email,
      title: prev.title || `${acc.company_name} — ${prev.meeting_type}`,
    }));
  };

  const handleSelectDeal = (dealId: string) => {
    const deal = options.deals.find((d) => d.id === dealId);
    if (!deal) {
      setForm((prev) => ({ ...prev, deal_id: '' }));
      return;
    }
    const linkedAcc = deal.customer_id
      ? options.accounts.find((a) => a.id === deal.customer_id)
      : null;
    setForm((prev) => ({
      ...prev,
      deal_id: deal.id,
      customer_id: deal.customer_id || prev.customer_id,
      lead_id: deal.lead_id || prev.lead_id,
      company_name: deal.company_name || linkedAcc?.company_name || prev.company_name,
      attendee_name: deal.contact_person || linkedAcc?.primary_contact_name || prev.attendee_name,
      attendee_email: linkedAcc?.primary_email || prev.attendee_email,
      title: prev.title || `${deal.company_name || deal.deal_title} — ${prev.meeting_type}`,
    }));
  };

  const resetComposer = () => {
    setEditingMeetingId(null);
    setForm({
      title: presetContext?.title || '',
      meeting_type: 'Discovery Call',
      meeting_mode: 'Video Call',
      meeting_url: '',
      location: '',
      agenda: '',
      customer_id: presetContext?.customer_id || '',
      deal_id: presetContext?.deal_id || '',
      lead_id: presetContext?.lead_id || '',
      company_name: presetContext?.company_name || '',
      attendee_name: presetContext?.attendee_name || '',
      attendee_email: presetContext?.attendee_email || '',
      reminder_minutes_before: 60,
      send_confirmation: true,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStartAt) {
      toast.error('Please select an available time slot first.');
      return;
    }
    if (!form.title.trim() || !form.attendee_name.trim() || !form.attendee_email.trim()) {
      toast.error('Meeting title, client name, and client email are required.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingMeetingId) {
        const res = await apiFetch<{ meeting: ClientMeeting; emailDelivery?: { delivered: boolean } }>(
          `/meetings/${editingMeetingId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              title: form.title.trim(),
              meeting_type: form.meeting_type,
              meeting_mode: form.meeting_mode,
              meeting_url: form.meeting_url.trim(),
              location: form.location.trim(),
              agenda: form.agenda.trim(),
              start_at: selectedStartAt,
              duration_minutes: durationMinutes,
              timezone,
              attendee_name: form.attendee_name.trim(),
              attendee_email: form.attendee_email.trim(),
              reminder_minutes_before: form.reminder_minutes_before,
              send_update_email: form.send_confirmation,
            }),
          }
        );
        toast.success(
          res.emailDelivery?.delivered
            ? 'Meeting rescheduled and updated calendar invite emailed.'
            : 'Meeting rescheduled & synced to CRM calendar.'
        );
      } else {
        const res = await apiFetch<{ meeting: ClientMeeting; emailDelivery?: { delivered: boolean; mode: string } }>(
          '/meetings',
          {
            method: 'POST',
            body: JSON.stringify({
              title: form.title.trim(),
              meeting_type: form.meeting_type,
              meeting_mode: form.meeting_mode,
              meeting_url: form.meeting_url.trim(),
              location: form.location.trim(),
              agenda: form.agenda.trim(),
              start_at: selectedStartAt,
              duration_minutes: durationMinutes,
              timezone,
              host_user_id: hostUserId || null,
              customer_id: form.customer_id || null,
              deal_id: form.deal_id || null,
              lead_id: form.lead_id || null,
              company_name: form.company_name.trim(),
              attendee_name: form.attendee_name.trim(),
              attendee_email: form.attendee_email.trim(),
              reminder_minutes_before: form.reminder_minutes_before,
              send_confirmation: form.send_confirmation,
            }),
          }
        );
        toast.success(
          res.emailDelivery?.delivered
            ? 'Meeting confirmed & .ics calendar invite emailed to client.'
            : 'Meeting booked, synced to CRM Timeline & .ics invite ready.'
        );
      }
      resetComposer();
      await Promise.all([loadMeetings(true), loadAvailability()]);
      onMeetingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to schedule client meeting.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartReschedule = (m: ClientMeeting) => {
    setEditingMeetingId(m.id);
    setDurationMinutes(m.duration_minutes);
    setTimezone(m.timezone || detectedTz);
    const localDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: m.timezone || detectedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(m.start_at));
    setSelectedDate(localDate);
    setSelectedStartAt(m.start_at);
    setForm({
      title: m.title,
      meeting_type: m.meeting_type,
      meeting_mode: m.meeting_mode,
      meeting_url: m.meeting_url || '',
      location: m.location || '',
      agenda: m.agenda || '',
      customer_id: m.customer_id || '',
      deal_id: m.deal_id || '',
      lead_id: m.lead_id || '',
      company_name: m.company_name || '',
      attendee_name: m.attendee_name,
      attendee_email: m.attendee_email,
      reminder_minutes_before: m.reminder_minutes_before,
      send_confirmation: true,
    });
  };

  const handleSendReminderNow = async (m: ClientMeeting) => {
    setBusyActionId(m.id);
    try {
      const res = await apiFetch<{ emailDelivery?: { delivered: boolean } }>(
        `/meetings/${m.id}/remind`,
        { method: 'POST' }
      );
      toast.success(
        res.emailDelivery?.delivered
          ? `Confirmation reminder emailed to ${m.attendee_email}.`
          : `Reminder logged & synced for ${m.attendee_name}.`
      );
      await loadMeetings(true);
      onMeetingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to send meeting reminder.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleUpdateStatus = async (m: ClientMeeting, status: 'Completed' | 'Cancelled') => {
    setBusyActionId(m.id);
    try {
      await apiFetch(`/meetings/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, send_update_email: status === 'Cancelled' }),
      });
      setConfirmCancelId(null);
      toast.success(
        status === 'Cancelled'
          ? 'Meeting cancelled & calendar cancellation synced.'
          : 'Meeting marked completed.'
      );
      await Promise.all([loadMeetings(true), loadAvailability()]);
      onMeetingChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update meeting status.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDownloadIcs = async (m: ClientMeeting) => {
    try {
      const slug = m.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 42);
      await downloadProtectedFile(`/meetings/${m.id}/ics`, `${slug || 'meeting'}-invite.ics`);
      toast.success('Downloaded .ics calendar invite.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download .ics invite.');
    }
  };

  const showHostSelector =
    assignableUsers.length > 1 && (user?.role === 'Admin' || user?.role === 'Manager');

  return (
    <div className="space-y-4">
      {/* Compact live metrics strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span>
            Upcoming Confirmed:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {meetingSummary.confirmedUpcoming}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            Reminders Queued:{' '}
            <strong className="font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC]">
              {meetingSummary.remindersPending}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span>
            Reminders Sent:{' '}
            <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {meetingSummary.remindersSent}
            </strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadMeetings();
            void loadAvailability();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#635BDB] dark:hover:text-[#A5B4FC] whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingMeetings ? 'animate-spin' : ''}`} />
          <span>Sync Calendar</span>
        </button>
      </div>

      <div className={`grid grid-cols-1 ${compact ? 'gap-4' : 'xl:grid-cols-12 gap-5'}`}>
        {/* Left: Interactive Date, Slot & Invite Builder */}
        {canCreate && (
          <form
            onSubmit={handleSubmit}
            className={`${compact ? '' : 'xl:col-span-7'} space-y-4`}
          >
            {editingMeetingId && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
                <span>Rescheduling meeting — pick a new open slot and save to email an updated invite.</span>
                <button
                  type="button"
                  onClick={resetComposer}
                  className="inline-flex items-center gap-1 font-medium hover:underline whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Exit</span>
                </button>
              </div>
            )}

            {/* Day picker & duration/timezone controls */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#635BDB]" />
                  <span>1. Choose Date &amp; Time Slot</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    aria-label="Meeting date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="h-8 px-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  />
                  <select
                    aria-label="Meeting duration"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className={`${CRM_SELECT} h-8 text-xs`}
                  >
                    {DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {d} min
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Meeting timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className={`${CRM_SELECT} h-8 text-xs max-w-[165px]`}
                  >
                    {timezoneChoices.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 7-Day Interactive Strip */}
              <div className="grid grid-cols-7 gap-1.5">
                {dayStrip.map((day) => {
                  const active = day.date === selectedDate;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={`py-2 px-1 rounded-lg border text-center transition-colors ${
                        active
                          ? 'bg-[#635BDB] border-[#635BDB] text-white'
                          : 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#635BDB]/50'
                      }`}
                    >
                      <p className={`text-[10px] uppercase ${active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                        {day.dayShort}
                      </p>
                      <p className="text-sm font-mono font-bold tabular-nums mt-0.5">{day.dayNum}</p>
                    </button>
                  );
                })}
              </div>

              {/* Available Time Slots Grid */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/35 p-3">
                <div className="flex items-center justify-between gap-2 mb-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Host Availability ({timezone})
                    {availability?.bookedMeetings?.length
                      ? ` · ${availability.bookedMeetings.length} booked conflict(s)`
                      : ' · Clear schedule'}
                  </span>
                  {showHostSelector && (
                    <select
                      aria-label="Meeting host"
                      value={hostUserId}
                      onChange={(e) => setHostUserId(e.target.value)}
                      className="h-7 px-2 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                    >
                      {assignableUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          Host: {u.first_name} {u.last_name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {loadingSlots ? (
                  <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin text-[#635BDB]" />
                    <span>Checking host calendar availability...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {(availability?.slots || []).map((slot) => {
                      const isSelected = selectedStartAt === slot.startAt;
                      return (
                        <button
                          key={slot.label}
                          type="button"
                          disabled={!slot.available}
                          title={
                            slot.conflictTitle
                              ? `Conflict: ${slot.conflictTitle}`
                              : slot.isPast
                                ? 'Time slot has already passed'
                                : `Book ${slot.displayTime}`
                          }
                          onClick={() => setSelectedStartAt(slot.startAt)}
                          className={`h-8 px-1.5 rounded-md text-[11px] font-mono tabular-nums transition-colors border whitespace-nowrap ${
                            isSelected
                              ? 'bg-[#635BDB] border-[#635BDB] text-white font-semibold'
                              : slot.available
                                ? 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#635BDB] hover:text-[#635BDB] dark:hover:text-[#A5B4FC]'
                                : 'bg-slate-100/70 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-800 text-slate-400 dark:text-slate-600 line-through cursor-not-allowed'
                          }`}
                        >
                          {slot.displayTime}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Client & Meeting Details */}
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <CalendarCheck2 className="h-3.5 w-3.5 text-[#635BDB]" />
                <span>2. Client Attendee, Sync &amp; Reminder Preferences</span>
              </span>

              {!presetContext?.customer_id && !presetContext?.deal_id && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={CRM_LABEL}>Link Account (Optional)</label>
                    <select
                      value={form.customer_id}
                      onChange={(e) => handleSelectAccount(e.target.value)}
                      className={`${CRM_SELECT} w-full`}
                    >
                      <option value="">Select customer account...</option>
                      {options.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.company_name} ({a.primary_contact_name})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={CRM_LABEL}>Link Open Deal (Optional)</label>
                    <select
                      value={form.deal_id}
                      onChange={(e) => handleSelectDeal(e.target.value)}
                      className={`${CRM_SELECT} w-full`}
                    >
                      <option value="">Select deal...</option>
                      {options.deals.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.deal_title} · {d.company_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={CRM_LABEL}>Meeting Title *</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Q4 Enterprise Platform Walkthrough"
                    className={CRM_INPUT}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Client Name *</label>
                  <input
                    required
                    value={form.attendee_name}
                    onChange={(e) => setForm({ ...form, attendee_name: e.target.value })}
                    placeholder="Client contact name"
                    className={CRM_INPUT}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Client Email *</label>
                  <input
                    required
                    type="email"
                    value={form.attendee_email}
                    onChange={(e) => setForm({ ...form, attendee_email: e.target.value })}
                    placeholder="client@company.com"
                    className={CRM_INPUT}
                  />
                </div>
                <div>
                  <label className={CRM_LABEL}>Meeting Type</label>
                  <select
                    value={form.meeting_type}
                    onChange={(e) =>
                      setForm({ ...form, meeting_type: e.target.value as MeetingType })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    {MEETING_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={CRM_LABEL}>Format</label>
                  <select
                    value={form.meeting_mode}
                    onChange={(e) =>
                      setForm({ ...form, meeting_mode: e.target.value as MeetingMode })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    {MEETING_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {form.meeting_mode === 'Video Call' ? (
                  <div>
                    <label className={CRM_LABEL}>Video Meeting URL (Optional)</label>
                    <input
                      type="url"
                      value={form.meeting_url}
                      onChange={(e) => setForm({ ...form, meeting_url: e.target.value })}
                      placeholder="https://meet.google.com/..."
                      className={CRM_INPUT}
                    />
                  </div>
                ) : (
                  <div>
                    <label className={CRM_LABEL}>
                      {form.meeting_mode === 'Phone Call' ? 'Dial-in / Phone Number' : 'Meeting Location'}
                    </label>
                    <input
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                      placeholder={
                        form.meeting_mode === 'Phone Call'
                          ? '+1 (555) 010-2000'
                          : 'Client HQ · Conference Room B'
                      }
                      className={CRM_INPUT}
                    />
                  </div>
                )}

                <div>
                  <label className={CRM_LABEL}>Automated Email Reminder</label>
                  <select
                    value={form.reminder_minutes_before}
                    onChange={(e) =>
                      setForm({ ...form, reminder_minutes_before: Number(e.target.value) })
                    }
                    className={`${CRM_SELECT} w-full`}
                  >
                    {REMINDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className={CRM_LABEL}>Agenda &amp; Prep Notes</label>
                  <textarea
                    rows={2}
                    value={form.agenda}
                    onChange={(e) => setForm({ ...form, agenda: e.target.value })}
                    placeholder="Key talking points synced to the calendar invite and Account timeline..."
                    className={CRM_TEXTAREA}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.send_confirmation}
                    onChange={(e) => setForm({ ...form, send_confirmation: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                  />
                  <span>
                    Email confirmation with <span className="font-mono">.ics</span> calendar sync invite
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting || !selectedStartAt}
                  className={CRM_BTN_PRIMARY}
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {editingMeetingId ? 'Save & Sync Update' : 'Confirm & Sync Meeting'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Right: Live Synced Meetings & Reminder Queue */}
        <div
          className={`${canCreate && !compact ? 'xl:col-span-5' : 'col-span-full'} flex flex-col border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/40 dark:bg-slate-900/30`}
        >
          <div className="px-4 py-3 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-display font-semibold text-slate-900 dark:text-slate-100">
              Synced Client Calendar
            </h3>
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px]">
              {(['upcoming', 'all', 'past'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setListFilter(tab)}
                  className={`px-2 py-1 rounded-md font-medium capitalize transition-colors ${
                    listFilter === tab
                      ? 'bg-white dark:bg-[#111827] text-[#635BDB] dark:text-[#A5B4FC] font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {loadingMeetings ? (
              <div className="p-4">
                <SkeletonRows rows={4} />
              </div>
            ) : filteredMeetings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No {listFilter === 'upcoming' ? 'upcoming' : ''} client meetings scheduled yet. Pick a date and time slot to book and sync an invite.
              </div>
            ) : (
              filteredMeetings.map((m) => {
                const isBusy = busyActionId === m.id;
                const ModeIcon =
                  m.meeting_mode === 'Video Call'
                    ? Video
                    : m.meeting_mode === 'Phone Call'
                      ? Phone
                      : MapPin;

                return (
                  <div
                    key={m.id}
                    className="p-3.5 bg-white dark:bg-[#111827] hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {m.title}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#635BDB] dark:text-[#A5B4FC] mt-0.5 flex items-center gap-1.5">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{formatMeetingWindow(m.start_at, m.duration_minutes, m.timezone)}</span>
                        </p>
                      </div>
                      <StatusLabel status={m.status} />
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                      <p className="truncate">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {m.attendee_name}
                        </span>{' '}
                        · {m.attendee_email}
                        {m.company_name ? ` · ${m.company_name}` : ''}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <ModeIcon className="h-3 w-3" />
                          {m.meeting_mode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MailCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                          {m.confirmation_sent_at ? 'Invite synced' : 'Pending invite'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Bell className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                          {m.reminder_sent_at
                            ? 'Reminder sent'
                            : m.reminder_minutes_before > 0
                              ? `Auto-remind (${m.reminder_minutes_before}m)`
                              : 'No reminder'}
                        </span>
                      </p>
                    </div>

                    {confirmCancelId === m.id ? (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-[11px]">
                        <span className="text-rose-700 dark:text-rose-300 font-medium">
                          Cancel &amp; email calendar removal notice?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUpdateStatus(m, 'Cancelled')}
                            className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium whitespace-nowrap"
                          >
                            Confirm Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 whitespace-nowrap"
                          >
                            Keep
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => void handleDownloadIcs(m)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#635BDB] hover:text-[#635BDB] whitespace-nowrap"
                        >
                          <Download className="h-3 w-3" />
                          <span>.ics</span>
                        </button>
                        <a
                          href={m.google_calendar_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#635BDB] hover:text-[#635BDB] whitespace-nowrap"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Google Cal</span>
                        </a>
                        {m.status === 'Confirmed' && canUpdate && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSendReminderNow(m)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#635BDB] hover:text-[#635BDB] whitespace-nowrap disabled:opacity-50"
                            >
                              <Send className="h-3 w-3" />
                              <span>Remind Now</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartReschedule(m)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#635BDB] hover:text-[#635BDB] whitespace-nowrap"
                            >
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdateStatus(m, 'Completed')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Done</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(m.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                            >
                              <XCircle className="h-3 w-3" />
                              <span>Cancel</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ClientMeetingSchedulerModal({
  open,
  onClose,
  presetContext,
  onMeetingChanged,
}: {
  open: boolean;
  onClose: () => void;
  presetContext?: MeetingSchedulerPresetContext | null;
  onMeetingChanged?: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule Client Meeting & Sync Calendar"
      subtitle="Pick an open host slot, sync .ics invites across calendars, and queue automated email reminders."
      maxWidth="max-w-5xl"
    >
      <ClientMeetingSchedulerWidget
        presetContext={presetContext}
        onMeetingChanged={onMeetingChanged}
      />
    </Modal>
  );
}
