import React, { useEffect, useState } from 'react';
import { KeyRound, Save, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { NotificationsPage } from '@/modules/notifications/NotificationsPage';
import { authApi, rbacApi, settingsApi } from '@/services/api';
import {
  ManagedUser,
  PermissionItem,
  RoleWithPermissions,
  SessionRecord,
  SystemSettingItem,
} from '@/types/auth';
import { formatDateTimeDDMMYY24 } from '@/utils/dateTimeFormat';

const MATRIX_ACTIONS = ['VIEW', 'EDIT', 'DELETE', 'EXPORT', 'DOWNLOAD'] as const;

export const SettingsAndRbacPage: React.FC<{
  mode?: 'settings' | 'rbac' | 'users' | 'all';
}> = ({ mode = 'all' }) => {
  const showSettings = mode === 'all' || mode === 'settings';
  const showRbac = mode === 'all' || mode === 'rbac';
  const showUsers = mode === 'all' || mode === 'users';
  const [settingsTab, setSettingsTab] = useState<
    'autolock' | 'rules' | 'leave' | 'email' | 'sms' | 'sessions'
  >('autolock');
  const { updateIdleTimeoutSeconds } = useAuth();
  const [settings, setSettings] = useState<SystemSettingItem[]>([]);
  const [roles, setRoles] = useState<RoleWithPermissions[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [idleEnabled, setIdleEnabled] = useState(false);
  const [idleInput, setIdleInput] = useState('60');
  const [reportingTime, setReportingTime] = useState('10:15');
  const [graceCutoffTime, setGraceCutoffTime] = useState('10:40');
  const [closingTime, setClosingTime] = useState('16:00');
  const [halfDayThreshold, setHalfDayThreshold] = useState('13:00');
  const [latePenaltyThreshold, setLatePenaltyThreshold] = useState('4');
  const [latePenaltyDeductionDays, setLatePenaltyDeductionDays] = useState('0.5');
  const [weeklyHoliday, setWeeklyHoliday] = useState('SUNDAY');
  const [monthlyPaidLeaves, setMonthlyPaidLeaves] = useState('1');
  const [carryForward, setCarryForward] = useState(false);
  const [sandwichRule, setSandwichRule] = useState(false);
  const [newRoleCode, setNewRoleCode] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newUserRoleId, setNewUserRoleId] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [userDrawerOpen, setUserDrawerOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadAll = async () => {
    const [s, r, p, u, sess] = await Promise.all([
      settingsApi.list().catch(() => []),
      rbacApi.listRoles().catch(() => []),
      rbacApi.listPermissions().catch(() => []),
      rbacApi.listUsers().catch(() => []),
      authApi.listSessions().catch(() => []),
    ]);
    setSettings(s);
    setRoles(r);
    setPermissions(p);
    setUsers(u);
    setSessions(sess);
    if (r.length > 0 && !selectedRoleId) {
      setSelectedRoleId(r[0].id);
    }
    if (r.length > 0 && !newUserRoleId) {
      const teacherRole = r.find((item) => item.code === 'TEACHER') ?? r[0];
      setNewUserRoleId(teacherRole.id);
    }
    const idleSetting = s.find((item) => item.key === 'auth.idle_timeout_seconds');
    const idleVal = idleSetting?.valueJson as { enabled?: boolean; seconds?: number } | undefined;
    setIdleEnabled(idleVal?.enabled ?? false);
    if (idleVal?.seconds) setIdleInput(String(idleVal.seconds));

    const ruleSetting = s.find((item) => item.key === 'attendance.late_rule.teacher');
    const ruleVal = ruleSetting?.valueJson as
      | {
          reportingTime?: string;
          graceCutoffTime?: string;
          closingTime?: string;
          halfDayDepartureThreshold?: string;
          latePenaltyThreshold?: number;
          latePenaltyDeductionDays?: number;
          weeklyHoliday?: string;
        }
      | undefined;
    if (ruleVal) {
      if (ruleVal.reportingTime) setReportingTime(ruleVal.reportingTime);
      if (ruleVal.graceCutoffTime) setGraceCutoffTime(ruleVal.graceCutoffTime);
      if (ruleVal.closingTime) setClosingTime(ruleVal.closingTime);
      if (ruleVal.halfDayDepartureThreshold) setHalfDayThreshold(ruleVal.halfDayDepartureThreshold);
      if (ruleVal.latePenaltyThreshold != null) setLatePenaltyThreshold(String(ruleVal.latePenaltyThreshold));
      if (ruleVal.latePenaltyDeductionDays != null) setLatePenaltyDeductionDays(String(ruleVal.latePenaltyDeductionDays));
      if (ruleVal.weeklyHoliday) setWeeklyHoliday(ruleVal.weeklyHoliday);
    }

    const leaveSetting = s.find((item) => item.key === 'attendance.teacher_leave_policy');
    const leaveVal = leaveSetting?.valueJson as
      | { monthlyPaidLeaves?: number; carryForward?: boolean; sandwichRule?: boolean }
      | undefined;
    if (leaveVal) {
      if (leaveVal.monthlyPaidLeaves != null) setMonthlyPaidLeaves(String(leaveVal.monthlyPaidLeaves));
      setCarryForward(Boolean(leaveVal.carryForward));
      setSandwichRule(Boolean(leaveVal.sandwichRule));
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveIdleTimeout = async () => {
    const seconds = Number(idleInput);
    const updated = await settingsApi.update('auth.idle_timeout_seconds', {
      enabled: idleEnabled,
      seconds,
    });
    const val = updated.valueJson as { enabled?: boolean; seconds: number };
    const effectiveSec = val.enabled === false ? 0 : Number(val.seconds);
    updateIdleTimeoutSeconds(effectiveSec);
    setMessage(
      val.enabled === false
        ? `Session inactivity auto-lock disabled (saved timeout: ${val.seconds}s).`
        : `Session inactivity auto-lock enabled (${val.seconds}s).`,
    );
    await loadAll();
  };

  const handleSaveTeacherRules = async () => {
    await settingsApi.update('attendance.late_rule.teacher', {
      reportingTime,
      graceCutoffTime,
      closingTime,
      halfDayDepartureThreshold: halfDayThreshold,
      latePenaltyThreshold: Number(latePenaltyThreshold),
      latePenaltyDeductionDays: Number(latePenaltyDeductionDays),
      weeklyHoliday,
      timezone: 'Asia/Kolkata',
    });
    setMessage('Teacher attendance rules (Asia/Kolkata) saved successfully.');
    await loadAll();
  };

  const handleSaveLeavePolicy = async () => {
    await settingsApi.update('attendance.teacher_leave_policy', {
      monthlyPaidLeaves: Number(monthlyPaidLeaves),
      carryForward,
      sandwichRule,
    });
    setMessage('Teacher monthly paid leave policy saved successfully.');
    await loadAll();
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await rbacApi.createRole({
      code: newRoleCode.toUpperCase(),
      name: newRoleName,
    });
    setNewRoleCode('');
    setNewRoleName('');
    setSelectedRoleId(created.id);
    setMessage('New role created. Configure its module permissions in the matrix below.');
    await loadAll();
  };

  const handleDeleteRole = async (role: RoleWithPermissions) => {
    try {
      await rbacApi.deleteRole(role.id);
      if (selectedRoleId === role.id) setSelectedRoleId('');
      setMessage(`Role "${role.name}" deleted.`);
      await loadAll();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Unable to delete role.');
    }
  };

  const toggleRolePermission = async (role: RoleWithPermissions, permId: string) => {
    const current = new Set(role.permissions.map((p) => p.permission.id));
    if (current.has(permId)) {
      current.delete(permId);
    } else {
      current.add(permId);
    }
    await rbacApi.updateRolePermissions(role.id, Array.from(current));
    await loadAll();
  };

  const toggleInnerModuleRow = async (
    role: RoleWithPermissions,
    rowPermIds: string[],
  ) => {
    const current = new Set(role.permissions.map((p) => p.permission.id));
    const allChecked = rowPermIds.every((id) => current.has(id));
    for (const id of rowPermIds) {
      if (allChecked) current.delete(id);
      else current.add(id);
    }
    await rbacApi.updateRolePermissions(role.id, Array.from(current));
    await loadAll();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await rbacApi.createUser({
        username: newUsername.trim(),
        fullName: newFullName.trim(),
        email: newEmail.trim() || undefined,
        mobile: newMobile.trim() || undefined,
        roleId: newUserRoleId,
        pin: newUserPin.trim(),
      });
      setNewUsername('');
      setNewFullName('');
      setNewEmail('');
      setNewMobile('');
      setNewUserPin('');
      setUserDrawerOpen(false);
      setMessage('User created and role assigned.');
      await loadAll();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const handleChangeUserRole = async (userId: string, roleId: string) => {
    await rbacApi.updateUser(userId, { roleId });
    setMessage('User role updated.');
    await loadAll();
  };

  const handleToggleUserActive = async (u: ManagedUser) => {
    await rbacApi.updateUser(u.id, { isActive: !u.isActive });
    setMessage(`User "${u.username}" ${u.isActive ? 'deactivated' : 'activated'}.`);
    await loadAll();
  };

  const handleResetUserPin = async (u: ManagedUser) => {
    const pin = window.prompt(`Enter new 4–6 digit PIN for ${u.fullName} (@${u.username}):`);
    if (!pin || !/^\d{4,6}$/.test(pin.trim())) {
      if (pin !== null) setMessage('PIN must be 4 to 6 digits.');
      return;
    }
    await rbacApi.updateUser(u.id, { pin: pin.trim() });
    setMessage(`PIN updated for @${u.username}.`);
  };

  const handleDeleteUser = async (u: ManagedUser) => {
    try {
      await rbacApi.deleteUser(u.id);
      setMessage(`User @${u.username} deleted.`);
      await loadAll();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Unable to delete user.');
    }
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0];

  const matrixRows = React.useMemo(() => {
    const grouped = new Map<
      string,
      {
        mainModule: string;
        innerModule: string;
        actions: Partial<Record<(typeof MATRIX_ACTIONS)[number], PermissionItem>>;
      }
    >();
    for (const perm of permissions) {
      const mainModule = perm.mainModule || 'General';
      const innerModule = perm.innerModule || perm.module;
      const mapKey = `${mainModule}:::${innerModule}`;
      if (!grouped.has(mapKey)) {
        grouped.set(mapKey, { mainModule, innerModule, actions: {} });
      }
      const actionKey = perm.action.toUpperCase() as (typeof MATRIX_ACTIONS)[number];
      if (MATRIX_ACTIONS.includes(actionKey)) {
        grouped.get(mapKey)!.actions[actionKey] = perm;
      }
    }
    return Array.from(grouped.values());
  }, [permissions]);

  const handleRevokeSession = async (id: string) => {
    await authApi.revokeSession(id);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {mode === 'rbac'
            ? 'Role-Based Access Control (RBAC)'
            : mode === 'users'
              ? 'User Management'
              : mode === 'settings'
                ? 'Application Settings & Device Sessions'
                : 'Security Settings, Dynamic RBAC & Device Sessions'}
        </h2>
        <p className="text-sm text-slate-500">
          {mode === 'rbac'
            ? 'Define roles and configure View, Edit, Delete, Export & Download permissions.'
            : mode === 'users'
              ? 'Create user accounts, assign roles, manage PINs, and control account status.'
              : 'Configure inactivity auto-lock, teacher attendance rules (IST), paid leave policy, and device sessions.'}
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      {showSettings && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'autolock', label: 'Auto-Lock Security' },
            { id: 'rules', label: 'Teacher Attendance Rules' },
            { id: 'leave', label: 'Paid Leave Policy' },
            { id: 'email', label: 'Email Settings' },
            { id: 'sms', label: 'SMS Settings' },
            { id: 'sessions', label: 'Device Sessions' },
          ].map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={settingsTab === t.id ? 'primary' : 'outline'}
              onClick={() =>
                setSettingsTab(
                  t.id as 'autolock' | 'rules' | 'leave' | 'email' | 'sms' | 'sessions',
                )
              }
            >
              {t.label}
            </Button>
          ))}
        </div>
      )}

      {/* Session Inactivity Configuration */}
      {showSettings && settingsTab === 'autolock' && (
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Session Inactivity Auto-Lock</h3>
            <p className="text-xs text-slate-500">
              Enable or disable automatic logout after inactivity on both Admin Portal and Mobile App.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              checked={idleEnabled}
              onChange={(e) => setIdleEnabled(e.target.checked)}
            />
            {idleEnabled ? 'Auto-Lock Enabled' : 'Auto-Lock Disabled'}
          </label>
        </div>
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
              disabled={!idleEnabled}
              onChange={(e) => setIdleInput(e.target.value)}
            />
          </div>
          <Button onClick={handleSaveIdleTimeout}>
            <Save className="h-4 w-4" />
            Save Auto-Lock Setting
          </Button>
        </div>
        <div className="text-xs text-slate-500">
          Loaded settings count: {settings.length} (Late rules & biometric thresholds seeded in database).
        </div>
      </Card>

      )}

      {/* Teacher Attendance Rules (Asia/Kolkata) */}
      {showSettings && settingsTab === 'rules' && (
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Teacher Attendance Rules (IST • Asia/Kolkata)
          </h3>
          <p className="text-xs text-slate-500">
            Configure reporting time, grace cut-off, school closing, half-day threshold, and late arrival penalty.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Reporting Time (24h HH:mm)
            </label>
            <Input type="time" value={reportingTime} onChange={(e) => setReportingTime(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Grace-Period Cut-off
            </label>
            <Input type="time" value={graceCutoffTime} onChange={(e) => setGraceCutoffTime(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              School Closing Time
            </label>
            <Input type="time" value={closingTime} onChange={(e) => setClosingTime(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Half-Day Departure Threshold
            </label>
            <Input type="time" value={halfDayThreshold} onChange={(e) => setHalfDayThreshold(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Late Penalty Count (Lates)
            </label>
            <Input
              type="number"
              min={1}
              max={31}
              value={latePenaltyThreshold}
              onChange={(e) => setLatePenaltyThreshold(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Deduction Days per Penalty
            </label>
            <Input
              type="number"
              step="0.5"
              min={0}
              max={5}
              value={latePenaltyDeductionDays}
              onChange={(e) => setLatePenaltyDeductionDays(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Weekly Holiday
            </label>
            <Input value={weeklyHoliday} onChange={(e) => setWeeklyHoliday(e.target.value.toUpperCase())} />
          </div>
          <div className="flex items-end">
            <Button onClick={handleSaveTeacherRules} className="w-full">
              <Save className="h-4 w-4" />
              Save Teacher Rules
            </Button>
          </div>
        </div>
      </Card>
      )}

      {/* Teacher Monthly Paid Leave Policy */}
      {showSettings && settingsTab === 'leave' && (
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Teacher Monthly Paid Leave Policy
          </h3>
          <p className="text-xs text-slate-500">
            Only Admin-approved leaves from the Leave Planner count as Paid Leave up to this monthly limit.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-56">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Paid Leaves Allowed / Month
            </label>
            <Input
              type="number"
              min={0}
              max={31}
              step="0.5"
              value={monthlyPaidLeaves}
              onChange={(e) => setMonthlyPaidLeaves(e.target.value)}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={carryForward}
              onChange={(e) => setCarryForward(e.target.checked)}
            />
            Carry Forward Unused
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={sandwichRule}
              onChange={(e) => setSandwichRule(e.target.checked)}
            />
            Sandwich Leave Rule
          </label>
          <Button onClick={handleSaveLeavePolicy}>
            <Save className="h-4 w-4" />
            Save Leave Policy
          </Button>
        </div>
      </Card>
      )}

      {showRbac && (
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Role-Based Permissions Matrix
              </h3>
              <p className="text-xs text-slate-500">
                Select a Role and configure View, Edit, Delete, Export &amp; Download per module.
              </p>
            </div>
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

        <div className="flex flex-wrap items-center gap-2">
          {roles.map((r) => {
            const active = selectedRole?.id === r.id;
            return (
              <div
                key={r.id}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                onClick={() => setSelectedRoleId(r.id)}
              >
                <span>{r.name}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                  {r._count?.users ?? 0} users
                </span>
                {!r.isSystem && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRole(r);
                    }}
                    className="text-red-500 hover:text-red-700"
                    title="Delete custom role"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {selectedRole && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="p-3 font-semibold">Main Module</th>
                  <th className="p-3 font-semibold">Inner Module</th>
                  {MATRIX_ACTIONS.map((act) => (
                    <th key={act} className="p-3 text-center font-semibold">
                      {act[0] + act.slice(1).toLowerCase()}
                    </th>
                  ))}
                  <th className="p-3 text-center font-semibold">All</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixRows.map((row, idx) => {
                  const prevMain = idx > 0 ? matrixRows[idx - 1].mainModule : null;
                  const showMain = prevMain !== row.mainModule;
                  const rowPermIds = MATRIX_ACTIONS.map((a) => row.actions[a]?.id).filter(
                    (id): id is string => Boolean(id),
                  );
                  const rolePermSet = new Set(
                    selectedRole.permissions.map((p) => p.permission.id),
                  );
                  const allRowChecked =
                    rowPermIds.length > 0 && rowPermIds.every((id) => rolePermSet.has(id));

                  return (
                    <tr
                      key={`${row.mainModule}-${row.innerModule}`}
                      className={showMain ? 'border-t-2 border-slate-200' : ''}
                    >
                      <td className="p-3 font-semibold text-slate-900 bg-slate-50/50">
                        {showMain ? row.mainModule : ''}
                      </td>
                      <td className="p-3 font-medium text-slate-800">{row.innerModule}</td>
                      {MATRIX_ACTIONS.map((action) => {
                        const perm = row.actions[action];
                        if (!perm) {
                          return (
                            <td key={action} className="p-3 text-center text-slate-300">
                              —
                            </td>
                          );
                        }
                        const checked = rolePermSet.has(perm.id);
                        return (
                          <td key={action} className="p-3 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRolePermission(selectedRole, perm.id)}
                              className="h-4 w-4 accent-blue-600 cursor-pointer"
                            />
                          </td>
                        );
                      })}
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={allRowChecked}
                          onChange={() => toggleInnerModuleRow(selectedRole, rowPermIds)}
                          className="h-4 w-4 accent-amber-500 cursor-pointer"
                          title="Toggle all permissions for this module"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      )}

      {showUsers && (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">Users Directory</h3>
              <p className="text-xs text-slate-500">
                Assign roles, manage PINs, and control Admin Portal &amp; Mobile App access.
              </p>
            </div>
          </div>
          <Button size="sm" onClick={() => setUserDrawerOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Add User
          </Button>
        </div>

        {userDrawerOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setUserDrawerOpen(false)}
            />
            <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Add New User</h3>
                  <p className="text-xs text-slate-500">
                    Create an account and assign its Role &amp; 4–6 digit PIN.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUserDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form
                onSubmit={handleCreateUser}
                className="flex-1 space-y-4 overflow-y-auto p-5"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Username *
                  </label>
                  <Input
                    placeholder="e.g. teacher1"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Full Name *
                  </label>
                  <Input
                    placeholder="e.g. Arti Sharma"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Mobile
                  </label>
                  <Input
                    placeholder="10-digit mobile"
                    value={newMobile}
                    onChange={(e) => setNewMobile(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Assign Role *
                  </label>
                  <select
                    value={newUserRoleId}
                    onChange={(e) => setNewUserRoleId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    required
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    PIN (4–6 digits) *
                  </label>
                  <Input
                    placeholder="e.g. 0000"
                    value={newUserPin}
                    onChange={(e) => setNewUserPin(e.target.value)}
                    pattern="\d{4,6}"
                    required
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setUserDrawerOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1">
                    <UserPlus className="h-4 w-4" />
                    Create User
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        <DataTable
          rows={users}
          keyExtractor={(u) => u.id}
          totalLabel="Total Users"
          columns={[
            {
              key: 'user',
              header: 'User',
              render: (u) => (
                <div>
                  <div className="font-medium text-slate-900">{u.fullName}</div>
                  <div className="text-xs text-slate-500">
                    @{u.username} {u.mobile ? `• ${u.mobile}` : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'role',
              header: 'Assigned Role',
              render: (u) => (
                <select
                  value={u.roleId}
                  onChange={(e) => handleChangeUserRole(u.id, e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (u) => (
                <button
                  type="button"
                  onClick={() => handleToggleUserActive(u)}
                  className="cursor-pointer"
                >
                  <Badge tone={u.isActive ? 'green' : 'red'}>
                    {u.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </Badge>
                </button>
              ),
              footerSummary: (list) =>
                `Active: ${list.filter((x) => x.isActive).length} | Inactive: ${
                  list.filter((x) => !x.isActive).length
                }`,
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (u) => (
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleResetUserPin(u)}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Reset PIN
                  </Button>
                  {u.username !== 'admin' && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-600"
                      onClick={() => handleDeleteUser(u)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
      )}

      {showSettings && settingsTab === 'email' && (
        <NotificationsPage embeddedChannel="EMAIL" />
      )}

      {showSettings && settingsTab === 'sms' && (
        <NotificationsPage embeddedChannel="SMS" />
      )}

      {/* Active Device Sessions with Bottom Total Footer */}
      {showSettings && settingsTab === 'sessions' && (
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
              render: (s) => formatDateTimeDDMMYY24(s.lastActivityAt),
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
      )}
    </div>
  );
};
