import {
  LoginResponse,
  ManagedUser,
  PermissionItem,
  RoleWithPermissions,
  SessionRecord,
  SystemSettingItem,
} from '@/types/auth';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: ((code?: string) => void) | null = null;

export function registerUnauthorizedHandler(fn: (code?: string) => void) {
  unauthorizedHandler = fn;
}

function getToken(): string | null {
  return sessionStorage.getItem('att_access_token');
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const payload = await response.json();
      message = Array.isArray(payload.message) ? payload.message.join(', ') : (payload.message ?? message);
      code = payload.code;
    } catch {
      // ignore json parse failure
    }

    if (response.status === 401 && unauthorizedHandler && !path.includes('/auth/pin-login')) {
      unauthorizedHandler(code);
    }
    throw new ApiError(message, response.status, code);
  }

  return response.json() as Promise<T>;
}

export function getWebDeviceIdentifier(): string {
  const key = 'att_web_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export const authApi = {
  pinLogin: (username: string, pin: string) =>
    apiRequest<LoginResponse>('/auth/pin-login', {
      method: 'POST',
      body: JSON.stringify({
        username,
        pin,
        deviceIdentifier: getWebDeviceIdentifier(),
        deviceName: navigator.userAgent.slice(0, 60) || 'Admin Browser',
        platform: 'WEB',
        appVersion: '1.0.0',
      }),
    }),
  heartbeat: () =>
    apiRequest<{ ok: boolean; idleTimeoutSeconds: number }>('/auth/heartbeat', { method: 'POST' }),
  logout: () => apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  resetOwnPin: (currentPin: string, newPin: string) =>
    apiRequest<{ ok: boolean; message: string }>('/auth/pin-reset', {
      method: 'POST',
      body: JSON.stringify({ currentPin, newPin }),
    }),
  listSessions: () => apiRequest<SessionRecord[]>('/auth/sessions'),
  revokeSession: (id: string) => apiRequest<{ ok: boolean }>(`/auth/sessions/${id}`, { method: 'DELETE' }),
};

export const rbacApi = {
  listRoles: () => apiRequest<RoleWithPermissions[]>('/rbac/roles'),
  listPermissions: () => apiRequest<PermissionItem[]>('/rbac/permissions'),
  createRole: (payload: { code: string; name: string; description?: string }) =>
    apiRequest<RoleWithPermissions>('/rbac/roles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRole: (roleId: string) =>
    apiRequest<{ ok: boolean }>(`/rbac/roles/${roleId}`, { method: 'DELETE' }),
  updateRolePermissions: (roleId: string, permissionIds: string[]) =>
    apiRequest<RoleWithPermissions>(`/rbac/roles/${roleId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissionIds }),
    }),
  listUsers: () => apiRequest<ManagedUser[]>('/rbac/users'),
  createUser: (payload: {
    username: string;
    fullName: string;
    email?: string;
    mobile?: string;
    roleId: string;
    pin: string;
    isActive?: boolean;
  }) =>
    apiRequest<ManagedUser>('/rbac/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    userId: string,
    payload: {
      fullName?: string;
      email?: string;
      mobile?: string;
      roleId?: string;
      pin?: string;
      isActive?: boolean;
    },
  ) =>
    apiRequest<ManagedUser>(`/rbac/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteUser: (userId: string) =>
    apiRequest<{ ok: boolean }>(`/rbac/users/${userId}`, { method: 'DELETE' }),
};

export const settingsApi = {
  list: () => apiRequest<SystemSettingItem[]>('/settings'),
  update: (key: string, valueJson: Record<string, unknown>) =>
    apiRequest<SystemSettingItem>('/settings', {
      method: 'PATCH',
      body: JSON.stringify({ key, valueJson }),
    }),
};
