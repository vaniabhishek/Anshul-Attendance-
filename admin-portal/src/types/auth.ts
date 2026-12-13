export interface RoleSummary {
  id: string;
  code: string;
  name: string;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email?: string | null;
  mobile?: string | null;
  role: RoleSummary;
  permissions: string[];
}

export interface LoginResponse {
  accessToken: string;
  idleTimeoutSeconds: number;
  mustResetPin: boolean;
  user: AuthUser;
  device: {
    id: string;
    deviceIdentifier: string;
    deviceName: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
  };
  session: {
    id: string;
    expiresAt: string;
    lastActivityAt: string;
  };
}

export interface SessionRecord {
  id: string;
  lastActivityAt: string;
  expiresAt: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
  ipAddress?: string | null;
  user: { id: string; username: string; fullName: string };
  device: { id: string; deviceName: string; platform: string; isTrusted: boolean };
}

export interface PermissionItem {
  id: string;
  key: string;
  module: string;
  mainModule?: string;
  innerModule?: string;
  action: string;
  description?: string | null;
}

export interface ManagedUser {
  id: string;
  username: string;
  fullName: string;
  email?: string | null;
  mobile?: string | null;
  roleId: string;
  isActive: boolean;
  createdAt: string;
  role: RoleSummary;
  _count?: { sessions: number };
}

export interface RoleWithPermissions {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isSystem: boolean;
  permissions: { permission: PermissionItem }[];
  _count?: { users: number };
}

export interface SystemSettingItem {
  key: string;
  category: string;
  valueJson: Record<string, unknown>;
  isSecret: boolean;
  description?: string | null;
}
