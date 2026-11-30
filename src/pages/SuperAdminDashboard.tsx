import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Palette,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { UiCustomizationSettings } from '../components/customization/UiCustomizationSettings.tsx';
import { DashboardLayout, type NavItem } from '../components/layout/DashboardLayout.tsx';
import { BulkImportModal, CsvExportButton } from '../components/ui/BulkCsvTools.tsx';
import { DataTable, type ColumnDef } from '../components/ui/DataTable.tsx';
import { ConfirmDialog, Modal } from '../components/ui/Modal.tsx';
import { StatusText } from '../components/ui/StatusText.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiFetch } from '../lib/api.ts';
import type { CsvColumnDef } from '../lib/csv.ts';
import { BRAND_COLOR_PRESETS } from '../lib/uiRegistry.ts';
import type {
  ActivityLogRecord,
  OrganizationRecord,
  PlatformUserRecord,
  RoleName,
  RoleRecord,
  SubscriptionPlanRecord,
  SubscriptionRecord,
} from '../types/index.ts';
import { ProfilePage } from './ProfilePage.tsx';

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Platform Overview', icon: LayoutDashboard },
  { id: 'organizations', label: 'Institutions', icon: Building2 },
  { id: 'users', label: 'Platform Users & Roles', icon: Users },
  { id: 'subscriptions', label: 'Subscriptions & Plans', icon: CreditCard },
  { id: 'ui-customization', label: 'UI Customization', icon: Palette },
  { id: 'activity', label: 'Platform Logs', icon: Activity },
];

export function SuperAdminDashboard() {
  const { user: currentUser, addToast } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    totalOrganizations: 0,
    totalUsers: 0,
    activeOrganizations: 0,
    pendingApprovals: 0,
    activeSubscriptions: 0,
    expiredSubscriptions: 0,
  });
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [users, setUsers] = useState<PlatformUserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [platformLogs, setPlatformLogs] = useState<ActivityLogRecord[]>([]);

  // Filters
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState('all');
  const [orgTypeFilter, setOrgTypeFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userOrgFilter, setUserOrgFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [subTab, setSubTab] = useState<'orgs' | 'plans'>('orgs');
  const [subSearch, setSubSearch] = useState('');

  // Org Modals
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<OrganizationRecord | null>(null);
  const [orgBulkOpen, setOrgBulkOpen] = useState(false);
  const [orgForm, setOrgForm] = useState({
    name: '',
    code: '',
    email: '',
    phone: '',
    address: '',
    institutionType: 'school' as 'school' | 'college' | 'madrasa' | 'other',
    website: '',
    logoUrl: '',
    brandColor: '#1d4ed8',
    status: 'active' as 'active' | 'inactive',
    planId: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
  });
  const [orgDetailData, setOrgDetailData] = useState<{
    organization: OrganizationRecord;
    subscription: SubscriptionRecord | null;
    users: Array<{ id: number; full_name: string; email: string; status: string; role_display: string }>;
    totalUsers: number;
  } | null>(null);
  const [deleteOrgTarget, setDeleteOrgTarget] = useState<OrganizationRecord | null>(null);

  // User Modals
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PlatformUserRecord | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'org_owner' as RoleName,
    organizationId: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [resetPasswordTarget, setResetPasswordTarget] = useState<PlatformUserRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<PlatformUserRecord | null>(null);

  // Subscription Modals
  const [assignSubTarget, setAssignSubTarget] = useState<SubscriptionRecord | null>(null);
  const [assignSubForm, setAssignSubForm] = useState({
    planId: '',
    status: 'active',
    startDate: '',
    expiryDate: '',
  });

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanRecord | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    description: '',
    monthlyPrice: '1500',
    yearlyPrice: '15000',
    maxUsers: '500',
    maxStudents: '400',
    maxTeachers: '40',
    durationDays: '30',
    status: 'active' as 'active' | 'inactive',
  });

  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewRes, orgsRes, usersRes, rolesRes, plansRes, subsRes, logsRes] = await Promise.all([
        apiFetch<{ stats: typeof stats }>('/api/super-admin/overview'),
        apiFetch<{ organizations: OrganizationRecord[] }>('/api/super-admin/organizations'),
        apiFetch<{ users: PlatformUserRecord[] }>('/api/super-admin/users'),
        apiFetch<{ roles: RoleRecord[] }>('/api/super-admin/roles'),
        apiFetch<{ plans: SubscriptionPlanRecord[] }>('/api/super-admin/plans'),
        apiFetch<{ subscriptions: SubscriptionRecord[] }>('/api/super-admin/subscriptions'),
        apiFetch<{ logs: ActivityLogRecord[] }>('/api/super-admin/activity-logs'),
      ]);
      setStats(overviewRes.stats);
      setOrganizations(orgsRes.organizations);
      setUsers(usersRes.users);
      setRoles(rolesRes.roles);
      setPlans(plansRes.plans);
      setSubscriptions(subsRes.subscriptions);
      setPlatformLogs(logsRes.logs);
    } catch (err) {
      addToast('error', 'Failed to load platform data', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredOrgs = organizations.filter((o) => {
    const q = orgSearch.toLowerCase().trim();
    const matchesQ =
      !q || o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q) || o.email.toLowerCase().includes(q);
    const matchesStatus = orgStatusFilter === 'all' || o.status === orgStatusFilter;
    const matchesType = orgTypeFilter === 'all' || o.institution_type === orgTypeFilter;
    return matchesQ && matchesStatus && matchesType;
  });

  const filteredUsers = users.filter((u) => {
    const q = userSearch.toLowerCase().trim();
    const matchesQ =
      !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.organization_name || '').toLowerCase().includes(q);
    const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    const matchesOrg =
      userOrgFilter === 'all' ||
      (userOrgFilter === 'platform' ? !u.organization_id : String(u.organization_id) === userOrgFilter);
    const matchesStatus = userStatusFilter === 'all' || u.status === userStatusFilter;
    return matchesQ && matchesRole && matchesOrg && matchesStatus;
  });

  const filteredSubs = subscriptions.filter((s) => {
    const q = subSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      (s.organization_name || '').toLowerCase().includes(q) ||
      (s.organization_code || '').toLowerCase().includes(q) ||
      (s.plan_name || '').toLowerCase().includes(q)
    );
  });

  const openCreateOrg = () => {
    setEditingOrg(null);
    const trialPlan = plans.find((p) => p.name.toLowerCase() === 'trial') || plans[0];
    setOrgForm({
      name: '',
      code: '',
      email: '',
      phone: '',
      address: '',
      institutionType: 'school',
      website: '',
      logoUrl: '',
      brandColor: '#1d4ed8',
      status: 'active',
      planId: trialPlan ? String(trialPlan.id) : '',
      ownerName: '',
      ownerEmail: '',
      ownerPassword: '',
    });
    setOrgModalOpen(true);
  };

  const openEditOrg = (org: OrganizationRecord) => {
    setEditingOrg(org);
    setOrgForm({
      name: org.name,
      code: org.code,
      email: org.email,
      phone: org.phone || '',
      address: org.address || '',
      institutionType: org.institution_type || 'school',
      website: org.website || '',
      logoUrl: org.logo_url || '',
      brandColor: org.brand_color || '#1d4ed8',
      status: org.status,
      planId: org.plan_id ? String(org.plan_id) : '',
      ownerName: '',
      ownerEmail: '',
      ownerPassword: '',
    });
    setOrgModalOpen(true);
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type.toLowerCase())) {
      addToast('error', 'Unsupported Logo Format', 'Please upload a PNG, JPG, WebP, or GIF image.');
      return;
    }
    if (file.size > 500 * 1024) {
      addToast('error', 'Logo File Too Large', 'Please choose an image smaller than 500 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOrgForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const openOrgDetails = async (org: OrganizationRecord) => {
    try {
      const detail = await apiFetch<typeof orgDetailData>(`/api/super-admin/organizations/${org.id}`);
      setOrgDetailData(detail);
    } catch (err) {
      addToast('error', 'Failed to load details', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanBrandColor = /^#[0-9a-fA-F]{6}$/.test(orgForm.brandColor.trim())
        ? orgForm.brandColor.trim().toLowerCase()
        : '#1d4ed8';

      if (editingOrg) {
        await apiFetch(`/api/super-admin/organizations/${editingOrg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: orgForm.name,
            code: orgForm.code,
            email: orgForm.email,
            phone: orgForm.phone,
            address: orgForm.address,
            institutionType: orgForm.institutionType,
            website: orgForm.website,
            logoUrl: orgForm.logoUrl,
            brandColor: cleanBrandColor,
            status: orgForm.status,
          }),
        });
        addToast('success', 'Institution updated', `${orgForm.name} saved.`);
      } else {
        await apiFetch('/api/super-admin/organizations', {
          method: 'POST',
          body: JSON.stringify({
            name: orgForm.name,
            code: orgForm.code || undefined,
            email: orgForm.email,
            phone: orgForm.phone,
            address: orgForm.address,
            institutionType: orgForm.institutionType,
            website: orgForm.website,
            logoUrl: orgForm.logoUrl,
            brandColor: cleanBrandColor,
            status: orgForm.status,
            planId: orgForm.planId ? Number(orgForm.planId) : undefined,
            ownerName: orgForm.ownerName.trim() || undefined,
            ownerEmail: orgForm.ownerEmail.trim() || undefined,
            ownerPassword: orgForm.ownerPassword || undefined,
          }),
        });
        addToast('success', 'Institution created', `${orgForm.name} is provisioned.`);
      }
      setOrgModalOpen(false);
      await loadAll();
    } catch (err) {
      addToast('error', 'Save failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOrgStatus = async (org: OrganizationRecord) => {
    const nextStatus = org.status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/super-admin/organizations/${org.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, approvalStatus: 'approved' }),
      });
      addToast('success', 'Institution status updated', `${org.name} is now ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      addToast('error', 'Update failed', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleDeleteOrg = async () => {
    if (!deleteOrgTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/super-admin/organizations/${deleteOrgTarget.id}`, { method: 'DELETE' });
      addToast('success', 'Institution deleted', `${deleteOrgTarget.name} was removed.`);
      setDeleteOrgTarget(null);
      await loadAll();
    } catch (err) {
      addToast('error', 'Delete failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      fullName: '',
      email: '',
      password: '',
      role: 'org_owner',
      organizationId: organizations[0] ? String(organizations[0].id) : '',
      status: 'active',
    });
    setUserModalOpen(true);
  };

  const openEditUser = (u: PlatformUserRecord) => {
    setEditingUser(u);
    setUserForm({
      fullName: u.full_name,
      email: u.email,
      password: '',
      role: u.role,
      organizationId: u.organization_id ? String(u.organization_id) : '',
      status: u.status,
    });
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        await apiFetch(`/api/super-admin/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: userForm.fullName,
            email: userForm.email,
            role: userForm.role,
            organizationId: userForm.role === 'super_admin' ? null : Number(userForm.organizationId),
            status: userForm.status,
          }),
        });
        addToast('success', 'User updated', `${userForm.fullName} updated.`);
      } else {
        await apiFetch('/api/super-admin/users', {
          method: 'POST',
          body: JSON.stringify({
            fullName: userForm.fullName,
            email: userForm.email,
            password: userForm.password,
            role: userForm.role,
            organizationId: userForm.role === 'super_admin' ? null : Number(userForm.organizationId),
            status: userForm.status,
          }),
        });
        addToast('success', 'User created', `${userForm.fullName} added.`);
      }
      setUserModalOpen(false);
      await loadAll();
    } catch (err) {
      addToast('error', 'Failed to save user', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserStatus = async (u: PlatformUserRecord) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/super-admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      addToast('success', 'User status updated', `${u.full_name} is now ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      addToast('error', 'Failed to update status', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/super-admin/users/${resetPasswordTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      });
      addToast('success', 'Password reset', `Password updated for ${resetPasswordTarget.full_name}.`);
      setResetPasswordTarget(null);
      setResetPasswordVal('');
    } catch (err) {
      addToast('error', 'Reset failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/super-admin/users/${deleteUserTarget.id}`, { method: 'DELETE' });
      addToast('success', 'User deleted', `${deleteUserTarget.full_name} removed.`);
      setDeleteUserTarget(null);
      await loadAll();
    } catch (err) {
      addToast('error', 'Delete failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openAssignSub = (s: SubscriptionRecord) => {
    setAssignSubTarget(s);
    const defaultPlanId = s.plan_id ? String(s.plan_id) : plans[0] ? String(plans[0].id) : '';
    const today = new Date().toISOString().slice(0, 10);
    setAssignSubForm({
      planId: defaultPlanId,
      status: s.subscription_status || 'active',
      startDate: s.start_date || today,
      expiryDate: s.expiry_date || '',
    });
  };

  const handleSaveOrgSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSubTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/super-admin/organizations/${assignSubTarget.organization_id}/subscription`, {
        method: 'PUT',
        body: JSON.stringify({
          planId: Number(assignSubForm.planId),
          status: assignSubForm.status,
          startDate: assignSubForm.startDate,
          expiryDate: assignSubForm.expiryDate || undefined,
        }),
      });
      addToast('success', 'Subscription updated', `Updated subscription for ${assignSubTarget.organization_name}.`);
      setAssignSubTarget(null);
      await loadAll();
    } catch (err) {
      addToast('error', 'Update failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      description: '',
      monthlyPrice: '2500',
      yearlyPrice: '25000',
      maxUsers: '600',
      maxStudents: '500',
      maxTeachers: '50',
      durationDays: '30',
      status: 'active',
    });
    setPlanModalOpen(true);
  };

  const openEditPlan = (p: SubscriptionPlanRecord) => {
    setEditingPlan(p);
    setPlanForm({
      name: p.name,
      description: p.description,
      monthlyPrice: String(p.monthly_price),
      yearlyPrice: String(p.yearly_price ?? p.monthly_price * 10),
      maxUsers: String(p.max_users),
      maxStudents: String(p.max_students ?? 300),
      maxTeachers: String(p.max_teachers ?? 40),
      durationDays: String(p.duration_days),
      status: p.status,
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: planForm.name,
        description: planForm.description,
        monthlyPrice: Number(planForm.monthlyPrice),
        yearlyPrice: Number(planForm.yearlyPrice),
        maxUsers: Number(planForm.maxUsers),
        maxStudents: Number(planForm.maxStudents),
        maxTeachers: Number(planForm.maxTeachers),
        durationDays: Number(planForm.durationDays),
        status: planForm.status,
      };
      if (editingPlan) {
        await apiFetch(`/api/super-admin/plans/${editingPlan.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Plan updated', `${planForm.name} saved.`);
      } else {
        await apiFetch('/api/super-admin/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Plan created', `${planForm.name} added.`);
      }
      setPlanModalOpen(false);
      await loadAll();
    } catch (err) {
      addToast('error', 'Save failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const orgColumns: ColumnDef<OrganizationRecord>[] = [
    {
      key: 'name',
      header: 'Institution',
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.logo_url ? (
            <img
              src={r.logo_url}
              alt={r.name}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-md object-cover border border-slate-200 bg-white shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-md text-white flex items-center justify-center text-xs font-bold shrink-0"
              style={{ backgroundColor: r.brand_color || '#1d4ed8' }}
            >
              {r.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="font-medium text-slate-900 truncate">{r.name}</p>
              <span
                title={`Brand color: ${r.brand_color || '#1d4ed8'}`}
                className="w-2.5 h-2.5 rounded-sm border border-black/15 shrink-0"
                style={{ backgroundColor: r.brand_color || '#1d4ed8' }}
              />
            </div>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{r.code}</span> · <span className="capitalize">{r.institution_type || 'school'}</span> · {r.email}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Subscription',
      render: (r) => (
        <div>
          <p className="text-sm font-medium text-slate-800">{r.plan_name || 'Unassigned'}</p>
          <div className="mt-0.5">
            <StatusText status={r.subscription_status || 'inactive'} />
          </div>
        </div>
      ),
    },
    {
      key: 'users',
      header: 'Accounts',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-slate-800">
          {r.user_count ?? 0}
          {r.max_users ? <span className="text-slate-400"> / {r.max_users}</span> : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusText status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openOrgDetails(r)}
            title="View governance details"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEditOrg(r)}
            title="Edit institution"
            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleToggleOrgStatus(r)}
            className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
          >
            {r.status === 'active' ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => setDeleteOrgTarget(r)}
            title="Delete institution"
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const userColumns: ColumnDef<PlatformUserRecord>[] = [
    {
      key: 'name',
      header: 'User',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (r) => <span className="text-xs font-medium text-slate-800">{r.role_display}</span>,
    },
    {
      key: 'org',
      header: 'Institution',
      render: (r) =>
        r.organization_name ? (
          <div>
            <p className="text-sm text-slate-800">{r.organization_name}</p>
            <p className="text-xs font-mono text-slate-400">{r.organization_code}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-500">Platform Global</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusText status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openEditUser(r)}
            title="Edit user"
            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setResetPasswordTarget(r);
              setResetPasswordVal('');
            }}
            title="Reset password"
            className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          {r.id !== currentUser?.id && (
            <>
              <button
                type="button"
                onClick={() => handleToggleUserStatus(r)}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
              >
                {r.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteUserTarget(r)}
                title="Delete user"
                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const subColumns: ColumnDef<SubscriptionRecord>[] = [
    {
      key: 'org',
      header: 'Institution',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.organization_name}</p>
          <p className="text-xs font-mono text-slate-500">{r.organization_code}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.plan_name || 'No Plan'}</p>
          {r.monthly_price !== null && (
            <p className="text-xs font-mono tabular-nums text-slate-500">
              ৳{Number(r.monthly_price).toLocaleString()}/mo · Max {r.max_users} users
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Term',
      render: (r) => (
        <span className="text-xs font-mono tabular-nums text-slate-600">
          {r.start_date || '—'} → {r.expiry_date || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusText status={r.subscription_status || 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => openAssignSub(r)}
          className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap"
        >
          Manage Subscription
        </button>
      ),
    },
  ];

  const logColumns: ColumnDef<ActivityLogRecord>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (r) => <span className="text-xs font-mono tabular-nums text-slate-500">{r.created_at}</span>,
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (r) => (
        <div>
          <p className="text-sm font-medium text-slate-900">{r.actor_name}</p>
          <p className="text-xs text-slate-500 capitalize">{r.actor_role.replace('_', ' ')}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (r) => <span className="text-sm font-medium text-slate-800">{r.action}</span>,
    },
    {
      key: 'details',
      header: 'Details',
      render: (r) => <span className="text-xs text-slate-600">{r.details}</span>,
    },
  ];

  const breadcrumbCurrent =
    activeTab === 'profile'
      ? 'Personal Profile'
      : NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Overview';

  const orgExportColumns: CsvColumnDef<OrganizationRecord>[] = [
    { header: 'name', accessor: (r) => r.name },
    { header: 'code', accessor: (r) => r.code },
    { header: 'email', accessor: (r) => r.email },
    { header: 'phone', accessor: (r) => r.phone || '' },
    { header: 'address', accessor: (r) => r.address || '' },
    { header: 'institution_type', accessor: (r) => r.institution_type || 'school' },
    { header: 'website', accessor: (r) => r.website || '' },
    { header: 'status', accessor: (r) => r.status },
    { header: 'plan_name', accessor: (r) => r.plan_name || '' },
    { header: 'user_count', accessor: (r) => r.user_count ?? 0 },
  ];

  const headerAction =
    activeTab === 'organizations' ? (
      <div className="flex flex-wrap items-center gap-2">
        <CsvExportButton
          filename="institutions-export.csv"
          columns={orgExportColumns}
          rows={filteredOrgs}
        />
        <button
          type="button"
          onClick={() => setOrgBulkOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Bulk Import</span>
        </button>
        <button
          type="button"
          onClick={openCreateOrg}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Institution</span>
        </button>
      </div>
    ) : activeTab === 'users' ? (
      <button
        type="button"
        onClick={openCreateUser}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Create User</span>
      </button>
    ) : activeTab === 'subscriptions' && subTab === 'plans' ? (
      <button
        type="button"
        onClick={openCreatePlan}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Create Plan</span>
      </button>
    ) : null;

  return (
    <DashboardLayout
      navItems={NAV_ITEMS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      breadcrumbSection="Super Admin"
      breadcrumbCurrent={breadcrumbCurrent}
      headerAction={headerAction}
    >
      {activeTab === 'profile' ? (
        <ProfilePage />
      ) : activeTab === 'organizations' ? (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Registered Institutions</h1>
            <p className="text-sm text-slate-500 mt-1">
              Provision, inspect, activate, or deactivate Schools, Colleges, and Madrasas while keeping institution student/financial data isolated.
            </p>
          </div>

          <DataTable
            data={filteredOrgs}
            columns={orgColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={orgSearch}
            onSearchChange={setOrgSearch}
            searchPlaceholder="Search institutions by name, code, or email..."
            filters={
              <>
                <select
                  value={orgTypeFilter}
                  onChange={(e) => setOrgTypeFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Types</option>
                  <option value="school">School</option>
                  <option value="college">College</option>
                  <option value="madrasa">Madrasa</option>
                  <option value="other">Other</option>
                </select>
                <select
                  value={orgStatusFilter}
                  onChange={(e) => setOrgStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            emptyTitle="No institutions found"
            emptyDescription="Create an educational institution to provision its workspace."
            emptyAction={
              <button
                type="button"
                onClick={openCreateOrg}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Institution</span>
              </button>
            }
          />
        </div>
      ) : activeTab === 'users' ? (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Platform Users &amp; Role Control</h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage platform-wide user accounts, 8-role assignments, institution links, and password resets.
            </p>
          </div>

          <DataTable
            data={filteredUsers}
            columns={userColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search users by name, email, or institution..."
            filters={
              <>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Roles</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.name}>
                      {role.display_name}
                    </option>
                  ))}
                </select>
                <select
                  value={userOrgFilter}
                  onChange={(e) => setUserOrgFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Institutions</option>
                  <option value="platform">Platform Global</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={String(org.id)}>
                      {org.name}
                    </option>
                  ))}
                </select>
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
          />
        </div>
      ) : activeTab === 'subscriptions' ? (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Subscriptions &amp; Plans</h1>
              <p className="text-sm text-slate-500 mt-1">
                Configure SaaS tiers in BDT (৳) with student/teacher capacity limits and manage institution subscriptions.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start">
              <button
                type="button"
                onClick={() => setSubTab('orgs')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  subTab === 'orgs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Institution Subscriptions
              </button>
              <button
                type="button"
                onClick={() => setSubTab('plans')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  subTab === 'plans' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                SaaS Plans
              </button>
            </div>
          </div>

          {subTab === 'orgs' ? (
            <DataTable
              data={filteredSubs}
              columns={subColumns}
              keyExtractor={(r) => r.organization_id}
              loading={loading}
              searchValue={subSearch}
              onSearchChange={setSubSearch}
              searchPlaceholder="Search by institution or plan..."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((p) => (
                <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{p.name}</h3>
                      <StatusText status={p.status} />
                    </div>
                    <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-3">
                      ৳{Number(p.monthly_price).toLocaleString()}
                      <span className="text-xs font-normal text-slate-500"> / mo</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1">{p.description || 'Standard SaaS tier'}</p>

                    <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                      <div className="flex justify-between">
                        <span>Max Accounts</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900">{p.max_users}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Students / Teachers</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900">
                          {p.max_students ?? 300} / {p.max_teachers ?? 40}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Duration</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900">{p.duration_days} days</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Active Tenants</span>
                        <span className="font-mono tabular-nums font-medium text-slate-900">{p.active_org_count ?? 0}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditPlan(p)}
                    className="mt-5 w-full px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    Edit Plan
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'ui-customization' ? (
        <UiCustomizationSettings mode="super_admin" organizations={organizations} />
      ) : activeTab === 'activity' ? (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Platform Activity Logs</h1>
            <p className="text-sm text-slate-500 mt-1">
              SaaS-level institution provisioning and governance events (isolated from tenant student/financial data).
            </p>
          </div>
          <DataTable
            data={platformLogs}
            columns={logColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            emptyTitle="No platform events recorded yet"
          />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Platform Overview</h1>
              <p className="text-sm text-slate-500 mt-1">
                Multi-tenant SaaS control plane across Schools, Colleges, and Madrasas.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openCreateOrg}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Institution</span>
              </button>
              <button
                type="button"
                onClick={openCreateUser}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New User</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Institutions</span>
                <Building2 className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : stats.totalOrganizations}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Platform Accounts</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : stats.totalUsers}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Active Institutions</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : stats.activeOrganizations}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Active Subscriptions</span>
                <CreditCard className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : stats.activeSubscriptions}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Expired Subscriptions</span>
                <ShieldAlert className="w-4 h-4 text-red-600" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : stats.expiredSubscriptions}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Registered Institutions</h2>
              <button
                type="button"
                onClick={() => setActiveTab('organizations')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                Manage all institutions
              </button>
            </div>
            <DataTable
              data={organizations.slice(0, 6)}
              columns={orgColumns}
              keyExtractor={(r) => r.id}
              loading={loading}
              emptyTitle="No institutions created yet"
              emptyDescription="Create or register a school, college, or madrasa to begin."
            />
          </div>
        </div>
      )}

      {/* Create / Edit Institution Modal */}
      <Modal
        open={orgModalOpen}
        onClose={() => setOrgModalOpen(false)}
        title={editingOrg ? 'Edit Institution' : 'Create New Institution'}
      >
        <form onSubmit={handleSaveOrg} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Name</label>
              <input
                type="text"
                required
                value={orgForm.name}
                onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                placeholder="e.g., Dhaka Model High School"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Type</label>
              <select
                value={orgForm.institutionType}
                onChange={(e) => setOrgForm({ ...orgForm, institutionType: e.target.value as 'school' | 'college' | 'madrasa' | 'other' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="school">School</option>
                <option value="college">College</option>
                <option value="madrasa">Madrasa</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Code</label>
              <input
                type="text"
                value={orgForm.code}
                onChange={(e) => setOrgForm({ ...orgForm, code: e.target.value.toUpperCase() })}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Email</label>
              <input
                type="email"
                required
                value={orgForm.email}
                onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={orgForm.phone}
                onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={orgForm.address}
                onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={orgForm.status}
                onChange={(e) => setOrgForm({ ...orgForm, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            {!editingOrg && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Initial Subscription Plan</label>
                <select
                  value={orgForm.planId}
                  onChange={(e) => setOrgForm({ ...orgForm, planId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} (৳{p.monthly_price}/mo)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Institute Branding: Logo & Brand Color */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">Institute Visual Identity (Logo &amp; Brand Color)</p>
              <p className="text-[11px] text-slate-500">
                Automatically styles buttons, active menus, navigation, and headers across this institute&apos;s portal.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Institute Logo</label>
                <div className="flex items-center gap-3">
                  {orgForm.logoUrl ? (
                    <img
                      src={orgForm.logoUrl}
                      alt="Logo preview"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-md flex items-center justify-center text-white shrink-0 border border-slate-200"
                      style={{ backgroundColor: orgForm.brandColor || '#1d4ed8' }}
                    >
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Logo</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleLogoFileUpload}
                          className="sr-only"
                        />
                      </label>
                      {orgForm.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setOrgForm((prev) => ({ ...prev, logoUrl: '' }))}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-red-600 hover:bg-red-50 rounded-md"
                        >
                          <X className="w-3.5 h-3.5" />
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={orgForm.logoUrl.startsWith('data:') ? '' : orgForm.logoUrl}
                      onChange={(e) => setOrgForm((prev) => ({ ...prev, logoUrl: e.target.value }))}
                      placeholder={orgForm.logoUrl.startsWith('data:') ? 'Uploaded image file attached' : 'Or paste https:// logo URL'}
                      className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Institute Brand Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(orgForm.brandColor) ? orgForm.brandColor : '#1d4ed8'}
                    onChange={(e) => setOrgForm((prev) => ({ ...prev, brandColor: e.target.value }))}
                    className="w-10 h-9 p-0.5 border border-slate-300 rounded cursor-pointer bg-white shrink-0"
                  />
                  <input
                    type="text"
                    value={orgForm.brandColor}
                    onChange={(e) => setOrgForm((prev) => ({ ...prev, brandColor: e.target.value }))}
                    placeholder="#1d4ed8"
                    className="w-28 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                  />
                  <span
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-white rounded-md whitespace-nowrap"
                    style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(orgForm.brandColor) ? orgForm.brandColor : '#1d4ed8' }}
                  >
                    Button Preview
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {BRAND_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      title={preset.name}
                      onClick={() => setOrgForm((prev) => ({ ...prev, brandColor: preset.hex }))}
                      className={`w-5 h-5 rounded border transition-transform ${
                        orgForm.brandColor.toLowerCase() === preset.hex.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-black/15'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {!editingOrg && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">Initial Institution Owner Account (Optional)</p>
                <p className="text-[11px] text-slate-500">
                  Provision the primary Institution Owner credentials alongside the organization. Leave blank to add users later.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Owner Name</label>
                  <input
                    type="text"
                    value={orgForm.ownerName}
                    onChange={(e) => setOrgForm({ ...orgForm, ownerName: e.target.value })}
                    placeholder="Principal Name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Owner Email</label>
                  <input
                    type="email"
                    value={orgForm.ownerEmail}
                    onChange={(e) => setOrgForm({ ...orgForm, ownerEmail: e.target.value })}
                    placeholder="owner@school.edu"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Owner Password</label>
                  <input
                    type="password"
                    minLength={8}
                    value={orgForm.ownerPassword}
                    onChange={(e) => setOrgForm({ ...orgForm, ownerPassword: e.target.value })}
                    placeholder="Min 8 chars"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOrgModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60">
              {saving ? 'Saving...' : editingOrg ? 'Update Institution' : 'Create Institution'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Institution Governance Details Modal */}
      <Modal
        open={Boolean(orgDetailData)}
        onClose={() => setOrgDetailData(null)}
        title={orgDetailData?.organization.name || 'Institution Details'}
        maxWidth="lg"
      >
        {orgDetailData && (
          <div className="space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              {orgDetailData.organization.logo_url ? (
                <img
                  src={orgDetailData.organization.logo_url}
                  alt={orgDetailData.organization.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div
                  className="w-12 h-12 rounded-md text-white flex items-center justify-center text-base font-bold shrink-0"
                  style={{ backgroundColor: orgDetailData.organization.brand_color || '#1d4ed8' }}
                >
                  {orgDetailData.organization.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900">{orgDetailData.organization.name}</p>
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span>Brand Color:</span>
                  <span
                    className="inline-block w-3 h-3 rounded-sm border border-black/15"
                    style={{ backgroundColor: orgDetailData.organization.brand_color || '#1d4ed8' }}
                  />
                  <span className="font-mono">{orgDetailData.organization.brand_color || '#1d4ed8'}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3 text-xs">
              <div>
                <p className="text-slate-500">Code</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">{orgDetailData.organization.code}</p>
              </div>
              <div>
                <p className="text-slate-500">Type</p>
                <p className="font-medium capitalize text-slate-900 mt-0.5">{orgDetailData.organization.institution_type}</p>
              </div>
              <div>
                <p className="text-slate-500">Total Users</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">{orgDetailData.totalUsers}</p>
              </div>
              <div>
                <p className="text-slate-500">Plan</p>
                <p className="font-medium text-slate-900 mt-0.5">{orgDetailData.subscription?.plan_name || 'None'}</p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-2">Administrative Staff Contacts</h3>
              {orgDetailData.users.length === 0 ? (
                <p className="text-xs text-slate-500">No administrative accounts provisioned yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                  {orgDetailData.users.map((u) => (
                    <div key={u.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-medium text-slate-900">{u.full_name}</p>
                        <p className="text-slate-500">{u.email}</p>
                      </div>
                      <span className="font-medium text-slate-700">{u.role_display}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? 'Edit Platform User' : 'Create Platform User'}
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              required
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          {!editingUser && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value as RoleName })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={userForm.status}
                onChange={(e) => setUserForm({ ...userForm, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {userForm.role !== 'super_admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution</label>
              <select
                required
                value={userForm.organizationId}
                onChange={(e) => setUserForm({ ...userForm, organizationId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select institution</option>
                {organizations.map((org) => (
                  <option key={org.id} value={String(org.id)}>
                    {org.name} ({org.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setUserModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60">
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetPasswordTarget)}
        onClose={() => setResetPasswordTarget(null)}
        title="Reset User Password"
        maxWidth="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <p className="text-xs text-slate-600">
            Set a new password for <span className="font-semibold text-slate-900">{resetPasswordTarget?.full_name}</span>.
          </p>
          <input
            type="password"
            required
            minLength={8}
            value={resetPasswordVal}
            onChange={(e) => setResetPasswordVal(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResetPasswordTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Resetting...' : 'Reset Password'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Subscription Modal */}
      <Modal
        open={Boolean(assignSubTarget)}
        onClose={() => setAssignSubTarget(null)}
        title={`Subscription: ${assignSubTarget?.organization_name || ''}`}
      >
        <form onSubmit={handleSaveOrgSubscription} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subscription Plan</label>
              <select
                required
                value={assignSubForm.planId}
                onChange={(e) => setAssignSubForm({ ...assignSubForm, planId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name} (৳{p.monthly_price}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={assignSubForm.status}
                onChange={(e) => setAssignSubForm({ ...assignSubForm, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="expired">Expired</option>
                <option value="inactive">Inactive</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={assignSubForm.startDate}
                onChange={(e) => setAssignSubForm({ ...assignSubForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                value={assignSubForm.expiryDate}
                onChange={(e) => setAssignSubForm({ ...assignSubForm, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setAssignSubTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : 'Save Subscription'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Plan Modal */}
      <Modal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Plan Name</label>
            <input
              type="text"
              required
              value={planForm.name}
              onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly (৳ BDT)</label>
              <input
                type="number"
                required
                min="0"
                value={planForm.monthlyPrice}
                onChange={(e) => setPlanForm({ ...planForm, monthlyPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Yearly (৳ BDT)</label>
              <input
                type="number"
                required
                min="0"
                value={planForm.yearlyPrice}
                onChange={(e) => setPlanForm({ ...planForm, yearlyPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Duration (Days)</label>
              <input
                type="number"
                required
                min="1"
                value={planForm.durationDays}
                onChange={(e) => setPlanForm({ ...planForm, durationDays: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Users</label>
              <input
                type="number"
                required
                min="1"
                value={planForm.maxUsers}
                onChange={(e) => setPlanForm({ ...planForm, maxUsers: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Students</label>
              <input
                type="number"
                required
                min="1"
                value={planForm.maxStudents}
                onChange={(e) => setPlanForm({ ...planForm, maxStudents: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Teachers</label>
              <input
                type="number"
                required
                min="1"
                value={planForm.maxTeachers}
                onChange={(e) => setPlanForm({ ...planForm, maxTeachers: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setPlanModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : 'Save Plan'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteOrgTarget)}
        onClose={() => setDeleteOrgTarget(null)}
        onConfirm={handleDeleteOrg}
        title="Delete Institution"
        message={`Delete ${deleteOrgTarget?.name}? All classes, students, exams, fees, and records inside this tenant will be permanently removed.`}
        confirmLabel="Delete Institution"
        destructive
        loading={saving}
      />

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        onClose={() => setDeleteUserTarget(null)}
        onConfirm={handleDeleteUser}
        title="Delete User"
        message={`Delete ${deleteUserTarget?.full_name}?`}
        confirmLabel="Delete User"
        destructive
        loading={saving}
      />
      <BulkImportModal
        open={orgBulkOpen}
        onClose={() => setOrgBulkOpen(false)}
        title="Bulk Import Educational Institutions"
        description="Register multiple schools, colleges, or madrasas in one CSV upload, with optional primary owner credentials."
        endpoint="/api/super-admin/bulk/import-organizations"
        templateFilename="institutions-import-template.csv"
        templateHeaders={[
          'name',
          'code',
          'email',
          'phone',
          'address',
          'institution_type',
          'website',
          'status',
          'plan_name',
          'owner_name',
          'owner_email',
          'owner_password',
        ]}
        sampleRow={[
          'Greenfield Model School',
          'GFMS',
          'info@greenfield.edu.bd',
          '+8801711000111',
          'Mirpur, Dhaka',
          'school',
          'https://greenfield.edu.bd',
          'active',
          'Trial',
          'Rahim Uddin',
          'owner@greenfield.edu.bd',
          'Pass12345',
        ]}
        onSuccess={loadAll}
      />
    </DashboardLayout>
  );
}
