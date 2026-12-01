import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  FileSpreadsheet,
  FolderArchive,
  GraduationCap,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { StudentImportModal } from './StudentImportModal.tsx';
import { StudentPdfReportModal } from './StudentPdfReportModal.tsx';
import { ConfirmDialog, Modal } from '../ui/Modal.tsx';
import { StatusText } from '../ui/StatusText.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useUiConfig } from '../../context/ThemeUiContext.tsx';
import { ApiError, apiFetch } from '../../lib/api.ts';
import { exportToCsv, type CsvColumnDef } from '../../lib/csv.ts';
import { exportToExcelXls } from '../../lib/excel.ts';
import type {
  AcademicSessionRecord,
  ClassRecord,
  PlatformUserRecord,
  SectionRecord,
  StudentConfig,
} from '../../types/index.ts';

export function StudentManagementModule() {
  const { user, addToast } = useAuth();
  const { logoUrl } = useUiConfig();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [students, setStudents] = useState<PlatformUserRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [studentConfig, setStudentConfig] = useState<StudentConfig>({
    studentIdPrefix: 'ST-',
    admissionNumberPrefix: 'ADM-',
    defaultAdmissionStatus: 'approved',
    requiredFields: ['fullName', 'email', 'classId'],
    requiredDocuments: ['Birth Certificate'],
  });

  // Filtering state
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [sessionFilter, setSessionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [admissionStatusFilter, setAdmissionStatusFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [kpiFilterActive, setKpiFilterActive] = useState<string | null>(null);

  // Column visibility
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    studentCode: true,
    admissionNumber: true,
    photo: true,
    name: true,
    fatherName: true,
    mobile: true,
    classSection: true,
    session: true,
    admissionDate: true,
    status: true,
    admissionStatus: true,
  });
  const [showColumnConfig, setShowColumnConfig] = useState(false);

  // Selection
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);

  // Modals
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [pdfReportModalOpen, setPdfReportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<PlatformUserRecord | null>(null);

  // 360 Profile modal
  const [student360, setStudent360] = useState<{
    student: PlatformUserRecord;
    enrollments: Array<Record<string, unknown>>;
    promotions: Array<Record<string, unknown>>;
    results: Array<Record<string, unknown>>;
    assignments: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    dues: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  } | null>(null);
  const [student360Tab, setStudent360Tab] = useState<'overview' | 'academic' | 'family' | 'results' | 'fees' | 'audit'>('overview');

  // Action Modals
  const [admissionUpdateTarget, setAdmissionUpdateTarget] = useState<PlatformUserRecord | null>(null);
  const [admissionStatusVal, setAdmissionStatusVal] = useState('approved');
  const [classChangeTarget, setClassChangeTarget] = useState<PlatformUserRecord | null>(null);
  const [newClassId, setNewClassId] = useState('');
  const [newSectionId, setNewSectionId] = useState('');
  const [newRollNumber, setNewRollNumber] = useState('');

  const [archiveTarget, setArchiveTarget] = useState<PlatformUserRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlatformUserRecord | null>(null);

  // Form State for Student Add/Edit
  const [studentForm, setStudentForm] = useState({
    fullName: '',
    email: '',
    password: '',
    mobile: '',
    classId: '',
    sectionId: '',
    sessionId: '',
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
    guardianPhone: '',
    guardianEmail: '',
    guardianRelation: 'Father',
    presentAddress: '',
    permanentAddress: '',
    admissionDate: new Date().toISOString().slice(0, 10),
    admissionStatus: 'approved',
    photoUrl: '',
    documentsJson: '[]',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, classesRes, sectionsRes, sessionsRes, settingsRes] = await Promise.all([
        apiFetch<{ users: PlatformUserRecord[] }>('/api/org/users?role=student'),
        apiFetch<{ classes: ClassRecord[] }>('/api/org/classes'),
        apiFetch<{ sections: SectionRecord[] }>('/api/org/sections'),
        apiFetch<{ sessions: AcademicSessionRecord[] }>('/api/org/sessions'),
        apiFetch<{ settings?: { studentConfig?: StudentConfig } }>('/api/org/settings'),
      ]);
      setStudents(usersRes.users || []);
      setClasses(classesRes.classes || []);
      setSections(sectionsRes.sections || []);
      setSessions(sessionsRes.sessions || []);
      if (settingsRes.settings?.studentConfig) {
        setStudentConfig(settingsRes.settings.studentConfig);
      }
    } catch (err: unknown) {
      addToast('error', 'Failed to load student data', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Computed KPIs
  const kpis = useMemo(() => {
    const total = students.length;
    const active = students.filter((s) => s.status === 'active' && !s.is_archived).length;
    const pending = students.filter((s) => (s.admission_status || '').toLowerCase() === 'pending').length;
    const newAdmissions = students.filter((s) => {
      const admDate = s.admission_date || s.created_at?.slice(0, 10) || '';
      if (!admDate) return false;
      const diffDays = (Date.now() - new Date(admDate).getTime()) / (1000 * 3600 * 24);
      return diffDays <= 30;
    }).length;
    const inactive = students.filter((s) => s.status === 'inactive' || s.is_archived).length;
    return { total, active, pending, newAdmissions, inactive };
  }, [students]);

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (kpiFilterActive === 'active' && (s.status !== 'active' || s.is_archived)) return false;
      if (kpiFilterActive === 'pending' && (s.admission_status || '').toLowerCase() !== 'pending') return false;
      if (kpiFilterActive === 'new' && !s.created_at?.startsWith(new Date().toISOString().slice(0, 7))) return false;
      if (kpiFilterActive === 'inactive' && s.status !== 'inactive' && !s.is_archived) return false;

      if (statusFilter === 'archived' && !s.is_archived) return false;
      if (statusFilter === 'active' && (s.status !== 'active' || s.is_archived)) return false;
      if (statusFilter === 'inactive' && (s.status !== 'inactive' || s.is_archived)) return false;

      if (admissionStatusFilter !== 'all' && (s.admission_status || 'approved').toLowerCase() !== admissionStatusFilter) {
        return false;
      }
      if (classFilter !== 'all' && String(s.class_id) !== classFilter) return false;
      if (sectionFilter !== 'all' && String(s.section_id) !== sectionFilter) return false;
      if (sessionFilter !== 'all' && String(s.session_id) !== sessionFilter) return false;
      if (genderFilter !== 'all' && (s.gender || '').toLowerCase() !== genderFilter.toLowerCase()) return false;

      if (dateFrom && (s.admission_date || s.created_at?.slice(0, 10) || '') < dateFrom) return false;
      if (dateTo && (s.admission_date || s.created_at?.slice(0, 10) || '') > dateTo) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (s.full_name || '').toLowerCase().includes(q);
        const matchId = (s.student_code || '').toLowerCase().includes(q);
        const matchAdm = (s.admission_number || '').toLowerCase().includes(q);
        const matchPhone = (s.mobile || s.guardian_phone || '').toLowerCase().includes(q);
        const matchFather = (s.father_name || '').toLowerCase().includes(q);
        const matchMother = (s.mother_name || '').toLowerCase().includes(q);
        if (!matchName && !matchId && !matchAdm && !matchPhone && !matchFather && !matchMother) return false;
      }

      return true;
    });
  }, [
    students,
    kpiFilterActive,
    statusFilter,
    admissionStatusFilter,
    classFilter,
    sectionFilter,
    sessionFilter,
    genderFilter,
    dateFrom,
    dateTo,
    searchQuery,
  ]);

  const openStudent360Profile = async (studentUserId: number) => {
    try {
      const res = await apiFetch<{
        student: PlatformUserRecord;
        enrollments: Array<Record<string, unknown>>;
        promotions: Array<Record<string, unknown>>;
        results: Array<Record<string, unknown>>;
        assignments: Array<Record<string, unknown>>;
        payments: Array<Record<string, unknown>>;
        dues: Array<Record<string, unknown>>;
        auditHistory: Array<Record<string, unknown>>;
      }>(`/api/org/students/${studentUserId}/full-profile`);
      setStudent360({
        student: res.student,
        enrollments: res.enrollments || [],
        promotions: res.promotions || [],
        results: res.results || [],
        assignments: res.assignments || [],
        payments: res.payments || [],
        dues: res.dues || [],
        auditLogs: res.auditHistory || [],
      });
      setStudent360Tab('overview');
    } catch (err: unknown) {
      addToast('error', 'Failed to load student profile', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        role: 'student',
        fullName: studentForm.fullName,
        email: studentForm.email,
        password: editingStudent ? undefined : (studentForm.password || 'Student@2026'),
        mobile: studentForm.mobile,
        classId: studentForm.classId ? Number(studentForm.classId) : null,
        sectionId: studentForm.sectionId ? Number(studentForm.sectionId) : null,
        sessionId: studentForm.sessionId ? Number(studentForm.sessionId) : null,
        studentCode: studentForm.studentCode,
        admissionNumber: studentForm.admissionNumber,
        rollNumber: studentForm.rollNumber,
        dateOfBirth: studentForm.dateOfBirth,
        gender: studentForm.gender,
        bloodGroup: studentForm.bloodGroup,
        birthRegNo: studentForm.birthRegNo,
        fatherName: studentForm.fatherName,
        fatherMobile: studentForm.fatherMobile,
        motherName: studentForm.motherName,
        motherMobile: studentForm.motherMobile,
        guardianPhone: studentForm.guardianPhone,
        guardianEmail: studentForm.guardianEmail,
        guardianRelation: studentForm.guardianRelation,
        presentAddress: studentForm.presentAddress,
        permanentAddress: studentForm.permanentAddress,
        admissionDate: studentForm.admissionDate,
        admissionStatus: studentForm.admissionStatus,
        photoUrl: studentForm.photoUrl,
        status: editingStudent ? editingStudent.status : 'active',
      };

      if (editingStudent) {
        await apiFetch(`/api/org/users/${editingStudent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        addToast('success', 'Student information updated');
      } else {
        await apiFetch('/api/org/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        addToast('success', 'New student admitted successfully');
      }

      setStudentModalOpen(false);
      setEditingStudent(null);
      await loadData();
    } catch (err: unknown) {
      addToast('error', 'Failed to save student', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = (scope: 'all' | 'filtered' | 'selected') => {
    const list =
      scope === 'selected'
        ? students.filter((s) => selectedStudentIds.includes(s.id))
        : scope === 'filtered'
          ? filteredStudents
          : students;

    exportToExcelXls({
      filename: `student-records-${scope}-${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: 'Students',
      title: `${user?.organizationName || 'Institution'} — Student Records Report`,
      subtitle: `Scope: ${scope.toUpperCase()} · Generated: ${new Date().toLocaleString()}`,
      columns: ['Student ID', 'Admission Number', 'Student Name', 'Class', 'Section', 'Roll', 'Guardian Phone', 'Status', 'Admission Status'],
      rows: list.map((s) => [
        s.student_code || '',
        s.admission_number || '',
        s.full_name || '',
        s.class_name || '',
        s.section_name || '',
        s.roll_number || '',
        s.guardian_phone || s.mobile || '',
        s.status || '',
        s.admission_status || 'approved',
      ]),
    });
  };

  const handleExportCsv = (scope: 'all' | 'filtered' | 'selected') => {
    const list =
      scope === 'selected'
        ? students.filter((s) => selectedStudentIds.includes(s.id))
        : scope === 'filtered'
          ? filteredStudents
          : students;

    const columns: CsvColumnDef<PlatformUserRecord>[] = [
      { header: 'student_code', accessor: (s: PlatformUserRecord) => s.student_code || '' },
      { header: 'admission_number', accessor: (s: PlatformUserRecord) => s.admission_number || '' },
      { header: 'full_name', accessor: (s: PlatformUserRecord) => s.full_name || '' },
      { header: 'email', accessor: (s: PlatformUserRecord) => s.email || '' },
      { header: 'class_name', accessor: (s: PlatformUserRecord) => s.class_name || '' },
      { header: 'section_name', accessor: (s: PlatformUserRecord) => s.section_name || '' },
      { header: 'roll_number', accessor: (s: PlatformUserRecord) => s.roll_number || '' },
      { header: 'gender', accessor: (s: PlatformUserRecord) => s.gender || '' },
      { header: 'guardian_phone', accessor: (s: PlatformUserRecord) => s.guardian_phone || '' },
      { header: 'status', accessor: (s: PlatformUserRecord) => s.status || '' },
      { header: 'admission_status', accessor: (s: PlatformUserRecord) => s.admission_status || 'approved' },
    ];
    exportToCsv(`student-records-${scope}.csv`, columns, list);
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Student Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Consolidated admission, enrollment, profile records, and bulk student operations for {user?.organizationName || 'Educational Institution'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingStudent(null);
              setStudentForm({
                fullName: '',
                email: '',
                password: '',
                mobile: '',
                classId: '',
                sectionId: '',
                sessionId: sessions.find((s) => s.status === 'active')?.id ? String(sessions.find((s) => s.status === 'active')?.id) : '',
                studentCode: `${studentConfig.studentIdPrefix}${Math.floor(1000 + Math.random() * 9000)}`,
                admissionNumber: `${studentConfig.admissionNumberPrefix}${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
                rollNumber: '',
                dateOfBirth: '',
                gender: 'Male',
                bloodGroup: '',
                birthRegNo: '',
                fatherName: '',
                fatherMobile: '',
                motherName: '',
                motherMobile: '',
                guardianPhone: '',
                guardianEmail: '',
                guardianRelation: 'Father',
                presentAddress: '',
                permanentAddress: '',
                admissionDate: new Date().toISOString().slice(0, 10),
                admissionStatus: studentConfig.defaultAdmissionStatus || 'approved',
                photoUrl: '',
                documentsJson: '[]',
              });
              setStudentModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Student</span>
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import Students</span>
          </button>
          <div className="relative group">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export</span>
            </button>
            <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-md shadow-lg py-1 hidden group-hover:block z-20 text-xs">
              <button
                type="button"
                onClick={() => handleExportExcel('filtered')}
                className="w-full text-left px-4 py-2 hover:bg-slate-50 text-slate-700"
              >
                Export Filtered (.xls)
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv('filtered')}
                className="w-full text-left px-4 py-2 hover:bg-slate-50 text-slate-700"
              >
                Export Filtered (.csv)
              </button>
              {selectedStudentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleExportExcel('selected')}
                  className="w-full text-left px-4 py-2 hover:bg-slate-50 text-slate-700 font-medium border-t border-slate-100"
                >
                  Export Selected ({selectedStudentIds.length})
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPdfReportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="p-2 text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            title="Student Settings & Prefixes"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Summary KPI Cards (Clickable for Filtering) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { key: 'all', label: 'Total Students', count: kpis.total, color: 'text-slate-900', icon: Users },
          { key: 'active', label: 'Active Students', count: kpis.active, color: 'text-emerald-700', icon: UserCheck },
          { key: 'new', label: 'New Admissions', count: kpis.newAdmissions, color: 'text-blue-700', icon: GraduationCap },
          { key: 'pending', label: 'Pending Admissions', count: kpis.pending, color: 'text-amber-700', icon: Filter },
          { key: 'inactive', label: 'Inactive / Archived', count: kpis.inactive, color: 'text-slate-600', icon: UserX },
        ].map((kpi) => {
          const Icon = kpi.icon;
          const isActive = kpiFilterActive === kpi.key || (kpi.key === 'all' && !kpiFilterActive);
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => setKpiFilterActive(kpiFilterActive === kpi.key ? null : kpi.key)}
              className={`p-4 rounded-lg border text-left transition-all cursor-pointer bg-white ${
                isActive ? 'ring-2 ring-blue-600 border-blue-600 shadow-sm' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>{kpi.label}</span>
                <Icon className="w-4 h-4 text-slate-400" />
              </div>
              <p className={`text-2xl font-bold font-mono tabular-nums mt-2 ${kpi.color}`}>
                {loading ? '—' : kpi.count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Bar & Search */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name, ID, admission number, phone, father/mother name..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={admissionStatusFilter}
              onChange={(e) => setAdmissionStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
            >
              <option value="all">All Admission Status</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                showAdvancedFilters ? 'bg-blue-50 text-blue-800 border-blue-300' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Advanced Filters</span>
            </button>
            <button
              type="button"
              onClick={() => setShowColumnConfig(!showColumnConfig)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              Columns
            </button>
          </div>
        </div>

        {showAdvancedFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Section</label>
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-700"
              >
                <option value="all">All Sections</option>
                {sections
                  .filter((sec) => classFilter === 'all' || String(sec.class_id) === classFilter)
                  .map((sec) => (
                    <option key={sec.id} value={String(sec.id)}>
                      {sec.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Academic Session</label>
              <select
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-700"
              >
                <option value="all">All Sessions</option>
                {sessions.map((ses) => (
                  <option key={ses.id} value={String(ses.id)}>
                    {ses.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Account Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Gender</label>
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-700"
              >
                <option value="all">All Genders</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
          </div>
        )}

        {showColumnConfig && (
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-xs text-slate-700">
            <span className="font-semibold">Toggle Columns:</span>
            {Object.keys(visibleColumns).map((colKey) => (
              <label key={colKey} className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visibleColumns[colKey]}
                  onChange={(e) => setVisibleColumns({ ...visibleColumns, [colKey]: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="capitalize">{colKey.replace(/([A-Z])/g, ' $1')}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Student List Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <th className="px-3 py-2.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={selectedStudentIds.length === filteredStudents.length && filteredStudents.length > 0}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedStudentIds(filteredStudents.map((s) => s.id));
                      else setSelectedStudentIds([]);
                    }}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                {visibleColumns.studentCode && <th className="px-3 py-2.5 font-semibold">Student ID</th>}
                {visibleColumns.admissionNumber && <th className="px-3 py-2.5 font-semibold">Admission No</th>}
                {visibleColumns.photo && <th className="px-3 py-2.5 font-semibold">Photo</th>}
                {visibleColumns.name && <th className="px-3 py-2.5 font-semibold">Student Name</th>}
                {visibleColumns.fatherName && <th className="px-3 py-2.5 font-semibold">Father / Guardian</th>}
                {visibleColumns.mobile && <th className="px-3 py-2.5 font-semibold">Mobile No</th>}
                {visibleColumns.classSection && <th className="px-3 py-2.5 font-semibold">Class / Section / Roll</th>}
                {visibleColumns.session && <th className="px-3 py-2.5 font-semibold">Session</th>}
                {visibleColumns.admissionDate && <th className="px-3 py-2.5 font-semibold">Admission Date</th>}
                {visibleColumns.status && <th className="px-3 py-2.5 font-semibold">Status</th>}
                {visibleColumns.admissionStatus && <th className="px-3 py-2.5 font-semibold">Admission</th>}
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="h-12">
                    <td colSpan={12} className="px-3 py-2">
                      <div className="h-4 bg-slate-100 rounded animate-pulse w-3/4" />
                    </td>
                  </tr>
                ))
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                    <p className="text-sm font-medium text-slate-900">No students found</p>
                    <p className="text-xs text-slate-500 mt-1">Try adjusting your filters or add a new student admission.</p>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(st.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedStudentIds([...selectedStudentIds, st.id]);
                          else setSelectedStudentIds(selectedStudentIds.filter((id) => id !== st.id));
                        }}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    {visibleColumns.studentCode && (
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-900 font-medium">{st.student_code || '—'}</td>
                    )}
                    {visibleColumns.admissionNumber && (
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-600">{st.admission_number || '—'}</td>
                    )}
                    {visibleColumns.photo && (
                      <td className="px-3 py-3">
                        {st.photo_url ? (
                          <img
                            src={st.photo_url}
                            alt={st.full_name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 bg-white"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center">
                            {(st.full_name || 'S')[0].toUpperCase()}
                          </div>
                        )}
                      </td>
                    )}
                    {visibleColumns.name && (
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {st.full_name}
                        {st.is_archived ? <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-slate-100 text-slate-600 rounded">Archived</span> : null}
                      </td>
                    )}
                    {visibleColumns.fatherName && (
                      <td className="px-3 py-3 text-slate-700">{st.father_name || st.guardian_name || '—'}</td>
                    )}
                    {visibleColumns.mobile && (
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-700">{st.guardian_phone || st.mobile || '—'}</td>
                    )}
                    {visibleColumns.classSection && (
                      <td className="px-3 py-3 text-slate-800">
                        {st.class_name || 'Unassigned'}
                        {st.section_name ? ` (${st.section_name})` : ''}
                        {st.roll_number ? ` · Roll ${st.roll_number}` : ''}
                      </td>
                    )}
                    {visibleColumns.session && <td className="px-3 py-3 text-slate-700">{st.session_name || 'Current'}</td>}
                    {visibleColumns.admissionDate && (
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-600">
                        {st.admission_date || st.created_at?.slice(0, 10) || '—'}
                      </td>
                    )}
                    {visibleColumns.status && (
                      <td className="px-3 py-3">
                        <StatusText status={st.status} />
                      </td>
                    )}
                    {visibleColumns.admissionStatus && (
                      <td className="px-3 py-3">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium uppercase tracking-wide ${
                          (st.admission_status || 'approved').toLowerCase() === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : (st.admission_status || '').toLowerCase() === 'pending'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                        }`}>
                          {st.admission_status || 'approved'}
                        </span>
                      </td>
                    )}
                    <td className="px-3 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openStudent360Profile(st.id)}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                          title="View Student 360° Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStudent(st);
                            setStudentForm({
                              fullName: st.full_name || '',
                              email: st.email || '',
                              password: '',
                              mobile: st.mobile || '',
                              classId: st.class_id ? String(st.class_id) : '',
                              sectionId: st.section_id ? String(st.section_id) : '',
                              sessionId: st.session_id ? String(st.session_id) : '',
                              studentCode: st.student_code || '',
                              admissionNumber: st.admission_number || '',
                              rollNumber: st.roll_number || '',
                              dateOfBirth: st.date_of_birth || '',
                              gender: st.gender || 'Male',
                              bloodGroup: st.blood_group || '',
                              birthRegNo: st.birth_reg_no || '',
                              fatherName: st.father_name || '',
                              fatherMobile: st.father_mobile || '',
                              motherName: st.mother_name || '',
                              motherMobile: st.mother_mobile || '',
                              guardianPhone: st.guardian_phone || '',
                              guardianEmail: st.guardian_email || '',
                              guardianRelation: st.guardian_relation || 'Father',
                              presentAddress: st.present_address || '',
                              permanentAddress: st.permanent_address || '',
                              admissionDate: st.admission_date || st.created_at?.slice(0, 10) || '',
                              admissionStatus: st.admission_status || 'approved',
                              photoUrl: st.photo_url || '',
                              documentsJson: st.documents_json || '[]',
                            });
                            setStudentModalOpen(true);
                          }}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                          title="Edit Information"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdmissionUpdateTarget(st);
                            setAdmissionStatusVal(st.admission_status || 'approved');
                          }}
                          className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded"
                          title="Update Admission Status"
                        >
                          <Award className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setClassChangeTarget(st);
                            setNewClassId(st.class_id ? String(st.class_id) : '');
                            setNewSectionId(st.section_id ? String(st.section_id) : '');
                            setNewRollNumber(st.roll_number || '');
                          }}
                          className="p-1.5 text-slate-600 hover:text-purple-700 hover:bg-purple-50 rounded"
                          title="Change Class or Section"
                        >
                          <Layers className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(st)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                          title={st.is_archived ? 'Restore Student' : 'Archive Student'}
                        >
                          {st.is_archived ? <RotateCcw className="w-4 h-4 text-emerald-600" /> : <Archive className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(st)}
                          className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded"
                          title="Delete Student"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title={editingStudent ? `Edit Student: ${editingStudent.full_name}` : 'Admit New Student'}
        maxWidth="xl"
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={studentForm.fullName}
                onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={studentForm.email}
                onChange={(e) => setStudentForm({ ...studentForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            {!editingStudent && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={studentForm.password}
                  onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
                  placeholder="Min 8 chars"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
              <input
                type="text"
                value={studentForm.mobile}
                onChange={(e) => setStudentForm({ ...studentForm, mobile: e.target.value })}
                placeholder="+8801XXXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                required
                value={studentForm.classId}
                onChange={(e) => setStudentForm({ ...studentForm, classId: e.target.value, sectionId: '' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select Class</option>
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
                value={studentForm.sectionId}
                onChange={(e) => setStudentForm({ ...studentForm, sectionId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">None</option>
                {sections
                  .filter((sec) => String(sec.class_id) === studentForm.classId)
                  .map((sec) => (
                    <option key={sec.id} value={String(sec.id)}>
                      {sec.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session</label>
              <select
                value={studentForm.sessionId}
                onChange={(e) => setStudentForm({ ...studentForm, sessionId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Active Session</option>
                {sessions.map((ses) => (
                  <option key={ses.id} value={String(ses.id)}>
                    {ses.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Permanent Student ID</label>
              <input
                type="text"
                value={studentForm.studentCode}
                onChange={(e) => setStudentForm({ ...studentForm, studentCode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Number</label>
              <input
                type="text"
                value={studentForm.admissionNumber}
                onChange={(e) => setStudentForm({ ...studentForm, admissionNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
              <input
                type="text"
                value={studentForm.rollNumber}
                onChange={(e) => setStudentForm({ ...studentForm, rollNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date</label>
              <input
                type="date"
                value={studentForm.admissionDate}
                onChange={(e) => setStudentForm({ ...studentForm, admissionDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Status</label>
              <select
                value={studentForm.admissionStatus}
                onChange={(e) => setStudentForm({ ...studentForm, admissionStatus: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white capitalize"
              >
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                value={studentForm.dateOfBirth}
                onChange={(e) => setStudentForm({ ...studentForm, dateOfBirth: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <select
                value={studentForm.gender}
                onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value })}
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
                value={studentForm.bloodGroup}
                onChange={(e) => setStudentForm({ ...studentForm, bloodGroup: e.target.value })}
                placeholder="A+ / O+"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Birth Reg No</label>
              <input
                type="text"
                value={studentForm.birthRegNo}
                onChange={(e) => setStudentForm({ ...studentForm, birthRegNo: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Father Name</label>
              <input
                type="text"
                value={studentForm.fatherName}
                onChange={(e) => setStudentForm({ ...studentForm, fatherName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mother Name</label>
              <input
                type="text"
                value={studentForm.motherName}
                onChange={(e) => setStudentForm({ ...studentForm, motherName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone</label>
              <input
                type="text"
                value={studentForm.guardianPhone}
                onChange={(e) => setStudentForm({ ...studentForm, guardianPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Present Address</label>
              <input
                type="text"
                value={studentForm.presentAddress}
                onChange={(e) => setStudentForm({ ...studentForm, presentAddress: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Photo URL (or Base64)</label>
              <input
                type="text"
                value={studentForm.photoUrl}
                onChange={(e) => setStudentForm({ ...studentForm, photoUrl: e.target.value })}
                placeholder="https://... or data:image/png;base64,..."
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Admit Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student 360° Profile Modal */}
      <Modal
        open={Boolean(student360)}
        onClose={() => setStudent360(null)}
        title={`Student 360° Profile: ${String(student360?.student?.full_name || '')}`}
        description={`ID: ${String(student360?.student?.student_code || '')} · Admission No: ${String(student360?.student?.admission_number || '')}`}
        maxWidth="xl"
      >
        {student360 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md">
              {(['overview', 'academic', 'family', 'results', 'fees', 'audit'] as const).map((tabKey) => (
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
                  <p className="text-slate-500">Admission Status</p>
                  <div className="mt-0.5">
                    <StatusText status={String(student360.student.admission_status || 'approved')} />
                  </div>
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
                    <p className="text-slate-500">Father Name</p>
                    <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.father_name || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Mother Name</p>
                    <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.mother_name || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Guardian Contact</p>
                    <p className="font-mono text-slate-900 mt-0.5">{String(student360.student.guardian_phone || '—')}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Email Address</p>
                    <p className="font-medium text-slate-900 mt-0.5">{String(student360.student.email || '—')}</p>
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
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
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

      {/* Update Admission Status Modal */}
      <Modal
        open={Boolean(admissionUpdateTarget)}
        onClose={() => setAdmissionUpdateTarget(null)}
        title="Update Admission Status"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Change admission status for <strong>{admissionUpdateTarget?.full_name}</strong> ({admissionUpdateTarget?.student_code}).
          </p>
          <select
            value={admissionStatusVal}
            onChange={(e) => setAdmissionStatusVal(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white capitalize"
          >
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdmissionUpdateTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                if (!admissionUpdateTarget) return;
                setSaving(true);
                try {
                  await apiFetch(`/api/org/users/${admissionUpdateTarget.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ admissionStatus: admissionStatusVal }),
                  });
                  addToast('success', 'Admission status updated');
                  setAdmissionUpdateTarget(null);
                  await loadData();
                } catch (err: unknown) {
                  addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
                } finally {
                  setSaving(false);
                }
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              Save Status
            </button>
          </div>
        </div>
      </Modal>

      {/* Change Class / Section Modal */}
      <Modal
        open={Boolean(classChangeTarget)}
        onClose={() => setClassChangeTarget(null)}
        title="Change Class or Section"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600">
            Reassign class, section, or roll for <strong>{classChangeTarget?.full_name}</strong>.
          </p>
          <div>
            <label className="block text-slate-700 mb-1">New Class</label>
            <select
              value={newClassId}
              onChange={(e) => {
                setNewClassId(e.target.value);
                setNewSectionId('');
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select Class</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-700 mb-1">New Section</label>
            <select
              value={newSectionId}
              onChange={(e) => setNewSectionId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="">None</option>
              {sections
                .filter((sec) => String(sec.class_id) === newClassId)
                .map((sec) => (
                  <option key={sec.id} value={String(sec.id)}>
                    {sec.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-700 mb-1">Roll Number</label>
            <input
              type="text"
              value={newRollNumber}
              onChange={(e) => setNewRollNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClassChangeTarget(null)}
              className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !newClassId}
              onClick={async () => {
                if (!classChangeTarget) return;
                setSaving(true);
                try {
                  await apiFetch(`/api/org/users/${classChangeTarget.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      classId: Number(newClassId),
                      sectionId: newSectionId ? Number(newSectionId) : null,
                      rollNumber: newRollNumber,
                    }),
                  });
                  addToast('success', 'Class/section updated successfully');
                  setClassChangeTarget(null);
                  await loadData();
                } catch (err: unknown) {
                  addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
                } finally {
                  setSaving(false);
                }
              }}
              className="px-4 py-2 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              Save Reassignment
            </button>
          </div>
        </div>
      </Modal>

      {/* Settings Modal */}
      <Modal open={settingsModalOpen} onClose={() => setSettingsModalOpen(false)} title="Student Management Settings" maxWidth="md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await apiFetch('/api/org/student-settings', {
                method: 'PATCH',
                body: JSON.stringify({ studentConfig }),
              });
              addToast('success', 'Student settings saved');
              setSettingsModalOpen(false);
            } catch (err: unknown) {
              addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-slate-600">Configure default prefixes, status, and admission requirements for your institution.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 mb-1">Student ID Prefix</label>
              <input
                type="text"
                value={studentConfig.studentIdPrefix}
                onChange={(e) => setStudentConfig({ ...studentConfig, studentIdPrefix: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-700 mb-1">Admission Number Prefix</label>
              <input
                type="text"
                value={studentConfig.admissionNumberPrefix}
                onChange={(e) => setStudentConfig({ ...studentConfig, admissionNumberPrefix: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-slate-700 mb-1">Default Admission Status</label>
            <select
              value={studentConfig.defaultAdmissionStatus}
              onChange={(e) => setStudentConfig({ ...studentConfig, defaultAdmissionStatus: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white capitalize"
            >
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(false)}
              className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 font-medium text-white bg-blue-700 rounded-md">
              Save Settings
            </button>
          </div>
        </form>
      </Modal>

      {/* Modals for Import & Print */}
      <StudentImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onSuccess={loadData}
        classes={classes}
      />

      <StudentPdfReportModal
        isOpen={pdfReportModalOpen}
        onClose={() => setPdfReportModalOpen(false)}
        title="Student Information & Admission Directory"
        subtitle={classFilter !== 'all' ? `Class Filter Applied` : 'All Enrolled Students'}
        institutionName={user?.organizationName || 'Educational Institution'}
        institutionLogoUrl={logoUrl}
        filtersSummary={`Class: ${classFilter}, Status: ${statusFilter}`}
        totalCount={filteredStudents.length}
        students={filteredStudents as unknown as Array<Record<string, unknown>>}
      />

      {/* Confirmations */}
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          setSaving(true);
          try {
            const nextArchived = archiveTarget.is_archived ? 0 : 1;
            await apiFetch(`/api/org/users/${archiveTarget.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ isArchived: nextArchived, status: nextArchived ? 'inactive' : 'active' }),
            });
            addToast('success', nextArchived ? 'Student archived' : 'Student restored');
            setArchiveTarget(null);
            await loadData();
          } catch (err: unknown) {
            addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title={archiveTarget?.is_archived ? 'Restore Student Record' : 'Archive Student Record'}
        message={`Are you sure you want to ${archiveTarget?.is_archived ? 'restore' : 'archive'} ${archiveTarget?.full_name}?`}
        confirmLabel={archiveTarget?.is_archived ? 'Restore' : 'Archive'}
        loading={saving}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setSaving(true);
          try {
            await apiFetch(`/api/org/users/${deleteTarget.id}`, { method: 'DELETE' });
            addToast('success', 'Student removed');
            setDeleteTarget(null);
            await loadData();
          } catch (err: unknown) {
            addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
          } finally {
            setSaving(false);
          }
        }}
        title="Delete Student Account"
        message={`Remove ${deleteTarget?.full_name} permanently from the institution?`}
        confirmLabel="Delete"
        destructive
        loading={saving}
      />
    </div>
  );
}
