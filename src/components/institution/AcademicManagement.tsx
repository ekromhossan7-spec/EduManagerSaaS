import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Eye,
  KeyRound,
  Layers,
  Link2,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { BulkImportModal, CsvExportButton } from '../ui/BulkCsvTools.tsx';
import { DataTable, type ColumnDef } from '../ui/DataTable.tsx';
import { ConfirmDialog, Modal } from '../ui/Modal.tsx';
import { StatusText } from '../ui/StatusText.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useUiConfig } from '../../context/ThemeUiContext.tsx';
import { ApiError, apiFetch } from '../../lib/api.ts';
import type { CsvColumnDef } from '../../lib/csv.ts';
import type {
  AcademicSessionRecord,
  ClassRecord,
  ClassSubjectRecord,
  PlatformUserRecord,
  RoleName,
  SectionRecord,
  SubjectRecord,
} from '../../types/index.ts';

interface AcademicManagementProps {
  section: 'sessions' | 'classes' | 'subjects' | 'users' | 'guardians';
}

export function AcademicManagement({ section }: AcademicManagementProps) {
  const { user, addToast } = useAuth();
  const { t } = useUiConfig();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [classSubjects, setClassSubjects] = useState<ClassSubjectRecord[]>([]);
  const [users, setUsers] = useState<PlatformUserRecord[]>([]);
  const [guardians, setGuardians] = useState<Array<{
    id: number;
    full_name: string;
    email: string;
    status: string;
    linked_children: Array<{
      link_id: number;
      student_user_id: number;
      student_name: string;
      student_code: string;
      class_name: string;
      relationship: string;
      can_view_results: number;
      can_view_payments: number;
    }>;
  }>>([]);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userClassFilter, setUserClassFilter] = useState('all');

  // Session modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '', endDate: '', status: 'planned' });

  // Class & Section modals
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRecord | null>(null);
  const [classForm, setClassForm] = useState({
    name: '',
    code: '',
    gradeLevel: '',
    classOrder: '1',
    capacity: '60',
    teacherId: '',
    schedule: '',
    room: '',
  });
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [sectionForm, setSectionForm] = useState({ classId: '', name: '', capacity: '40' });

  // Subject & Teacher Assignment modals
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '', defaultFullMarks: '100', defaultPassMarks: '33' });
  const [assignSubjModalOpen, setAssignSubjModalOpen] = useState(false);
  const [assignSubjForm, setAssignSubjForm] = useState({
    sessionId: '',
    classId: '',
    subjectId: '',
    teacherId: '',
    fullMarks: '100',
    passMarks: '33',
    weightage: '100',
  });

  // User & Student Admission modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PlatformUserRecord | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'student' as RoleName,
    status: 'active' as 'active' | 'inactive',
    classId: '',
    sectionId: '',
    studentCode: '',
    admissionNumber: '',
    rollNumber: '',
    dateOfBirth: '',
    gender: 'Male',
    bloodGroup: '',
    birthRegNo: '',
    fatherName: '',
    fatherMobile: '',
    motherName: '',
    motherMobile: '',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
    guardianRelation: 'Father',
    presentAddress: '',
    permanentAddress: '',
    emergencyContact: '',
    previousInstitution: '',
    employeeCode: '',
    designation: 'Assistant Teacher',
    department: '',
    qualification: '',
    mobile: '',
    address: '',
  });

  // Student 360 Profile modal
  const [student360, setStudent360] = useState<{
    student: Record<string, unknown>;
    enrollments: Array<Record<string, unknown>>;
    guardians: Array<Record<string, unknown>>;
    results: Array<Record<string, unknown>>;
    dues: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [student360Tab, setStudent360Tab] = useState<'overview' | 'academic' | 'family' | 'results' | 'fees' | 'audit'>('overview');

  // Guardian link modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkForm, setLinkForm] = useState({
    guardianUserId: '',
    studentUserId: '',
    relationship: 'Father',
    canViewResults: true,
    canViewPayments: true,
  });

  const [resetPwTarget, setResetPwTarget] = useState<PlatformUserRecord | null>(null);
  const [resetPwVal, setResetPwVal] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<PlatformUserRecord | null>(null);

  // Bulk CSV modals
  const [bulkClassesOpen, setBulkClassesOpen] = useState(false);
  const [bulkSubjectsOpen, setBulkSubjectsOpen] = useState(false);
  const [bulkUsersOpen, setBulkUsersOpen] = useState(false);
  const [bulkUserKind, setBulkUserKind] = useState<'student' | 'teacher' | 'staff'>('student');

  const canManageAcademic = ['org_owner', 'org_admin', 'academic_admin'].includes(user?.primaryRole || '');
  const isOwnerOrAdmin = ['org_owner', 'org_admin'].includes(user?.primaryRole || '');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, clsRes, subjRes, usrRes, gRes] = await Promise.all([
        apiFetch<{ sessions: AcademicSessionRecord[] }>('/api/org/sessions'),
        apiFetch<{ classes: ClassRecord[]; sections: SectionRecord[] }>('/api/org/classes'),
        apiFetch<{ subjects: SubjectRecord[]; assignments: ClassSubjectRecord[] }>('/api/org/subjects'),
        apiFetch<{ users: PlatformUserRecord[] }>('/api/org/users'),
        apiFetch<{ guardians: typeof guardians }>('/api/org/guardians'),
      ]);
      setSessions(sessRes.sessions);
      setClasses(clsRes.classes);
      setSections(clsRes.sections);
      setSubjects(subjRes.subjects);
      setClassSubjects(subjRes.assignments);
      setUsers(usrRes.users);
      setGuardians(gRes.guardians);
    } catch (err) {
      addToast('error', 'Load failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const teachers = users.filter((u) => u.role === 'teacher' && u.status === 'active');
  const students = users.filter((u) => u.role === 'student');

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/org/sessions', {
        method: 'POST',
        body: JSON.stringify(sessionForm),
      });
      addToast('success', 'Session created', `${sessionForm.name} added.`);
      setSessionModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleActivateSession = async (id: number) => {
    try {
      await apiFetch(`/api/org/sessions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'active' }),
      });
      addToast('success', 'Active session updated');
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: classForm.name,
        code: classForm.code,
        gradeLevel: classForm.gradeLevel,
        classOrder: Number(classForm.classOrder),
        capacity: Number(classForm.capacity),
        teacherId: classForm.teacherId ? Number(classForm.teacherId) : null,
        schedule: classForm.schedule,
        room: classForm.room,
      };
      if (editingClass) {
        await apiFetch(`/api/org/classes/${editingClass.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        addToast('success', 'Class updated');
      } else {
        await apiFetch('/api/org/classes', { method: 'POST', body: JSON.stringify(payload) });
        addToast('success', 'Class created');
      }
      setClassModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/org/sections', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(sectionForm.classId),
          name: sectionForm.name,
          capacity: Number(sectionForm.capacity),
        }),
      });
      addToast('success', 'Section created');
      setSectionModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/org/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: subjectForm.name,
          code: subjectForm.code,
          defaultFullMarks: Number(subjectForm.defaultFullMarks),
          defaultPassMarks: Number(subjectForm.defaultPassMarks),
        }),
      });
      addToast('success', 'Subject created');
      setSubjectModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClassSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/org/class-subjects', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: assignSubjForm.sessionId ? Number(assignSubjForm.sessionId) : null,
          classId: Number(assignSubjForm.classId),
          subjectId: Number(assignSubjForm.subjectId),
          teacherId: assignSubjForm.teacherId ? Number(assignSubjForm.teacherId) : null,
          fullMarks: Number(assignSubjForm.fullMarks),
          passMarks: Number(assignSubjForm.passMarks),
          weightage: Number(assignSubjForm.weightage),
        }),
      });
      addToast('success', 'Subject & teacher assigned');
      setAssignSubjModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openCreateUserModal = (defaultRole: RoleName = 'student') => {
    setEditingUser(null);
    setUserForm({
      fullName: '',
      email: '',
      password: '',
      role: defaultRole,
      status: 'active',
      classId: classes[0] ? String(classes[0].id) : '',
      sectionId: '',
      studentCode: '',
      admissionNumber: '',
      rollNumber: '',
      dateOfBirth: '',
      gender: 'Male',
      bloodGroup: '',
      birthRegNo: '',
      fatherName: '',
      fatherMobile: '',
      motherName: '',
      motherMobile: '',
      guardianName: '',
      guardianPhone: '',
      guardianEmail: '',
      guardianRelation: 'Father',
      presentAddress: '',
      permanentAddress: '',
      emergencyContact: '',
      previousInstitution: '',
      employeeCode: '',
      designation: 'Assistant Teacher',
      department: '',
      qualification: '',
      mobile: '',
      address: '',
    });
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: PlatformUserRecord) => {
    setEditingUser(u);
    setUserForm({
      fullName: u.full_name,
      email: u.email,
      password: '',
      role: u.role,
      status: u.status,
      classId: u.class_id ? String(u.class_id) : '',
      sectionId: u.section_id ? String(u.section_id) : '',
      studentCode: u.student_code || '',
      admissionNumber: u.admission_number || '',
      rollNumber: u.roll_number || '',
      dateOfBirth: u.date_of_birth || '',
      gender: u.gender || 'Male',
      bloodGroup: u.blood_group || '',
      birthRegNo: u.birth_reg_no || '',
      fatherName: u.father_name || '',
      fatherMobile: u.father_mobile === 'Restricted' ? '' : u.father_mobile || '',
      motherName: u.mother_name || '',
      motherMobile: u.mother_mobile === 'Restricted' ? '' : u.mother_mobile || '',
      guardianName: u.guardian_name || '',
      guardianPhone: u.guardian_phone === 'Restricted' ? '' : u.guardian_phone || '',
      guardianEmail: u.guardian_email || '',
      guardianRelation: u.guardian_relation || 'Father',
      presentAddress: u.present_address === 'Restricted' ? '' : u.present_address || '',
      permanentAddress: u.permanent_address === 'Restricted' ? '' : u.permanent_address || '',
      emergencyContact: u.emergency_contact === 'Restricted' ? '' : u.emergency_contact || '',
      previousInstitution: u.previous_institution || '',
      employeeCode: u.employee_code || '',
      designation: u.designation || 'Assistant Teacher',
      department: u.department || '',
      qualification: u.qualification || '',
      mobile: u.teacher_mobile || '',
      address: u.teacher_address || '',
    });
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...userForm,
        classId: userForm.classId ? Number(userForm.classId) : null,
        sectionId: userForm.sectionId ? Number(userForm.sectionId) : null,
      };
      if (editingUser) {
        await apiFetch(`/api/org/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Account updated', `${userForm.fullName} updated.`);
      } else {
        await apiFetch('/api/org/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Account created', `${userForm.fullName} added.`);
      }
      setUserModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Save failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openStudent360Profile = async (studentId: number) => {
    try {
      const data = await apiFetch<typeof student360>(`/api/org/students/${studentId}/full-profile`);
      setStudent360Tab('overview');
      setStudent360(data);
    } catch (err) {
      addToast('error', 'Failed to load Student 360 profile', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleLinkGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/org/guardian-links', {
        method: 'POST',
        body: JSON.stringify({
          guardianUserId: Number(linkForm.guardianUserId),
          studentUserId: Number(linkForm.studentUserId),
          relationship: linkForm.relationship,
          canViewResults: linkForm.canViewResults,
          canViewPayments: linkForm.canViewPayments,
        }),
      });
      addToast('success', 'Child linked to guardian');
      setLinkModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Linking failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.toLowerCase().trim();
    const matchesQ =
      !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.student_code || '').toLowerCase().includes(q) ||
      (u.roll_number || '').toLowerCase().includes(q);
    const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    const matchesClass = userClassFilter === 'all' || String(u.class_id || '') === userClassFilter;
    return matchesQ && matchesRole && matchesClass;
  });

  const userColumns: ColumnDef<PlatformUserRecord>[] = [
    {
      key: 'name',
      header: 'Person & ID',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">
            {r.student_code ? <span className="font-mono text-slate-700">{r.student_code} · </span> : null}
            {r.employee_code ? <span className="font-mono text-slate-700">{r.employee_code} · </span> : null}
            {r.email}
          </p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (r) => <span className="text-xs font-medium text-slate-800">{r.role_display}</span>,
    },
    {
      key: 'details',
      header: 'Academic / Department',
      render: (r) =>
        r.role === 'student' ? (
          <div>
            <p className="text-sm text-slate-800">
              {r.class_name || 'Unassigned'}
              {r.section_name ? ` (${r.section_name})` : ''}
            </p>
            <p className="text-xs font-mono text-slate-500">Roll: {r.roll_number || '—'}</p>
          </div>
        ) : r.role === 'teacher' ? (
          <div>
            <p className="text-sm text-slate-800">{r.designation || 'Teacher'}</p>
            <p className="text-xs text-slate-500">{r.department || 'General'}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-500">Institution Staff / Guardian</span>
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
        <div className="inline-flex items-center gap-1">
          {r.role === 'student' && (
            <button
              type="button"
              onClick={() => openStudent360Profile(r.id)}
              title="Student 360 Profile"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>360°</span>
            </button>
          )}
          {canManageAcademic && (
            <>
              <button
                type="button"
                onClick={() => openEditUserModal(r)}
                className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetPwTarget(r);
                  setResetPwVal('');
                }}
                title="Reset password"
                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              {r.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => setDeleteUserTarget(r)}
                  title="Remove account"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  // =========================================================================
  // RENDER BY SECTION
  // =========================================================================

  if (section === 'sessions') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{t('academic.sessionsTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage academic years while keeping historical student enrollments and exam records preserved.
            </p>
          </div>
          {canManageAcademic && (
            <button
              type="button"
              onClick={() => {
                setSessionForm({ name: `${new Date().getFullYear() + 1}`, startDate: '', endDate: '', status: 'planned' });
                setSessionModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap self-start"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Session</span>
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sessions.map((s) => (
            <div key={s.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-700" />
                  <h3 className="text-base font-semibold text-slate-900">{s.name}</h3>
                </div>
                <StatusText status={s.status} />
              </div>
              <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                <p>Period: {s.start_date} → {s.end_date}</p>
                <p>Enrollments Recorded: <span className="font-mono font-medium text-slate-900">{s.enrollment_count ?? 0}</span></p>
              </div>
              {canManageAcademic && s.status !== 'active' && (
                <button
                  type="button"
                  onClick={() => handleActivateSession(s.id)}
                  className="w-full py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                >
                  Set as Active Session
                </button>
              )}
            </div>
          ))}
        </div>

        <Modal open={sessionModalOpen} onClose={() => setSessionModalOpen(false)} title="Create Academic Session" maxWidth="sm">
          <form onSubmit={handleSaveSession} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Session Name (e.g., 2026 or 2026-2027)</label>
              <input
                type="text"
                required
                value={sessionForm.name}
                onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={sessionForm.startDate}
                  onChange={(e) => setSessionForm({ ...sessionForm, startDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={sessionForm.endDate}
                  onChange={(e) => setSessionForm({ ...sessionForm, endDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={sessionForm.status}
                onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="planned">Planned</option>
                <option value="active">Active</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSessionModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                {saving ? 'Saving...' : 'Create Session'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  if (section === 'classes') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{t('academic.classesTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Configure academic classes, progression order, capacities, class teachers, and sections.
            </p>
          </div>
          {canManageAcademic && (
            <div className="flex flex-wrap items-center gap-2">
              <CsvExportButton
                label={t('academic.exportCsvButton')}
                filename="classes-export.csv"
                columns={[
                  { header: 'name', accessor: (c) => c.name },
                  { header: 'code', accessor: (c) => c.code },
                  { header: 'grade_level', accessor: (c) => c.grade_level || '' },
                  { header: 'class_order', accessor: (c) => c.class_order ?? 1 },
                  { header: 'capacity', accessor: (c) => c.capacity ?? 60 },
                  { header: 'schedule', accessor: (c) => c.schedule || '' },
                  { header: 'room', accessor: (c) => c.room || '' },
                  { header: 'teacher_name', accessor: (c) => c.teacher_name || '' },
                  { header: 'student_count', accessor: (c) => c.student_count ?? 0 },
                ] as CsvColumnDef<ClassRecord>[]}
                rows={classes}
              />
              <button
                type="button"
                onClick={() => setBulkClassesOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('academic.importCsvButton')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSectionForm({ classId: classes[0] ? String(classes[0].id) : '', name: 'A', capacity: '40' });
                  setSectionModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Add Section</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingClass(null);
                  setClassForm({
                    name: '',
                    code: '',
                    gradeLevel: '',
                    classOrder: String(classes.length + 1),
                    capacity: '60',
                    teacherId: '',
                    schedule: '',
                    room: '',
                  });
                  setClassModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Class</span>
              </button>
            </div>
          )}
        </div>

        <DataTable
          data={classes}
          loading={loading}
          keyExtractor={(c) => c.id}
          columns={[
            {
              key: 'order',
              header: 'Order',
              render: (c) => <span className="font-mono tabular-nums text-xs text-slate-500">#{c.class_order}</span>,
            },
            {
              key: 'name',
              header: 'Class',
              render: (c) => (
                <div>
                  <p className="font-medium text-slate-900">{c.name}</p>
                  <p className="text-xs font-mono text-slate-500">{c.code} · {c.grade_level || 'Standard'}</p>
                </div>
              ),
            },
            {
              key: 'sections',
              header: 'Sections',
              render: (c) => {
                const classSecs = sections.filter((s) => s.class_id === c.id);
                return classSecs.length > 0 ? (
                  <span className="text-xs text-slate-700">{classSecs.map((s) => s.name).join(', ')}</span>
                ) : (
                  <span className="text-xs text-slate-400">None</span>
                );
              },
            },
            {
              key: 'teacher',
              header: 'Class Teacher',
              render: (c) => <span className="text-sm text-slate-800">{c.teacher_name || 'Unassigned'}</span>,
            },
            {
              key: 'students',
              header: 'Students / Cap',
              align: 'right',
              render: (c) => (
                <span className="font-mono tabular-nums text-slate-800">
                  {c.student_count ?? 0} / {c.capacity ?? 60}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (c) =>
                canManageAcademic ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingClass(c);
                      setClassForm({
                        name: c.name,
                        code: c.code,
                        gradeLevel: c.grade_level || '',
                        classOrder: String(c.class_order ?? 1),
                        capacity: String(c.capacity ?? 60),
                        teacherId: c.teacher_id ? String(c.teacher_id) : '',
                        schedule: c.schedule || '',
                        room: c.room || '',
                      });
                      setClassModalOpen(true);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                  >
                    Edit
                  </button>
                ) : null,
            },
          ]}
        />

        <Modal open={classModalOpen} onClose={() => setClassModalOpen(false)} title={editingClass ? 'Edit Class' : 'Create Class'}>
          <form onSubmit={handleSaveClass} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class Name</label>
                <input
                  type="text"
                  required
                  value={classForm.name}
                  onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="e.g., Class 6 / Alim 1st Year"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class Code</label>
                <input
                  type="text"
                  required
                  value={classForm.code}
                  onChange={(e) => setClassForm({ ...classForm, code: e.target.value.toUpperCase() })}
                  placeholder="e.g., CLS-06"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Order</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={classForm.classOrder}
                  onChange={(e) => setClassForm({ ...classForm, classOrder: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={classForm.capacity}
                  onChange={(e) => setClassForm({ ...classForm, capacity: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
                <input
                  type="text"
                  value={classForm.room}
                  onChange={(e) => setClassForm({ ...classForm, room: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classForm.teacherId}
                onChange={(e) => setClassForm({ ...classForm, teacherId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.full_name} ({t.employee_code || t.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setClassModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                {saving ? 'Saving...' : 'Save Class'}
              </button>
            </div>
          </form>
        </Modal>

        <Modal open={sectionModalOpen} onClose={() => setSectionModalOpen(false)} title="Add Section" maxWidth="sm">
          <form onSubmit={handleSaveSection} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                required
                value={sectionForm.classId}
                onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section Name</label>
                <input
                  type="text"
                  required
                  value={sectionForm.name}
                  onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                  placeholder="A / Morning"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
                <input
                  type="number"
                  required
                  value={sectionForm.capacity}
                  onChange={(e) => setSectionForm({ ...sectionForm, capacity: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSectionModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                Add Section
              </button>
            </div>
          </form>
        </Modal>

        <BulkImportModal
          open={bulkClassesOpen}
          onClose={() => setBulkClassesOpen(false)}
          title="Bulk Import Classes"
          description="Create or update multiple classes using a CSV spreadsheet."
          endpoint="/api/org/bulk/import-classes"
          templateFilename="classes-import-template.csv"
          templateHeaders={['name', 'code', 'grade_level', 'class_order', 'capacity', 'schedule', 'room']}
          sampleRow={['Class 7', 'CLS-07', 'Secondary', '7', '60', 'Sun-Thu 08:30-13:30', 'Room 204']}
          onSuccess={loadData}
        />
      </div>
    );
  }

  if (section === 'subjects') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{t('academic.subjectsTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Define subjects with default full/pass marks and assign teachers per class and academic session.
            </p>
          </div>
          {canManageAcademic && (
            <div className="flex flex-wrap items-center gap-2">
              <CsvExportButton
                label={t('academic.exportCsvButton')}
                filename="subjects-export.csv"
                columns={[
                  { header: 'name', accessor: (s) => s.name },
                  { header: 'code', accessor: (s) => s.code },
                  { header: 'default_full_marks', accessor: (s) => s.default_full_marks },
                  { header: 'default_pass_marks', accessor: (s) => s.default_pass_marks },
                ] as CsvColumnDef<SubjectRecord>[]}
                rows={subjects}
              />
              <button
                type="button"
                onClick={() => setBulkSubjectsOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('academic.importCsvButton')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubjectForm({ name: '', code: '', defaultFullMarks: '100', defaultPassMarks: '33' });
                  setSubjectModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Create Subject</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const activeSess = sessions.find((s) => s.status === 'active') || sessions[0];
                  setAssignSubjForm({
                    sessionId: activeSess ? String(activeSess.id) : '',
                    classId: classes[0] ? String(classes[0].id) : '',
                    subjectId: subjects[0] ? String(subjects[0].id) : '',
                    teacherId: teachers[0] ? String(teachers[0].id) : '',
                    fullMarks: '100',
                    passMarks: '33',
                    weightage: '100',
                  });
                  setAssignSubjModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Teacher to Subject</span>
              </button>
            </div>
          )}
        </div>

        <DataTable
          data={classSubjects}
          loading={loading}
          keyExtractor={(r) => r.id}
          columns={[
            {
              key: 'class',
              header: 'Class',
              render: (r) => <span className="font-medium text-slate-900">{r.class_name}</span>,
            },
            {
              key: 'subject',
              header: 'Subject',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.subject_name}</p>
                  <p className="text-xs font-mono text-slate-500">{r.subject_code}</p>
                </div>
              ),
            },
            {
              key: 'teacher',
              header: 'Assigned Teacher',
              render: (r) => <span className="text-sm text-slate-800">{r.teacher_name || 'Unassigned'}</span>,
            },
            {
              key: 'marks',
              header: 'Full / Pass Marks',
              align: 'right',
              render: (r) => (
                <span className="font-mono tabular-nums text-slate-800">
                  {r.full_marks} / {r.pass_marks}
                </span>
              ),
            },
            {
              key: 'session',
              header: 'Session',
              render: (r) => <span className="text-xs text-slate-600">{r.session_name || 'All'}</span>,
            },
          ]}
          emptyTitle="No class subject assignments yet"
          emptyDescription="Create subjects and link them to classes and teachers so teachers can enter marks and assignments."
        />

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Institution Subject Catalog ({subjects.length})</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {subjects.map((sub) => (
              <div key={sub.id} className="border border-slate-200 rounded-md p-3">
                <p className="text-sm font-medium text-slate-900">{sub.name}</p>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {sub.code} · Full {sub.default_full_marks} / Pass {sub.default_pass_marks}
                </p>
              </div>
            ))}
          </div>
        </div>

        <Modal open={subjectModalOpen} onClose={() => setSubjectModalOpen(false)} title="Create Subject" maxWidth="sm">
          <form onSubmit={handleSaveSubject} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={subjectForm.name}
                onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                placeholder="e.g., Mathematics / Quran & Tajweed"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={subjectForm.code}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value.toUpperCase() })}
                placeholder="MATH-101"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Default Full Marks</label>
                <input
                  type="number"
                  required
                  value={subjectForm.defaultFullMarks}
                  onChange={(e) => setSubjectForm({ ...subjectForm, defaultFullMarks: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Default Pass Marks</label>
                <input
                  type="number"
                  required
                  value={subjectForm.defaultPassMarks}
                  onChange={(e) => setSubjectForm({ ...subjectForm, defaultPassMarks: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSubjectModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                Create Subject
              </button>
            </div>
          </form>
        </Modal>

        <Modal open={assignSubjModalOpen} onClose={() => setAssignSubjModalOpen(false)} title="Assign Subject & Teacher to Class">
          <form onSubmit={handleSaveClassSubject} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session</label>
                <select
                  value={assignSubjForm.sessionId}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, sessionId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                <select
                  required
                  value={assignSubjForm.classId}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, classId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  required
                  value={assignSubjForm.subjectId}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, subjectId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={String(sub.id)}>{sub.name} ({sub.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
                <select
                  value={assignSubFormOrTeacher(assignSubjForm.teacherId)}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, teacherId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Unassigned</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={String(t.id)}>{t.full_name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Marks</label>
                <input
                  type="number"
                  required
                  value={assignSubjForm.fullMarks}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, fullMarks: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pass Marks</label>
                <input
                  type="number"
                  required
                  value={assignSubjForm.passMarks}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, passMarks: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Weightage %</label>
                <input
                  type="number"
                  required
                  value={assignSubjForm.weightage}
                  onChange={(e) => setAssignSubjForm({ ...assignSubjForm, weightage: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignSubjModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                Save Assignment
              </button>
            </div>
          </form>
        </Modal>

        <BulkImportModal
          open={bulkSubjectsOpen}
          onClose={() => setBulkSubjectsOpen(false)}
          title="Bulk Import Subjects"
          description="Add or update multiple subjects in your institution catalog."
          endpoint="/api/org/bulk/import-subjects"
          templateFilename="subjects-import-template.csv"
          templateHeaders={['name', 'code', 'default_full_marks', 'default_pass_marks']}
          sampleRow={['Physics', 'PHY-101', '100', '33']}
          onSuccess={loadData}
        />
      </div>
    );
  }

  if (section === 'guardians') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{t('academic.guardiansTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Create Guardian accounts and link one or multiple children with results and fee payment visibility controls.
            </p>
          </div>
          {canManageAcademic && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateUserModal('guardian')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Create Guardian</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLinkForm({
                    guardianUserId: guardians[0] ? String(guardians[0].id) : '',
                    studentUserId: students[0] ? String(students[0].id) : '',
                    relationship: 'Father',
                    canViewResults: true,
                    canViewPayments: true,
                  });
                  setLinkModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Student to Guardian</span>
              </button>
            </div>
          )}
        </div>

        <DataTable
          data={guardians}
          loading={loading}
          keyExtractor={(g) => g.id}
          columns={[
            {
              key: 'guardian',
              header: 'Guardian Account',
              render: (g) => (
                <div>
                  <p className="font-medium text-slate-900">{g.full_name}</p>
                  <p className="text-xs text-slate-500">{g.email}</p>
                </div>
              ),
            },
            {
              key: 'children',
              header: 'Linked Students',
              render: (g) =>
                g.linked_children.length === 0 ? (
                  <span className="text-xs text-slate-400">No children linked</span>
                ) : (
                  <div className="space-y-1">
                    {g.linked_children.map((c) => (
                      <div key={c.link_id} className="text-xs text-slate-700">
                        <span className="font-medium text-slate-900">{c.student_name}</span>{' '}
                        <span className="font-mono text-slate-500">({c.student_code})</span> · {c.class_name || 'Unassigned'} · {c.relationship}
                      </div>
                    ))}
                  </div>
                ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (g) => <StatusText status={g.status} />,
            },
          ]}
          emptyTitle="No guardian accounts yet"
          emptyDescription="Create a guardian account and link it to their child's student ID."
        />

        <Modal open={linkModalOpen} onClose={() => setLinkModalOpen(false)} title="Link Student to Guardian" maxWidth="sm">
          <form onSubmit={handleLinkGuardian} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian</label>
              <select
                required
                value={linkForm.guardianUserId}
                onChange={(e) => setLinkForm({ ...linkForm, guardianUserId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select guardian</option>
                {guardians.map((g) => (
                  <option key={g.id} value={String(g.id)}>{g.full_name} ({g.email})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={linkForm.studentUserId}
                onChange={(e) => setLinkForm({ ...linkForm, studentUserId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select student</option>
                {students.map((st) => (
                  <option key={st.id} value={String(st.id)}>
                    {st.full_name} ({st.student_code}) - {st.class_name || 'No class'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Relationship</label>
              <input
                type="text"
                value={linkForm.relationship}
                onChange={(e) => setLinkForm({ ...linkForm, relationship: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={linkForm.canViewResults}
                  onChange={(e) => setLinkForm({ ...linkForm, canViewResults: e.target.checked })}
                />
                <span>Allow viewing published exam results</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={linkForm.canViewPayments}
                  onChange={(e) => setLinkForm({ ...linkForm, canViewPayments: e.target.checked })}
                />
                <span>Allow viewing fee dues &amp; making online payments</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setLinkModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
                Save Link
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // Default section === 'users' (Staff, Teachers, Student Admissions & Student 360)
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{t('academic.usersTitle')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            Admit students with permanent IDs and full family records, manage teachers, and inspect 360° student profiles.
          </p>
        </div>
        {canManageAcademic && (
          <div className="flex flex-wrap items-center gap-2">
            <CsvExportButton
              label={t('academic.exportCsvButton')}
              filename="institution-users-export.csv"
              columns={[
                { header: 'full_name', accessor: (u) => u.full_name },
                { header: 'email', accessor: (u) => u.email },
                { header: 'role', accessor: (u) => u.role },
                { header: 'status', accessor: (u) => u.status },
                { header: 'student_code', accessor: (u) => u.student_code || '' },
                { header: 'class_code', accessor: (u) => u.class_code || '' },
                { header: 'class_name', accessor: (u) => u.class_name || '' },
                { header: 'section_name', accessor: (u) => u.section_name || '' },
                { header: 'roll_number', accessor: (u) => u.roll_number || '' },
                { header: 'gender', accessor: (u) => u.gender || '' },
                { header: 'guardian_name', accessor: (u) => u.guardian_name || '' },
                { header: 'guardian_phone', accessor: (u) => u.guardian_phone || '' },
                { header: 'employee_code', accessor: (u) => u.employee_code || '' },
                { header: 'designation', accessor: (u) => u.designation || '' },
                { header: 'department', accessor: (u) => u.department || '' },
              ] as CsvColumnDef<PlatformUserRecord>[]}
              rows={filteredUsers}
            />
            <button
              type="button"
              onClick={() => {
                setBulkUserKind('student');
                setBulkUsersOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('academic.importCsvButton')}</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateUserModal('teacher')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Add Teacher / Staff</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateUserModal('student')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Admit Student</span>
            </button>
          </div>
        )}
      </div>

      <DataTable
        data={filteredUsers}
        columns={userColumns}
        keyExtractor={(r) => r.id}
        loading={loading}
        searchValue={userSearch}
        onSearchChange={setUserSearch}
        searchPlaceholder="Search by name, email, student ID, or roll number..."
        filters={
          <>
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
              <option value="guardian">Guardians</option>
              <option value="academic_admin">Academic Admin</option>
              <option value="accountant">Accountant</option>
              <option value="org_admin">Institution Admin</option>
              <option value="org_owner">Owner</option>
            </select>
            <select
              value={userClassFilter}
              onChange={(e) => setUserClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
          </>
        }
      />

      {/* Full Admission / Staff Create & Edit Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit Account: ${editingUser.full_name}` : 'Create Institution Account'}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            {!editingUser ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder="Min 8 chars"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            ) : (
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
            )}
          </div>

          {!editingUser && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value as RoleName })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="guardian">Guardian</option>
                  {isOwnerOrAdmin && <option value="academic_admin">Academic Admin</option>}
                  {isOwnerOrAdmin && <option value="accountant">Accountant</option>}
                  {isOwnerOrAdmin && <option value="org_admin">Institution Admin</option>}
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
          )}

          {userForm.role === 'teacher' && (
            <div className="pt-3 border-t border-slate-100 grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employee Code</label>
                <input
                  type="text"
                  value={userForm.employeeCode}
                  onChange={(e) => setUserForm({ ...userForm, employeeCode: e.target.value })}
                  placeholder="Auto if blank"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                <input
                  type="text"
                  value={userForm.designation}
                  onChange={(e) => setUserForm({ ...userForm, designation: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  value={userForm.department}
                  onChange={(e) => setUserForm({ ...userForm, department: e.target.value })}
                  placeholder="Science / Humanities"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
                <input
                  type="text"
                  value={userForm.qualification}
                  onChange={(e) => setUserForm({ ...userForm, qualification: e.target.value })}
                  placeholder="M.Sc, B.Ed"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                <input
                  type="text"
                  value={userForm.mobile}
                  onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={userForm.address}
                  onChange={(e) => setUserForm({ ...userForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
          )}

          {userForm.role === 'student' && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <p className="text-xs font-semibold text-slate-800">Academic &amp; Admission Info</p>
              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                  <select
                    value={userForm.classId}
                    onChange={(e) => setUserForm({ ...userForm, classId: e.target.value, sectionId: '' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Select class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={String(c.id)}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                  <select
                    value={userForm.sectionId}
                    onChange={(e) => setUserForm({ ...userForm, sectionId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">None</option>
                    {sections
                      .filter((s) => String(s.class_id) === userForm.classId)
                      .map((s) => (
                        <option key={s.id} value={String(s.id)}>{s.name}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Permanent Student ID</label>
                  <input
                    type="text"
                    value={userForm.studentCode}
                    onChange={(e) => setUserForm({ ...userForm, studentCode: e.target.value })}
                    placeholder="Auto if blank"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
                  <input
                    type="text"
                    value={userForm.rollNumber}
                    onChange={(e) => setUserForm({ ...userForm, rollNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={userForm.dateOfBirth}
                    onChange={(e) => setUserForm({ ...userForm, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                  <select
                    value={userForm.gender}
                    onChange={(e) => setUserForm({ ...userForm, gender: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Blood Group</label>
                  <input
                    type="text"
                    value={userForm.bloodGroup}
                    onChange={(e) => setUserForm({ ...userForm, bloodGroup: e.target.value })}
                    placeholder="O+ / A+"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Birth Reg No</label>
                  <input
                    type="text"
                    value={userForm.birthRegNo}
                    onChange={(e) => setUserForm({ ...userForm, birthRegNo: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <p className="text-xs font-semibold text-slate-800 pt-1">Parents &amp; Guardian Details</p>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Father Name</label>
                  <input
                    type="text"
                    value={userForm.fatherName}
                    onChange={(e) => setUserForm({ ...userForm, fatherName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mother Name</label>
                  <input
                    type="text"
                    value={userForm.motherName}
                    onChange={(e) => setUserForm({ ...userForm, motherName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone</label>
                  <input
                    type="text"
                    value={userForm.guardianPhone}
                    onChange={(e) => setUserForm({ ...userForm, guardianPhone: e.target.value })}
                    placeholder="+880 1XXX-XXXXXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Present Address</label>
                  <input
                    type="text"
                    value={userForm.presentAddress}
                    onChange={(e) => setUserForm({ ...userForm, presentAddress: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Permanent Address</label>
                  <input
                    type="text"
                    value={userForm.permanentAddress}
                    onChange={(e) => setUserForm({ ...userForm, permanentAddress: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setUserModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60">
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student 360° Profile Modal */}
      <Modal
        open={Boolean(student360)}
        onClose={() => setStudent360(null)}
        title={`Student 360° Profile: ${String(student360?.student?.full_name || '')}`}
        description={`Permanent ID: ${String(student360?.student?.student_code || '')} · Admission: ${String(student360?.student?.admission_number || '')}`}
        maxWidth="xl"
      >
        {student360 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md">
              {(canManageAcademic
                ? (['overview', 'academic', 'family', 'results', 'fees', 'audit'] as const)
                : (['overview', 'academic', 'family', 'results', 'fees'] as const)
              ).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStudent360Tab(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded capitalize ${
                    student360Tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'fees' ? 'Fees & Payments' : t === 'audit' ? 'Audit Trail' : t}
                </button>
              ))}
            </div>

            {student360Tab === 'overview' && (
              <div className="grid sm:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-md p-4 text-xs">
                <div>
                  <p className="text-slate-500">Current Class / Roll</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {String(student360.student.class_name || 'Unassigned')} · Roll {String(student360.student.roll_number || '—')}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Date of Birth / Gender</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {String(student360.student.date_of_birth || '—')} · {String(student360.student.gender || '—')}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Blood Group / Birth Reg</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {String(student360.student.blood_group || '—')} · {String(student360.student.birth_reg_no || '—')}
                  </p>
                </div>
                <div className="sm:col-span-3">
                  <p className="text-slate-500">Present Address</p>
                  <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.present_address || '—')}</p>
                </div>
              </div>
            )}

            {student360Tab === 'academic' && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                {student360.enrollments.length === 0 ? (
                  <p className="p-4 text-slate-500">No session enrollment history recorded yet.</p>
                ) : (
                  student360.enrollments.map((en, i) => (
                    <div key={i} className="px-4 py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">Session {String(en.session_name)} — {String(en.class_name)}</p>
                        <p className="text-slate-500">Roll: {String(en.roll_number || '—')}</p>
                      </div>
                      <StatusText status={String(en.status)} />
                    </div>
                  ))
                )}
              </div>
            )}

            {student360Tab === 'family' && (
              <div className="space-y-3 text-xs">
                <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-md p-4">
                  <div>
                    <p className="text-slate-500">Father</p>
                    <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.father_name || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Mother</p>
                    <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.mother_name || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Guardian Contact</p>
                    <p className="font-mono text-slate-900 mt-0.5">{String(student360.student.guardian_phone || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Linked Guardian Accounts</p>
                    <p className="font-medium text-slate-900 mt-0.5">{student360.guardians.length} account(s)</p>
                  </div>
                </div>
              </div>
            )}

            {student360Tab === 'results' && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                {student360.results.length === 0 ? (
                  <p className="p-4 text-slate-500">No examination results generated yet.</p>
                ) : (
                  student360.results.map((res, i) => (
                    <div key={i} className="px-4 py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">{String(res.examination_name)} ({String(res.session_name)})</p>
                        <p className="text-slate-500 tabular-nums">
                          Score: {String(res.total_obtained)}/{String(res.total_full)} ({String(res.percentage)}%) · GPA {String(res.gpa)} ({String(res.grade)})
                        </p>
                      </div>
                      <StatusText status={String(res.pass_fail)} />
                    </div>
                  ))
                )}
              </div>
            )}

            {student360Tab === 'fees' && (
              <div className="space-y-3 text-xs">
                <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                  {student360.dues.length === 0 ? (
                    <p className="p-4 text-slate-500">No fee dues recorded.</p>
                  ) : (
                    student360.dues.map((d, i) => (
                      <div key={i} className="px-4 py-2.5 flex items-center justify-between">
                        <div>
                          <p className="font-medium text-slate-900">{String(d.fee_name)} ({String(d.billing_period)})</p>
                          <p className="text-slate-500 tabular-nums">Amount: ৳{Number(d.amount).toLocaleString()} · Paid: ৳{Number(d.paid_amount).toLocaleString()}</p>
                        </div>
                        <StatusText status={String(d.status)} />
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {student360Tab === 'audit' && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                {student360.auditLogs.length === 0 ? (
                  <p className="p-4 text-slate-500">No audit history for this student.</p>
                ) : (
                  student360.auditLogs.map((l, i) => (
                    <div key={i} className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">
                        {String(l.action_type)} · {String(l.field_name)} ({String(l.actor_name)})
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {String(l.previous_value || '—')} → {String(l.new_value || '—')} · {String(l.created_at)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(resetPwTarget)} onClose={() => setResetPwTarget(null)} title="Reset Account Password" maxWidth="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!resetPwTarget) return;
            setSaving(true);
            try {
              await apiFetch(`/api/org/users/${resetPwTarget.id}/reset-password`, {
                method: 'POST',
                body: JSON.stringify({ newPassword: resetPwVal }),
              });
              addToast('success', 'Password reset');
              setResetPwTarget(null);
            } catch (err) {
              addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <p className="text-xs text-slate-600">Set new password for {resetPwTarget?.full_name}.</p>
          <input
            type="password"
            required
            minLength={8}
            value={resetPwVal}
            onChange={(e) => setResetPwVal(e.target.value)}
            placeholder="Min 8 chars"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetPwTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              Reset
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        onClose={() => setDeleteUserTarget(null)}
        onConfirm={async () => {
          if (!deleteUserTarget) return;
          setSaving(true);
          try {
            await apiFetch(`/api/org/users/${deleteUserTarget.id}`, { method: 'DELETE' });
            addToast('success', 'User removed');
            setDeleteUserTarget(null);
            await loadData();
          } catch (err) {
            addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title="Remove User Account"
        message={`Remove ${deleteUserTarget?.full_name} from your institution?`}
        confirmLabel="Remove"
        destructive
        loading={saving}
      />
      <BulkImportModal
        open={bulkUsersOpen}
        onClose={() => setBulkUsersOpen(false)}
        title="Bulk Import Students, Teachers & Staff"
        description="Import multiple student admissions or teacher/staff accounts in a single CSV upload. Plan user seat limits apply."
        endpoint="/api/org/bulk/import-users"
        templateFilename={
          bulkUserKind === 'student' ? 'students-import-template.csv' : 'teachers-import-template.csv'
        }
        templateHeaders={
          bulkUserKind === 'student'
            ? [
                'full_name',
                'email',
                'password',
                'class_code',
                'section_name',
                'roll_number',
                'gender',
                'guardian_name',
                'guardian_phone',
                'present_address',
              ]
            : ['full_name', 'email', 'password', 'role', 'employee_code', 'designation', 'department', 'mobile']
        }
        sampleRow={
          bulkUserKind === 'student'
            ? [
                'Nusrat Jahan',
                'nusrat.st@school.edu.bd',
                'Student123',
                classes[0]?.code || 'CLS-06',
                'A',
                '12',
                'Female',
                'Kamal Hossain',
                '01711000222',
                'Dhaka',
              ]
            : [
                'Tariqul Islam',
                'tariqul.t@school.edu.bd',
                'Teacher123',
                'teacher',
                'EMP-102',
                'Senior Lecturer',
                'Science',
                '01811000333',
              ]
        }
        extraPayload={{ kind: bulkUserKind }}
        extraContent={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-700">Import Type:</span>
            {(['student', 'teacher', 'staff'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setBulkUserKind(k)}
                className={`px-3 py-1 text-xs font-medium rounded border transition-colors capitalize ${
                  bulkUserKind === k
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {k === 'staff' ? 'Admin / Accountant Staff' : `${k}s`}
              </button>
            ))}
          </div>
        }
        onSuccess={loadData}
      />
    </div>
  );
}

function assignSubFormOrTeacher(val: string): string {
  return val || '';
}
