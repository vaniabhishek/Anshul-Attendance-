import React, { useEffect, useState } from 'react';
import { Save, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { authApi, rbacApi, settingsApi } from '@/services/api';
import { PermissionItem, RoleWithPermissions, SessionRecord, SystemSettingItem } from '@/types/auth';

export const SettingsAndRbacPage: React.FC = () => {
  const { updateIdleTimeoutSeconds } = useAuth();
  const [settings, setSettings] = useState<SystemSettingItem[]>([]);
  const [roles, setRoles] = useState<RoleWithPermissions[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [idleInput, setIdleInput] = useState('60');
  const [newRoleCode, setNewRoleCode] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const loadAll = async () => {
    const [s, r, p, sess] = await Promise.all([
      settingsApi.list().catch(() => []),
      rbacApi.listRoles().catch(() => []),
      rbacApi.listPermissions().catch(() => []),
      authApi.listSessions().catch(() => []),
    ]);
    setSettings(s);
    setRoles(r);
    setPermissions(p);
    setSessions(sess);
    const idleSetting = s.find((item) => item.key === 'auth.idle_timeout_seconds');
    const sec = (idleSetting?.valueJson as { seconds?: number } | undefined)?.seconds;
    if (sec) setIdleInput(String(sec));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveIdleTimeout = async () => {
    const seconds = Number(idleInput);
    const updated = await settingsApi.update('auth.idle_timeout_seconds', { seconds });
    const newSec = Number((updated.valueJson as { seconds: number }).seconds);
    updateIdleTimeoutSeconds(newSec);
    setMessage(`Session inactivity timeout updated to ${newSec}s.`);
    await loadAll();
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    await rbacApi.createRole({ code: newRoleCode.toUpperCase(), name: newRoleName });
    setNewRoleCode('');
    setNewRoleName('');
    setMessage('New role created. Toggle permissions below to customize.');
    await loadAll();
  };

  const toggleRolePermission = async (role: RoleWithPermissions, permId: string) => {
    const current = new Set(role.permissions.map((p) => p.permission.id));
    if (current.has(permId)) {
      current.delete(permId);
    } else {
      current.add(permId);
    }
    if (current.size === 0) return;
    await rbacApi.updateRolePermissions(role.id, Array.from(current));
    await loadAll();
  };

  const handleRevokeSession = async (id: string) => {
    await authApi.revokeSession(id);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Security Settings, Dynamic RBAC & Device Sessions
        </h2>
        <p className="text-sm text-slate-500">
          Configure 1-minute inactivity auto-logout, customize role permissions, and manage active devices.
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      {/* Session Inactivity Configuration */}
      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Session Inactivity Timeout</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Idle Expiration (Seconds, default 60s)
            </label>
            <Input
              type="number"
              min={15}
              max={86400}
              value={idleInput}
              onChange={(e) => setIdleInput(e.target.value)}
            />
          </div>
          <Button onClick={handleSaveIdleTimeout}>
            <Save className="h-4 w-4" />
            Save Timeout
          </Button>
        </div>
        <div className="text-xs text-slate-500">
          Loaded settings count: {settings.length} (Late rules & biometric thresholds seeded in database).
        </div>
      </Card>

      {/* Dynamic RBAC Matrix */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">Role-Based Permissions Matrix</h3>
          </div>
          <form onSubmit={handleCreateRole} className="flex flex-wrap gap-2">
            <Input
              placeholder="ROLE_CODE"
              value={newRoleCode}
              onChange={(e) => setNewRoleCode(e.target.value)}
              className="w-36"
              required
            />
            <Input
              placeholder="Role Display Name"
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              className="w-44"
              required
            />
            <Button type="submit" size="sm">
              Add Role
            </Button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="p-2.5">Permission</th>
                {roles.map((r) => (
                  <th key={r.id} className="p-2.5 text-center">
                    {r.name}
                    <div className="text-[10px] font-normal text-slate-400">{r.code}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {permissions.map((perm) => (
                <tr key={perm.id}>
                  <td className="p-2.5">
                    <div className="font-medium text-slate-800">{perm.key}</div>
                    <div className="text-[11px] text-slate-500">{perm.description}</div>
                  </td>
                  {roles.map((role) => {
                    const checked = role.permissions.some((p) => p.permission.id === perm.id);
                    return (
                      <td key={role.id} className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRolePermission(role, perm.id)}
                          className="h-4 w-4 accent-blue-600 cursor-pointer"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Active Device Sessions with Bottom Total Footer */}
      <div className="space-y-2">
        <h3 className="text-base font-semibold text-slate-900">Active & Recent Device Sessions</h3>
        <DataTable
          rows={sessions}
          keyExtractor={(s) => s.id}
          totalLabel="Total Sessions"
          columns={[
            {
              key: 'user',
              header: 'User',
              render: (s) => (
                <div>
                  <div className="font-medium text-slate-900">{s.user.fullName}</div>
                  <div className="text-xs text-slate-500">@{s.user.username}</div>
                </div>
              ),
            },
            {
              key: 'device',
              header: 'Device',
              render: (s) => (
                <span>
                  {s.device.deviceName} ({s.device.platform})
                </span>
              ),
            },
            {
              key: 'lastActivity',
              header: 'Last Activity',
              render: (s) => new Date(s.lastActivityAt).toLocaleString(),
            },
            {
              key: 'status',
              header: 'Status',
              render: (s) =>
                s.revokedAt ? (
                  <Badge tone="red">{s.revokeReason ?? 'REVOKED'}</Badge>
                ) : (
                  <Badge tone="green">ACTIVE</Badge>
                ),
              footerSummary: (rows) =>
                `Active: ${rows.filter((r) => !r.revokedAt).length} | Revoked: ${
                  rows.filter((r) => Boolean(r.revokedAt)).length
                }`,
            },
            {
              key: 'actions',
              header: 'Action',
              align: 'right',
              render: (s) =>
                !s.revokedAt ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => handleRevokeSession(s.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </Button>
                ) : null,
            },
          ]}
        />
      </div>
    </div>
  );
};
