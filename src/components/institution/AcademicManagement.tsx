import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Eye,
  KeyRound,
  Layers,
  Link2,
  Pencil,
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

export type AcademicSection =
  | 'sessions'
  | 'classes'
  | 'sections'
  | 'subjects'
  | 'teacher-assignments'
  | 'user-management'
  | 'add-teacher-staff'
  | 'student-admission'
  | 'student-info'
  | 'admission-management'
  | 'guardians'
  | 'users';

interface AcademicManagementProps {
  section: AcademicSection;
}

const SUBJECT_TYPE_LABELS: Record<string, string> = {
  compulsory: 'Compulsory',
  elective: 'Elective',
  optional: 'Optional',
  practical: 'Practical',
  religious: 'Religious',
};

const STAFF_ROLES: RoleName[] = ['teacher', 'accountant', 'academic_admin', 'org_admin', 'org_owner'];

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
  const [guardians, setGuardians] = useState<
    Array<{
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
    }>
  >([]);

  // Section filters
  const [sectionSearch, setSectionSearch] = useState('');
  const [sectionClassFilter, setSectionClassFilter] = useState('all');

  // Subject filters
  const [subjectSearch, setSubjectSearch] = useState('');
  const [subjectClassFilter, setSubjectClassFilter] = useState('all');
  const [subjectStatusFilter, setSubjectStatusFilter] = useState('all');

  // Teacher Assignment filters
  const [assignSearch, setAssignSearch] = useState('');
  const [assignClassFilter, setAssignClassFilter] = useState('all');

  // User & Student filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [userClassFilter, setUserClassFilter] = useState('all');
  const [userSectionFilter, setUserSectionFilter] = useState('all');

  // Session modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '', endDate: '', status: 'planned' });

  // Class modal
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
    status: 'active' as 'active' | 'inactive',
  });

  // Section modal & delete
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionRecord | null>(null);
  const [sectionForm, setSectionForm] = useState({ classId: '', name: '', capacity: '40' });
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<SectionRecord | null>(null);

  // Subject modal, details & delete
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectRecord | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    name: '',
    code: '',
    subjectType: 'compulsory',
    classId: '',
    defaultFullMarks: '100',
    defaultPassMarks: '33',
    status: 'active' as 'active' | 'inactive',
  });
  const [viewSubjectTarget, setViewSubjectTarget] = useState<SubjectRecord | null>(null);
  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<SubjectRecord | null>(null);

  // Teacher Assignment modal & delete
  const [assignSubjModalOpen, setAssignSubjModalOpen] = useState(false);
  const [editingAssign, setEditingAssign] = useState<ClassSubjectRecord | null>(null);
  const [assignSubjForm, setAssignSubjForm] = useState({
    sessionId: '',
    classId: '',
    sectionId: '',
    subjectId: '',
    teacherId: '',
    fullMarks: '100',
    passMarks: '33',
    weightage: '100',
  });
  const [deleteAssignTarget, setDeleteAssignTarget] = useState<ClassSubjectRecord | null>(null);

  // User & Student Admission modal + User details
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PlatformUserRecord | null>(null);
  const [lockRoleToStudent, setLockRoleToStudent] = useState(false);
  const [viewUserTarget, setViewUserTarget] = useState<PlatformUserRecord | null>(null);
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
  const [bulkLockKind, setBulkLockKind] = useState(false);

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

  // Reset per-section transient filters when switching menus
  useEffect(() => {
    setUserSearch('');
    setUserRoleFilter('all');
    setUserStatusFilter('all');
    setUserClassFilter('all');
    setUserSectionFilter('all');
  }, [section]);

  const teachers = useMemo(
    () => users.filter((u) => u.role === 'teacher' && u.status === 'active'),
    [users]
  );
  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);
  const staffAndTeachers = useMemo(
    () => users.filter((u) => STAFF_ROLES.includes(u.role)),
    [users]
  );

  // -------------------------------------------------------------------------
  // Handlers: Sessions, Classes, Sections
  // -------------------------------------------------------------------------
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
        status: classForm.status,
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

  const handleToggleClassStatus = async (c: ClassRecord) => {
    const nextStatus = (c.status || 'active') === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/org/classes/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      addToast('success', 'Class status updated', `${c.name} is now ${nextStatus}.`);
      await loadData();
    } catch (err) {
      addToast('error', 'Update failed', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        classId: Number(sectionForm.classId),
        name: sectionForm.name,
        capacity: Number(sectionForm.capacity),
      };
      if (editingSection) {
        await apiFetch(`/api/org/sections/${editingSection.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Section updated');
      } else {
        await apiFetch('/api/org/sections', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Section created');
      }
      setSectionModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Handlers: Subjects & Teacher Assignments
  // -------------------------------------------------------------------------
  const openCreateSubjectModal = () => {
    setEditingSubject(null);
    setSubjectForm({
      name: '',
      code: '',
      subjectType: 'compulsory',
      classId: '',
      defaultFullMarks: '100',
      defaultPassMarks: '33',
      status: 'active',
    });
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (sub: SubjectRecord) => {
    setEditingSubject(sub);
    setSubjectForm({
      name: sub.name || '',
      code: sub.code || '',
      subjectType: sub.subject_type || 'compulsory',
      classId: sub.class_id ? String(sub.class_id) : '',
      defaultFullMarks: String(sub.default_full_marks ?? 100),
      defaultPassMarks: String(sub.default_pass_marks ?? 33),
      status: sub.status === 'inactive' ? 'inactive' : 'active',
    });
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim().toUpperCase(),
        subjectType: subjectForm.subjectType,
        classId: subjectForm.classId ? Number(subjectForm.classId) : null,
        defaultFullMarks: Number(subjectForm.defaultFullMarks),
        defaultPassMarks: Number(subjectForm.defaultPassMarks),
        status: subjectForm.status,
      };
      if (editingSubject) {
        await apiFetch(`/api/org/subjects/${editingSubject.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Subject updated', `${payload.name} saved.`);
      } else {
        await apiFetch('/api/org/subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Subject created', `${payload.name} added.`);
      }
      setSubjectModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openCreateAssignModal = () => {
    setEditingAssign(null);
    const activeSess = sessions.find((s) => s.status === 'active') || sessions[0];
    setAssignSubjForm({
      sessionId: activeSess ? String(activeSess.id) : '',
      classId: classes[0] ? String(classes[0].id) : '',
      sectionId: '',
      subjectId: subjects[0] ? String(subjects[0].id) : '',
      teacherId: teachers[0] ? String(teachers[0].id) : '',
      fullMarks: '100',
      passMarks: '33',
      weightage: '100',
    });
    setAssignSubjModalOpen(true);
  };

  const openEditAssignModal = (cs: ClassSubjectRecord) => {
    setEditingAssign(cs);
    setAssignSubjForm({
      sessionId: cs.session_id ? String(cs.session_id) : '',
      classId: String(cs.class_id),
      sectionId: cs.section_id ? String(cs.section_id) : '',
      subjectId: String(cs.subject_id),
      teacherId: cs.teacher_id ? String(cs.teacher_id) : '',
      fullMarks: String(cs.full_marks ?? 100),
      passMarks: String(cs.pass_marks ?? 33),
      weightage: String(cs.weightage ?? 100),
    });
    setAssignSubjModalOpen(true);
  };

  const handleSaveClassSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        sessionId: assignSubjForm.sessionId ? Number(assignSubjForm.sessionId) : null,
        classId: Number(assignSubjForm.classId),
        sectionId: assignSubjForm.sectionId ? Number(assignSubjForm.sectionId) : null,
        subjectId: Number(assignSubjForm.subjectId),
        teacherId: assignSubjForm.teacherId ? Number(assignSubjForm.teacherId) : null,
        fullMarks: Number(assignSubjForm.fullMarks),
        passMarks: Number(assignSubjForm.passMarks),
        weightage: Number(assignSubjForm.weightage),
      };
      if (editingAssign) {
        await apiFetch(`/api/org/class-subjects/${editingAssign.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Teacher assignment updated');
      } else {
        await apiFetch('/api/org/class-subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Subject & teacher assigned');
      }
      setAssignSubjModalOpen(false);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Handlers: Users, Staff, Students & Guardians
  // -------------------------------------------------------------------------
  const openCreateUserModal = (defaultRole: RoleName = 'student', options?: { lockStudent?: boolean }) => {
    setEditingUser(null);
    setLockRoleToStudent(Boolean(options?.lockStudent));
    setUserForm({
      fullName: '',
      email: '',
      password: '',
      role: defaultRole,
      status: 'active',
      classId: defaultRole === 'student' && classes[0] ? String(classes[0].id) : '',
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
      designation: defaultRole === 'teacher' ? 'Assistant Teacher' : '',
      department: '',
      qualification: '',
      mobile: '',
      address: '',
    });
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: PlatformUserRecord, options?: { lockStudent?: boolean }) => {
    setEditingUser(u);
    setLockRoleToStudent(Boolean(options?.lockStudent));
    setUserForm({
      fullName: u.full_name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'student',
      status: u.status || 'active',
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
      mobile: u.mobile || u.teacher_mobile || '',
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

  const handleToggleUserStatus = async (u: PlatformUserRecord) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      await apiFetch(`/api/org/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      addToast('success', 'Status updated', `${u.full_name} is now ${nextStatus}.`);
      await loadData();
    } catch (err) {
      addToast('error', 'Failed to update status', err instanceof ApiError ? err.message : undefined);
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

  // -------------------------------------------------------------------------
  // Filtered Collections
  // -------------------------------------------------------------------------
  const filteredSections = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    return sections.filter((s) => {
      const matchClass = sectionClassFilter === 'all' || String(s.class_id) === sectionClassFilter;
      const matchQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.class_name || '').toLowerCase().includes(q) ||
        (s.class_code || '').toLowerCase().includes(q);
      return matchClass && matchQ;
    });
  }, [sections, sectionSearch, sectionClassFilter]);

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    return subjects.filter((sub) => {
      const matchClass =
        subjectClassFilter === 'all' ||
        (subjectClassFilter === 'global' ? !sub.class_id : String(sub.class_id || '') === subjectClassFilter);
      const matchStatus = subjectStatusFilter === 'all' || (sub.status || 'active') === subjectStatusFilter;
      const matchQ =
        !q ||
        sub.name.toLowerCase().includes(q) ||
        sub.code.toLowerCase().includes(q) ||
        (sub.class_name || '').toLowerCase().includes(q);
      return matchClass && matchStatus && matchQ;
    });
  }, [subjects, subjectSearch, subjectClassFilter, subjectStatusFilter]);

  const filteredClassSubjects = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return classSubjects.filter((cs) => {
      const matchClass = assignClassFilter === 'all' || String(cs.class_id) === assignClassFilter;
      const matchQ =
        !q ||
        (cs.class_name || '').toLowerCase().includes(q) ||
        (cs.subject_name || '').toLowerCase().includes(q) ||
        (cs.subject_code || '').toLowerCase().includes(q) ||
        (cs.teacher_name || '').toLowerCase().includes(q) ||
        (cs.section_name || '').toLowerCase().includes(q);
      return matchClass && matchQ;
    });
  }, [classSubjects, assignSearch, assignClassFilter]);

  const filteredAllUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const matchQ =
        !q ||
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.mobile || u.teacher_mobile || '').toLowerCase().includes(q) ||
        (u.student_code || '').toLowerCase().includes(q) ||
        (u.employee_code || '').toLowerCase().includes(q);
      const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
      const matchStatus = userStatusFilter === 'all' || u.status === userStatusFilter;
      return matchQ && matchRole && matchStatus;
    });
  }, [users, userSearch, userRoleFilter, userStatusFilter]);

  const filteredStaffAndTeachers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return staffAndTeachers.filter((u) => {
      const matchQ =
        !q ||
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.employee_code || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q);
      const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
      const matchStatus = userStatusFilter === 'all' || u.status === userStatusFilter;
      return matchQ && matchRole && matchStatus;
    });
  }, [staffAndTeachers, userSearch, userRoleFilter, userStatusFilter]);

  const filteredStudents = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return students.filter((u) => {
      const matchQ =
        !q ||
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.student_code || '').toLowerCase().includes(q) ||
        (u.admission_number || '').toLowerCase().includes(q) ||
        (u.roll_number || '').toLowerCase().includes(q);
      const matchClass = userClassFilter === 'all' || String(u.class_id || '') === userClassFilter;
      const matchSection = userSectionFilter === 'all' || String(u.section_id || '') === userSectionFilter;
      const matchStatus = userStatusFilter === 'all' || u.status === userStatusFilter;
      return matchQ && matchClass && matchSection && matchStatus;
    });
  }, [students, userSearch, userClassFilter, userSectionFilter, userStatusFilter]);

  const canModifyTargetRole = (targetRole: RoleName) => {
    if (isOwnerOrAdmin) return true;
    return ['student', 'teacher', 'guardian'].includes(targetRole);
  };

  // -------------------------------------------------------------------------
  // Column Definitions
  // -------------------------------------------------------------------------
  const userManagementColumns: ColumnDef<PlatformUserRecord>[] = [
    {
      key: 'name',
      header: 'User Name',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500 font-mono">
            {r.student_code || r.employee_code || `USR-${r.id}`}
          </p>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email Address',
      render: (r) => <span className="text-xs text-slate-700">{r.email}</span>,
    },
    {
      key: 'mobile',
      header: 'Mobile Number',
      render: (r) => {
        const mob = r.mobile || r.teacher_mobile || (r.guardian_phone && r.guardian_phone !== 'Restricted' ? r.guardian_phone : '') || '';
        return <span className="font-mono text-xs tabular-nums text-slate-700">{mob || '—'}</span>;
      },
    },
    {
      key: 'role',
      header: 'Assigned Role',
      render: (r) => <span className="text-xs font-medium text-slate-800">{r.role_display}</span>,
    },
    {
      key: 'status',
      header: 'Account Status',
      render: (r) => <StatusText status={r.status} />,
    },
    {
      key: 'created',
      header: 'Created Date',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums text-slate-500">
          {r.created_at ? r.created_at.slice(0, 10) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setViewUserTarget(r)}
            title="View user details"
            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canManageAcademic && canModifyTargetRole(r.role) && (
            <>
              <button
                type="button"
                onClick={() => openEditUserModal(r)}
                className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap cursor-pointer"
              >
                Edit
              </button>
              {r.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => handleToggleUserStatus(r)}
                  className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap cursor-pointer"
                >
                  {r.status === 'active' ? 'Deactivate' : 'Activate'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResetPwTarget(r);
                  setResetPwVal('');
                }}
                title="Reset password"
                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              {r.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => setDeleteUserTarget(r)}
                  title="Delete user"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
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

  const staffColumns: ColumnDef<PlatformUserRecord>[] = [
    {
      key: 'name',
      header: 'Staff / Teacher',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">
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
      key: 'designation',
      header: 'Designation & Dept',
      render: (r) => (
        <div>
          <p className="text-sm text-slate-800">{r.designation || (r.role === 'teacher' ? 'Teacher' : r.role_display)}</p>
          <p className="text-xs text-slate-500">{r.department || r.qualification || '—'}</p>
        </div>
      ),
    },
    {
      key: 'mobile',
      header: 'Mobile',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums text-slate-700">
          {r.mobile || r.teacher_mobile || '—'}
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
            onClick={() => setViewUserTarget(r)}
            title="View details"
            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canManageAcademic && canModifyTargetRole(r.role) && (
            <>
              <button
                type="button"
                onClick={() => openEditUserModal(r)}
                className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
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
                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              {r.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => setDeleteUserTarget(r)}
                  title="Remove account"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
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

  const studentColumns: ColumnDef<PlatformUserRecord>[] = [
    {
      key: 'name',
      header: 'Student & ID',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">
            <span className="font-mono text-slate-700">{r.student_code || `STU-${r.id}`}</span> · {r.email}
          </p>
        </div>
      ),
    },
    {
      key: 'class',
      header: 'Class / Section / Roll',
      render: (r) => (
        <div>
          <p className="text-sm text-slate-800">
            {r.class_name || 'Unassigned'}
            {r.section_name ? ` (${r.section_name})` : ''}
          </p>
          <p className="text-xs font-mono text-slate-500">Roll: {r.roll_number || '—'}</p>
        </div>
      ),
    },
    {
      key: 'family',
      header: 'Guardian & Contact',
      render: (r) => (
        <div>
          <p className="text-xs text-slate-800">{r.guardian_name || r.father_name || '—'}</p>
          <p className="text-xs font-mono tabular-nums text-slate-500">
            {r.guardian_phone && r.guardian_phone !== 'Restricted' ? r.guardian_phone : r.mobile || '—'}
          </p>
        </div>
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
          <button
            type="button"
            onClick={() => openStudent360Profile(r.id)}
            title="Student 360 Profile"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>360°</span>
          </button>
          {canManageAcademic && (
            <>
              <button
                type="button"
                onClick={() => openEditUserModal(r, { lockStudent: true })}
                className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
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
                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteUserTarget(r)}
                title="Remove student"
                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  // -------------------------------------------------------------------------
  // Section Render Switch
  // -------------------------------------------------------------------------
  const renderSectionBody = () => {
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap self-start cursor-pointer"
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
                  <p>
                    Enrollments Recorded: <span className="font-mono font-medium text-slate-900">{s.enrollment_count ?? 0}</span>
                  </p>
                </div>
                {canManageAcademic && s.status !== 'active' && (
                  <button
                    type="button"
                    onClick={() => handleActivateSession(s.id)}
                    className="w-full py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors cursor-pointer"
                  >
                    Set as Active Session
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (section === 'classes') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Class Management</h1>
              <p className="text-sm text-slate-500 mt-1">
                Configure academic classes, progression order, capacities, assigned class teachers, and active status.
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
                    { header: 'status', accessor: (c) => c.status || 'active' },
                  ] as CsvColumnDef<ClassRecord>[]}
                  rows={classes}
                />
                <button
                  type="button"
                  onClick={() => setBulkClassesOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('academic.importCsvButton')}</span>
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
                      status: 'active',
                    });
                    setClassModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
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
                key: 'status',
                header: 'Status',
                render: (c) => <StatusText status={c.status || 'active'} />,
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (c) =>
                  canManageAcademic ? (
                    <div className="inline-flex items-center gap-1">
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
                            status: c.status === 'inactive' ? 'inactive' : 'active',
                          });
                          setClassModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleClassStatus(c)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap cursor-pointer"
                      >
                        {(c.status || 'active') === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  ) : null,
              },
            ]}
            emptyTitle="No classes created yet"
            emptyDescription="Create classes to organize sections, subjects, and student admissions."
          />
        </div>
      );
    }

    if (section === 'sections') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Section Management</h1>
              <p className="text-sm text-slate-500 mt-1">
                Create, edit, reassign, and manage class sections and seat capacities independently.
              </p>
            </div>
            {canManageAcademic && (
              <button
                type="button"
                onClick={() => {
                  setEditingSection(null);
                  setSectionForm({ classId: classes[0] ? String(classes[0].id) : '', name: '', capacity: '40' });
                  setSectionModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap self-start cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Create Section</span>
              </button>
            )}
          </div>

          <DataTable
            data={filteredSections}
            loading={loading}
            keyExtractor={(s) => s.id}
            searchValue={sectionSearch}
            onSearchChange={setSectionSearch}
            searchPlaceholder="Search section or class name..."
            filters={
              <select
                value={sectionClassFilter ?? 'all'}
                onChange={(e) => setSectionClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            }
            columns={[
              {
                key: 'name',
                header: 'Section Name',
                render: (s) => <span className="font-medium text-slate-900">{s.name}</span>,
              },
              {
                key: 'class',
                header: 'Assigned Class',
                render: (s) => (
                  <div>
                    <p className="text-sm font-medium text-slate-800">{s.class_name || `Class #${s.class_id}`}</p>
                    {s.class_code && <p className="text-xs font-mono text-slate-500">{s.class_code}</p>}
                  </div>
                ),
              },
              {
                key: 'capacity',
                header: 'Capacity',
                align: 'right',
                render: (s) => <span className="font-mono tabular-nums text-slate-800">{s.capacity}</span>,
              },
              {
                key: 'enrolled',
                header: 'Enrolled Students',
                align: 'right',
                render: (s) => <span className="font-mono tabular-nums text-slate-800">{s.student_count ?? 0}</span>,
              },
              {
                key: 'created',
                header: 'Created Date',
                render: (s) => (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {s.created_at ? s.created_at.slice(0, 10) : '—'}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (s) =>
                  canManageAcademic ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSection(s);
                          setSectionForm({
                            classId: String(s.class_id),
                            name: s.name,
                            capacity: String(s.capacity ?? 40),
                          });
                          setSectionModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteSectionTarget(s)}
                        title="Delete section"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null,
              },
            ]}
            emptyTitle="No sections created yet"
            emptyDescription="Create sections and assign them to classes."
          />
        </div>
      );
    }

    if (section === 'subjects') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Subject Management</h1>
              <p className="text-sm text-slate-500 mt-1">
                Create, view, edit, update, and organize academic subjects across classes.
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
                    { header: 'subject_type', accessor: (s) => s.subject_type || 'compulsory' },
                    { header: 'class_name', accessor: (s) => s.class_name || 'All Classes' },
                    { header: 'status', accessor: (s) => s.status || 'active' },
                    { header: 'default_full_marks', accessor: (s) => s.default_full_marks },
                    { header: 'default_pass_marks', accessor: (s) => s.default_pass_marks },
                  ] as CsvColumnDef<SubjectRecord>[]}
                  rows={filteredSubjects}
                />
                <button
                  type="button"
                  onClick={() => setBulkSubjectsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('academic.importCsvButton')}</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateSubjectModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Create Subject</span>
                </button>
              </div>
            )}
          </div>

          <DataTable
            data={filteredSubjects}
            loading={loading}
            keyExtractor={(sub) => sub.id}
            searchValue={subjectSearch}
            onSearchChange={setSubjectSearch}
            searchPlaceholder="Search subject name, code, or class..."
            filters={
              <>
                <select
                  value={subjectClassFilter ?? 'all'}
                  onChange={(e) => setSubjectClassFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Classes</option>
                  <option value="global">Shared (All Classes)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={subjectStatusFilter ?? 'all'}
                  onChange={(e) => setSubjectStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            columns={[
              {
                key: 'name',
                header: 'Subject Name',
                render: (sub) => (
                  <div>
                    <p className="font-medium text-slate-900">{sub.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Full {sub.default_full_marks} / Pass {sub.default_pass_marks}
                    </p>
                  </div>
                ),
              },
              {
                key: 'code',
                header: 'Subject Code',
                render: (sub) => <span className="font-mono text-xs font-semibold text-slate-800">{sub.code}</span>,
              },
              {
                key: 'type',
                header: 'Subject Type',
                render: (sub) => (
                  <span className="text-xs font-medium text-slate-700">
                    {SUBJECT_TYPE_LABELS[sub.subject_type || 'compulsory'] || sub.subject_type || 'Compulsory'}
                  </span>
                ),
              },
              {
                key: 'class',
                header: 'Class',
                render: (sub) => (
                  <span className="text-xs text-slate-700">
                    {sub.class_name ? `${sub.class_name}${sub.class_code ? ` (${sub.class_code})` : ''}` : 'All Classes'}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (sub) => <StatusText status={sub.status || 'active'} />,
              },
              {
                key: 'created',
                header: 'Created Date',
                render: (sub) => (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {sub.created_at ? sub.created_at.slice(0, 10) : '—'}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (sub) => (
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setViewSubjectTarget(sub)}
                      title="View subject details"
                      className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {canManageAcademic && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditSubjectModal(sub)}
                          title="Edit subject"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteSubjectTarget(sub)}
                          title="Delete subject"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
            emptyTitle="No subjects found"
            emptyDescription="Create subjects or import from CSV to populate your institution subject catalog."
          />
        </div>
      );
    }

    if (section === 'teacher-assignments') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Teacher Assignment</h1>
              <p className="text-sm text-slate-500 mt-1">
                Assign teachers to subjects across classes, sections, and academic sessions with full/pass mark rules.
              </p>
            </div>
            {canManageAcademic && (
              <button
                type="button"
                onClick={openCreateAssignModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap self-start cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Teacher to Subject</span>
              </button>
            )}
          </div>

          <DataTable
            data={filteredClassSubjects}
            loading={loading}
            keyExtractor={(r) => r.id}
            searchValue={assignSearch}
            onSearchChange={setAssignSearch}
            searchPlaceholder="Search class, section, subject, or teacher..."
            filters={
              <select
                value={assignClassFilter ?? 'all'}
                onChange={(e) => setAssignClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            }
            columns={[
              {
                key: 'class',
                header: 'Class & Section',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.class_name}</p>
                    <p className="text-xs text-slate-500">{r.section_name ? `Section: ${r.section_name}` : 'All Sections'}</p>
                  </div>
                ),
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
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) =>
                  canManageAcademic ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditAssignModal(r)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAssignTarget(r)}
                        title="Remove assignment"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null,
              },
            ]}
            emptyTitle="No teacher assignments yet"
            emptyDescription="Assign teachers to subjects and classes so they can manage attendance, assignments, and marks."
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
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
                  value={linkForm.guardianUserId ?? ''}
                  onChange={(e) => setLinkForm({ ...linkForm, guardianUserId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select guardian</option>
                  {guardians.map((g) => (
                    <option key={g.id} value={String(g.id)}>
                      {g.full_name} ({g.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
                <select
                  required
                  value={linkForm.studentUserId ?? ''}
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
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
                >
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

    if (section === 'user-management' || section === 'users') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">User Management</h1>
              <p className="text-sm text-slate-500 mt-1">
                Manage institution user accounts, assign or update roles, control activation status, and reset passwords.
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
                    { header: 'mobile', accessor: (u) => u.mobile || u.teacher_mobile || '' },
                    { header: 'role', accessor: (u) => u.role },
                    { header: 'status', accessor: (u) => u.status },
                    { header: 'created_at', accessor: (u) => u.created_at || '' },
                  ] as CsvColumnDef<PlatformUserRecord>[]}
                  rows={filteredAllUsers}
                />
                <button
                  type="button"
                  onClick={() => openCreateUserModal('teacher')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create New User</span>
                </button>
              </div>
            )}
          </div>

          <DataTable
            data={filteredAllUsers}
            columns={userManagementColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search by name, email, mobile, or code..."
            filters={
              <>
                <select
                  value={userRoleFilter ?? 'all'}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Roles</option>
                  <option value="org_owner">Institution Owner</option>
                  <option value="org_admin">Institution Admin</option>
                  <option value="academic_admin">Academic Admin</option>
                  <option value="accountant">Accountant</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                  <option value="guardian">Guardian</option>
                </select>
                <select
                  value={userStatusFilter ?? 'all'}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            emptyTitle="No institution users found"
            emptyDescription="Create users or adjust filters to view institution accounts."
          />
        </div>
      );
    }

    if (section === 'add-teacher-staff') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Add Teacher &amp; Staff</h1>
              <p className="text-sm text-slate-500 mt-1">
                Onboard faculty teachers, accountants, and administrative staff members with designations and bulk CSV import.
              </p>
            </div>
            {canManageAcademic && (
              <div className="flex flex-wrap items-center gap-2">
                <CsvExportButton
                  label={t('academic.exportCsvButton')}
                  filename="teachers-staff-export.csv"
                  columns={[
                    { header: 'full_name', accessor: (u) => u.full_name },
                    { header: 'email', accessor: (u) => u.email },
                    { header: 'role', accessor: (u) => u.role },
                    { header: 'employee_code', accessor: (u) => u.employee_code || '' },
                    { header: 'designation', accessor: (u) => u.designation || '' },
                    { header: 'department', accessor: (u) => u.department || '' },
                    { header: 'mobile', accessor: (u) => u.mobile || u.teacher_mobile || '' },
                    { header: 'status', accessor: (u) => u.status },
                  ] as CsvColumnDef<PlatformUserRecord>[]}
                  rows={filteredStaffAndTeachers}
                />
                <button
                  type="button"
                  onClick={() => {
                    setBulkUserKind('teacher');
                    setBulkLockKind(false);
                    setBulkUsersOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Teachers / Staff CSV</span>
                </button>
                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreateUserModal('accountant')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Add Staff</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCreateUserModal('teacher')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Teacher</span>
                </button>
              </div>
            )}
          </div>

          <DataTable
            data={filteredStaffAndTeachers}
            columns={staffColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search teacher or staff name, email, employee ID, or department..."
            filters={
              <>
                <select
                  value={userRoleFilter ?? 'all'}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Faculty &amp; Staff</option>
                  <option value="teacher">Teachers</option>
                  <option value="accountant">Accountants</option>
                  <option value="academic_admin">Academic Admins</option>
                  <option value="org_admin">Institution Admins</option>
                  <option value="org_owner">Owners</option>
                </select>
                <select
                  value={userStatusFilter ?? 'all'}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            emptyTitle="No teachers or staff found"
            emptyDescription="Add teachers or staff members individually or via bulk CSV import."
          />
        </div>
      );
    }

    // Student Admission / Student Information / Admission Management (strictly student-scoped)
    if (section === 'student-admission') {
      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Student Admission</h1>
              <p className="text-sm text-slate-500 mt-1">
                Admit new students with permanent student IDs, class/section placements, and complete family profiles.
              </p>
            </div>
            {canManageAcademic && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkUserKind('student');
                    setBulkLockKind(true);
                    setBulkUsersOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Students CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateUserModal('student', { lockStudent: true })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Admit Student</span>
                </button>
              </div>
            )}
          </div>

          <DataTable
            data={filteredStudents}
            columns={studentColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search student name, student ID, admission no, or roll..."
            filters={
              <select
                value={userClassFilter ?? 'all'}
                onChange={(e) => setUserClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            }
            emptyTitle="No students admitted yet"
            emptyDescription="Click Admit Student or Import Students CSV to enroll students."
          />
        </div>
      );
    }

    if (section === 'student-info') {
      const classFilteredSections =
        userClassFilter === 'all' ? sections : sections.filter((s) => String(s.class_id) === userClassFilter);

      return (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Student Information</h1>
              <p className="text-sm text-slate-500 mt-1">
                Searchable institution student directory with 360° academic, family, fee, and result profiles.
              </p>
            </div>
            <CsvExportButton
              label={t('academic.exportCsvButton')}
              filename="student-information-export.csv"
              columns={[
                { header: 'student_code', accessor: (u) => u.student_code || '' },
                { header: 'admission_number', accessor: (u) => u.admission_number || '' },
                { header: 'full_name', accessor: (u) => u.full_name },
                { header: 'email', accessor: (u) => u.email },
                { header: 'class_name', accessor: (u) => u.class_name || '' },
                { header: 'section_name', accessor: (u) => u.section_name || '' },
                { header: 'roll_number', accessor: (u) => u.roll_number || '' },
                { header: 'gender', accessor: (u) => u.gender || '' },
                { header: 'guardian_name', accessor: (u) => u.guardian_name || '' },
                { header: 'guardian_phone', accessor: (u) => u.guardian_phone || '' },
                { header: 'status', accessor: (u) => u.status },
              ] as CsvColumnDef<PlatformUserRecord>[]}
              rows={filteredStudents}
            />
          </div>

          <DataTable
            data={filteredStudents}
            columns={studentColumns}
            keyExtractor={(r) => r.id}
            loading={loading}
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search by name, student ID, email, or roll number..."
            filters={
              <>
                <select
                  value={userClassFilter ?? 'all'}
                  onChange={(e) => {
                    setUserClassFilter(e.target.value);
                    setUserSectionFilter('all');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={userSectionFilter ?? 'all'}
                  onChange={(e) => setUserSectionFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Sections</option>
                  {classFilteredSections.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.class_name ? `${s.class_name} - ${s.name}` : s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={userStatusFilter ?? 'all'}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </>
            }
            emptyTitle="No student records found"
            emptyDescription="Adjust filters or admit students under Student Admission."
          />
        </div>
      );
    }

    // section === 'admission-management'
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Admission Management</h1>
            <p className="text-sm text-slate-500 mt-1">
              Track admission numbers, enrollment dates, class placements, and active enrollment status for admitted students.
            </p>
          </div>
          {canManageAcademic && (
            <div className="flex flex-wrap items-center gap-2">
              <CsvExportButton
                label="Export Admissions CSV"
                filename="admissions-export.csv"
                columns={[
                  { header: 'admission_number', accessor: (u) => u.admission_number || '' },
                  { header: 'student_code', accessor: (u) => u.student_code || '' },
                  { header: 'full_name', accessor: (u) => u.full_name },
                  { header: 'class_name', accessor: (u) => u.class_name || '' },
                  { header: 'section_name', accessor: (u) => u.section_name || '' },
                  { header: 'roll_number', accessor: (u) => u.roll_number || '' },
                  { header: 'previous_institution', accessor: (u) => u.previous_institution || '' },
                  { header: 'admission_date', accessor: (u) => (u.created_at ? u.created_at.slice(0, 10) : '') },
                  { header: 'status', accessor: (u) => u.status },
                ] as CsvColumnDef<PlatformUserRecord>[]}
                rows={filteredStudents}
              />
              <button
                type="button"
                onClick={() => openCreateUserModal('student', { lockStudent: true })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Admission</span>
              </button>
            </div>
          )}
        </div>

        <DataTable
          data={filteredStudents}
          keyExtractor={(r) => r.id}
          loading={loading}
          searchValue={userSearch}
          onSearchChange={setUserSearch}
          searchPlaceholder="Search admission number, student ID, or student name..."
          filters={
            <>
              <select
                value={userClassFilter ?? 'all'}
                onChange={(e) => setUserClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={userStatusFilter ?? 'all'}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </>
          }
          columns={[
            {
              key: 'admission',
              header: 'Admission No & Student ID',
              render: (r) => (
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-900">
                    {r.admission_number || `ADM-${r.id}`}
                  </p>
                  <p className="text-xs font-mono text-slate-500">{r.student_code || '—'}</p>
                </div>
              ),
            },
            {
              key: 'student',
              header: 'Student Name',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.full_name}</p>
                  <p className="text-xs text-slate-500">{r.previous_institution || r.email}</p>
                </div>
              ),
            },
            {
              key: 'placement',
              header: 'Enrolled Class & Roll',
              render: (r) => (
                <div>
                  <p className="text-sm text-slate-800">
                    {r.class_name || 'Unassigned'}
                    {r.section_name ? ` (${r.section_name})` : ''}
                  </p>
                  <p className="text-xs font-mono text-slate-500">Roll: {r.roll_number || '—'}</p>
                </div>
              ),
            },
            {
              key: 'date',
              header: 'Admission Date',
              render: (r) => (
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {r.created_at ? r.created_at.slice(0, 10) : '—'}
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
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openStudent360Profile(r.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>360°</span>
                  </button>
                  {canManageAcademic && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditUserModal(r, { lockStudent: true })}
                        className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(r)}
                        className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded whitespace-nowrap cursor-pointer"
                      >
                        {r.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
          emptyTitle="No student admissions recorded"
          emptyDescription="Register a new student admission to begin tracking enrollment."
        />
      </div>
    );
  };

  return (
    <>
      {renderSectionBody()}

      {/* Session Modal */}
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
              value={sessionForm.status || 'planned'}
              onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="planned">Planned</option>
              <option value="active">Active</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSessionModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : 'Create Session'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Class Create / Edit Modal */}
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
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classForm.teacherId ?? ''}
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
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={classForm.status || 'active'}
                onChange={(e) => setClassForm({ ...classForm, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : editingClass ? 'Update Class' : 'Save Class'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Section Create / Edit Modal */}
      <Modal
        open={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? `Edit Section: ${editingSection.name}` : 'Create Section'}
        maxWidth="sm"
      >
        <form onSubmit={handleSaveSection} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
            <select
              required
              value={sectionForm.classId ?? ''}
              onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select class</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} ({c.code})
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
                min="1"
                value={sectionForm.capacity}
                onChange={(e) => setSectionForm({ ...sectionForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSectionModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : editingSection ? 'Update Section' : 'Create Section'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Subject Create / Edit Modal */}
      <Modal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={editingSubject ? `Edit Subject: ${editingSubject.name}` : 'Create Subject'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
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
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Type</label>
              <select
                value={subjectForm.subjectType || 'compulsory'}
                onChange={(e) => setSubjectForm({ ...subjectForm, subjectType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="compulsory">Compulsory</option>
                <option value="elective">Elective</option>
                <option value="optional">Optional</option>
                <option value="practical">Practical</option>
                <option value="religious">Religious</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Associated Class</label>
              <select
                value={subjectForm.classId ?? ''}
                onChange={(e) => setSubjectForm({ ...subjectForm, classId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">All Classes (Shared)</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={subjectForm.status || 'active'}
                onChange={(e) => setSubjectForm({ ...subjectForm, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default Full Marks</label>
              <input
                type="number"
                required
                min="1"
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
                min="0"
                value={subjectForm.defaultPassMarks}
                onChange={(e) => setSubjectForm({ ...subjectForm, defaultPassMarks: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSubjectModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : editingSubject ? 'Update Subject' : 'Create Subject'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Subject View Details Modal */}
      <Modal
        open={Boolean(viewSubjectTarget)}
        onClose={() => setViewSubjectTarget(null)}
        title={viewSubjectTarget?.name || 'Subject Details'}
        maxWidth="sm"
      >
        {viewSubjectTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-md p-4">
              <div>
                <p className="text-slate-500">Subject Code</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">{viewSubjectTarget.code}</p>
              </div>
              <div>
                <p className="text-slate-500">Subject Type</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {SUBJECT_TYPE_LABELS[viewSubjectTarget.subject_type || 'compulsory'] || 'Compulsory'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Associated Class</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {viewSubjectTarget.class_name || 'All Classes (Shared)'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Status</p>
                <div className="mt-0.5">
                  <StatusText status={viewSubjectTarget.status || 'active'} />
                </div>
              </div>
              <div>
                <p className="text-slate-500">Default Marks (Full / Pass)</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {viewSubjectTarget.default_full_marks} / {viewSubjectTarget.default_pass_marks}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Created Date</p>
                <p className="font-mono text-slate-900 mt-0.5">
                  {viewSubjectTarget.created_at ? viewSubjectTarget.created_at.slice(0, 10) : '—'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewSubjectTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
              >
                Close
              </button>
              {canManageAcademic && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewSubjectTarget;
                    setViewSubjectTarget(null);
                    openEditSubjectModal(target);
                  }}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md"
                >
                  Edit Subject
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Teacher Assignment Create / Edit Modal */}
      <Modal
        open={assignSubjModalOpen}
        onClose={() => setAssignSubjModalOpen(false)}
        title={editingAssign ? 'Edit Teacher Assignment' : 'Assign Subject & Teacher'}
      >
        <form onSubmit={handleSaveClassSubject} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session</label>
              <select
                value={assignSubjForm.sessionId ?? ''}
                onChange={(e) => setAssignSubjForm({ ...assignSubjForm, sessionId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                required
                value={assignSubjForm.classId ?? ''}
                onChange={(e) => setAssignSubjForm({ ...assignSubjForm, classId: e.target.value, sectionId: '' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select class</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section (Optional)</label>
              <select
                value={assignSubjForm.sectionId ?? ''}
                onChange={(e) => setAssignSubjForm({ ...assignSubjForm, sectionId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">All Sections</option>
                {sections
                  .filter((s) => String(s.class_id) === assignSubjForm.classId)
                  .map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={assignSubjForm.subjectId ?? ''}
                onChange={(e) => setAssignSubjForm({ ...assignSubjForm, subjectId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select subject</option>
                {subjects.map((sub) => (
                  <option key={sub.id} value={String(sub.id)}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
              <select
                value={assignSubjForm.teacherId ?? ''}
                onChange={(e) => setAssignSubjForm({ ...assignSubjForm, teacherId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.full_name}
                  </option>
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
            <button
              type="button"
              onClick={() => setAssignSubjModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              {saving ? 'Saving...' : editingAssign ? 'Update Assignment' : 'Save Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Full Admission / Staff / User Create & Edit Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={
          editingUser
            ? `Edit Account: ${editingUser.full_name}`
            : lockRoleToStudent
              ? 'Admit New Student'
              : 'Create Institution Account'
        }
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="text"
                  value={userForm.mobile}
                  onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                  placeholder="+8801XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {!lockRoleToStudent ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
                <select
                  value={userForm.role || 'student'}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value as RoleName })}
                  disabled={Boolean(editingUser && editingUser.id === user?.id)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="guardian">Guardian</option>
                  {isOwnerOrAdmin && <option value="academic_admin">Academic Admin</option>}
                  {isOwnerOrAdmin && <option value="accountant">Accountant</option>}
                  {isOwnerOrAdmin && <option value="org_admin">Institution Admin</option>}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
                <input
                  type="text"
                  readOnly
                  value="Student"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={userForm.status || 'active'}
                onChange={(e) => setUserForm({ ...userForm, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            {!editingUser && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="text"
                  value={userForm.mobile}
                  onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                  placeholder="+8801XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            )}
          </div>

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
              <div className="sm:col-span-2">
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
                    value={userForm.classId ?? ''}
                    onChange={(e) => setUserForm({ ...userForm, classId: e.target.value, sectionId: '' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Select class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                  <select
                    value={userForm.sectionId ?? ''}
                    onChange={(e) => setUserForm({ ...userForm, sectionId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">None</option>
                    {sections
                      .filter((s) => String(s.class_id) === userForm.classId)
                      .map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}
                        </option>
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
                    value={userForm.gender || 'Male'}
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
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* User Details Modal */}
      <Modal
        open={Boolean(viewUserTarget)}
        onClose={() => setViewUserTarget(null)}
        title={`User Details: ${viewUserTarget?.full_name || ''}`}
        maxWidth="md"
      >
        {viewUserTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-md p-4">
              <div>
                <p className="text-slate-500">Full Name</p>
                <p className="font-semibold text-slate-900 mt-0.5">{viewUserTarget.full_name}</p>
              </div>
              <div>
                <p className="text-slate-500">Assigned Role</p>
                <p className="font-medium text-slate-900 mt-0.5">{viewUserTarget.role_display}</p>
              </div>
              <div>
                <p className="text-slate-500">Email Address</p>
                <p className="font-medium text-slate-900 mt-0.5">{viewUserTarget.email}</p>
              </div>
              <div>
                <p className="text-slate-500">Mobile Number</p>
                <p className="font-mono text-slate-900 mt-0.5">
                  {viewUserTarget.mobile || viewUserTarget.teacher_mobile || '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Account Status</p>
                <div className="mt-0.5">
                  <StatusText status={viewUserTarget.status} />
                </div>
              </div>
              <div>
                <p className="text-slate-500">Created Date</p>
                <p className="font-mono text-slate-900 mt-0.5">
                  {viewUserTarget.created_at ? viewUserTarget.created_at.slice(0, 10) : '—'}
                </p>
              </div>
              {viewUserTarget.role === 'teacher' && (
                <>
                  <div>
                    <p className="text-slate-500">Designation</p>
                    <p className="font-medium text-slate-900 mt-0.5">{viewUserTarget.designation || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Department</p>
                    <p className="font-medium text-slate-900 mt-0.5">{viewUserTarget.department || '—'}</p>
                  </div>
                </>
              )}
              {viewUserTarget.role === 'student' && (
                <>
                  <div>
                    <p className="text-slate-500">Student Code &amp; Class</p>
                    <p className="font-medium text-slate-900 mt-0.5">
                      {viewUserTarget.student_code || '—'} · {viewUserTarget.class_name || 'Unassigned'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Roll Number</p>
                    <p className="font-mono text-slate-900 mt-0.5">{viewUserTarget.roll_number || '—'}</p>
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2">
              {viewUserTarget.role === 'student' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = viewUserTarget.id;
                    setViewUserTarget(null);
                    openStudent360Profile(id);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                >
                  Open Student 360°
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewUserTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
              >
                Close
              </button>
            </div>
          </div>
        )}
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
              ).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setStudent360Tab(tabKey)}
                  className={`px-3 py-1.5 text-xs font-medium rounded capitalize ${
                    student360Tab === tabKey ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabKey === 'fees' ? 'Fees & Payments' : tabKey === 'audit' ? 'Audit Trail' : tabKey}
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
                        <p className="font-medium text-slate-900">
                          Session {String(en.session_name)} — {String(en.class_name)}
                        </p>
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
                        <p className="font-medium text-slate-900">
                          {String(res.examination_name)} ({String(res.session_name)})
                        </p>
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
                          <p className="font-medium text-slate-900">
                            {String(d.fee_name)} ({String(d.billing_period)})
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            Amount: ৳{Number(d.amount).toLocaleString()} · Paid: ৳{Number(d.paid_amount).toLocaleString()}
                          </p>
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

      {/* Reset Account Password Modal */}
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
            <button
              type="button"
              onClick={() => setResetPwTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              Reset
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmations */}
      <ConfirmDialog
        open={Boolean(deleteSectionTarget)}
        onClose={() => setDeleteSectionTarget(null)}
        onConfirm={async () => {
          if (!deleteSectionTarget) return;
          setSaving(true);
          try {
            await apiFetch(`/api/org/sections/${deleteSectionTarget.id}`, { method: 'DELETE' });
            addToast('success', 'Section deleted');
            setDeleteSectionTarget(null);
            await loadData();
          } catch (err) {
            addToast('error', 'Delete failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title="Delete Section"
        message={`Delete section "${deleteSectionTarget?.name}" from ${deleteSectionTarget?.class_name || 'this class'}?`}
        confirmLabel="Delete"
        destructive
        loading={saving}
      />

      <ConfirmDialog
        open={Boolean(deleteSubjectTarget)}
        onClose={() => setDeleteSubjectTarget(null)}
        onConfirm={async () => {
          if (!deleteSubjectTarget) return;
          setSaving(true);
          try {
            await apiFetch(`/api/org/subjects/${deleteSubjectTarget.id}`, { method: 'DELETE' });
            addToast('success', 'Subject deleted');
            setDeleteSubjectTarget(null);
            await loadData();
          } catch (err) {
            addToast('error', 'Delete failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title="Delete Subject"
        message={`Delete subject "${deleteSubjectTarget?.name} (${deleteSubjectTarget?.code})"?`}
        confirmLabel="Delete"
        destructive
        loading={saving}
      />

      <ConfirmDialog
        open={Boolean(deleteAssignTarget)}
        onClose={() => setDeleteAssignTarget(null)}
        onConfirm={async () => {
          if (!deleteAssignTarget) return;
          setSaving(true);
          try {
            await apiFetch(`/api/org/class-subjects/${deleteAssignTarget.id}`, { method: 'DELETE' });
            addToast('success', 'Assignment removed');
            setDeleteAssignTarget(null);
            await loadData();
          } catch (err) {
            addToast('error', 'Delete failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title="Remove Teacher Assignment"
        message={`Remove ${deleteAssignTarget?.subject_name} assignment from ${deleteAssignTarget?.class_name}?`}
        confirmLabel="Remove"
        destructive
        loading={saving}
      />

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

      {/* Bulk CSV Modals */}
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

      <BulkImportModal
        open={bulkUsersOpen}
        onClose={() => setBulkUsersOpen(false)}
        title={bulkLockKind ? 'Bulk Import Student Admissions' : 'Bulk Import Teachers & Staff'}
        description={
          bulkLockKind
            ? 'Import multiple student admissions in a single CSV upload. Plan user seat limits apply.'
            : 'Import multiple teacher or staff accounts in a single CSV upload. Plan user seat limits apply.'
        }
        endpoint="/api/org/bulk/import-users"
        templateFilename={bulkUserKind === 'student' ? 'students-import-template.csv' : 'teachers-import-template.csv'}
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
          bulkLockKind ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-700">Import Type:</span>
              {(['teacher', 'staff'] as const)
                .filter((k) => k === 'teacher' || isOwnerOrAdmin)
                .map((k) => (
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
                    {k === 'staff' ? 'Admin / Accountant Staff' : 'Teachers'}
                  </button>
                ))}
            </div>
          )
        }
        onSuccess={loadData}
      />
    </>
  );
}
