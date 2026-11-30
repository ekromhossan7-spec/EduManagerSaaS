import crypto from 'node:crypto';
import type { Express, Response } from 'express';
import { execSql, queryAll, queryOne, withTransaction, type SqlExecutor } from '../db.ts';
import {
  ACADEMIC_ROLES,
  logActivity,
  logAuditEvent,
  requireAuth,
  requireRole,
  STAFF_ROLES,
  type AuthRequest,
} from '../auth.ts';
import { getInstitutionSettings, sanitizeText, type GradingRule } from '../helpers.ts';

function evaluateGrade(percentage: number, scale: GradingRule[]): { grade: string; gpa: number } {
  const sorted = [...scale].sort((a, b) => Number(b.minPercent) - Number(a.minPercent));
  for (const rule of sorted) {
    if (percentage >= Number(rule.minPercent)) {
      return { grade: rule.grade, gpa: Number(rule.gpa) };
    }
  }
  return { grade: 'F', gpa: 0.0 };
}

async function isTeacherAssignedToClassOrSubject(
  orgId: number,
  teacherUserId: number,
  classId: number,
  subjectId?: number
): Promise<boolean> {
  const classTeacher = await queryOne(
    'SELECT id FROM classes WHERE id = ? AND organization_id = ? AND teacher_id = ?',
    [classId, orgId, teacherUserId]
  );
  if (classTeacher) return true;

  if (subjectId) {
    const subjAssign = await queryOne(
      'SELECT id FROM class_subjects WHERE organization_id = ? AND class_id = ? AND subject_id = ? AND teacher_id = ?',
      [orgId, classId, subjectId, teacherUserId]
    );
    return Boolean(subjAssign);
  }

  const anySubj = await queryOne(
    'SELECT id FROM class_subjects WHERE organization_id = ? AND class_id = ? AND teacher_id = ?',
    [orgId, classId, teacherUserId]
  );
  return Boolean(anySubj);
}

export async function recalculateExamResults(
  orgId: number,
  examinationId: number,
  targetStatus: 'draft' | 'approved' | 'published',
  executor?: SqlExecutor
): Promise<void> {
  const exam = await queryOne<{ id: number; class_id: number; session_id: number; approval_status: string }>(
    'SELECT id, class_id, session_id, approval_status FROM examinations WHERE id = ? AND organization_id = ?',
    [examinationId, orgId],
    executor
  );
  if (!exam) return;

  const settings = await getInstitutionSettings(orgId, executor);
  const examSubjects = await queryAll<{ subject_id: number; full_marks: number; pass_marks: number }>(
    'SELECT subject_id, full_marks, pass_marks FROM examination_subjects WHERE examination_id = ? AND organization_id = ?',
    [examinationId, orgId],
    executor
  );
  if (examSubjects.length === 0) return;

  const students = await queryAll<{ student_user_id: number }>(
    `SELECT sp.user_id as student_user_id
     FROM student_profiles sp
     JOIN users u ON u.id = sp.user_id
     WHERE sp.organization_id = ? AND sp.class_id = ? AND u.status = 'active'`,
    [orgId, exam.class_id],
    executor
  );

  const allMarks = await queryAll<{ student_user_id: number; subject_id: number; obtained_marks: number }>(
    'SELECT student_user_id, subject_id, obtained_marks FROM marks WHERE examination_id = ? AND organization_id = ?',
    [examinationId, orgId],
    executor
  );

  const marksMap = new Map<string, number>();
  for (const m of allMarks) {
    marksMap.set(`${m.student_user_id}:${m.subject_id}`, Number(m.obtained_marks));
  }

  const computed: Array<{
    studentUserId: number;
    totalObtained: number;
    totalFull: number;
    percentage: number;
    gpa: number;
    grade: string;
    passFail: 'Pass' | 'Fail';
  }> = [];

  for (const st of students) {
    const sid = Number(st.student_user_id);
    let totalObtained = 0;
    let totalFull = 0;
    let gpaSum = 0;
    let failedAnySubject = false;

    for (const sub of examSubjects) {
      const full = Number(sub.full_marks);
      const pass = Number(sub.pass_marks);
      const obtained = marksMap.get(`${sid}:${sub.subject_id}`) ?? 0;
      totalObtained += obtained;
      totalFull += full;

      const subPercent = full > 0 ? (obtained / full) * 100 : 0;
      if (obtained < pass) {
        failedAnySubject = true;
      } else {
        const subGrade = evaluateGrade(subPercent, settings.gradingScale);
        gpaSum += subGrade.gpa;
      }
    }

    const overallPercent = totalFull > 0 ? Number(((totalObtained / totalFull) * 100).toFixed(2)) : 0;
    const passedOverall = !failedAnySubject && overallPercent >= settings.passingPercentage;
    const avgGpa = passedOverall && examSubjects.length > 0 ? Number((gpaSum / examSubjects.length).toFixed(2)) : 0.0;
    const finalGrade = passedOverall ? evaluateGrade(overallPercent, settings.gradingScale).grade : 'F';

    computed.push({
      studentUserId: sid,
      totalObtained: Number(totalObtained.toFixed(2)),
      totalFull: Number(totalFull.toFixed(2)),
      percentage: overallPercent,
      gpa: avgGpa,
      grade: finalGrade,
      passFail: passedOverall ? 'Pass' : 'Fail',
    });
  }

  // Merit rank for passing students
  const ranked = [...computed]
    .filter((c) => c.passFail === 'Pass')
    .sort((a, b) => b.totalObtained - a.totalObtained || b.gpa - a.gpa);

  const rankMap = new Map<number, number>();
  if (settings.enableMeritRank) {
    ranked.forEach((item, idx) => {
      rankMap.set(item.studentUserId, idx + 1);
    });
  }

  const publishedAt = targetStatus === 'published' ? new Date().toISOString() : null;

  for (const row of computed) {
    const rank = rankMap.get(row.studentUserId) ?? null;
    await execSql(
      `INSERT INTO results (
         organization_id, examination_id, student_user_id, total_obtained, total_full,
         percentage, gpa, grade, pass_fail, merit_rank, status, published_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(examination_id, student_user_id) DO UPDATE SET
         total_obtained = excluded.total_obtained,
         total_full = excluded.total_full,
         percentage = excluded.percentage,
         gpa = excluded.gpa,
         grade = excluded.grade,
         pass_fail = excluded.pass_fail,
         merit_rank = excluded.merit_rank,
         status = excluded.status,
         published_at = COALESCE(results.published_at, excluded.published_at)`,
      [
        orgId,
        examinationId,
        row.studentUserId,
        row.totalObtained,
        row.totalFull,
        row.percentage,
        row.gpa,
        row.grade,
        row.passFail,
        rank,
        targetStatus,
        publishedAt,
      ],
      executor
    );
  }
}

export function registerExamRoutes(app: Express): void {
  // =========================================================================
  // EXAMINATIONS & SUBJECT CONFIGURATION
  // =========================================================================

  app.get('/api/org/examinations', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) {
        res.status(403).json({ error: 'No institution assigned.' });
        return;
      }

      const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
      const classId = req.query.classId ? Number(req.query.classId) : null;

      let whereClause = 'WHERE e.organization_id = ?';
      const params: Array<string | number> = [orgId];

      if (sessionId) {
        whereClause += ' AND e.session_id = ?';
        params.push(sessionId);
      }
      if (classId) {
        whereClause += ' AND e.class_id = ?';
        params.push(classId);
      }

      if (req.user!.primaryRole === 'student') {
        const sp = await queryOne<{ class_id: number | null }>(
          'SELECT class_id FROM student_profiles WHERE user_id = ? AND organization_id = ?',
          [req.user!.id, orgId]
        );
        if (!sp?.class_id) {
          res.json({ examinations: [] });
          return;
        }
        whereClause += " AND e.class_id = ? AND e.status = 'active'";
        params.push(sp.class_id);
      } else if (req.user!.primaryRole === 'teacher') {
        whereClause += ` AND (
          EXISTS (SELECT 1 FROM classes c2 WHERE c2.id = e.class_id AND c2.teacher_id = ? AND c2.organization_id = e.organization_id)
          OR EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = e.class_id AND cs.teacher_id = ? AND cs.organization_id = e.organization_id)
        )`;
        params.push(req.user!.id, req.user!.id);
      }

      const exams = await queryAll<Record<string, unknown>>(
        `SELECT e.*, c.name as class_name, c.code as class_code, s.name as session_name
         FROM examinations e
         JOIN classes c ON c.id = e.class_id
         JOIN academic_sessions s ON s.id = e.session_id
         ${whereClause}
         ORDER BY e.id DESC`,
        params
      );

      const examIds = exams.map((e) => Number(e.id));
      let subjectsByExam: Record<number, Array<Record<string, unknown>>> = {};

      if (examIds.length > 0) {
        const placeholders = examIds.map(() => '?').join(',');
        const subRows = await queryAll<Record<string, unknown>>(
          `SELECT es.*, sub.name as subject_name, sub.code as subject_code
           FROM examination_subjects es
           JOIN subjects sub ON sub.id = es.subject_id
           WHERE es.organization_id = ? AND es.examination_id IN (${placeholders})
           ORDER BY sub.name ASC`,
          [orgId, ...examIds]
        );
        subjectsByExam = {};
        for (const r of subRows) {
          const eid = Number(r.examination_id);
          if (!subjectsByExam[eid]) subjectsByExam[eid] = [];
          subjectsByExam[eid].push(r);
        }
      }

      res.json({
        examinations: exams.map((e) => ({
          ...e,
          subjects: subjectsByExam[Number(e.id)] || [],
        })),
      });
    } catch (err) {
      console.error('List examinations failed:', err);
      res.status(500).json({ error: 'Failed to load examinations.' });
    }
  });

  app.post('/api/org/examinations', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessionId = Number(req.body?.sessionId);
      const classId = Number(req.body?.classId);
      const name = sanitizeText(req.body?.name, 120);
      const category = sanitizeText(req.body?.category, 40) || 'final';
      const startDate = sanitizeText(req.body?.startDate, 20);
      const endDate = sanitizeText(req.body?.endDate, 20);
      const resultPublishDate = sanitizeText(req.body?.resultPublishDate, 20);
      const weightage = Number(req.body?.weightage ?? 100);

      if (!sessionId || !classId || !name) {
        res.status(400).json({ error: 'Session, class, and examination name are required.' });
        return;
      }

      const [sess, cls] = await Promise.all([
        queryOne('SELECT id FROM academic_sessions WHERE id = ? AND organization_id = ?', [sessionId, orgId]),
        queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]),
      ]);
      if (!sess || !cls) {
        res.status(403).json({ error: 'Session and class must belong to your institution.' });
        return;
      }

      const examId = await withTransaction(async (tx) => {
        const info = await execSql(
          `INSERT INTO examinations (
             organization_id, session_id, class_id, name, category, start_date, end_date,
             result_publish_date, weightage, status, approval_status
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'draft')`,
          [orgId, sessionId, classId, name, category, startDate, endDate, resultPublishDate, weightage],
          tx
        );
        const createdExamId = info.lastInsertRowid;

        const inputSubjects = Array.isArray(req.body?.subjects) ? req.body.subjects : [];
        if (inputSubjects.length > 0) {
          for (const s of inputSubjects) {
            const subjectId = Number(s.subjectId);
            if (!subjectId) continue;
            await execSql(
              `INSERT OR IGNORE INTO examination_subjects (organization_id, examination_id, subject_id, full_marks, pass_marks, exam_date)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [orgId, createdExamId, subjectId, Number(s.fullMarks ?? 100), Number(s.passMarks ?? 33), sanitizeText(s.examDate, 20)],
              tx
            );
          }
        } else {
          // Auto-populate from class_subjects if configured
          const assigned = await queryAll<{ subject_id: number; full_marks: number; pass_marks: number }>(
            'SELECT subject_id, full_marks, pass_marks FROM class_subjects WHERE organization_id = ? AND class_id = ?',
            [orgId, classId],
            tx
          );
          for (const a of assigned) {
            await execSql(
              `INSERT OR IGNORE INTO examination_subjects (organization_id, examination_id, subject_id, full_marks, pass_marks)
               VALUES (?, ?, ?, ?, ?)`,
              [orgId, createdExamId, a.subject_id, a.full_marks, a.pass_marks],
              tx
            );
          }
        }

        return createdExamId;
      });

      await logActivity({
        organizationId: orgId,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.primaryRole,
        action: 'Created Examination',
        module: 'Examination',
        details: `${name} (${category})`,
      });

      res.status(201).json({ examination: await queryOne('SELECT * FROM examinations WHERE id = ?', [examId]), message: 'Examination created.' });
    } catch (err) {
      console.error('Create examination failed:', err);
      res.status(500).json({ error: 'Failed to create examination.' });
    }
  });

  app.patch('/api/org/examinations/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>(
        'SELECT * FROM examinations WHERE id = ? AND organization_id = ?',
        [id, orgId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 120) : String(existing.name);
      const category = req.body?.category !== undefined ? sanitizeText(req.body.category, 40) : String(existing.category);
      const startDate = req.body?.startDate !== undefined ? sanitizeText(req.body.startDate, 20) : String(existing.start_date || '');
      const endDate = req.body?.endDate !== undefined ? sanitizeText(req.body.endDate, 20) : String(existing.end_date || '');
      const resultPublishDate = req.body?.resultPublishDate !== undefined ? sanitizeText(req.body.resultPublishDate, 20) : String(existing.result_publish_date || '');
      const weightage = req.body?.weightage !== undefined ? Number(req.body.weightage) : Number(existing.weightage);
      const status = req.body?.status === 'disabled' || req.body?.status === 'active' ? req.body.status : String(existing.status);

      await execSql(
        `UPDATE examinations
         SET name = ?, category = ?, start_date = ?, end_date = ?, result_publish_date = ?, weightage = ?, status = ?
         WHERE id = ? AND organization_id = ?`,
        [name, category, startDate, endDate, resultPublishDate, weightage, status, id, orgId]
      );
      res.json({ examination: await queryOne('SELECT * FROM examinations WHERE id = ?', [id]), message: 'Examination updated.' });
    } catch (err) {
      console.error('Update examination failed:', err);
      res.status(500).json({ error: 'Failed to update examination.' });
    }
  });

  app.delete('/api/org/examinations/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const exam = await queryOne<{ approval_status: string }>('SELECT approval_status FROM examinations WHERE id = ? AND organization_id = ?', [id, orgId]);
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }
      if (exam.approval_status === 'published') {
        res.status(409).json({ error: 'Published examinations cannot be deleted.' });
        return;
      }
      await execSql('DELETE FROM examinations WHERE id = ? AND organization_id = ?', [id, orgId]);
      res.json({ message: 'Examination deleted.' });
    } catch (err) {
      console.error('Delete exam failed:', err);
      res.status(500).json({ error: 'Failed to delete examination.' });
    }
  });

  app.post('/api/org/examinations/:id/subjects', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const examinationId = Number(req.params.id);
      const subjectId = Number(req.body?.subjectId);
      const fullMarks = Number(req.body?.fullMarks ?? 100);
      const passMarks = Number(req.body?.passMarks ?? 33);
      const examDate = sanitizeText(req.body?.examDate, 20);

      const exam = await queryOne('SELECT id FROM examinations WHERE id = ? AND organization_id = ?', [examinationId, orgId]);
      const subj = await queryOne('SELECT id FROM subjects WHERE id = ? AND organization_id = ?', [subjectId, orgId]);
      if (!exam || !subj || fullMarks <= 0 || passMarks < 0 || passMarks > fullMarks) {
        res.status(400).json({ error: 'Valid examination, subject, and marks configuration required.' });
        return;
      }

      await execSql(
        `INSERT INTO examination_subjects (organization_id, examination_id, subject_id, full_marks, pass_marks, exam_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(examination_id, subject_id) DO UPDATE SET
           full_marks = excluded.full_marks,
           pass_marks = excluded.pass_marks,
           exam_date = excluded.exam_date`,
        [orgId, examinationId, subjectId, fullMarks, passMarks, examDate]
      );

      res.status(201).json({ message: 'Examination subject saved.' });
    } catch (err) {
      console.error('Exam subject config failed:', err);
      res.status(500).json({ error: 'Failed to configure examination subject.' });
    }
  });

  // =========================================================================
  // MARKS ENTRY & RESULT APPROVAL WORKFLOW
  // =========================================================================

  app.get('/api/org/marks', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const examinationId = Number(req.query.examinationId);
      const subjectId = Number(req.query.subjectId);

      if (!examinationId || !subjectId) {
        res.status(400).json({ error: 'Examination and subject are required.' });
        return;
      }

      const exam = await queryOne<{ id: number; class_id: number; approval_status: string; name: string }>(
        'SELECT id, class_id, approval_status, name FROM examinations WHERE id = ? AND organization_id = ?',
        [examinationId, orgId]
      );
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }

      if (req.user!.primaryRole === 'teacher') {
        const assigned = await isTeacherAssignedToClassOrSubject(orgId, req.user!.id, Number(exam.class_id), subjectId);
        if (!assigned) {
          res.status(403).json({ error: 'Forbidden: You can only view or enter marks for your assigned classes and subjects.' });
          return;
        }
      }

      const examSubject = await queryOne<{ full_marks: number; pass_marks: number; exam_date: string }>(
        'SELECT full_marks, pass_marks, exam_date FROM examination_subjects WHERE examination_id = ? AND subject_id = ? AND organization_id = ?',
        [examinationId, subjectId, orgId]
      );
      if (!examSubject) {
        res.status(404).json({ error: 'Subject is not configured for this examination.' });
        return;
      }

      const rows = await queryAll(
        `SELECT
           u.id as student_user_id,
           u.full_name,
           sp.student_code,
           sp.roll_number,
           m.id as mark_id,
           m.obtained_marks,
           m.status as mark_status,
           m.updated_at
         FROM student_profiles sp
         JOIN users u ON u.id = sp.user_id
         LEFT JOIN marks m ON m.student_user_id = u.id AND m.examination_id = ? AND m.subject_id = ? AND m.organization_id = sp.organization_id
         WHERE sp.organization_id = ? AND sp.class_id = ? AND u.status = 'active'
         ORDER BY CAST(NULLIF(sp.roll_number, '') AS INTEGER) ASC, u.full_name ASC`,
        [examinationId, subjectId, orgId, exam.class_id]
      );

      res.json({ exam, examSubject, entries: rows });
    } catch (err) {
      console.error('Load marks sheet failed:', err);
      res.status(500).json({ error: 'Failed to load marks entry sheet.' });
    }
  });

  app.post('/api/org/marks', requireAuth, requireRole([...ACADEMIC_ROLES, 'teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const examinationId = Number(req.body?.examinationId);
      const subjectId = Number(req.body?.subjectId);
      const action = req.body?.action === 'submitted' ? 'submitted' : 'draft';
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

      const exam = await queryOne<{ id: number; class_id: number; approval_status: string; name: string }>(
        'SELECT id, class_id, approval_status, name FROM examinations WHERE id = ? AND organization_id = ?',
        [examinationId, orgId]
      );
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }

      if (exam.approval_status === 'approved' || exam.approval_status === 'published') {
        res.status(409).json({
          error: 'Results are already approved/published. Authorized personnel must use the Post-Publication Revision workflow.',
        });
        return;
      }

      if (req.user!.primaryRole === 'teacher') {
        const assigned = await isTeacherAssignedToClassOrSubject(orgId, req.user!.id, Number(exam.class_id), subjectId);
        if (!assigned) {
          res.status(403).json({ error: 'Forbidden: You are not assigned to teach this class/subject.' });
          return;
        }
      }

      const examSubject = await queryOne<{ full_marks: number; pass_marks: number }>(
        'SELECT full_marks, pass_marks FROM examination_subjects WHERE examination_id = ? AND subject_id = ? AND organization_id = ?',
        [examinationId, subjectId, orgId]
      );
      if (!examSubject) {
        res.status(400).json({ error: 'Subject is not part of this examination.' });
        return;
      }

      const fullMarks = Number(examSubject.full_marks);
      const corrId = crypto.randomUUID().slice(0, 12);

      for (const item of entries) {
        const val = Number(item.obtainedMarks);
        if (!Number.isFinite(val) || val < 0 || val > fullMarks) {
          res.status(400).json({ error: `Invalid mark (${item.obtainedMarks}). Marks must be between 0 and ${fullMarks}.` });
          return;
        }
      }

      await withTransaction(async (tx) => {
        for (const item of entries) {
          const studentUserId = Number(item.studentUserId);
          const obtained = Number(item.obtainedMarks);

          const prev = await queryOne<{ obtained_marks: number; status: string }>(
            'SELECT obtained_marks, status FROM marks WHERE examination_id = ? AND subject_id = ? AND student_user_id = ?',
            [examinationId, subjectId, studentUserId],
            tx
          );

          await execSql(
            `INSERT INTO marks (organization_id, examination_id, subject_id, student_user_id, obtained_marks, status, entered_by_user_id, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
             ON CONFLICT(examination_id, subject_id, student_user_id) DO UPDATE SET
               obtained_marks = excluded.obtained_marks,
               status = excluded.status,
               entered_by_user_id = excluded.entered_by_user_id,
               updated_at = datetime('now')`,
            [orgId, examinationId, subjectId, studentUserId, obtained, action, req.user!.id],
            tx
          );

          if (!prev || Number(prev.obtained_marks) !== obtained) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: prev ? 'UPDATE' : 'CREATE',
              module: 'Examination',
              entityType: 'Marks',
              entityId: `exam:${examinationId}-stu:${studentUserId}-sub:${subjectId}`,
              entityLabel: exam.name,
              fieldName: 'obtained_marks',
              previousValue: prev ? prev.obtained_marks : null,
              newValue: obtained,
              reason: action === 'submitted' ? 'Teacher marks submission' : 'Draft marks saved',
              correlationId: corrId,
            }, tx);
          }
        }

        if (action === 'submitted' && exam.approval_status === 'draft') {
          await execSql("UPDATE examinations SET approval_status = 'submitted' WHERE id = ? AND organization_id = ?", [examinationId, orgId], tx);
        }

        await recalculateExamResults(orgId, examinationId, 'draft', tx);
      });

      res.json({
        message: action === 'submitted' ? 'Marks submitted for Academic Admin review.' : 'Marks saved as draft.',
      });
    } catch (err) {
      console.error('Save marks failed:', err);
      res.status(500).json({ error: 'Failed to save marks.' });
    }
  });

  app.post('/api/org/examinations/:id/workflow', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const examinationId = Number(req.params.id);
      const targetStage = sanitizeText(req.body?.stage, 30);

      if (!['draft', 'reviewed', 'approved', 'published'].includes(targetStage)) {
        res.status(400).json({ error: 'Invalid workflow stage.' });
        return;
      }

      const exam = await queryOne<{ id: number; name: string; approval_status: string }>(
        'SELECT id, name, approval_status FROM examinations WHERE id = ? AND organization_id = ?',
        [examinationId, orgId]
      );
      if (!exam) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }

      const resultTargetStatus: 'draft' | 'approved' | 'published' =
        targetStage === 'published' ? 'published' : targetStage === 'approved' ? 'approved' : 'draft';

      await withTransaction(async (tx) => {
        await execSql('UPDATE examinations SET approval_status = ? WHERE id = ? AND organization_id = ?', [targetStage, examinationId, orgId], tx);
        await execSql('UPDATE marks SET status = ? WHERE examination_id = ? AND organization_id = ?', [targetStage, examinationId, orgId], tx);
        await recalculateExamResults(orgId, examinationId, resultTargetStatus, tx);

        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: targetStage === 'published' ? 'PUBLISH' : 'APPROVE',
          module: 'Result',
          entityType: 'Examination',
          entityId: examinationId,
          entityLabel: exam.name,
          fieldName: 'approval_status',
          previousValue: exam.approval_status,
          newValue: targetStage,
          reason: sanitizeText(req.body?.reason, 160) || `Transitioned to ${targetStage}`,
        }, tx);
      });

      res.json({ message: `Examination results transitioned to ${targetStage}.` });
    } catch (err) {
      console.error('Exam workflow failed:', err);
      res.status(500).json({ error: 'Failed to update examination workflow.' });
    }
  });

  app.post('/api/org/results/revise', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const examinationId = Number(req.body?.examinationId);
      const studentUserId = Number(req.body?.studentUserId);
      const subjectId = Number(req.body?.subjectId);
      const newMarks = Number(req.body?.newMarks);
      const reason = sanitizeText(req.body?.reason, 240);

      if (!examinationId || !studentUserId || !subjectId || !reason || reason.length < 4) {
        res.status(400).json({ error: 'Examination, student, subject, and a valid audit reason are required.' });
        return;
      }

      const exam = await queryOne<{ id: number; name: string; approval_status: string }>(
        'SELECT id, name, approval_status FROM examinations WHERE id = ? AND organization_id = ?',
        [examinationId, orgId]
      );
      const examSub = await queryOne<{ full_marks: number }>(
        'SELECT full_marks FROM examination_subjects WHERE examination_id = ? AND subject_id = ? AND organization_id = ?',
        [examinationId, subjectId, orgId]
      );
      if (!exam || !examSub) {
        res.status(404).json({ error: 'Examination or subject not found.' });
        return;
      }
      if (!Number.isFinite(newMarks) || newMarks < 0 || newMarks > Number(examSub.full_marks)) {
        res.status(400).json({ error: `Marks must be between 0 and ${examSub.full_marks}.` });
        return;
      }

      const prevMark = await queryOne<{ obtained_marks: number }>(
        'SELECT obtained_marks FROM marks WHERE examination_id = ? AND subject_id = ? AND student_user_id = ? AND organization_id = ?',
        [examinationId, subjectId, studentUserId, orgId]
      );
      const previousMarks = Number(prevMark?.obtained_marks ?? 0);

      await withTransaction(async (tx) => {
        await execSql(
          `INSERT INTO marks (organization_id, examination_id, subject_id, student_user_id, obtained_marks, status, entered_by_user_id, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(examination_id, subject_id, student_user_id) DO UPDATE SET
             obtained_marks = excluded.obtained_marks,
             updated_at = datetime('now')`,
          [orgId, examinationId, subjectId, studentUserId, newMarks, exam.approval_status, req.user!.id],
          tx
        );

        await execSql(
          `INSERT INTO result_revisions (organization_id, examination_id, student_user_id, subject_id, previous_marks, new_marks, reason, revised_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [orgId, examinationId, studentUserId, subjectId, previousMarks, newMarks, reason, req.user!.id],
          tx
        );

        const targetResultStatus: 'draft' | 'approved' | 'published' =
          exam.approval_status === 'published' ? 'published' : exam.approval_status === 'approved' ? 'approved' : 'draft';
        await recalculateExamResults(orgId, examinationId, targetResultStatus, tx);

        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'UPDATE',
          module: 'Result',
          entityType: 'ResultRevision',
          entityId: `exam:${examinationId}-stu:${studentUserId}-sub:${subjectId}`,
          entityLabel: exam.name,
          fieldName: 'obtained_marks',
          previousValue: previousMarks,
          newValue: newMarks,
          reason,
        }, tx);
      });

      res.json({ message: 'Result revised, merit ranks recalculated, and revision logged.' });
    } catch (err) {
      console.error('Revise result failed:', err);
      res.status(500).json({ error: 'Failed to revise result.' });
    }
  });

  app.get('/api/org/results', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) {
        res.status(403).json({ error: 'No institution assigned.' });
        return;
      }

      const examinationId = req.query.examinationId ? Number(req.query.examinationId) : null;
      const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
      const classId = req.query.classId ? Number(req.query.classId) : null;
      const role = req.user!.primaryRole;

      let whereClause = 'WHERE r.organization_id = ?';
      const params: Array<string | number> = [orgId];

      if (examinationId) {
        whereClause += ' AND r.examination_id = ?';
        params.push(examinationId);
      }
      if (sessionId) {
        whereClause += ' AND e.session_id = ?';
        params.push(sessionId);
      }
      if (classId) {
        whereClause += ' AND e.class_id = ?';
        params.push(classId);
      }

      if (role === 'student') {
        whereClause += " AND r.student_user_id = ? AND r.status = 'published'";
        params.push(req.user!.id);
      } else if (role === 'guardian') {
        whereClause += ` AND r.status = 'published' AND r.student_user_id IN (
          SELECT student_user_id FROM guardian_links WHERE guardian_user_id = ? AND organization_id = ? AND can_view_results = 1
        )`;
        params.push(req.user!.id, orgId);
      } else if (role === 'teacher') {
        whereClause += ` AND (
          EXISTS (SELECT 1 FROM classes c2 WHERE c2.id = e.class_id AND c2.teacher_id = ? AND c2.organization_id = r.organization_id)
          OR EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = e.class_id AND cs.teacher_id = ? AND cs.organization_id = r.organization_id)
        )`;
        params.push(req.user!.id, req.user!.id);
      }

      const results = await queryAll<Record<string, unknown>>(
        `SELECT
           r.*,
           e.name as examination_name,
           e.category as examination_category,
           e.weightage as examination_weightage,
           e.class_id,
           e.session_id,
           c.name as class_name,
           s.name as session_name,
           u.full_name as student_name,
           sp.student_code,
           sp.roll_number
         FROM results r
         JOIN examinations e ON e.id = r.examination_id
         JOIN classes c ON c.id = e.class_id
         JOIN academic_sessions s ON s.id = e.session_id
         JOIN users u ON u.id = r.student_user_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         ${whereClause}
         ORDER BY e.id DESC, COALESCE(r.merit_rank, 999999) ASC, r.total_obtained DESC`,
        params
      );

      // Load subject marks breakdown for returned exams/students
      const examIds = [...new Set(results.map((r) => Number(r.examination_id)))];
      const studentIds = [...new Set(results.map((r) => Number(r.student_user_id)))];
      let subjectMarks: Record<string, Array<Record<string, unknown>>> = {};

      if (examIds.length > 0 && studentIds.length > 0) {
        const ePl = examIds.map(() => '?').join(',');
        const sPl = studentIds.map(() => '?').join(',');
        const rows = await queryAll<Record<string, unknown>>(
          `SELECT
             m.examination_id, m.student_user_id, m.subject_id, m.obtained_marks,
             sub.name as subject_name, sub.code as subject_code,
             es.full_marks, es.pass_marks
           FROM marks m
           JOIN subjects sub ON sub.id = m.subject_id
           LEFT JOIN examination_subjects es ON es.examination_id = m.examination_id AND es.subject_id = m.subject_id
           WHERE m.organization_id = ? AND m.examination_id IN (${ePl}) AND m.student_user_id IN (${sPl})
           ORDER BY sub.name ASC`,
          [orgId, ...examIds, ...studentIds]
        );
        subjectMarks = {};
        for (const row of rows) {
          const key = `${row.examination_id}:${row.student_user_id}`;
          if (!subjectMarks[key]) subjectMarks[key] = [];
          subjectMarks[key].push(row);
        }
      }

      const revisions = ACADEMIC_ROLES.includes(role)
        ? await queryAll(
            `SELECT rr.*, u.full_name as student_name, sub.name as subject_name, rev.full_name as revised_by_name, e.name as examination_name
             FROM result_revisions rr
             JOIN users u ON u.id = rr.student_user_id
             JOIN subjects sub ON sub.id = rr.subject_id
             JOIN users rev ON rev.id = rr.revised_by_user_id
             JOIN examinations e ON e.id = rr.examination_id
             WHERE rr.organization_id = ?
             ORDER BY rr.id DESC LIMIT 40`,
            [orgId]
          )
        : [];

      res.json({
        results: results.map((r) => ({
          ...r,
          subject_marks: subjectMarks[`${r.examination_id}:${r.student_user_id}`] || [],
        })),
        revisions,
      });
    } catch (err) {
      console.error('List results failed:', err);
      res.status(500).json({ error: 'Failed to load results.' });
    }
  });

  app.get('/api/org/results/weighted', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessionId = Number(req.query.sessionId);
      const classId = Number(req.query.classId);

      if (!sessionId || !classId) {
        res.status(400).json({ error: 'Session and class are required.' });
        return;
      }

      const role = req.user!.primaryRole;
      const settings = await getInstitutionSettings(orgId);
      const publishedFilter = role === 'student' || role === 'guardian' ? "AND r.status = 'published'" : '';

      let studentFilter = '';
      const params: Array<string | number> = [orgId, sessionId, classId];
      if (role === 'student') {
        studentFilter = 'AND r.student_user_id = ?';
        params.push(req.user!.id);
      } else if (role === 'guardian') {
        studentFilter = `AND r.student_user_id IN (
          SELECT student_user_id FROM guardian_links WHERE guardian_user_id = ? AND organization_id = ? AND can_view_results = 1
        )`;
        params.push(req.user!.id, orgId);
      }

      const rows = await queryAll<{
        student_user_id: number;
        student_name: string;
        student_code: string;
        roll_number: string;
        examination_name: string;
        weightage: number;
        percentage: number;
        gpa: number;
        pass_fail: string;
      }>(
        `SELECT r.student_user_id, u.full_name as student_name, sp.student_code, sp.roll_number,
                e.name as examination_name, e.weightage, r.percentage, r.gpa, r.pass_fail
         FROM results r
         JOIN examinations e ON e.id = r.examination_id
         JOIN users u ON u.id = r.student_user_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE r.organization_id = ? AND e.session_id = ? AND e.class_id = ? AND e.status = 'active' ${publishedFilter} ${studentFilter}`,
        params
      );

      const byStudent = new Map<
        number,
        {
          student_user_id: number;
          student_name: string;
          student_code: string;
          roll_number: string;
          weightedScoreSum: number;
          weightSum: number;
          weightedGpaSum: number;
          failedAnyExam: boolean;
          exams: Array<{ name: string; weightage: number; percentage: number; gpa: number }>;
        }
      >();

      for (const r of rows) {
        const sid = Number(r.student_user_id);
        if (!byStudent.has(sid)) {
          byStudent.set(sid, {
            student_user_id: sid,
            student_name: r.student_name,
            student_code: r.student_code,
            roll_number: r.roll_number,
            weightedScoreSum: 0,
            weightSum: 0,
            weightedGpaSum: 0,
            failedAnyExam: false,
            exams: [],
          });
        }
        const entry = byStudent.get(sid)!;
        const w = Number(r.weightage || 0);
        entry.weightedScoreSum += Number(r.percentage) * w;
        entry.weightedGpaSum += Number(r.gpa) * w;
        entry.weightSum += w;
        if (r.pass_fail !== 'Pass') entry.failedAnyExam = true;
        entry.exams.push({
          name: r.examination_name,
          weightage: w,
          percentage: Number(r.percentage),
          gpa: Number(r.gpa),
        });
      }

      const summary = Array.from(byStudent.values()).map((s) => {
        const finalPercentage = s.weightSum > 0 ? Number((s.weightedScoreSum / s.weightSum).toFixed(2)) : 0;
        const passed = !s.failedAnyExam && finalPercentage >= settings.passingPercentage;
        const finalGpa = passed && s.weightSum > 0 ? Number((s.weightedGpaSum / s.weightSum).toFixed(2)) : 0.0;
        const finalGrade = passed ? evaluateGrade(finalPercentage, settings.gradingScale).grade : 'F';
        return {
          student_user_id: s.student_user_id,
          student_name: s.student_name,
          student_code: s.student_code,
          roll_number: s.roll_number,
          final_percentage: finalPercentage,
          final_gpa: finalGpa,
          final_grade: finalGrade,
          pass_fail: passed ? 'Pass' : 'Fail',
          exams: s.exams,
        };
      });

      summary.sort((a, b) => b.final_percentage - a.final_percentage);
      res.json({ weightedResults: summary });
    } catch (err) {
      console.error('Weighted results failed:', err);
      res.status(500).json({ error: 'Failed to calculate weighted results.' });
    }
  });

  // =========================================================================
  // ASSIGNMENTS & SUBMISSIONS
  // =========================================================================

  app.get('/api/org/assignments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const role = req.user!.primaryRole;
      const classId = req.query.classId ? Number(req.query.classId) : null;

      let whereClause = 'WHERE a.organization_id = ?';
      const params: Array<string | number> = [orgId];

      if (classId) {
        whereClause += ' AND a.class_id = ?';
        params.push(classId);
      }

      if (role === 'student') {
        const sp = await queryOne<{ class_id: number | null }>('SELECT class_id FROM student_profiles WHERE user_id = ? AND organization_id = ?', [req.user!.id, orgId]);
        if (!sp?.class_id) {
          res.json({ assignments: [] });
          return;
        }
        whereClause += " AND a.class_id = ? AND a.status = 'published'";
        params.push(sp.class_id);
      } else if (role === 'teacher') {
        whereClause += ` AND (a.teacher_user_id = ? OR EXISTS (
          SELECT 1 FROM class_subjects cs WHERE cs.class_id = a.class_id AND cs.subject_id = a.subject_id AND cs.teacher_id = ? AND cs.organization_id = a.organization_id
        ))`;
        params.push(req.user!.id, req.user!.id);
      }

      const assignments = await queryAll<Record<string, unknown>>(
        `SELECT a.*, c.name as class_name, sub.name as subject_name, sub.code as subject_code,
                u.full_name as teacher_name, ses.name as session_name,
                (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count
         FROM assignments a
         JOIN classes c ON c.id = a.class_id
         JOIN subjects sub ON sub.id = a.subject_id
         JOIN users u ON u.id = a.teacher_user_id
         JOIN academic_sessions ses ON ses.id = a.session_id
         ${whereClause}
         ORDER BY a.id DESC`,
        params
      );

      if (role === 'student' && assignments.length > 0) {
        const ids = assignments.map((a) => Number(a.id));
        const pl = ids.map(() => '?').join(',');
        const subs = await queryAll<Record<string, unknown>>(
          `SELECT * FROM assignment_submissions WHERE student_user_id = ? AND assignment_id IN (${pl})`,
          [req.user!.id, ...ids]
        );
        const subMap = new Map<number, Record<string, unknown>>();
        for (const s of subs) subMap.set(Number(s.assignment_id), s);
        for (const a of assignments) {
          a.my_submission = subMap.get(Number(a.id)) || null;
        }
      }

      res.json({ assignments });
    } catch (err) {
      console.error('List assignments failed:', err);
      res.status(500).json({ error: 'Failed to load assignments.' });
    }
  });

  app.post('/api/org/assignments', requireAuth, requireRole([...ACADEMIC_ROLES, 'teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessionId = Number(req.body?.sessionId);
      const classId = Number(req.body?.classId);
      const subjectId = Number(req.body?.subjectId);
      const title = sanitizeText(req.body?.title, 160);
      const description = sanitizeText(req.body?.description, 2000);
      const assignmentDate = sanitizeText(req.body?.assignmentDate, 20) || new Date().toISOString().slice(0, 10);
      const deadline = sanitizeText(req.body?.deadline, 20);
      const totalMarks = Number(req.body?.totalMarks ?? 10);
      const attachmentName = sanitizeText(req.body?.attachmentName, 160);
      const status = req.body?.status === 'draft' ? 'draft' : 'published';

      if (!sessionId || !classId || !subjectId || !title || !deadline) {
        res.status(400).json({ error: 'Session, class, subject, title, and deadline are required.' });
        return;
      }

      if (req.user!.primaryRole === 'teacher') {
        const assigned = await isTeacherAssignedToClassOrSubject(orgId, req.user!.id, classId, subjectId);
        if (!assigned) {
          res.status(403).json({ error: 'Forbidden: You can only create assignments for your assigned classes and subjects.' });
          return;
        }
      }

      const info = await execSql(
        `INSERT INTO assignments (
           organization_id, session_id, class_id, subject_id, teacher_user_id,
           title, description, assignment_date, deadline, total_marks, attachment_name, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orgId, sessionId, classId, subjectId, req.user!.id, title, description, assignmentDate, deadline, totalMarks, attachmentName, status]
      );

      res.status(201).json({ assignment: await queryOne('SELECT * FROM assignments WHERE id = ?', [info.lastInsertRowid]), message: 'Assignment created.' });
    } catch (err) {
      console.error('Create assignment failed:', err);
      res.status(500).json({ error: 'Failed to create assignment.' });
    }
  });

  app.delete('/api/org/assignments/:id', requireAuth, requireRole([...ACADEMIC_ROLES, 'teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<{ teacher_user_id: number }>('SELECT teacher_user_id FROM assignments WHERE id = ? AND organization_id = ?', [id, orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Assignment not found.' });
        return;
      }
      if (req.user!.primaryRole === 'teacher' && Number(existing.teacher_user_id) !== req.user!.id) {
        res.status(403).json({ error: 'You can only delete your own assignments.' });
        return;
      }
      await execSql('DELETE FROM assignments WHERE id = ? AND organization_id = ?', [id, orgId]);
      res.json({ message: 'Assignment deleted.' });
    } catch (err) {
      console.error('Delete assignment failed:', err);
      res.status(500).json({ error: 'Failed to delete assignment.' });
    }
  });

  app.post('/api/org/assignments/:id/submit', requireAuth, requireRole(['student']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const assignmentId = Number(req.params.id);
      const submissionText = sanitizeText(req.body?.submissionText, 4000);
      const attachmentName = sanitizeText(req.body?.attachmentName, 160);

      if (!submissionText && !attachmentName) {
        res.status(400).json({ error: 'Please write your submission response or attach a reference file.' });
        return;
      }

      const assignment = await queryOne<{ id: number; class_id: number; deadline: string; status: string }>(
        'SELECT id, class_id, deadline, status FROM assignments WHERE id = ? AND organization_id = ?',
        [assignmentId, orgId]
      );
      if (!assignment || assignment.status !== 'published') {
        res.status(404).json({ error: 'Assignment not available for submission.' });
        return;
      }

      const sp = await queryOne<{ class_id: number | null }>('SELECT class_id FROM student_profiles WHERE user_id = ? AND organization_id = ?', [req.user!.id, orgId]);
      if (!sp || Number(sp.class_id) !== Number(assignment.class_id)) {
        res.status(403).json({ error: 'Assignment does not belong to your class.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const submitStatus = assignment.deadline && today > assignment.deadline ? 'late' : 'submitted';

      await execSql(
        `INSERT INTO assignment_submissions (organization_id, assignment_id, student_user_id, submission_text, attachment_name, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(assignment_id, student_user_id) DO UPDATE SET
           submission_text = excluded.submission_text,
           attachment_name = excluded.attachment_name,
           status = excluded.status,
           submitted_at = datetime('now')`,
        [orgId, assignmentId, req.user!.id, submissionText, attachmentName, submitStatus]
      );

      res.status(201).json({ status: submitStatus, message: submitStatus === 'late' ? 'Assignment submitted (marked Late).' : 'Assignment submitted successfully.' });
    } catch (err) {
      console.error('Submit assignment failed:', err);
      res.status(500).json({ error: 'Failed to submit assignment.' });
    }
  });

  app.get('/api/org/assignments/:id/submissions', requireAuth, requireRole([...ACADEMIC_ROLES, 'teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const assignmentId = Number(req.params.id);
      const assignment = await queryOne<{ class_id: number; subject_id: number; title: string; total_marks: number }>(
        'SELECT class_id, subject_id, title, total_marks FROM assignments WHERE id = ? AND organization_id = ?',
        [assignmentId, orgId]
      );
      if (!assignment) {
        res.status(404).json({ error: 'Assignment not found.' });
        return;
      }
      if (req.user!.primaryRole === 'teacher') {
        const assigned = await isTeacherAssignedToClassOrSubject(orgId, req.user!.id, Number(assignment.class_id), Number(assignment.subject_id));
        if (!assigned) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
      }

      const submissions = await queryAll(
        `SELECT s.*, u.full_name as student_name, sp.student_code, sp.roll_number
         FROM assignment_submissions s
         JOIN users u ON u.id = s.student_user_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE s.assignment_id = ? AND s.organization_id = ?
         ORDER BY s.submitted_at DESC`,
        [assignmentId, orgId]
      );

      res.json({ assignment, submissions });
    } catch (err) {
      console.error('Load submissions failed:', err);
      res.status(500).json({ error: 'Failed to load submissions.' });
    }
  });

  app.post('/api/org/submissions/:id/evaluate', requireAuth, requireRole([...ACADEMIC_ROLES, 'teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const subId = Number(req.params.id);
      const obtainedMarks = Number(req.body?.obtainedMarks);
      const feedback = sanitizeText(req.body?.feedback, 1000);
      const status = req.body?.status === 'returned' ? 'returned' : 'reviewed';

      const sub = await queryOne<{ id: number; assignment_id: number; class_id: number; subject_id: number; total_marks: number }>(
        `SELECT s.id, s.assignment_id, a.class_id, a.subject_id, a.total_marks
         FROM assignment_submissions s
         JOIN assignments a ON a.id = s.assignment_id
         WHERE s.id = ? AND s.organization_id = ?`,
        [subId, orgId]
      );
      if (!sub) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }

      if (req.user!.primaryRole === 'teacher') {
        const assigned = await isTeacherAssignedToClassOrSubject(orgId, req.user!.id, Number(sub.class_id), Number(sub.subject_id));
        if (!assigned) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
      }

      if (!Number.isFinite(obtainedMarks) || obtainedMarks < 0 || obtainedMarks > Number(sub.total_marks)) {
        res.status(400).json({ error: `Marks must be between 0 and ${sub.total_marks}.` });
        return;
      }

      await execSql(
        'UPDATE assignment_submissions SET obtained_marks = ?, feedback = ?, status = ? WHERE id = ? AND organization_id = ?',
        [obtainedMarks, feedback, status, subId, orgId]
      );

      res.json({ message: 'Submission evaluated.' });
    } catch (err) {
      console.error('Evaluate submission failed:', err);
      res.status(500).json({ error: 'Failed to evaluate submission.' });
    }
  });
}
