import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, CheckSquare, RotateCcw, ShieldAlert, Square } from 'lucide-react';
import { DataTable } from '../ui/DataTable.tsx';
import { StatusText } from '../ui/StatusText.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ApiError, apiFetch } from '../../lib/api.ts';
import type {
  AcademicSessionRecord,
  ClassRecord,
  ExaminationRecord,
  PromotionBatchRecord,
  PromotionCandidateRecord,
  PromotionHistoryRecord,
  PromotionRules,
  SectionRecord,
} from '../../types/index.ts';

interface ExamPromotionViewProps {
  sessions: AcademicSessionRecord[];
  classes: ClassRecord[];
  sections: SectionRecord[];
  exams: ExaminationRecord[];
  onRefreshParent: () => Promise<void>;
}

interface CandidateDraftRow extends PromotionCandidateRecord {
  selected: boolean;
  decision: 'promoted' | 'repeated' | 'graduated' | 'transferred' | 'withdrawn';
  toClassId: string;
  toSectionId: string;
  toRollNumber: string;
  overrideReason: string;
}

export function ExamPromotionView({
  sessions,
  classes,
  sections,
  exams,
  onRefreshParent,
}: ExamPromotionViewProps) {
  const { addToast } = useAuth();
  const [saving, setSaving] = useState(false);
  const [historyTab, setHistoryTab] = useState<'records' | 'batches'>('records');

  const [promoBatches, setPromoBatches] = useState<PromotionBatchRecord[]>([]);
  const [promoRecords, setPromoRecords] = useState<PromotionHistoryRecord[]>([]);
  const [promotionRules, setPromotionRules] = useState<PromotionRules | null>(null);

  const [form, setForm] = useState({
    fromSessionId: '',
    toSessionId: '',
    fromClassId: '',
    toClassId: '',
    sectionId: '',
    examId: '',
    batchNotes: '',
  });
  const [candidates, setCandidates] = useState<CandidateDraftRow[]>([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{
        batches: PromotionBatchRecord[];
        records: PromotionHistoryRecord[];
      }>('/api/org/promotions');
      setPromoBatches(res.batches || []);
      setPromoRecords(res.records || []);
    } catch (err) {
      addToast('error', 'Failed to load promotion history', err instanceof ApiError ? err.message : undefined);
    }
  }, [addToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const availableExamsForFilter = exams.filter((ex) => {
    if (form.fromSessionId && String(ex.session_id) !== form.fromSessionId) return false;
    if (form.fromClassId && String(ex.class_id) !== form.fromClassId) return false;
    return true;
  });

  const fromClassSections = sections.filter((s) => !form.fromClassId || String(s.class_id) === form.fromClassId);

  const handleLoadStudents = async () => {
    if (!form.fromSessionId || !form.fromClassId) {
      addToast('error', 'Select Source Session and From Class first');
      return;
    }
    setSaving(true);
    try {
      const qs = new URLSearchParams({
        fromSessionId: form.fromSessionId,
        fromClassId: form.fromClassId,
      });
      if (form.examId) qs.set('examId', form.examId);
      if (form.sectionId) qs.set('sectionId', form.sectionId);

      const res = await apiFetch<{
        students: PromotionCandidateRecord[];
        promotionRules: PromotionRules;
        selectedExam: { id: number; name: string } | null;
      }>(`/api/org/promotions/preview?${qs.toString()}`);

      setPromotionRules(res.promotionRules);
      if (res.selectedExam && !form.examId) {
        setForm((prev) => ({ ...prev, examId: String(res.selectedExam!.id) }));
      }
      setCandidates(
        (res.students || []).map((st) => ({
          ...st,
          selected: true,
          decision: st.suggestedDecision || (st.eligible ? 'promoted' : 'repeated'),
          toClassId: form.toClassId,
          toSectionId: '',
          toRollNumber: st.roll_number || '',
          overrideReason: '',
        }))
      );
    } catch (err) {
      addToast('error', 'Preview failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSelectEligibleOnly = () => {
    setCandidates((prev) =>
      prev.map((c) => ({
        ...c,
        selected: c.eligible,
        decision: c.eligible ? 'promoted' : 'repeated',
      }))
    );
  };

  const handleSelectAll = (checked: boolean) => {
    setCandidates((prev) => prev.map((c) => ({ ...c, selected: checked })));
  };

  const handleExecutePromotion = async () => {
    const selectedRows = candidates.filter((c) => c.selected);
    if (selectedRows.length === 0) {
      addToast('error', 'Select at least one student to process');
      return;
    }
    if (!form.toSessionId || !form.toClassId || form.fromSessionId === form.toSessionId) {
      addToast('error', 'Select a distinct target session and default promotion class');
      return;
    }

    const missingOverride = selectedRows.find(
      (r) => r.decision === 'promoted' && form.examId && !r.eligible && r.overrideReason.trim().length < 3
    );
    if (missingOverride) {
      addToast(
        'error',
        'Override Reason Required',
        `${missingOverride.full_name} did not meet exam promotion criteria. Enter an override reason (3+ chars) or change decision to Repeat.`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/org/promotions/execute', {
        method: 'POST',
        body: JSON.stringify({
          fromSessionId: Number(form.fromSessionId),
          toSessionId: Number(form.toSessionId),
          fromClassId: Number(form.fromClassId),
          toClassId: Number(form.toClassId),
          examinationId: form.examId ? Number(form.examId) : null,
          batchNotes: form.batchNotes,
          decisions: selectedRows.map((r) => ({
            studentUserId: r.student_user_id,
            decision: r.decision,
            toClassId: r.toClassId ? Number(r.toClassId) : Number(form.toClassId),
            toSectionId: r.toSectionId ? Number(r.toSectionId) : null,
            toRollNumber: r.toRollNumber,
            overrideReason: r.overrideReason,
          })),
        }),
      });
      addToast('success', 'Promotion completed', res.message);
      setCandidates([]);
      await loadHistory();
      await onRefreshParent();
    } catch (err) {
      addToast('error', 'Promotion failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = candidates.filter((c) => c.selected).length;
  const eligibleCount = candidates.filter((c) => c.eligible).length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Exam-Result Based Student Promotion</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Evaluate promotion eligibility using centralized manual or online examination results while preserving all historical transcripts.
            </p>
          </div>
          {promotionRules && (
            <div className="text-[11px] bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5 font-mono text-slate-700">
              Rules: Min GPA {promotionRules.minGpa} · Min {promotionRules.minPercentage}% ·{' '}
              {promotionRules.allowWithFailedSubjects
                ? `Max ${promotionRules.maxFailedSubjects} failed subject(s)`
                : 'Must pass all subjects'}
            </div>
          )}
        </div>

        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">1. From Session</label>
            <select
              value={form.fromSessionId}
              onChange={(e) => setForm({ ...form, fromSessionId: e.target.value, examId: '' })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select Session</option>
              {sessions.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">2. From Class</label>
            <select
              value={form.fromClassId}
              onChange={(e) => setForm({ ...form, fromClassId: e.target.value, sectionId: '', examId: '' })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select Class</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">3. Section (Optional)</label>
            <select
              value={form.sectionId}
              onChange={(e) => setForm({ ...form, sectionId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">All Sections</option>
              {fromClassSections.map((sec) => (
                <option key={sec.id} value={String(sec.id)}>{sec.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">4. Reference Exam</label>
            <select
              value={form.examId}
              onChange={(e) => setForm({ ...form, examId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Auto / Latest Exam</option>
              {availableExamsForFilter.map((ex) => (
                <option key={ex.id} value={String(ex.id)}>
                  {ex.name} ({ex.approval_status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">5. To Session</label>
            <select
              value={form.toSessionId}
              onChange={(e) => setForm({ ...form, toSessionId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Select Next Session</option>
              {sessions.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">6. Promote To Class</label>
            <select
              value={form.toClassId}
              onChange={(e) => {
                const nextCls = e.target.value;
                setForm({ ...form, toClassId: nextCls });
                setCandidates((prev) => prev.map((c) => ({ ...c, toClassId: nextCls, toSectionId: '' })));
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Target Class</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <input
            type="text"
            placeholder="Optional promotion batch remarks (e.g., Annual Exam 2026 Promotion)..."
            value={form.batchNotes}
            onChange={(e) => setForm({ ...form, batchNotes: e.target.value })}
            className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-300 rounded-md"
          />
          <button
            type="button"
            disabled={saving}
            onClick={handleLoadStudents}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap cursor-pointer"
          >
            Load Exam-Based Candidates
          </button>
        </div>

        {candidates.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  {selectedCount} of {candidates.length} selected
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-emerald-700 font-medium">{eligibleCount} eligible</span>
                <span className="text-slate-400">·</span>
                <span className="text-rose-700 font-medium">{candidates.length - eligibleCount} not eligible</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectEligibleOnly}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Select Eligible &amp; Auto-Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAll(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAll(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="px-3 py-2 w-8">Pick</th>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Exam Outcome &amp; Eligibility</th>
                    <th className="px-3 py-2">Decision</th>
                    <th className="px-3 py-2">Target Class &amp; Section</th>
                    <th className="px-3 py-2">New Roll</th>
                    <th className="px-3 py-2">Override Reason (If Ineligible)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {candidates.map((st, idx) => {
                    const effTargetClassId = st.decision === 'promoted' ? (st.toClassId || form.toClassId) : form.fromClassId;
                    const targetSections = sections.filter((sec) => String(sec.class_id) === effTargetClassId);
                    const needsOverride = Boolean(form.examId) && st.decision === 'promoted' && !st.eligible;

                    return (
                      <tr key={st.student_user_id} className={!st.selected ? 'opacity-55' : undefined}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={st.selected}
                            onChange={(e) => {
                              const next = [...candidates];
                              next[idx] = { ...st, selected: e.target.checked };
                              setCandidates(next);
                            }}
                            className="w-4 h-4 rounded"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-900">{st.full_name}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {st.student_code} · Roll {st.roll_number || '—'}
                            {st.section_name ? ` · Sec ${st.section_name}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusText status={st.passFail} />
                            <span className="font-mono text-slate-800 tabular-nums">
                              {st.gpa !== null ? `GPA ${Number(st.gpa).toFixed(2)} (${st.grade}) · ${st.percentage}%` : 'No Exam Result'}
                            </span>
                          </div>
                          <p className={`text-[11px] mt-0.5 ${st.eligible ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {st.eligibilityReason}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={st.decision}
                            onChange={(e) => {
                              const next = [...candidates];
                              next[idx] = {
                                ...st,
                                decision: e.target.value as CandidateDraftRow['decision'],
                              };
                              setCandidates(next);
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white"
                          >
                            <option value="promoted">Promote to Next Class</option>
                            <option value="repeated">Repeat / Retain in Class</option>
                            <option value="graduated">Graduated</option>
                            <option value="transferred">Transferred Out</option>
                            <option value="withdrawn">Withdrawn</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          {st.decision === 'promoted' ? (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={st.toClassId || form.toClassId}
                                onChange={(e) => {
                                  const next = [...candidates];
                                  next[idx] = { ...st, toClassId: e.target.value, toSectionId: '' };
                                  setCandidates(next);
                                }}
                                className="px-2 py-1 border border-slate-300 rounded bg-white"
                              >
                                <option value="">Target Class</option>
                                {classes.map((c) => (
                                  <option key={c.id} value={String(c.id)}>{c.name}</option>
                                ))}
                              </select>
                              <select
                                value={st.toSectionId}
                                onChange={(e) => {
                                  const next = [...candidates];
                                  next[idx] = { ...st, toSectionId: e.target.value };
                                  setCandidates(next);
                                }}
                                className="px-2 py-1 border border-slate-300 rounded bg-white"
                              >
                                <option value="">Section</option>
                                {targetSections.map((sec) => (
                                  <option key={sec.id} value={String(sec.id)}>{sec.name}</option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              {st.decision === 'repeated' ? 'Retained in same class' : 'Status update only'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={st.toRollNumber}
                            onChange={(e) => {
                              const next = [...candidates];
                              next[idx] = { ...st, toRollNumber: e.target.value };
                              setCandidates(next);
                            }}
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono bg-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          {needsOverride ? (
                            <div className="flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <input
                                type="text"
                                placeholder="Required override reason..."
                                value={st.overrideReason}
                                onChange={(e) => {
                                  const next = [...candidates];
                                  next[idx] = { ...st, overrideReason: e.target.value };
                                  setCandidates(next);
                                }}
                                className="w-44 px-2 py-1 border border-amber-300 bg-amber-50/40 rounded text-xs"
                              />
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleExecutePromotion}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Execute Promotion ({selectedCount} Students)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Promotion History Tabs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Promotion &amp; Progression Audit History</h3>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setHistoryTab('records')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                historyTab === 'records' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Student Records ({promoRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('batches')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                historyTab === 'batches' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Promotion Batches ({promoBatches.length})
            </button>
          </div>
        </div>

        {historyTab === 'records' ? (
          <DataTable
            data={promoRecords}
            keyExtractor={(r) => r.id}
            emptyTitle="No student promotion records yet"
            columns={[
              {
                key: 'student',
                header: 'Student',
                render: (r) => (
                  <div>
                    <p className="font-medium text-slate-900">{r.student_name}</p>
                    <p className="text-xs font-mono text-slate-500">{r.student_code}</p>
                  </div>
                ),
              },
              {
                key: 'transition',
                header: 'Academic Transition',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-medium text-slate-900">
                      {r.from_class_name}
                      {r.from_section_name ? ` (${r.from_section_name})` : ''} → {r.to_class_name}
                      {r.to_section_name ? ` (${r.to_section_name})` : ''}
                    </p>
                    <p className="text-slate-500">
                      {r.from_session_name} → {r.to_session_name} · New Roll {r.to_roll_number || '—'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'exam',
                header: 'Exam Outcome Snapshot',
                render: (r) => (
                  <div className="text-xs">
                    <p className="text-slate-800">{r.examination_name || 'Manual / Direct'}</p>
                    {r.gpa !== null && (
                      <p className="font-mono text-slate-500 tabular-nums">
                        GPA {Number(r.gpa).toFixed(2)} ({r.grade}) · {r.pass_fail}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'decision',
                header: 'Decision',
                render: (r) => (
                  <div>
                    <StatusText status={r.decision} />
                    {Boolean(r.is_override) && (
                      <p className="text-[11px] text-amber-700 mt-0.5">Override: {r.override_reason}</p>
                    )}
                  </div>
                ),
              },
              {
                key: 'actor',
                header: 'Processed By / Date',
                render: (r) => (
                  <div className="text-xs text-slate-600">
                    <p>{r.processed_by_name}</p>
                    <p className="font-mono text-[11px] text-slate-400">{r.created_at?.slice(0, 10)}</p>
                  </div>
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            data={promoBatches}
            keyExtractor={(b) => b.id}
            emptyTitle="No promotion batches executed yet"
            columns={[
              {
                key: 'batch',
                header: 'Batch Transition',
                render: (b) => (
                  <div>
                    <p className="font-medium text-slate-900">
                      {b.from_class_name} → {b.to_class_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {b.from_session_name} → {b.to_session_name}
                      {b.examination_name ? ` · ${b.examination_name}` : ''}
                    </p>
                  </div>
                ),
              },
              {
                key: 'counts',
                header: 'Promoted / Retained',
                render: (b) => (
                  <span className="font-mono tabular-nums text-xs text-slate-800">
                    {b.total_promoted} promoted · {b.total_repeated} retained/other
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
                            body: JSON.stringify({ reason: 'Authorized admin reversal' }),
                          });
                          addToast('info', 'Batch reversed');
                          await loadHistory();
                          await onRefreshParent();
                        } catch (err) {
                          addToast('error', 'Reversal failed', err instanceof ApiError ? err.message : undefined);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reverse</span>
                    </button>
                  ) : null,
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
