import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Award,
  CheckCircle2,
  ClipboardEdit,
  FileCheck2,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { BulkImportModal, CsvExportButton } from '../ui/BulkCsvTools.tsx';
import { DataTable } from '../ui/DataTable.tsx';
import { Modal } from '../ui/Modal.tsx';
import { StatusText } from '../ui/StatusText.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useUiConfig } from '../../context/ThemeUiContext.tsx';
import { ApiError, apiFetch } from '../../lib/api.ts';
import type { CsvColumnDef } from '../../lib/csv.ts';
import type {
  AcademicSessionRecord,
  ClassRecord,
  ExaminationRecord,
  ResultRecord,
  SubjectRecord,
} from '../../types/index.ts';

interface ExaminationModuleProps {
  initialView?: 'exams' | 'marks' | 'results' | 'promotions';
}

export function ExaminationModule({ initialView = 'exams' }: ExaminationModuleProps) {
  const { user, addToast } = useAuth();
  const { t } = useUiConfig();
  const [view, setView] = useState<'exams' | 'marks' | 'results' | 'promotions'>(initialView);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [exams, setExams] = useState<ExaminationRecord[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [weightedResults, setWeightedResults] = useState<Array<{
    student_user_id: number;
    student_name: string;
    student_code: string;
    roll_number: string;
    final_percentage: number;
    final_gpa: number;
    final_grade: string;
    pass_fail: string;
  }>>([]);

  // Exam create modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    sessionId: '',
    classId: '',
    name: '',
    category: 'half_yearly',
    startDate: '',
    endDate: '',
    resultPublishDate: '',
    weightage: '50',
  });

  // Add exam subject modal
  const [examSubjTarget, setExamSubjTarget] = useState<ExaminationRecord | null>(null);
  const [examSubjForm, setExamSubjForm] = useState({ subjectId: '', fullMarks: '100', passMarks: '33', examDate: '' });

  // Marks entry state
  const [marksExamId, setMarksExamId] = useState('');
  const [marksSubjectId, setMarksSubjectId] = useState('');
  const [marksSheet, setMarksSheet] = useState<Array<{
    student_user_id: number;
    full_name: string;
    student_code: string;
    roll_number: string;
    obtained_marks: number | null;
    mark_status: string | null;
  }>>([]);
  const [marksInput, setMarksInput] = useState<Record<number, string>>({});
  const [marksFull, setMarksFull] = useState(100);
  const [bulkMarksOpen, setBulkMarksOpen] = useState(false);
  const [bulkMarksAction, setBulkMarksAction] = useState<'draft' | 'submitted'>('draft');

  // Results filter & revision modal
  const [resultExamFilter, setResultExamFilter] = useState('');
  const [weightedSessionId, setWeightedSessionId] = useState('');
  const [weightedClassId, setWeightedClassId] = useState('');
  const [reviseModalOpen, setReviseModalOpen] = useState(false);
  const [reviseForm, setReviseForm] = useState({
    examinationId: '',
    studentUserId: '',
    subjectId: '',
    newMarks: '',
    reason: '',
  });

  // Promotion state
  const [promoBatches, setPromoBatches] = useState<Array<{
    id: number;
    from_session_name: string;
    to_session_name: string;
    from_class_name: string;
    to_class_name: string;
    total_promoted: number;
    total_repeated: number;
    status: string;
    created_at: string;
  }>>([]);
  const [promoForm, setPromoForm] = useState({ fromSessionId: '', toSessionId: '', fromClassId: '', toClassId: '' });
  const [promoPreview, setPromoPreview] = useState<Array<{
    student_user_id: number;
    full_name: string;
    student_code: string;
    roll_number: string;
    gpa: number | null;
    pass_fail: string | null;
    decision: string;
  }>>([]);

  const canAdminExam = ['org_owner', 'org_admin', 'academic_admin'].includes(user?.primaryRole || '');

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, clsRes, subjRes, exRes, resData] = await Promise.all([
        apiFetch<{ sessions: AcademicSessionRecord[] }>('/api/org/sessions'),
        apiFetch<{ classes: ClassRecord[] }>('/api/org/classes'),
        apiFetch<{ subjects: SubjectRecord[] }>('/api/org/subjects'),
        apiFetch<{ examinations: ExaminationRecord[] }>('/api/org/examinations'),
        apiFetch<{ results: ResultRecord[] }>('/api/org/results'),
      ]);
      setSessions(sessRes.sessions);
      setClasses(clsRes.classes);
      setSubjects(subjRes.subjects);
      setExams(exRes.examinations);
      setResults(resData.results);

      if (canAdminExam) {
        const promoRes = await apiFetch<{ batches: typeof promoBatches }>('/api/org/promotions');
        setPromoBatches(promoRes.batches);
      }
      if (!marksExamId && exRes.examinations[0]) {
        setMarksExamId(String(exRes.examinations[0].id));
        if (exRes.examinations[0].subjects?.[0]) {
          setMarksSubjectId(String(exRes.examinations[0].subjects[0].subject_id));
        }
      }
    } catch (err) {
      addToast('error', 'Failed to load exams', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [addToast, canAdminExam, marksExamId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadMarksSheet = useCallback(async () => {
    if (!marksExamId || !marksSubjectId) {
      setMarksSheet([]);
      return;
    }
    try {
      const data = await apiFetch<{
        examSubject: { full_marks: number };
        entries: typeof marksSheet;
      }>(`/api/org/marks?examinationId=${marksExamId}&subjectId=${marksSubjectId}`);
      setMarksSheet(data.entries);
      setMarksFull(Number(data.examSubject.full_marks));
      const initial: Record<number, string> = {};
      for (const e of data.entries) {
        initial[e.student_user_id] = e.obtained_marks !== null && e.obtained_marks !== undefined ? String(e.obtained_marks) : '0';
      }
      setMarksInput(initial);
    } catch (err) {
      setMarksSheet([]);
      addToast('error', 'Marks access error', err instanceof ApiError ? err.message : undefined);
    }
  }, [marksExamId, marksSubjectId, addToast]);

  useEffect(() => {
    if (view === 'marks') {
      loadMarksSheet();
    }
  }, [view, loadMarksSheet]);

  const handleSaveMarks = async (action: 'draft' | 'submitted') => {
    if (!marksExamId || !marksSubjectId) return;
    setSaving(true);
    try {
      const entries = marksSheet.map((s) => ({
        studentUserId: s.student_user_id,
        obtainedMarks: Number(marksInput[s.student_user_id] ?? 0),
      }));
      const res = await apiFetch<{ message: string }>('/api/org/marks', {
        method: 'POST',
        body: JSON.stringify({
          examinationId: Number(marksExamId),
          subjectId: Number(marksSubjectId),
          action,
          entries,
        }),
      });
      addToast('success', 'Marks saved', res.message);
      await loadMarksSheet();
      await loadBase();
    } catch (err) {
      addToast('error', 'Failed to save marks', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleWorkflow = async (examId: number, stage: string) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/org/examinations/${examId}/workflow`, {
        method: 'POST',
        body: JSON.stringify({ stage }),
      });
      addToast('success', 'Workflow updated', res.message);
      await loadBase();
    } catch (err) {
      addToast('error', 'Workflow failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const selectedMarksExam = exams.find((e) => String(e.id) === marksExamId);

  const filteredResults = results.filter((r) => !resultExamFilter || String(r.examination_id) === resultExamFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{t('exams.title')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure exams, record subject marks, verify GPA &amp; merit rankings through approval stages, and process session promotions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start">
          {[
            { id: 'exams', label: t('exams.tabExams') },
            { id: 'marks', label: t('exams.tabMarks') },
            { id: 'results', label: t('exams.tabResults') },
            ...(canAdminExam ? [{ id: 'promotions', label: t('exams.tabPromotions') }] : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id as typeof view)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                view === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {view === 'exams' && (
        <div className="space-y-4">
          {canAdminExam && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const activeSes = sessions.find((s) => s.status === 'active') || sessions[0];
                  setExamForm({
                    sessionId: activeSes ? String(activeSes.id) : '',
                    classId: classes[0] ? String(classes[0].id) : '',
                    name: '',
                    category: 'half_yearly',
                    startDate: '',
                    endDate: '',
                    resultPublishDate: '',
                    weightage: '50',
                  });
                  setExamModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Examination</span>
              </button>
            </div>
          )}

          <div className="grid gap-4">
            {exams.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
                No examinations configured yet.
              </div>
            ) : (
              exams.map((ex) => (
                <div key={ex.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{ex.name}</h3>
                        <StatusText status={ex.approval_status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {ex.class_name} · Session {ex.session_name} · Weightage {ex.weightage}% · {ex.start_date || 'TBD'} → {ex.end_date || 'TBD'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canAdminExam && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setExamSubjTarget(ex);
                              setExamSubjForm({
                                subjectId: subjects[0] ? String(subjects[0].id) : '',
                                fullMarks: '100',
                                passMarks: '33',
                                examDate: '',
                              });
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            + Add Subject
                          </button>
                          {ex.approval_status !== 'published' && (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleWorkflow(ex.id, 'reviewed')}
                                className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded"
                              >
                                Mark Reviewed
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleWorkflow(ex.id, 'approved')}
                                className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded"
                              >
                                Approve Results
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleWorkflow(ex.id, 'published')}
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                              >
                                Publish Results
                              </button>
                            </>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMarksExamId(String(ex.id));
                          setMarksSubjectId(ex.subjects?.[0] ? String(ex.subjects[0].subject_id) : '');
                          setView('marks');
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded"
                      >
                        Enter Marks
                      </button>
                    </div>
                  </div>

                  {ex.subjects && ex.subjects.length > 0 && (
                    <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
                      {ex.subjects.map((sub) => (
                        <div key={sub.id} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded text-xs">
                          <p className="font-medium text-slate-900">{sub.subject_name}</p>
                          <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                            Full {sub.full_marks} · Pass {sub.pass_marks}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {view === 'marks' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Examination</label>
              <select
                value={marksExamId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setMarksExamId(nextId);
                  const found = exams.find((x) => String(x.id) === nextId);
                  setMarksSubjectId(found?.subjects?.[0] ? String(found.subjects[0].subject_id) : '');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select examination</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={String(ex.id)}>
                    {ex.name} — {ex.class_name} ({ex.approval_status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                value={marksSubjectId ?? ''}
                onChange={(e) => setMarksSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select subject</option>
                {(selectedMarksExam?.subjects || []).map((sub) => (
                  <option key={sub.subject_id} value={String(sub.subject_id)}>
                    {sub.subject_name} (Full: {sub.full_marks}, Pass: {sub.pass_marks})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {marksSheet.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Select an examination and subject assigned to you to enter marks.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <p className="text-xs text-slate-500">
                  Enter marks manually below or export the pre-filled student marks sheet for offline CSV editing and bulk upload.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <CsvExportButton
                    label="Export Marks Sheet CSV"
                    filename={`marks-sheet-${marksExamId}-${marksSubjectId}.csv`}
                    columns={[
                      { header: 'student_code', accessor: (m) => m.student_code },
                      { header: 'full_name', accessor: (m) => m.full_name },
                      { header: 'roll_number', accessor: (m) => m.roll_number || '' },
                      { header: 'obtained_marks', accessor: (m) => marksInput[m.student_user_id] ?? m.obtained_marks ?? 0 },
                    ]}
                    rows={marksSheet}
                  />
                  <button
                    type="button"
                    onClick={() => setBulkMarksOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Marks CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-2.5">Roll / ID</th>
                      <th className="px-4 py-2.5">Student Name</th>
                      <th className="px-4 py-2.5">Marks (Max {marksFull})</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {marksSheet.map((row) => (
                      <tr key={row.student_user_id}>
                        <td className="px-4 py-2 font-mono text-xs text-slate-600">
                          {row.roll_number || '—'} · {row.student_code}
                        </td>
                        <td className="px-4 py-2 font-medium text-slate-900">{row.full_name}</td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            max={marksFull}
                            step="0.5"
                            value={marksInput[row.student_user_id] ?? '0'}
                            onChange={(e) =>
                              setMarksInput((prev) => ({ ...prev, [row.student_user_id]: e.target.value }))
                            }
                            className="w-28 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <StatusText status={row.mark_status || 'draft'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveMarks('draft')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  <ClipboardEdit className="w-3.5 h-3.5" />
                  <span>{t('exams.saveMarksButton')}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveMarks('submitted')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Submit for Review</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {view === 'results' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={resultExamFilter ?? ''}
              onChange={(e) => setResultExamFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md"
            >
              <option value="">All Examinations</option>
              {exams.map((ex) => (
                <option key={ex.id} value={String(ex.id)}>{ex.name} ({ex.class_name})</option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-2">
              <CsvExportButton
                label="Export Results CSV"
                filename="exam-results-export.csv"
                columns={[
                  { header: 'merit_rank', accessor: (r) => r.merit_rank ?? '' },
                  { header: 'student_code', accessor: (r) => r.student_code },
                  { header: 'student_name', accessor: (r) => r.student_name },
                  { header: 'roll_number', accessor: (r) => r.roll_number || '' },
                  { header: 'class_name', accessor: (r) => r.class_name },
                  { header: 'session_name', accessor: (r) => r.session_name },
                  { header: 'examination_name', accessor: (r) => r.examination_name },
                  { header: 'total_obtained', accessor: (r) => r.total_obtained },
                  { header: 'total_full', accessor: (r) => r.total_full },
                  { header: 'percentage', accessor: (r) => r.percentage },
                  { header: 'gpa', accessor: (r) => Number(r.gpa).toFixed(2) },
                  { header: 'grade', accessor: (r) => r.grade },
                  { header: 'pass_fail', accessor: (r) => r.pass_fail },
                  { header: 'status', accessor: (r) => r.status },
                ] as CsvColumnDef<ResultRecord>[]}
                rows={filteredResults}
              />
              {canAdminExam && (
                <button
                  type="button"
                  onClick={() => {
                    setReviseForm({
                      examinationId: exams[0] ? String(exams[0].id) : '',
                      studentUserId: results[0] ? String(results[0].student_user_id) : '',
                      subjectId: subjects[0] ? String(subjects[0].id) : '',
                      newMarks: '',
                      reason: '',
                    });
                    setReviseModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Authorized Result Revision</span>
                </button>
              )}
            </div>
          </div>

          <DataTable
            data={filteredResults}
            loading={loading}
            keyExtractor={(r) => r.id}
            columns={[
              {
                key: 'rank',
                header: 'Rank',
                render: (r) => <span className="font-mono tabular-nums font-semibold text-slate-900">{r.merit_rank ? `#${r.merit_rank}` : '—'}</span>,
              },
              {
                key: 'student',
                header: 'Student',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.student_name}</p>
                    <p className="text-xs font-mono text-slate-500">{r.student_code} · Roll {r.roll_number || '—'}</p>
                  </div>
                ),
              },
              {
                key: 'exam',
                header: 'Examination',
                render: (r) => (
                  <div>
                    <p className="text-sm text-slate-800">{r.examination_name}</p>
                    <p className="text-xs text-slate-500">{r.class_name} · {r.session_name}</p>
                  </div>
                ),
              },
              {
                key: 'score',
                header: 'Total / %',
                align: 'right',
                render: (r) => (
                  <span className="font-mono tabular-nums text-slate-900">
                    {r.total_obtained}/{r.total_full} ({r.percentage}%)
                  </span>
                ),
              },
              {
                key: 'gpa',
                header: 'GPA / Grade',
                align: 'right',
                render: (r) => (
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {Number(r.gpa).toFixed(2)} ({r.grade})
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Outcome / Stage',
                render: (r) => (
                  <div className="flex flex-col gap-0.5">
                    <StatusText status={r.pass_fail} />
                    <span className="text-[11px] text-slate-400 capitalize">{r.status}</span>
                  </div>
                ),
              },
            ]}
          />

          {/* Weighted Final Session Calculation */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Weighted Final Session Result</h2>
                <p className="text-xs text-slate-500">Combine Half-Yearly, Final, and Test exam weightages into a consolidated session GPA.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={weightedSessionId ?? ''}
                  onChange={(e) => setWeightedSessionId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Session</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={weightedClassId ?? ''}
                  onChange={(e) => setWeightedClassId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    if (!weightedSessionId || !weightedClassId) return;
                    try {
                      const data = await apiFetch<{ weightedResults: typeof weightedResults }>(
                        `/api/org/results/weighted?sessionId=${weightedSessionId}&classId=${weightedClassId}`
                      );
                      setWeightedResults(data.weightedResults);
                    } catch (err) {
                      addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  Compute Weighted Summary
                </button>
              </div>
            </div>

            {weightedResults.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2 text-right">Weighted %</th>
                      <th className="px-3 py-2 text-right">Final GPA</th>
                      <th className="px-3 py-2 text-right">Grade</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {weightedResults.map((w) => (
                      <tr key={w.student_user_id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{w.student_name} ({w.student_code})</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{w.final_percentage}%</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">{w.final_gpa.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">{w.final_grade}</td>
                        <td className="px-3 py-2"><StatusText status={w.pass_fail} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'promotions' && canAdminExam && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">End-of-Session Promotion Processor</h2>
            <div className="grid sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">From Session</label>
                <select
                  value={promoForm.fromSessionId ?? ''}
                  onChange={(e) => setPromoForm({ ...promoForm, fromSessionId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">To Session</label>
                <select
                  value={promoForm.toSessionId ?? ''}
                  onChange={(e) => setPromoForm({ ...promoForm, toSessionId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">From Class</label>
                <select
                  value={promoForm.fromClassId ?? ''}
                  onChange={(e) => setPromoForm({ ...promoForm, fromClassId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select</option>
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Promote To Class</label>
                <select
                  value={promoForm.toClassId ?? ''}
                  onChange={(e) => setPromoForm({ ...promoForm, toClassId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select</option>
                  {classes.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.name}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!promoForm.fromSessionId || !promoForm.fromClassId) return;
                  try {
                    const data = await apiFetch<{ candidates: typeof promoPreview }>(
                      `/api/org/promotions/preview?fromSessionId=${promoForm.fromSessionId}&fromClassId=${promoForm.fromClassId}`
                    );
                    setPromoPreview(
                      data.candidates.map((c) => ({
                        ...c,
                        decision: c.pass_fail === 'Fail' ? 'repeated' : 'promoted',
                      }))
                    );
                  } catch (err) {
                    addToast('error', 'Preview failed', err instanceof ApiError ? err.message : undefined);
                  }
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                Load Eligible Students
              </button>
            </div>

            {promoPreview.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="border border-slate-200 rounded-md overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2">Latest Exam Outcome</th>
                        <th className="px-3 py-2">Promotion Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promoPreview.map((st, idx) => (
                        <tr key={st.student_user_id}>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {st.full_name} ({st.student_code})
                          </td>
                          <td className="px-3 py-2">
                            {st.pass_fail ? `${st.pass_fail} · GPA ${Number(st.gpa ?? 0).toFixed(2)}` : 'No published exam'}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={st.decision || 'promoted'}
                              onChange={(e) => {
                                const next = [...promoPreview];
                                next[idx] = { ...st, decision: e.target.value };
                                setPromoPreview(next);
                              }}
                              className="px-2 py-1 border border-slate-300 rounded bg-white"
                            >
                              <option value="promoted">Promote to Next Class</option>
                              <option value="repeated">Repeat Current Class</option>
                              <option value="graduated">Graduated / Completed</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        const res = await apiFetch<{ message: string }>('/api/org/promotions/execute', {
                          method: 'POST',
                          body: JSON.stringify({
                            fromSessionId: Number(promoForm.fromSessionId),
                            toSessionId: Number(promoForm.toSessionId),
                            fromClassId: Number(promoForm.fromClassId),
                            toClassId: Number(promoForm.toClassId),
                            decisions: promoPreview.map((p) => ({
                              studentUserId: p.student_user_id,
                              decision: p.decision,
                            })),
                          }),
                        });
                        addToast('success', 'Promotion executed', res.message);
                        setPromoPreview([]);
                        await loadBase();
                      } catch (err) {
                        addToast('error', 'Promotion failed', err instanceof ApiError ? err.message : undefined);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Execute Promotion Batch</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <DataTable
            data={promoBatches}
            keyExtractor={(b) => b.id}
            columns={[
              {
                key: 'batch',
                header: 'Transition',
                render: (b) => (
                  <div>
                    <p className="font-medium text-slate-900">
                      {b.from_class_name} → {b.to_class_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {b.from_session_name} → {b.to_session_name}
                    </p>
                  </div>
                ),
              },
              {
                key: 'counts',
                header: 'Promoted / Repeated',
                render: (b) => (
                  <span className="font-mono tabular-nums text-xs text-slate-800">
                    {b.total_promoted} promoted · {b.total_repeated} repeated
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (b) => <StatusText status={b.status} />,
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (b) =>
                  b.status === 'completed' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/org/promotions/${b.id}/reverse`, {
                            method: 'POST',
                            body: JSON.stringify({ reason: 'Authorized reversal' }),
                          });
                          addToast('info', 'Batch reversed');
                          await loadBase();
                        } catch (err) {
                          addToast('error', 'Reversal failed', err instanceof ApiError ? err.message : undefined);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reverse</span>
                    </button>
                  ) : null,
              },
            ]}
            emptyTitle="No promotion batches executed yet"
          />
        </div>
      )}

      {/* Create Exam Modal */}
      <Modal open={examModalOpen} onClose={() => setExamModalOpen(false)} title="Create Examination">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await apiFetch('/api/org/examinations', {
                method: 'POST',
                body: JSON.stringify({
                  ...examForm,
                  sessionId: Number(examForm.sessionId),
                  classId: Number(examForm.classId),
                  weightage: Number(examForm.weightage),
                }),
              });
              addToast('success', 'Examination created');
              setExamModalOpen(false);
              await loadBase();
            } catch (err) {
              addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Session</label>
              <select
                required
                value={examForm.sessionId ?? ''}
                onChange={(e) => setExamForm({ ...examForm, sessionId: e.target.value })}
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
                value={examForm.classId ?? ''}
                onChange={(e) => setExamForm({ ...examForm, classId: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Examination Name</label>
              <input
                type="text"
                required
                value={examForm.name}
                onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
                placeholder="Half-Yearly Examination 2026"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={examForm.category || 'half_yearly'}
                onChange={(e) => setExamForm({ ...examForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="class_test">Class Test</option>
                <option value="monthly">Monthly Exam</option>
                <option value="half_yearly">Half-Yearly Exam</option>
                <option value="final">Annual / Final Exam</option>
                <option value="pre_test">Pre-Test / Test Exam</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={examForm.startDate}
                onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
              <input
                type="date"
                value={examForm.endDate}
                onChange={(e) => setExamForm({ ...examForm, endDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Weightage %</label>
              <input
                type="number"
                required
                value={examForm.weightage}
                onChange={(e) => setExamForm({ ...examForm, weightage: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExamModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              Create Exam
            </button>
          </div>
        </form>
      </Modal>

      {/* Configure Exam Subject Modal */}
      <Modal open={Boolean(examSubjTarget)} onClose={() => setExamSubjTarget(null)} title={`Configure Subject: ${examSubjTarget?.name || ''}`} maxWidth="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!examSubjTarget) return;
            setSaving(true);
            try {
              await apiFetch(`/api/org/examinations/${examSubjTarget.id}/subjects`, {
                method: 'POST',
                body: JSON.stringify({
                  subjectId: Number(examSubjForm.subjectId),
                  fullMarks: Number(examSubjForm.fullMarks),
                  passMarks: Number(examSubjForm.passMarks),
                  examDate: examSubjForm.examDate,
                }),
              });
              addToast('success', 'Subject added to exam');
              setExamSubjTarget(null);
              await loadBase();
            } catch (err) {
              addToast('error', 'Failed', err instanceof ApiError ? err.message : undefined);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
            <select
              required
              value={examSubjForm.subjectId ?? ''}
              onChange={(e) => setExamSubjForm({ ...examSubjForm, subjectId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Marks</label>
              <input
                type="number"
                required
                value={examSubjForm.fullMarks}
                onChange={(e) => setExamSubjForm({ ...examSubjForm, fullMarks: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pass Marks</label>
              <input
                type="number"
                required
                value={examSubjForm.passMarks}
                onChange={(e) => setExamSubjForm({ ...examSubjForm, passMarks: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExamSubjTarget(null)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              Save Subject
            </button>
          </div>
        </form>
      </Modal>

      {/* Post-Publication Result Revision Modal */}
      <Modal open={reviseModalOpen} onClose={() => setReviseModalOpen(false)} title="Authorized Result Revision" maxWidth="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              const res = await apiFetch<{ message: string }>('/api/org/results/revise', {
                method: 'POST',
                body: JSON.stringify({
                  examinationId: Number(reviseForm.examinationId),
                  studentUserId: Number(reviseForm.studentUserId),
                  subjectId: Number(reviseForm.subjectId),
                  newMarks: Number(reviseForm.newMarks),
                  reason: reviseForm.reason,
                }),
              });
              addToast('success', 'Result revised', res.message);
              setReviseModalOpen(false);
              await loadBase();
            } catch (err) {
              addToast('error', 'Revision failed', err instanceof ApiError ? err.message : undefined);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Examination</label>
            <select
              required
              value={reviseForm.examinationId ?? ''}
              onChange={(e) => setReviseForm({ ...reviseForm, examinationId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={String(ex.id)}>{ex.name} ({ex.class_name})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
            <select
              required
              value={reviseForm.studentUserId ?? ''}
              onChange={(e) => setReviseForm({ ...reviseForm, studentUserId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {results
                .filter((r) => !reviseForm.examinationId || String(r.examination_id) === reviseForm.examinationId)
                .map((r) => (
                  <option key={r.id} value={String(r.student_user_id)}>
                    {r.student_name} ({r.student_code})
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={reviseForm.subjectId ?? ''}
                onChange={(e) => setReviseForm({ ...reviseForm, subjectId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={String(s.id)}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Corrected Marks</label>
              <input
                type="number"
                required
                min="0"
                step="0.5"
                value={reviseForm.newMarks}
                onChange={(e) => setReviseForm({ ...reviseForm, newMarks: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Audit Reason (Required)</label>
            <input
              type="text"
              required
              minLength={4}
              value={reviseForm.reason}
              onChange={(e) => setReviseForm({ ...reviseForm, reason: e.target.value })}
              placeholder="e.g., Recheck committee marks correction"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReviseModalOpen(false)} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Save &amp; Log Revision</span>
            </button>
          </div>
        </form>
      </Modal>
      <BulkImportModal
        open={bulkMarksOpen}
        onClose={() => setBulkMarksOpen(false)}
        title="Bulk Import Subject Marks"
        description={`Upload CSV marks for the selected examination & subject (Max ${marksFull}). Match students by student_code or email.`}
        endpoint="/api/org/bulk/import-marks"
        templateFilename={`marks-template-${marksExamId}-${marksSubjectId}.csv`}
        templateHeaders={['student_code', 'full_name', 'roll_number', 'obtained_marks']}
        sampleRow={[
          marksSheet[0]?.student_code || 'STU-2026-0001',
          marksSheet[0]?.full_name || 'Sample Student',
          marksSheet[0]?.roll_number || '1',
          String(Math.min(marksFull, 85)),
        ]}
        extraPayload={{
          examinationId: Number(marksExamId),
          subjectId: Number(marksSubjectId),
          action: bulkMarksAction,
        }}
        extraContent={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-700">Save Stage:</span>
            {(['draft', 'submitted'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setBulkMarksAction(st)}
                className={`px-3 py-1 text-xs font-medium rounded border capitalize ${
                  bulkMarksAction === st
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {st === 'draft' ? 'Save as Draft' : 'Submit for Review'}
              </button>
            ))}
          </div>
        }
        onSuccess={async () => {
          await loadMarksSheet();
          await loadBase();
        }}
      />
    </div>
  );
}
