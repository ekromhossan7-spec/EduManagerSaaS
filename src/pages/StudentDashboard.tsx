import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Banknote,
  Bell,
  BookOpen,
  Building2,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
} from 'lucide-react';
import { AssignmentsModule } from '../components/institution/AssignmentsModule.tsx';
import { FinanceModule } from '../components/institution/FinanceModule.tsx';
import { GovernanceModule } from '../components/institution/GovernanceModule.tsx';
import { DashboardLayout, type NavItem } from '../components/layout/DashboardLayout.tsx';
import { StatusText } from '../components/ui/StatusText.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useUiConfig } from '../context/ThemeUiContext.tsx';
import { ApiError, apiFetch } from '../lib/api.ts';
import type { ResultRecord } from '../types/index.ts';
import { ProfilePage } from './ProfilePage.tsx';

interface StudentDashboardData {
  organization: {
    id: number;
    name: string;
    code: string;
    email: string;
    phone: string;
    address: string;
    currency: string;
    logo_url?: string;
  } | null;
  studentProfile: {
    student_code: string;
    admission_number: string;
    roll_number: string;
    enrollment_date: string;
    guardian_name: string;
    guardian_phone: string;
    class_id: number | null;
    class_name: string | null;
    class_code: string | null;
    section_name: string | null;
    grade_level: string | null;
    schedule: string | null;
    room: string | null;
    teacher_name: string | null;
    teacher_email: string | null;
  } | null;
  enrollments: Array<{
    id: number;
    session_name: string;
    class_name: string;
    section_name: string | null;
    roll_number: string;
    status: string;
  }>;
  stats: {
    publishedResults: number;
    pendingAssignments: number;
    totalDueAmount: number;
  };
}

export function StudentDashboard() {
  const { user, addToast } = useAuth();
  const { t, logoUrl } = useUiConfig();
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [results, setResults] = useState<ResultRecord[]>([]);

  const navItems: NavItem[] = [
    { id: 'overview', label: t('nav.studentOverview', 'Student Overview'), icon: LayoutDashboard },
    { id: 'results', label: t('nav.studentResults', 'Published Results'), icon: Award },
    { id: 'assignments', label: t('nav.assignments', 'Assignments'), icon: ClipboardList },
    { id: 'fees', label: t('nav.studentFees', 'Fees & Invoices'), icon: Banknote },
    { id: 'notices', label: t('nav.teacherNotices', 'Notice Board'), icon: Bell },
    { id: 'class', label: t('nav.studentClass', 'Class & History'), icon: BookOpen },
  ];

  const loadStudentPortal = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, resultsRes] = await Promise.all([
        apiFetch<StudentDashboardData>('/api/student/dashboard'),
        apiFetch<{ results: ResultRecord[] }>('/api/org/results'),
      ]);
      setData(dashRes);
      setResults(resultsRes.results || []);
    } catch (err) {
      addToast('error', 'Failed to load student dashboard', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadStudentPortal();
  }, [loadStudentPortal]);

  const profile = data?.studentProfile;
  const org = data?.organization;

  const breadcrumbCurrent =
    activeTab === 'profile'
      ? t('nav.profile', 'Personal Profile')
      : navItems.find((i) => i.id === activeTab)?.label || t('nav.overview', 'Overview');

  return (
    <DashboardLayout
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      breadcrumbSection="Student Portal"
      breadcrumbCurrent={breadcrumbCurrent}
    >
      {activeTab === 'profile' ? (
        <ProfilePage />
      ) : activeTab === 'assignments' ? (
        <AssignmentsModule />
      ) : activeTab === 'fees' ? (
        <FinanceModule mode="payer" />
      ) : activeTab === 'notices' ? (
        <GovernanceModule initialTab="notices" noticesOnly />
      ) : activeTab === 'results' ? (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Published Examination Results</h1>
            <p className="text-sm text-slate-500 mt-1">
              Official transcripts, GPA (5.0 scale), merit position, and subject-wise marks breakdown.
            </p>
          </div>

          {loading ? (
            <div className="h-44 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ) : results.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
              <Award className="w-8 h-8 text-slate-300 mx-auto" />
              <h2 className="text-base font-medium text-slate-900 mt-3">No Published Results Yet</h2>
              <p className="text-xs text-slate-500 mt-1">
                Only results approved and published by your institution administrator appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {results.map((r) => (
                <div key={r.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-slate-500">
                        {r.session_name} · {r.class_name} · {r.examination_category}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 mt-0.5">{r.examination_name}</h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div>
                        <span className="text-slate-500">Score: </span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {r.total_obtained}/{r.total_full} ({Number(r.percentage).toFixed(1)}%)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">GPA: </span>
                        <span className="font-mono font-semibold text-blue-700 tabular-nums">
                          {Number(r.gpa).toFixed(2)} ({r.grade})
                        </span>
                      </div>
                      {r.merit_rank && (
                        <div>
                          <span className="text-slate-500">Merit Rank: </span>
                          <span className="font-mono font-semibold text-slate-900">#{r.merit_rank}</span>
                        </div>
                      )}
                      <StatusText status={r.pass_fail} />
                    </div>
                  </div>

                  {r.subject_marks && r.subject_marks.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/30">
                            <th className="px-5 py-2 font-semibold">Subject</th>
                            <th className="px-5 py-2 font-semibold text-right">Full Marks</th>
                            <th className="px-5 py-2 font-semibold text-right">Pass Marks</th>
                            <th className="px-5 py-2 font-semibold text-right">Obtained</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {r.subject_marks.map((sm) => (
                            <tr key={sm.subject_id}>
                              <td className="px-5 py-2 font-medium text-slate-900">
                                {sm.subject_name} <span className="font-mono text-slate-400">({sm.subject_code})</span>
                              </td>
                              <td className="px-5 py-2 text-right font-mono tabular-nums text-slate-600">{sm.full_marks}</td>
                              <td className="px-5 py-2 text-right font-mono tabular-nums text-slate-600">{sm.pass_marks}</td>
                              <td className="px-5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {sm.obtained_marks}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'class' ? (
        <div className="space-y-6 max-w-4xl">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Class Information & Enrollment History</h1>
            <p className="text-sm text-slate-500 mt-1">
              Details for your current class and academic session enrollments at {org?.name || 'your institution'}.
            </p>
          </div>

          {loading ? (
            <div className="h-44 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ) : !profile?.class_id ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <h2 className="text-base font-medium text-slate-900 mt-3">No Class Assigned Yet</h2>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {profile.class_name} {profile.section_name ? `— Section ${profile.section_name}` : ''}
                  </h2>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {profile.class_code} · Roll {profile.roll_number || '—'}
                  </p>
                </div>
                <span className="text-xs font-medium text-blue-700">
                  {profile.grade_level || 'Standard Track'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Class Teacher</p>
                  <p className="font-medium text-slate-900 mt-0.5">{profile.teacher_name || 'To be assigned'}</p>
                  {profile.teacher_email && (
                    <p className="text-xs text-slate-500 mt-0.5">{profile.teacher_email}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-500">Schedule & Room</p>
                  <p className="font-medium text-slate-900 mt-0.5">{profile.schedule || 'Schedule pending'}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {profile.room ? `Room ${profile.room}` : 'Room not assigned'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {data?.enrollments && data.enrollments.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                <h2 className="text-sm font-semibold text-slate-900">Session Enrollment History</h2>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/40">
                    <th className="px-4 py-2">Session</th>
                    <th className="px-4 py-2">Class</th>
                    <th className="px-4 py-2">Roll</th>
                    <th className="px-4 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.enrollments.map((en) => (
                    <tr key={en.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{en.session_name}</td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {en.class_name} {en.section_name ? `(${en.section_name})` : ''}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{en.roll_number || '—'}</td>
                      <td className="px-4 py-2.5"><StatusText status={en.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-3.5">
            {(org?.logo_url || logoUrl) && (
              <img
                src={org?.logo_url || logoUrl}
                alt={org?.name || 'Institute Logo'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
              />
            )}
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Welcome, {user?.fullName}</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Student portal for {org?.name || user?.organizationName || 'your institution'}
                {org?.code ? ` (${org.code})` : ''}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Student ID & Roll</span>
                <GraduationCap className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold font-mono text-slate-900 tabular-nums mt-2">
                {loading ? '—' : profile?.student_code || '—'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">Roll: {profile?.roll_number || '—'}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Published Results</span>
                <Award className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-3xl font-semibold text-slate-900 tabular-nums mt-2">
                {loading ? '—' : data?.stats.publishedResults ?? 0}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('results')}
                className="text-xs font-medium text-blue-700 hover:underline mt-1"
              >
                View marksheets →
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Pending Assignments</span>
                <ClipboardList className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-3xl font-semibold text-amber-700 tabular-nums mt-2">
                {loading ? '—' : data?.stats.pendingAssignments ?? 0}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('assignments')}
                className="text-xs font-medium text-blue-700 hover:underline mt-1"
              >
                Open assignments →
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Pending Fee Dues</span>
                <Banknote className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold font-mono text-slate-900 tabular-nums mt-2">
                {loading ? '—' : `৳${Number(data?.stats.totalDueAmount ?? 0).toLocaleString('en-BD')}`}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('fees')}
                className="text-xs font-medium text-blue-700 hover:underline mt-1"
              >
                Pay fees / invoices →
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Academic & Enrollment Summary</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Institution</p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>{org?.name || '—'}</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Class / Section</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {profile?.class_name || 'Unassigned'}
                  {profile?.section_name ? ` (${profile.section_name})` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Admission Number</p>
                <p className="font-mono text-slate-900 mt-0.5">{profile?.admission_number || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Guardian Contact</p>
                <p className="text-slate-900 mt-0.5">
                  {profile?.guardian_name || 'Not listed'}
                  {profile?.guardian_phone ? ` (${profile.guardian_phone})` : ''}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
