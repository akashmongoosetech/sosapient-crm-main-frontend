import React, { useEffect, useState } from 'react';
import {
  Copy,
  MailCheck,
  MailPlus,
  Plus,
  RefreshCw,
  Save,
  Building2,
  Globe,
  Users,
  Mail,
  Shield,
  Bell,
  Monitor,
  Cpu,
  Database,
  Archive,
  Search,
  Download,
  Upload,
  RotateCcw,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../api/client';
import { LeadScoringSettings } from '../components/admin/LeadScoringSettings';
import { AiAdminSettings } from '../components/ai-assistant/AiAdminSettings';
import {
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
  CRM_SELECT,
  DataTableShell,
  FilterToolbar,
  FormSection,
  ModuleHeader,
  ViewTabsBar,
} from '../components/ui/CrmDesignSystem';
import {
  Avatar,
  formatDateTime,
  Modal,
  SkeletonRows,
  StatusLabel,
} from '../components/ui/Primitives';
import type { AuditLogItem, UserRole } from '../types/crm';

// ======================== USER MANAGEMENT ========================

export function UsersAdminPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'users' | 'invites' | 'logins'>('users');

  const [createOpen, setCreateOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
    first_name: '',
    last_name: '',
    username: '',
    email: '',
    mobile: '',
    password: '',
    role: 'Sales Executive' as UserRole,
    department: 'Enterprise Sales',
    designation: 'Sales Executive',
    manager_id: '',
    send_welcome_email: true,
  });

  const [inviteForm, setInviteForm] = useState({
    email: '',
    role: 'Sales Executive' as UserRole,
    department: 'Enterprise Sales',
    designation: 'Account Executive',
    manager_id: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/admin/users');
      setUsers(res.users || []);
      setInvitations(res.invitations || []);
      setLoginHistory(res.loginHistory || []);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const managers = users.filter((u) => u.role === 'Manager' || u.role === 'Admin');

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingUser) return;
    setCreatingUser(true);
    try {
      const payload: Record<string, any> = {
        first_name: newUser.first_name.trim(),
        last_name: newUser.last_name.trim(),
        email: newUser.email.trim(),
        mobile: newUser.mobile.trim(),
        role: newUser.role,
        department: newUser.department.trim() || 'Sales',
        designation: newUser.designation.trim() || newUser.role,
        manager_id: newUser.manager_id || '',
        send_welcome_email: newUser.send_welcome_email,
      };
      if (newUser.username.trim()) {
        payload.username = newUser.username.trim();
      }
      if (newUser.password.trim()) {
        payload.password = newUser.password;
      }

      const created = await apiFetch<any>('/admin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const welcome = created?.welcomeEmail;
      if (!newUser.send_welcome_email) {
        toast.success('Internal CRM account created (welcome email skipped).');
      } else if (welcome?.status === 'sent') {
        toast.success(`Account created and welcome email sent to ${created.email}.`);
      } else if (welcome?.status === 'pending_smtp') {
        toast.warning(
          `Account created. Welcome email logged in CRM (SMTP not configured on server).`
        );
      } else if (welcome?.status === 'failed') {
        toast.warning(
          `Account created, but welcome email delivery failed (${welcome.error || 'SMTP error'}). Use "Resend Welcome" once SMTP is ready.`
        );
      } else {
        toast.success('Internal CRM account created.');
      }

      setCreateOpen(false);
      setNewUser({
        ...newUser,
        first_name: '',
        last_name: '',
        username: '',
        email: '',
        mobile: '',
        password: '',
        send_welcome_email: true,
      });
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create user.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleResendWelcomeEmail = async (userRecord: any) => {
    if (resendingUserId) return;
    setResendingUserId(userRecord.id);
    try {
      const res = await apiFetch<any>(`/admin/users/${userRecord.id}/resend-welcome`, {
        method: 'POST',
      });
      if (res?.welcomeEmail?.status === 'sent') {
        toast.success(`Fresh temporary password & welcome email sent to ${userRecord.email}.`);
      } else if (res?.welcomeEmail?.status === 'pending_smtp') {
        toast.warning(
          'Email service is not configured, so nothing was sent. The existing password was NOT changed.'
        );
      } else {
        toast.warning(
          `Email failed (${res?.welcomeEmail?.error || 'SMTP error'}). The existing password was NOT changed.`
        );
      }
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to resend welcome email.');
    } finally {
      setResendingUserId(null);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const inv = await apiFetch<any>('/admin/invitations', {
        method: 'POST',
        body: JSON.stringify(inviteForm),
      });
      toast.success(`Invite code created: ${inv.token}`);
      setInviteOpen(false);
      setInviteForm({ ...inviteForm, email: '' });
      setTab('invites');
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to generate invitation.');
    }
  };

  const updateUser = async (id: string, patch: Record<string, any>) => {
    try {
      await apiFetch(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      toast.success('Account updated.');
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Update failed.');
    }
  };

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="User Management"
        count={users.length}
        countLabel={users.length === 1 ? 'account' : 'accounts'}
        subtitle="Admin-controlled account provisioning, invite codes, pending approvals, and session audits."
        actions={
          <>
            <button type="button" onClick={() => setInviteOpen(true)} className={CRM_BTN_SECONDARY}>
              <MailPlus className="h-3.5 w-3.5 text-[#635BDB]" />
              <span>Generate Invite Code</span>
            </button>
            <button type="button" onClick={() => setCreateOpen(true)} className={CRM_BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" />
              <span>Create User</span>
            </button>
          </>
        }
      />

      <ViewTabsBar
        activeId={tab}
        onChange={(id) => setTab(id as 'users' | 'invites' | 'logins')}
        tabs={[
          { id: 'users', label: 'CRM Accounts', count: users.length },
          { id: 'invites', label: 'Invitations', count: invitations.length },
          { id: 'logins', label: 'Login History', count: loginHistory.length },
        ]}
      />

      {loading ? (
        <DataTableShell>
          <SkeletonRows rows={6} />
        </DataTableShell>
      ) : tab === 'users' ? (
        <DataTableShell>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Welcome Email</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-5 text-right">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={`${u.first_name} ${u.last_name}`} color={u.avatar_color} size="sm" />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.first_name} {u.last_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {u.email}
                          {u.username ? ` · @${u.username}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={u.role}
                      onChange={(e) => updateUser(u.id, { role: e.target.value })}
                      className="h-8 px-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {(['Admin', 'Manager', 'Sales Executive', 'HR'] as UserRole[]).map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <div className="space-y-0.5">
                      <StatusLabel status={u.status} />
                      {u.must_change_password && (
                        <p className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                          1st login password change pending
                        </p>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="space-y-0.5">
                      <span
                        className={`text-xs font-medium ${
                          u.welcome_email_status === 'sent'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : u.welcome_email_status === 'failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : u.welcome_email_status === 'pending_smtp' || u.welcome_email_status === 'skipped'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {u.welcome_email_status === 'sent'
                          ? 'Sent'
                          : u.welcome_email_status === 'failed'
                            ? 'Delivery Failed'
                            : u.welcome_email_status === 'pending_smtp'
                              ? 'Logged (No SMTP)'
                              : u.welcome_email_status === 'skipped'
                                ? 'Skipped'
                                : 'Not Sent'}
                      </span>
                      {u.welcome_email_sent_at && (
                        <p className="text-[10px] font-mono tabular-nums text-slate-400">
                          {formatDateTime(u.welcome_email_sent_at)}
                        </p>
                      )}
                      {u.welcome_email_status === 'failed' && u.welcome_email_error && (
                        <p className="text-[10px] text-rose-500 max-w-[180px] truncate" title={u.welcome_email_error}>
                          {u.welcome_email_error}
                        </p>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{u.department}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                    {formatDateTime(u.last_login_at)}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        disabled={resendingUserId === u.id}
                        onClick={() => handleResendWelcomeEmail(u)}
                        className="inline-flex items-center gap-1 text-[#635BDB] dark:text-[#A5B4FC] font-medium hover:underline disabled:opacity-50"
                        title="Generate a new temporary password and send a welcome email"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${resendingUserId === u.id ? 'animate-spin' : ''}`}
                        />
                        <span>{resendingUserId === u.id ? 'Sending...' : 'Resend Welcome'}</span>
                      </button>
                      {u.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { status: 'active' })}
                          className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                        >
                          Approve &amp; Activate
                        </button>
                      ) : u.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { status: 'inactive' })}
                          className="text-rose-600 dark:text-rose-400 font-medium hover:underline"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { status: 'active' })}
                          className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                        >
                          Reactivate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      ) : tab === 'invites' ? (
        <DataTableShell>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Invite Code</th>
                <th className="py-3 px-4">Invited Email</th>
                <th className="py-3 px-4">Assigned Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {invitations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No invitation codes generated yet.
                  </td>
                </tr>
              ) : (
                invitations.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-5">
                      <div className="inline-flex items-center gap-2 font-mono font-semibold text-[#635BDB] dark:text-[#A5B4FC]">
                        <span>{inv.token}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(inv.token);
                            toast.success('Invite code copied.');
                          }}
                          aria-label="Copy invite code"
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4">{inv.email}</td>
                    <td className="py-3 px-4 font-medium">{inv.role}</td>
                    <td className="py-3 px-4">
                      <StatusLabel status={inv.used_at ? 'Completed' : 'Active'} />
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTime(inv.expires_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </DataTableShell>
      ) : (
        <DataTableShell>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Email</th>
                <th className="py-3 px-4">Result</th>
                <th className="py-3 px-4">IP Address</th>
                <th className="py-3 px-5 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loginHistory.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-5 font-medium">{h.email}</td>
                  <td className="py-3 px-4">
                    <StatusLabel status={h.status === 'success' ? 'Active' : 'At Risk'} />
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500">{h.ip_address || '—'}</td>
                  <td className="py-3 px-5 text-right font-mono text-slate-500 whitespace-nowrap">
                    {formatDateTime(h.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => !creatingUser && setCreateOpen(false)}
        title="Create Internal CRM Account"
        subtitle="Provision a role-bound account and automatically send onboarding credentials."
      >
        <form onSubmit={handleCreateUser} className="space-y-5">
          <FormSection title="Account Details">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={CRM_LABEL}>First Name *</label>
                <input
                  required
                  value={newUser.first_name}
                  onChange={(e) => setNewUser({ ...newUser, first_name: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Last Name *</label>
                <input
                  required
                  value={newUser.last_name}
                  onChange={(e) => setNewUser({ ...newUser, last_name: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Company Email *</label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Username (optional — auto if blank)</label>
                <input
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  placeholder="e.g. aarav.sharma"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Mobile Number</label>
                <input
                  value={newUser.mobile}
                  onChange={(e) => setNewUser({ ...newUser, mobile: e.target.value })}
                  placeholder="+91 98765 43210"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Temporary Password (optional — auto-generated if blank)</label>
                <input
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Leave blank to auto-generate strong password"
                  className={CRM_INPUT}
                />
              </div>
              <div>
                <label className={CRM_LABEL}>Assigned Role</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                  className={`${CRM_SELECT} w-full`}
                >
                  {(['Admin', 'Manager', 'Sales Executive', 'HR'] as UserRole[]).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={CRM_LABEL}>Reporting Manager</label>
                <select
                  value={newUser.manager_id}
                  onChange={(e) => setNewUser({ ...newUser, manager_id: e.target.value })}
                  className={`${CRM_SELECT} w-full`}
                >
                  <option value="">None</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.first_name} {m.last_name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="mt-4 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newUser.send_welcome_email}
                onChange={(e) =>
                  setNewUser({ ...newUser, send_welcome_email: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-[#635BDB] focus:ring-[#635BDB]"
              />
              <span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1">
                  <MailCheck className="h-3.5 w-3.5 text-[#635BDB]" />
                  <span>Send automated welcome email with login credentials</span>
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  The user will be required to change their temporary password upon first sign-in.
                </span>
              </span>
            </label>
          </FormSection>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={creatingUser}
              onClick={() => setCreateOpen(false)}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button type="submit" disabled={creatingUser} className={CRM_BTN_PRIMARY}>
              {creatingUser ? 'Creating & Sending...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Generate Invite Code Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Generate Role-Bound Invitation Code"
        subtitle="Employees can activate their assigned role only with a valid Admin invitation code."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label className={CRM_LABEL}>Employee Company Email *</label>
            <input
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              placeholder="new.hire@Sosapientcrm.internal"
              className={CRM_INPUT}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={CRM_LABEL}>Pre-Assigned Role</label>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
                className={`${CRM_SELECT} w-full`}
              >
                {(['Admin', 'Manager', 'Sales Executive', 'HR'] as UserRole[]).map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={CRM_LABEL}>Department</label>
              <input
                value={inviteForm.department}
                onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
                className={CRM_INPUT}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setInviteOpen(false)} className={CRM_BTN_SECONDARY}>
              Cancel
            </button>
            <button type="submit" className={CRM_BTN_PRIMARY}>
              Generate Code
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ======================== ROLES & PERMISSIONS ========================

export function RolesPermissionsPage() {
  const [allPerms, setAllPerms] = useState<string[]>([]);
  const [matrix, setMatrix] = useState<Array<{ role: UserRole; permissions: string[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [savingRole, setSavingRole] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        allPermissions: string[];
        matrix: Array<{ role: UserRole; permissions: string[] }>;
      }>('/admin/roles');
      setAllPerms(res.allPermissions || []);
      setMatrix(res.matrix || []);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load roles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const togglePerm = (role: UserRole, perm: string) => {
    setMatrix((prev) =>
      prev.map((row) => {
        if (row.role !== role) return row;
        const exists = row.permissions.includes(perm);
        return {
          ...row,
          permissions: exists
            ? row.permissions.filter((p) => p !== perm)
            : [...row.permissions, perm],
        };
      })
    );
  };

  const saveRole = async (role: UserRole) => {
    const row = matrix.find((m) => m.role === role);
    if (!row) return;
    setSavingRole(role);
    try {
      await apiFetch(`/admin/roles/${encodeURIComponent(role)}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: row.permissions }),
      });
      toast.success(`Saved backend permissions for ${role}.`);
      load();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update role.');
    } finally {
      setSavingRole(null);
    }
  };

  if (loading) {
    return (
      <DataTableShell>
        <SkeletonRows rows={7} />
      </DataTableShell>
    );
  }

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="Roles & Permissions"
        count={allPerms.length}
        countLabel="permissions"
        subtitle="Enforced directly by Express backend authorization middleware on every API route."
      />

      <DataTableShell>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <th className="py-3.5 px-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Permission Scope
              </th>
              {matrix.map((m) => (
                <th
                  key={m.role}
                  className="py-3.5 px-4 text-center font-display font-bold text-slate-900 dark:text-slate-100"
                >
                  <div>{m.role}</div>
                  <button
                    type="button"
                    disabled={savingRole === m.role}
                    onClick={() => saveRole(m.role)}
                    className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#635BDB]/10 text-[#635BDB] dark:text-[#A5B4FC] hover:bg-[#635BDB] hover:text-white text-[11px] font-medium transition-colors"
                  >
                    <Save className="h-3 w-3" />
                    <span>{savingRole === m.role ? 'Saving...' : 'Save'}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {allPerms.map((perm) => (
              <tr key={perm} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                <td className="py-2.5 px-5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  {perm}
                </td>
                {matrix.map((m) => (
                  <td key={m.role} className="py-2.5 px-4 text-center">
                    <input
                      type="checkbox"
                      checked={m.permissions.includes(perm)}
                      onChange={() => togglePerm(m.role, perm)}
                      aria-label={`${m.role} ${perm}`}
                      className="h-4 w-4 rounded border-slate-300 accent-[#635BDB]"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
}

// ======================== AUDIT LOGS ========================

export function AuditLogsPage() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [moduleFilter, setModuleFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ module: moduleFilter, search });
        const res = await apiFetch<{ items: AuditLogItem[]; modules: string[] }>(
          `/admin/audit-logs?${qs.toString()}`
        );
        setItems(res.items || []);
        setModules(res.modules || []);
      } catch (err: any) {
        toast.error(err?.message || 'Unable to load audit logs.');
      } finally {
        setLoading(false);
      }
    })();
  }, [moduleFilter, search]);

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="Audit Logs"
        count={items.length}
        countLabel="events"
        subtitle="Immutable security and operational change record across authentication, leads, deals, and administration."
      />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter by actor, action, record ID..."
        hasActiveFilters={Boolean(search.trim() || moduleFilter !== 'All')}
        onResetFilters={() => {
          setSearch('');
          setModuleFilter('All');
        }}
      >
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          aria-label="Filter audit logs by module"
          className={CRM_SELECT}
        >
          <option value="All">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </FilterToolbar>

      {loading ? (
        <DataTableShell>
          <SkeletonRows rows={6} />
        </DataTableShell>
      ) : (
        <DataTableShell>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Timestamp</th>
                <th className="py-3 px-4">Actor &amp; Role</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Record</th>
                <th className="py-3 px-5">Change Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{log.user_name}</span>
                    <span className="text-slate-400 ml-1.5">· {log.user_role}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{log.module}</td>
                  <td className="py-3 px-4 font-mono text-[11px] font-semibold text-[#635BDB] dark:text-[#A5B4FC]">
                    {log.action}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                    {log.record_id || '—'}
                  </td>
                  <td className="py-3 px-5 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                    {log.new_value || log.previous_value || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}
    </div>
  );
}

// ======================== CRM SETTINGS ========================

interface SettingMetadata {
  group: string;
  type: string;
  label: string;
  description: string;
  default_value: string;
  validation: Record<string, any>;
  options: string[];
  sort_order: number;
  requires_restart: boolean;
  read_only: boolean;
}

const GROUP_LABELS: Record<string, string> = {
  company: 'Company Identity',
  localization: 'Localization & Regional',
  leads: 'Lead Management Defaults',
  email: 'Email Settings',
  security: 'Security Policies',
  notifications: 'Notifications',
  tv: 'Office TV Display',
  api: 'API & Webhooks',
  custom_fields: 'Custom Fields',
  data_retention: 'Data Retention & Archival',
};

const GROUP_ICONS: Record<string, React.ReactNode> = {
  company: <Building2 className="h-4 w-4" />,
  localization: <Globe className="h-4 w-4" />,
  leads: <Users className="h-4 w-4" />,
  email: <Mail className="h-4 w-4" />,
  security: <Shield className="h-4 w-4" />,
  notifications: <Bell className="h-4 w-4" />,
  tv: <Monitor className="h-4 w-4" />,
  api: <Cpu className="h-4 w-4" />,
  custom_fields: <Database className="h-4 w-4" />,
  data_retention: <Archive className="h-4 w-4" />,
};

const GROUP_DESCRIPTIONS: Record<string, string> = {
  company: 'Your organization identity displayed across the CRM, emails, and documents.',
  localization: 'Regional settings for currency, timezone, date/time formats, and language.',
  leads: 'Default values and behaviors for lead creation, assignment, and scoring visibility.',
  email: 'Email tracking, signatures, sending limits, sequences, and deliverability settings.',
  security: 'Authentication, password policies, session management, and access controls.',
  notifications: 'Configure which events trigger email and in-app notifications.',
  tv: 'Office TV dashboard display settings for sales floor visibility.',
  api: 'Rate limits, webhook configuration, and integration security settings.',
  custom_fields: 'Define custom fields for leads, deals, customers, and activities.',
  data_retention: 'Retention periods for audit logs, emails, activities, and archived records.',
};

export function CrmSettingsPage() {
  const [settingsTab, setSettingsTab] = useState<'general' | 'scoring' | 'ai'>('scoring');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [metadata, setMetadata] = useState<Record<string, SettingMetadata>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeGroup, setActiveGroup] = useState<string>('company');
  const [search, setSearch] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch<{ settings: Record<string, string>; metadata: Record<string, SettingMetadata> }>('/admin/settings');
        setSettings(res.settings || {});
        setMetadata(res.metadata || {});
        // Set first group with settings as active
        const groups = Object.keys(GROUP_LABELS);
        for (const g of groups) {
          if (Object.values(res.metadata || {}).some(m => m.group === g)) {
            setActiveGroup(g);
            break;
          }
        }
      } catch (err: any) {
        toast.error(err?.message || 'Unable to load settings.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleChange = (key: string, value: string | boolean) => {
    setSettings(prev => ({ ...prev, [key]: String(value) }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: Record<string, string> }>('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings }),
      });
      setSettings(res.settings);
      toast.success('CRM settings saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await fetch('/api/v1/admin/settings/export', {
        headers: { 'X-Requested-With': 'SosapientCRM' },
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `crm-settings-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Settings exported.');
    } catch (err: any) {
      toast.error(err?.message || 'Export failed.');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const res = await apiFetch<{ imported: number; skipped: number; errors: string[] }>('/admin/settings/import', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      if (res.imported > 0) {
        // Reload settings
        const fresh = await apiFetch<{ settings: Record<string, string>; metadata: Record<string, SettingMetadata> }>('/admin/settings');
        setSettings(fresh.settings);
        setMetadata(fresh.metadata || {});
        toast.success(`Imported ${res.imported} settings.`);
      }
      if (res.errors.length > 0) {
        toast.warning(`${res.errors.length} settings skipped: ${res.errors.slice(0, 3).join(', ')}`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Import failed.');
    }
    e.target.value = '';
  };

  const handleReset = async () => {
    if (!window.confirm('Reset all settings to defaults? This cannot be undone.')) return;
    try {
      const res = await apiFetch<{ settings: Record<string, string> }>('/admin/settings/reset', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSettings(res.settings);
      toast.success('Settings reset to defaults.');
    } catch (err: any) {
      toast.error(err?.message || 'Reset failed.');
    }
  };

  const renderSettingInput = (key: string, meta: SettingMetadata) => {
    const value = settings[key] ?? meta.default_value ?? '';
    const readOnly = meta.read_only;
    const type = meta.type;

    const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) =>
      handleChange(key, e.target.checked);
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      handleChange(key, e.target.value);

    const commonProps = {
      disabled: readOnly,
      onChange: handleInputChange,
      className: `${CRM_INPUT} ${readOnly ? 'bg-slate-100 dark:bg-slate-800 cursor-not-allowed' : ''}`,
    };

    const commonCheckboxProps = {
      disabled: readOnly,
      onChange: handleCheckboxChange,
      className: "h-4 w-4 rounded border-slate-300 accent-[#635BDB]",
    };

    switch (type) {
      case 'boolean':
        return (
          <label className="flex items-center justify-between gap-4 text-sm cursor-pointer">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-100">{meta.label}</p>
              {meta.description && <p className="text-xs text-slate-500">{meta.description}</p>}
            </div>
            <input
              type="checkbox"
              checked={value === 'true'}
              {...commonCheckboxProps}
            />
          </label>
        );
      case 'select':
        return (
          <div>
            <label className={CRM_LABEL}>{meta.label}</label>
            <select value={value} {...commonProps} className={`${CRM_SELECT} w-full`}>
              {meta.options.map(opt => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
      case 'number':
        return (
          <div>
            <label className={CRM_LABEL}>{meta.label}</label>
            <input
              type="number"
              value={value}
              min={meta.validation?.min}
              max={meta.validation?.max}
              {...commonProps}
              className={`${CRM_INPUT} font-mono`}
            />
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
      case 'json':
        return (
          <div>
            <label className={CRM_LABEL}>{meta.label}</label>
            <textarea
              value={value}
              rows={4}
              {...commonProps}
              className={`${CRM_INPUT} font-mono text-xs`}
              placeholder='[]'
            />
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
      case 'password':
        return (
          <div>
            <label className={CRM_LABEL}>{meta.label}</label>
            <input
              type="password"
              value={value}
              {...commonProps}
              placeholder={readOnly ? '••••••••' : 'Enter new value'}
            />
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
      case 'color':
        return (
          <div className="flex items-center gap-3">
            <label className={CRM_LABEL} style={{ minWidth: '140px' }}>{meta.label}</label>
            <input
              type="color"
              value={value || '#635BDB'}
              {...commonProps}
              className="w-10 h-10 rounded border-0 cursor-pointer"
            />
            <input
              type="text"
              value={value}
              {...commonProps}
              className="flex-1 font-mono"
              maxLength={7}
            />
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
      default:
        return (
          <div>
            <label className={CRM_LABEL}>{meta.label}</label>
            <input
              type="text"
              value={value}
              {...commonProps}
              maxLength={meta.validation?.max}
            />
            {meta.description && <p className="text-xs text-slate-500 mt-1">{meta.description}</p>}
          </div>
        );
    }
  };

  if (loading) {
    return (
      <DataTableShell>
        <SkeletonRows rows={6} />
      </DataTableShell>
    );
  }

  // Get all groups that have settings
  const groupsWithSettings = Object.keys(GROUP_LABELS).filter(g =>
    Object.values(metadata).some(m => m.group === g)
  );

  // Filter settings for active group and search
  const filteredSettings = Object.entries(metadata)
    .filter(([key, meta]) => meta.group === activeGroup)
    .filter(([key, meta]) => {
      if (!search.trim()) return true;
      const s = search.toLowerCase();
      return (
        key.toLowerCase().includes(s) ||
        meta.label.toLowerCase().includes(s) ||
        meta.description?.toLowerCase().includes(s)
      );
    })
    .sort((a, b) => a[1].sort_order - b[1].sort_order);

  return (
    <div className="space-y-4 max-w-5xl">
      <ModuleHeader
        title="CRM Settings"
        subtitle="Configure automated lead scoring rules, AI Assistant RAG knowledge, company security policies, and office TV overview display."
        actions={
          <div className="flex items-center gap-2">
            <div className="relative">
              <input
                type="search"
                placeholder="Search settings..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${CRM_INPUT} pl-9 w-64`}
              />
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
            <button type="button" onClick={handleExport} className={CRM_BTN_SECONDARY} title="Export settings to JSON">
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>
            <label className={CRM_BTN_SECONDARY} title="Import settings from JSON">
              <Upload className="h-3.5 w-3.5" />
              <span>Import</span>
              <input
                type="file"
                accept=".json"
                onChange={handleImport}
                className="sr-only"
              />
            </label>
            <button type="button" onClick={handleReset} className={CRM_BTN_SECONDARY} title="Reset all settings to defaults">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        }
      />

      <ViewTabsBar
        activeId={settingsTab}
        onChange={(id) => setSettingsTab(id as 'general' | 'scoring' | 'ai')}
        tabs={[
          { id: 'scoring', label: 'Lead Scoring Engine' },
          { id: 'ai', label: 'AI Assistant & RAG' },
          { id: 'general', label: 'General & Security' },
        ]}
      />

      {settingsTab === 'scoring' ? (
        <LeadScoringSettings />
      ) : settingsTab === 'ai' ? (
        <AiAdminSettings />
      ) : (
        <div className="space-y-4">
          {/* Group Navigation */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
              <nav className="flex gap-0.5 px-2 py-2 min-w-max" role="tablist" aria-label="Settings groups">
                {groupsWithSettings.map((group) => (
                  <button
                    key={group}
                    type="button"
                    role="tab"
                    aria-selected={activeGroup === group}
                    onClick={() => { setActiveGroup(group); setSearch(''); }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      activeGroup === group
                        ? 'bg-[#635BDB] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {GROUP_ICONS[group]}
                    <span>{GROUP_LABELS[group]}</span>
                  </button>
                ))}
              </nav>
            </div>
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {GROUP_ICONS[activeGroup]}
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">{GROUP_LABELS[activeGroup]}</h3>
                    <p className="text-xs text-slate-500">{GROUP_DESCRIPTIONS[activeGroup]}</p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 font-mono">
                  {filteredSettings.length} setting{filteredSettings.length !== 1 ? 's' : ''}
                </span>
              </div>
            </div>

            {/* Settings Form */}
            <form onSubmit={handleSave} className="p-5 space-y-5">
              {filteredSettings.length === 0 ? (
                <div className="text-center py-8 text-slate-500">
                  <Search className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>No settings found matching "{search}"</p>
                </div>
              ) : (
                <>
                  {filteredSettings.map(([key, meta]) => (
                    <div
                      key={key}
                      className={`rounded-lg p-4 transition-colors ${
                        meta.read_only ? 'bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-800/50' : ''
                      }`}
                    >
                      {meta.read_only && (
                        <div className="mb-2 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                          <Lock className="h-3.5 w-3.5" />
                          <span>System setting — cannot be modified via UI</span>
                        </div>
                      )}
                      {renderSettingInput(key, meta)}
                    </div>
                  ))}
                </>
              )}

              <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="submit" disabled={saving} className={CRM_BTN_PRIMARY}>
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

