import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mail, Phone, User, ShieldCheck, Upload, Image, X, Eye, EyeOff, Maximize2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  changePassword,
  fetchProfile,
  removeProfilePicture,
  updateProfile,
  uploadProfilePicture,
} from '../api/profile';
import { Avatar } from '../components/ui/Primitives';
import {
  CRM_BTN_PRIMARY,
  CRM_BTN_SECONDARY,
  CRM_INPUT,
  CRM_LABEL,
} from '../components/ui/CrmDesignSystem';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();

  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [mobile, setMobile] = useState(user?.mobile || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [avatarError, setAvatarError] = useState('');

  const avatarInputRef = useRef<HTMLInputElement>(null);

  const displayName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'U';
  const currentAvatarUrl = avatarUrl || user?.avatar_url || undefined;

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetchProfile();
      const serverUser = res.user;
      setFirstName(serverUser.first_name);
      setLastName(serverUser.last_name);
      setEmail(serverUser.email);
      setMobile(serverUser.mobile || '');
      if (serverUser.avatar_url) {
        setAvatarUrl(serverUser.avatar_url);
      }
    } catch {
      // keep existing local values on fetch failure
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Escape key to close avatar modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAvatarModalOpen(false);
      }
    };
    if (avatarModalOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [avatarModalOpen]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (avatarModalOpen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [avatarModalOpen]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setSubmitting(true);
    try {
      await updateProfile({ firstName, lastName, email, mobile });
      toast.success('Profile updated successfully.');
      await refreshProfile();
      setProfileError('');
    } catch (err: any) {
      setProfileError(err?.message || 'Unable to update profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelProfile = useCallback(() => {
    setFirstName(user?.first_name || '');
    setLastName(user?.last_name || '');
    setEmail(user?.email || '');
    setMobile(user?.mobile || '');
    setProfileError('');
  }, [user]);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setAvatarError('Only JPG, JPEG, PNG, and WEBP images are allowed.');
      return;
    }
    if (file.size > MAX_SIZE) {
      setAvatarError('Profile picture must be smaller than 5 MB.');
      return;
    }

    setAvatarError('');
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleCancelAvatar = () => {
    setAvatarFile(null);
    if (avatarPreview) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarPreview(null);
    setAvatarError('');
    if (avatarInputRef.current) {
      avatarInputRef.current.value = '';
    }
  };

  const handleUploadAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    setAvatarError('');
    if (!avatarFile) {
      setAvatarError('Please select an image file to upload.');
      return;
    }
    setAvatarUploading(true);
    try {
      const res = await uploadProfilePicture(avatarFile);
      toast.success(res.message || 'Profile picture updated.');
      // Immediately show the uploaded avatar
      if (res.avatarUrl) {
        setAvatarUrl(res.avatarUrl);
      }
      await refreshProfile();
      setAvatarFile(null);
      setAvatarPreview(null);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    } catch (err: any) {
      setAvatarError(err?.message || 'Unable to upload profile picture.');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setAvatarError('');
    try {
      const res = await removeProfilePicture();
      toast.success(res.message || 'Profile picture removed.');
      setAvatarUrl(null);
      await refreshProfile();
      setAvatarFile(null);
      setAvatarPreview(null);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    } catch (err: any) {
      setAvatarError(err?.message || 'Unable to remove profile picture.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      toast.success('Password changed successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError('');
    } catch (err: any) {
      setPasswordError(err?.message || 'Unable to change password.');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const hasAvatar = Boolean(currentAvatarUrl || avatarPreview);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            Profile
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage your personal account information and security settings.
          </p>
        </div>
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <div className="relative group">
            {currentAvatarUrl ? (
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="relative h-20 w-20 rounded-full overflow-hidden border-2 border-[#635BDB] dark:border-[#A5B4FC] shadow-sm transition-transform hover:scale-[1.02] cursor-pointer"
                aria-label="View profile picture"
              >
                <img
                  src={currentAvatarUrl}
                  alt="Profile picture"
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Maximize2 className="h-5 w-5 text-white" />
                </span>
              </button>
            ) : (
              <Avatar name={displayName} color={user?.avatar_color || '#635BDB'} size="lg" />
            )}
            <button
              type="button"
              onClick={handleRemoveAvatar}
              disabled={!hasAvatar}
              className="absolute -right-1 -bottom-1 h-6 w-6 rounded-full bg-[#635BDB] text-white text-xs flex items-center justify-center hover:bg-[#5249C9] transition-colors opacity-50 group-hover:opacity-100 disabled:opacity-30 disabled:cursor-not-allowed"
              aria-label="Remove profile picture"
              title="Remove profile picture"
            >
              <Image className="h-2.5 w-2.5" />
            </button>
            <label
              className="absolute -left-1 -bottom-1 h-6 w-6 rounded-full bg-[#635BDB] text-white text-xs flex items-center justify-center hover:bg-[#5249C9] transition-colors cursor-pointer"
              aria-label="Change profile picture"
              title="Change profile picture"
            >
              <input
                type="file"
                ref={avatarInputRef}
                accept="image/jpeg,image/png,image/webp,image/jpg"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <Upload className="h-2.5 w-2.5" />
            </label>
            {avatarUploading && (
              <div className="absolute -top-2 -right-2 h-4 w-4 rounded-full bg-slate-900/90 text-white text-[10px] flex items-center justify-center animate-pulse">
                <Image className="h-2 w-2 animate-spin" />
              </div>
            )}
            {avatarPreview && (
              <div className="absolute top-1 left-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-full shadow-lg p-1">
                <img
                  src={avatarPreview}
                  alt="Preview"
                  className="h-10 w-10 rounded-full object-cover border border-slate-300 dark:border-slate-600"
                />
                <button
                  type="button"
                  onClick={handleCancelAvatar}
                  className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center hover:bg-rose-700 shadow-sm"
                  aria-label="Cancel image selection"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
            {avatarPreview && !avatarUploading && (
              <button
                type="button"
                onClick={handleUploadAvatar}
                className="absolute -bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-[#635BDB] hover:bg-[#5249C9] text-white text-xs font-semibold transition-colors shadow-lg"
                aria-label="Upload profile picture"
              >
                <Upload className="h-3 w-3" />
                <span>Upload</span>
              </button>
            )}
          </div>
          <div className="text-center hidden sm:block">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Max 5 MB · JPG, PNG, WebP
            </p>
            {avatarError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{avatarError}</p>}
          </div>
        </div>
      </div>

      {avatarError && !avatarPreview && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {avatarError}
        </div>
      )}

      {/* Personal Information Card */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <h2 className="text-sm font-display font-semibold tracking-wide text-slate-800 dark:text-slate-200 mb-5 flex items-center gap-2">
          <User className="h-4 w-4 text-[#635BDB] dark:text-[#A5B4FC]" />
          Personal Information
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="profile-first-name" className={CRM_LABEL}>
                First Name
              </label>
              <input
                id="profile-first-name"
                type="text"
                required
                maxLength={60}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className={CRM_INPUT}
                disabled={submitting}
              />
            </div>
            <div>
              <label htmlFor="profile-last-name" className={CRM_LABEL}>
                Last Name
              </label>
              <input
                id="profile-last-name"
                type="text"
                required
                maxLength={60}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className={CRM_INPUT}
                disabled={submitting}
              />
            </div>
          </div>
          <div>
            <label htmlFor="profile-email" className={CRM_LABEL}>
              Email Address
            </label>
            <div className="relative">
              <Mail
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="profile-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#635BDB] disabled:opacity-50"
                disabled={submitting}
              />
            </div>
          </div>
          <div>
            <label htmlFor="profile-mobile" className={CRM_LABEL}>
              Phone Number
            </label>
            <div className="relative">
              <Phone
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="profile-mobile"
                type="tel"
                maxLength={30}
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#635BDB] disabled:opacity-50"
                disabled={submitting}
              />
            </div>
          </div>

          {profileError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {profileError}
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleCancelProfile}
              disabled={submitting}
              className={CRM_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={CRM_BTN_PRIMARY}
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      {/* Security Information Card */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <h2 className="text-sm font-display font-semibold tracking-wide text-slate-800 dark:text-slate-200 mb-5 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#635BDB] dark:text-[#A5B4FC]" />
          Change Password
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          Update your account password. Your current password is required to confirm the change.
        </p>

        <form onSubmit={handleChangePassword} className="space-y-5">
          <div>
            <label htmlFor="profile-current-password" className={CRM_LABEL}>
              Current Password
            </label>
            <div className="relative">
              <input
                id="profile-current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={CRM_INPUT}
                disabled={passwordSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                disabled={passwordSubmitting}
              >
                {showCurrentPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="profile-new-password" className={CRM_LABEL}>
              New Password (min 8 characters)
            </label>
            <div className="relative">
              <input
                id="profile-new-password"
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={100}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={CRM_INPUT}
                disabled={passwordSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                disabled={passwordSubmitting}
              >
                {showNewPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="profile-confirm-password" className={CRM_LABEL}>
              Confirm New Password
            </label>
            <div className="relative">
              <input
                id="profile-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={100}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={CRM_INPUT}
                disabled={passwordSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                disabled={passwordSubmitting}
              >
                {showConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {passwordError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {passwordError}
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                setPasswordError('');
              }}
              className={CRM_BTN_SECONDARY}
              disabled={passwordSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={passwordSubmitting}
              className={CRM_BTN_PRIMARY}
            >
              {passwordSubmitting ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      {/* Role info banner */}
      <div className="bg-slate-50/50 dark:bg-slate-800/30 border border-slate-200/50 dark:border-slate-800/30 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <User className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Account Role
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user?.role || '—'}
            </p>
          </div>
        </div>
      </div>
      {/* Avatar Preview Modal */}
      {avatarModalOpen && currentAvatarUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Profile picture preview"
          onClick={() => setAvatarModalOpen(false)}
        >
          <div className="relative max-w-[90vw] max-h-[90vh] p-4 animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setAvatarModalOpen(false)}
              className="absolute -top-10 right-0 h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              aria-label="Close preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={currentAvatarUrl}
              alt="Profile picture preview"
              className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
