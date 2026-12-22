import { apiFetch } from './client';
import type { AuthUser } from '../types/crm';

export interface ProfileUpdateData {
  firstName?: string;
  lastName?: string;
  email?: string;
  mobile?: string;
}

export interface ProfileResponse {
  message: string;
  user: AuthUser;
  avatarUrl?: string;
}

export const fetchProfile = () =>
  apiFetch<{ message: string; user: AuthUser }>('/profile/me');

export const updateProfile = (data: ProfileUpdateData) =>
  apiFetch<ProfileResponse>('/profile/me', {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const uploadProfilePicture = (file: File) => {
  const formData = new FormData();
  formData.append('avatar', file);
  return apiFetch<ProfileResponse>('/profile/me/profile-picture', {
    method: 'POST',
    body: formData,
  });
};

export const removeProfilePicture = () =>
  apiFetch<ProfileResponse>('/profile/me/profile-picture', {
    method: 'DELETE',
  });

export const changePassword = (currentPassword: string, newPassword: string) =>
  apiFetch<{ message: string }>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
