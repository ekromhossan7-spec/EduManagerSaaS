import crypto from 'node:crypto';
import type { Express, Response } from 'express';
import { execSql, queryAll, queryOne, withTransaction } from '../db.ts';
import {
  ACADEMIC_ROLES,
  getClientIp,
  hashPassword,
  loadUserById,
  logActivity,
  logAuditEvent,
  ORG_ADMIN_ROLES,
  requireAuth,
  requireRole,
  STAFF_ROLES,
  type AuthRequest,
  type RoleName,
} from '../auth.ts';
import {
  checkOrgUserLimit,
  getInstitutionSettings,
  getTodayIsoDate,
  isValidEmail,
  isValidIsoDate,
  sanitizeLogoUrl,
  sanitizeStudentRecordForRole,
  sanitizeText,
  setUserRole,
} from '../helpers.ts';

export function registerAcademicRoutes(app: Express): void {
  // =========================================================================
  // INSTITUTION SETTINGS & PERMISSIONS
  // =========================================================================

  app.get('/api/org/settings', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) {
        res.status(403).json({ error: 'No institution assigned.' });
        return;
      }
      const [organization, settings, rolePermissions] = await Promise.all([
        queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]),
        getInstitutionSettings(orgId),
        queryAll('SELECT role_name, permissions_json FROM role_permissions WHERE organization_id = ?', [orgId]),
      ]);
      res.json({ organization, settings, rolePermissions });
    } catch (err) {
      console.error('Load org settings failed:', err);
      res.status(500).json({ error: 'Failed to load institution settings.' });
    }
  });

  app.patch('/api/org/settings', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) {
        res.status(403).json({ error: 'No institution assigned.' });
        return;
      }

      const existing = await queryOne<Record<string, unknown>>('SELECT * FROM organizations WHERE id = ?', [orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Institution not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 140) : String(existing.name);
      const email = req.body?.email !== undefined ? sanitizeText(req.body.email, 160).toLowerCase() : String(existing.email);
      const phone = req.body?.phone !== undefined ? sanitizeText(req.body.phone, 40) : String(existing.phone || '');
      const address = req.body?.address !== undefined ? sanitizeText(req.body.address, 250) : String(existing.address || '');
      const institutionType = req.body?.institutionType !== undefined ? sanitizeText(req.body.institutionType, 30) : String(existing.institution_type || 'school');
      const website = req.body?.website !== undefined ? sanitizeText(req.body.website, 200) : String(existing.website || '');
      let logoUrl = String(existing.logo_url || '');
      if (req.body?.logoUrl !== undefined) {
        try {
          logoUrl = sanitizeLogoUrl(req.body.logoUrl);
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid logo URL.' });
          return;
        }
      }
      const timezone = req.body?.timezone !== undefined ? sanitizeText(req.body.timezone, 60) : String(existing.timezone || 'Asia/Dhaka');
      const currency = req.body?.currency !== undefined ? sanitizeText(req.body.currency, 10) : String(existing.currency || 'BDT');
      const dateFormat = req.body?.dateFormat !== undefined ? sanitizeText(req.body.dateFormat, 20) : String(existing.date_format || 'YYYY-MM-DD');

      if (!name || name.length < 2 || !isValidEmail(email)) {
        res.status(400).json({ error: 'Valid institution name and email are required.' });
        return;
      }

      await execSql(
        `UPDATE organizations
         SET name = ?, email = ?, phone = ?, address = ?, institution_type = ?, website = ?, logo_url = ?,
             timezone = ?, currency = ?, date_format = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [name, email, phone, address, institutionType, website, logoUrl, timezone, currency, dateFormat, orgId]
      );

      if (req.body?.gradingScale || req.body?.fieldPermissions || req.body?.passingPercentage !== undefined || req.body?.enableMeritRank !== undefined) {
        const current = await getInstitutionSettings(orgId);
        const gradingScale = Array.isArray(req.body?.gradingScale) ? req.body.gradingScale : current.gradingScale;
        const fieldPermissions = req.body?.fieldPermissions ? { ...current.fieldPermissions, ...req.body.fieldPermissions } : current.fieldPermissions;
        const passingPercentage = req.body?.passingPercentage !== undefined ? Number(req.body.passingPercentage) : current.passingPercentage;
        const enableMeritRank = req.body?.enableMeritRank !== undefined ? (req.body.enableMeritRank ? 1 : 0) : (current.enableMeritRank ? 1 : 0);

        await execSql(
          `UPDATE institution_settings
           SET grading_scale_json = ?, passing_percentage = ?, enable_merit_rank = ?, field_permissions_json = ?, updated_at = datetime('now')
           WHERE organization_id = ?`,
          [JSON.stringify(gradingScale), passingPercentage, enableMeritRank, JSON.stringify(fieldPermissions), orgId]
        );

        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'UPDATE',
          module: 'Settings',
          entityType: 'InstitutionSettings',
          entityId: orgId,
          entityLabel: name,
          fieldName: 'grading_and_permissions',
          previousValue: JSON.stringify(current.fieldPermissions),
          newValue: JSON.stringify(fieldPermissions),
          reason: 'Institution configuration updated',
        });
      }

      await logActivity({
        organizationId: orgId,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.primaryRole,
        action: 'Updated Institution Settings',
        module: 'Settings',
        details: `Updated configuration for ${name}`,
      });

      const updated = await queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]);
      res.json({ organization: updated, settings: await getInstitutionSettings(orgId), message: 'Institution settings saved.' });
    } catch (err) {
      console.error('Update org settings failed:', err);
      res.status(500).json({ error: 'Failed to save institution settings.' });
    }
  });

  app.patch('/api/org/student-settings', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const studentConfig = req.body?.studentConfig;
      if (!studentConfig || typeof studentConfig !== 'object') {
        res.status(400).json({ error: 'Student configuration object is required.' });
        return;
      }
      await execSql(
        `UPDATE institution_settings SET student_config_json = ?, updated_at = datetime('now') WHERE organization_id = ?`,
        [JSON.stringify(studentConfig), orgId]
      );
      res.json({ settings: await getInstitutionSettings(orgId), message: 'Student settings saved successfully.' });
    } catch (err) {
      console.error('Update student settings failed:', err);
      res.status(500).json({ error: 'Failed to save student settings.' });
    }
  });

  app.put('/api/org/permissions', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const roleName = sanitizeText(req.body?.roleName, 40);
      const permissions = req.body?.permissions;
      if (!roleName || !permissions || typeof permissions !== 'object') {
        res.status(400).json({ error: 'Role name and permissions object are required.' });
        return;
      }

      const prev = await queryOne<{ permissions_json: string }>(
        'SELECT permissions_json FROM role_permissions WHERE organization_id = ? AND role_name = ?',
        [orgId, roleName]
      );

      await execSql(
        `INSERT INTO role_permissions (organization_id, role_name, permissions_json)
         VALUES (?, ?, ?)
         ON CONFLICT(organization_id, role_name) DO UPDATE SET permissions_json = excluded.permissions_json`,
        [orgId, roleName, JSON.stringify(permissions)]
      );

      await logAuditEvent({
        organizationId: orgId,
        actor: req.user!,
        actionType: 'UPDATE',
        module: 'Permissions',
        entityType: 'RolePermissions',
        entityId: roleName,
        entityLabel: roleName,
        fieldName: 'permissions_matrix',
        previousValue: prev?.permissions_json || 'default',
        newValue: JSON.stringify(permissions),
      });

      res.json({ message: 'Role permissions saved.' });
    } catch (err) {
      console.error('Save permissions failed:', err);
      res.status(500).json({ error: 'Failed to save permissions.' });
    }
  });

  // =========================================================================
  // ACADEMIC SESSIONS
  // =========================================================================

  app.get('/api/org/sessions', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessions = await queryAll(
        `SELECT s.*,
           (SELECT COUNT(*) FROM student_enrollments se WHERE se.session_id = s.id AND se.organization_id = s.organization_id) as enrollment_count
         FROM academic_sessions s
         WHERE s.organization_id = ?
         ORDER BY s.start_date DESC, s.id DESC`,
        [orgId]
      );
      res.json({ sessions });
    } catch (err) {
      console.error('List sessions failed:', err);
      res.status(500).json({ error: 'Failed to load academic sessions.' });
    }
  });

  app.post('/api/org/sessions', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const name = sanitizeText(req.body?.name, 80);
      const startDate = sanitizeText(req.body?.startDate, 20);
      const endDate = sanitizeText(req.body?.endDate, 20);
      const status = ['planned', 'active', 'closed'].includes(req.body?.status) ? req.body.status : 'planned';

      if (!name || !startDate || !endDate) {
        res.status(400).json({ error: 'Session name, start date, and end date are required.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM academic_sessions WHERE organization_id = ? AND name = ?', [orgId, name]);
      if (dup) {
        res.status(409).json({ error: 'An academic session with this name already exists.' });
        return;
      }

      const sessionId = await withTransaction(async (tx) => {
        if (status === 'active') {
          await execSql("UPDATE academic_sessions SET status = 'closed' WHERE organization_id = ? AND status = 'active'", [orgId], tx);
        }
        const info = await execSql(
          `INSERT INTO academic_sessions (organization_id, name, start_date, end_date, status)
           VALUES (?, ?, ?, ?, ?)`,
          [orgId, name, startDate, endDate, status],
          tx
        );
        return info.lastInsertRowid;
      });

      await logActivity({
        organizationId: orgId,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.primaryRole,
        action: 'Created Academic Session',
        module: 'Academic',
        details: `${name} (${status})`,
      });

      const created = await queryOne('SELECT * FROM academic_sessions WHERE id = ?', [sessionId]);
      res.status(201).json({ session: created, message: 'Academic session created.' });
    } catch (err) {
      console.error('Create session failed:', err);
      res.status(500).json({ error: 'Failed to create academic session.' });
    }
  });

  app.patch('/api/org/sessions/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<{ name: string; start_date: string; end_date: string; status: string }>(
        'SELECT * FROM academic_sessions WHERE id = ? AND organization_id = ?',
        [id, orgId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Academic session not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 80) : existing.name;
      const startDate = req.body?.startDate !== undefined ? sanitizeText(req.body.startDate, 20) : existing.start_date;
      const endDate = req.body?.endDate !== undefined ? sanitizeText(req.body.endDate, 20) : existing.end_date;
      const status = ['planned', 'active', 'closed'].includes(req.body?.status) ? req.body.status : existing.status;

      await withTransaction(async (tx) => {
        if (status === 'active' && existing.status !== 'active') {
          await execSql("UPDATE academic_sessions SET status = 'closed' WHERE organization_id = ? AND status = 'active' AND id != ?", [orgId, id], tx);
        }
        await execSql(
          'UPDATE academic_sessions SET name = ?, start_date = ?, end_date = ?, status = ? WHERE id = ? AND organization_id = ?',
          [name, startDate, endDate, status, id, orgId],
          tx
        );
      });

      res.json({ session: await queryOne('SELECT * FROM academic_sessions WHERE id = ?', [id]), message: 'Academic session updated.' });
    } catch (err) {
      console.error('Update session failed:', err);
      res.status(500).json({ error: 'Failed to update academic session.' });
    }
  });

  // =========================================================================
  // CLASSES & SECTIONS
  // =========================================================================

  app.get('/api/org/classes', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const [classes, sections] = await Promise.all([
        queryAll(
          `SELECT
             c.*,
             u.full_name as teacher_name,
             u.email as teacher_email,
             (SELECT COUNT(*) FROM student_profiles sp WHERE sp.class_id = c.id AND sp.organization_id = c.organization_id) as student_count
           FROM classes c
           LEFT JOIN users u ON u.id = c.teacher_id AND u.organization_id = c.organization_id
           WHERE c.organization_id = ?
           ORDER BY c.class_order ASC, c.id ASC`,
          [orgId]
        ),
        queryAll(
          `SELECT s.*, c.name as class_name, c.code as class_code,
                  (SELECT COUNT(*) FROM student_profiles sp WHERE sp.section_id = s.id AND sp.organization_id = s.organization_id) as student_count
           FROM sections s
           JOIN classes c ON c.id = s.class_id AND c.organization_id = s.organization_id
           WHERE s.organization_id = ?
           ORDER BY c.class_order ASC, s.name ASC`,
          [orgId]
        ),
      ]);
      res.json({ classes, sections });
    } catch (err) {
      console.error('List classes failed:', err);
      res.status(500).json({ error: 'Failed to load classes.' });
    }
  });

  app.post('/api/org/classes', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const name = sanitizeText(req.body?.name, 120);
      const code = sanitizeText(req.body?.code, 40).toUpperCase();
      const gradeLevel = sanitizeText(req.body?.gradeLevel, 60);
      const classOrder = Number(req.body?.classOrder ?? 1);
      const capacity = Number(req.body?.capacity ?? 60);
      const schedule = sanitizeText(req.body?.schedule, 120);
      const room = sanitizeText(req.body?.room, 60);
      const teacherId = req.body?.teacherId ? Number(req.body.teacherId) : null;
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      if (!name || !code) {
        res.status(400).json({ error: 'Class name and code are required.' });
        return;
      }

      if (teacherId !== null) {
        const teacher = await queryOne(
          `SELECT u.id FROM users u
           JOIN user_roles ur ON ur.user_id = u.id
           JOIN roles r ON r.id = ur.role_id
           WHERE u.id = ? AND u.organization_id = ? AND r.name = 'teacher'`,
          [teacherId, orgId]
        );
        if (!teacher) {
          res.status(403).json({ error: 'Assigned teacher must belong to your institution.' });
          return;
        }
      }

      const dup = await queryOne('SELECT id FROM classes WHERE organization_id = ? AND code = ?', [orgId, code]);
      if (dup) {
        res.status(409).json({ error: 'A class with this code already exists.' });
        return;
      }

      const result = await execSql(
        `INSERT INTO classes (organization_id, name, code, grade_level, class_order, capacity, teacher_id, schedule, room, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orgId, name, code, gradeLevel, classOrder, capacity, teacherId, schedule, room, status]
      );

      await logActivity({
        organizationId: orgId,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.primaryRole,
        action: 'Created Class',
        module: 'Academic',
        details: `${name} (${code})`,
      });

      res.status(201).json({ classItem: await queryOne('SELECT * FROM classes WHERE id = ?', [result.lastInsertRowid]), message: 'Class created.' });
    } catch (err) {
      console.error('Create class failed:', err);
      res.status(500).json({ error: 'Failed to create class.' });
    }
  });

  app.patch('/api/org/classes/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const classId = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>('SELECT * FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Class not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 120) : String(existing.name);
      const code = req.body?.code !== undefined ? sanitizeText(req.body.code, 40).toUpperCase() : String(existing.code);
      const gradeLevel = req.body?.gradeLevel !== undefined ? sanitizeText(req.body.gradeLevel, 60) : String(existing.grade_level || '');
      const classOrder = req.body?.classOrder !== undefined ? Number(req.body.classOrder) : Number(existing.class_order ?? 1);
      const capacity = req.body?.capacity !== undefined ? Number(req.body.capacity) : Number(existing.capacity ?? 60);
      const schedule = req.body?.schedule !== undefined ? sanitizeText(req.body.schedule, 120) : String(existing.schedule || '');
      const room = req.body?.room !== undefined ? sanitizeText(req.body.room, 60) : String(existing.room || '');
      const teacherId = req.body?.teacherId !== undefined ? (req.body.teacherId ? Number(req.body.teacherId) : null) : (existing.teacher_id ? Number(existing.teacher_id) : null);
      const status =
        req.body?.status === 'active' || req.body?.status === 'inactive'
          ? req.body.status
          : String(existing.status || 'active');

      if (!name || !code) {
        res.status(400).json({ error: 'Class name and code are required.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM classes WHERE organization_id = ? AND code = ? AND id != ?', [orgId, code, classId]);
      if (dup) {
        res.status(409).json({ error: 'Class code already used.' });
        return;
      }

      await execSql(
        `UPDATE classes SET name = ?, code = ?, grade_level = ?, class_order = ?, capacity = ?, teacher_id = ?, schedule = ?, room = ?, status = ?
         WHERE id = ? AND organization_id = ?`,
        [name, code, gradeLevel, classOrder, capacity, teacherId, schedule, room, status, classId, orgId]
      );

      res.json({ classItem: await queryOne('SELECT * FROM classes WHERE id = ?', [classId]), message: 'Class updated.' });
    } catch (err) {
      console.error('Update class failed:', err);
      res.status(500).json({ error: 'Failed to update class.' });
    }
  });

  app.delete('/api/org/classes/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const classId = Number(req.params.id);
      const hasEnrollments = await queryOne('SELECT id FROM student_enrollments WHERE class_id = ? AND organization_id = ? LIMIT 1', [classId, orgId]);
      if (hasEnrollments) {
        res.status(409).json({ error: 'Cannot delete class with historical enrollment records.' });
        return;
      }
      const result = await execSql('DELETE FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      if (result.rowsAffected === 0) {
        res.status(404).json({ error: 'Class not found.' });
        return;
      }
      res.json({ message: 'Class deleted.' });
    } catch (err) {
      console.error('Delete class failed:', err);
      res.status(500).json({ error: 'Failed to delete class.' });
    }
  });

  app.post('/api/org/sections', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const classId = Number(req.body?.classId);
      const name = sanitizeText(req.body?.name, 40);
      const capacity = Number(req.body?.capacity ?? 40);

      const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      if (!cls || !name) {
        res.status(400).json({ error: 'Valid class and section name required.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM sections WHERE organization_id = ? AND class_id = ? AND name = ?', [orgId, classId, name]);
      if (dup) {
        res.status(409).json({ error: 'Section already exists for this class.' });
        return;
      }

      const info = await execSql(
        'INSERT INTO sections (organization_id, class_id, name, capacity) VALUES (?, ?, ?, ?)',
        [orgId, classId, name, capacity]
      );
      res.status(201).json({ section: await queryOne('SELECT * FROM sections WHERE id = ?', [info.lastInsertRowid]), message: 'Section created.' });
    } catch (err) {
      console.error('Create section failed:', err);
      res.status(500).json({ error: 'Failed to create section.' });
    }
  });

  app.patch('/api/org/sections/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>(
        'SELECT * FROM sections WHERE id = ? AND organization_id = ?',
        [id, orgId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Section not found.' });
        return;
      }

      const classId = req.body?.classId !== undefined ? Number(req.body.classId) : Number(existing.class_id);
      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 40) : String(existing.name);
      const capacity = req.body?.capacity !== undefined ? Number(req.body.capacity) : Number(existing.capacity ?? 40);

      const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      if (!cls || !name) {
        res.status(400).json({ error: 'Valid class and section name required.' });
        return;
      }

      const dup = await queryOne(
        'SELECT id FROM sections WHERE organization_id = ? AND class_id = ? AND name = ? AND id != ?',
        [orgId, classId, name, id]
      );
      if (dup) {
        res.status(409).json({ error: 'Section already exists for this class.' });
        return;
      }

      await execSql(
        'UPDATE sections SET class_id = ?, name = ?, capacity = ? WHERE id = ? AND organization_id = ?',
        [classId, name, capacity, id, orgId]
      );

      res.json({ section: await queryOne('SELECT * FROM sections WHERE id = ?', [id]), message: 'Section updated.' });
    } catch (err) {
      console.error('Update section failed:', err);
      res.status(500).json({ error: 'Failed to update section.' });
    }
  });

  app.delete('/api/org/sections/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const result = await execSql('DELETE FROM sections WHERE id = ? AND organization_id = ?', [id, orgId]);
      if (result.rowsAffected === 0) {
        res.status(404).json({ error: 'Section not found.' });
        return;
      }
      res.json({ message: 'Section deleted.' });
    } catch (err) {
      console.error('Delete section failed:', err);
      res.status(500).json({ error: 'Failed to delete section.' });
    }
  });

  // =========================================================================
  // SUBJECTS & TEACHER ASSIGNMENTS
  // =========================================================================

  app.get('/api/org/subjects', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;

      const [subjects, assignments] = await Promise.all([
        queryAll(
          `SELECT s.*, c.name as class_name, c.code as class_code
           FROM subjects s
           LEFT JOIN classes c ON c.id = s.class_id AND c.organization_id = s.organization_id
           WHERE s.organization_id = ?
           ORDER BY s.name ASC`,
          [orgId]
        ),
        queryAll(
          `SELECT
             cs.*,
             c.name as class_name, c.code as class_code,
             sec.name as section_name,
             s.name as subject_name, s.code as subject_code,
             u.full_name as teacher_name, u.email as teacher_email,
             ases.name as session_name
           FROM class_subjects cs
           JOIN classes c ON c.id = cs.class_id
           LEFT JOIN sections sec ON sec.id = cs.section_id AND sec.organization_id = cs.organization_id
           JOIN subjects s ON s.id = cs.subject_id
           LEFT JOIN users u ON u.id = cs.teacher_id
           LEFT JOIN academic_sessions ases ON ases.id = cs.session_id
           WHERE cs.organization_id = ? ${sessionId ? 'AND cs.session_id = ?' : ''}
           ORDER BY c.class_order ASC, s.name ASC`,
          sessionId ? [orgId, sessionId] : [orgId]
        ),
      ]);
      res.json({ subjects, assignments });
    } catch (err) {
      console.error('List subjects failed:', err);
      res.status(500).json({ error: 'Failed to load subjects.' });
    }
  });

  app.post('/api/org/subjects', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const name = sanitizeText(req.body?.name, 100);
      const code = sanitizeText(req.body?.code, 30).toUpperCase();
      const subjectType = sanitizeText(req.body?.subjectType, 30).toLowerCase() || 'compulsory';
      const classId = req.body?.classId ? Number(req.body.classId) : null;
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
      const defaultFullMarks = Number(req.body?.defaultFullMarks ?? 100);
      const defaultPassMarks = Number(req.body?.defaultPassMarks ?? 33);

      if (!name || !code) {
        res.status(400).json({ error: 'Subject name and code are required.' });
        return;
      }

      if (classId !== null) {
        const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
        if (!cls) {
          res.status(403).json({ error: 'Selected class does not belong to your institution.' });
          return;
        }
      }

      const dup = await queryOne('SELECT id FROM subjects WHERE organization_id = ? AND code = ?', [orgId, code]);
      if (dup) {
        res.status(409).json({ error: 'Subject code already exists.' });
        return;
      }

      const info = await execSql(
        `INSERT INTO subjects (organization_id, name, code, subject_type, class_id, status, default_full_marks, default_pass_marks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orgId, name, code, subjectType, classId, status, defaultFullMarks, defaultPassMarks]
      );
      await logActivity({
        organizationId: orgId,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: req.user!.primaryRole,
        action: 'Created Subject',
        module: 'Academic',
        details: `${name} (${code})`,
      });
      res.status(201).json({ subject: await queryOne('SELECT * FROM subjects WHERE id = ?', [info.lastInsertRowid]), message: 'Subject created.' });
    } catch (err) {
      console.error('Create subject failed:', err);
      res.status(500).json({ error: 'Failed to create subject.' });
    }
  });

  app.patch('/api/org/subjects/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>('SELECT * FROM subjects WHERE id = ? AND organization_id = ?', [id, orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Subject not found.' });
        return;
      }
      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 100) : String(existing.name);
      const code = req.body?.code !== undefined ? sanitizeText(req.body.code, 30).toUpperCase() : String(existing.code);
      const subjectType =
        req.body?.subjectType !== undefined
          ? sanitizeText(req.body.subjectType, 30).toLowerCase() || 'compulsory'
          : String(existing.subject_type || 'compulsory');
      const classId =
        req.body?.classId !== undefined
          ? req.body.classId
            ? Number(req.body.classId)
            : null
          : existing.class_id
            ? Number(existing.class_id)
            : null;
      const status =
        req.body?.status === 'active' || req.body?.status === 'inactive'
          ? req.body.status
          : String(existing.status || 'active');
      const defaultFullMarks = req.body?.defaultFullMarks !== undefined ? Number(req.body.defaultFullMarks) : Number(existing.default_full_marks);
      const defaultPassMarks = req.body?.defaultPassMarks !== undefined ? Number(req.body.defaultPassMarks) : Number(existing.default_pass_marks);

      if (!name || !code) {
        res.status(400).json({ error: 'Subject name and code are required.' });
        return;
      }

      if (classId !== null) {
        const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
        if (!cls) {
          res.status(403).json({ error: 'Selected class does not belong to your institution.' });
          return;
        }
      }

      const dup = await queryOne('SELECT id FROM subjects WHERE organization_id = ? AND code = ? AND id != ?', [orgId, code, id]);
      if (dup) {
        res.status(409).json({ error: 'Subject code already used by another subject.' });
        return;
      }

      await execSql(
        `UPDATE subjects
         SET name = ?, code = ?, subject_type = ?, class_id = ?, status = ?, default_full_marks = ?, default_pass_marks = ?
         WHERE id = ? AND organization_id = ?`,
        [name, code, subjectType, classId, status, defaultFullMarks, defaultPassMarks, id, orgId]
      );

      await logAuditEvent({
        organizationId: orgId,
        actor: req.user!,
        actionType: 'UPDATE',
        module: 'Academic',
        entityType: 'Subject',
        entityId: id,
        entityLabel: `${name} (${code})`,
        fieldName: 'subject_details',
        previousValue: `${existing.name} (${existing.code}, ${existing.status || 'active'})`,
        newValue: `${name} (${code}, ${status})`,
        ipAddress: getClientIp(req),
      });

      res.json({ subject: await queryOne('SELECT * FROM subjects WHERE id = ?', [id]), message: 'Subject updated.' });
    } catch (err) {
      console.error('Update subject failed:', err);
      res.status(500).json({ error: 'Failed to update subject.' });
    }
  });

  app.delete('/api/org/subjects/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      await execSql('DELETE FROM subjects WHERE id = ? AND organization_id = ?', [id, orgId]);
      res.json({ message: 'Subject deleted.' });
    } catch (err) {
      console.error('Delete subject failed:', err);
      res.status(500).json({ error: 'Failed to delete subject.' });
    }
  });

  app.post('/api/org/class-subjects', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const sessionId = req.body?.sessionId ? Number(req.body.sessionId) : null;
      const classId = Number(req.body?.classId);
      const sectionId = req.body?.sectionId ? Number(req.body.sectionId) : null;
      const subjectId = Number(req.body?.subjectId);
      const teacherId = req.body?.teacherId ? Number(req.body.teacherId) : null;
      const fullMarks = Number(req.body?.fullMarks ?? 100);
      const passMarks = Number(req.body?.passMarks ?? 33);
      const weightage = Number(req.body?.weightage ?? 100);

      const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      const subj = await queryOne('SELECT id FROM subjects WHERE id = ? AND organization_id = ?', [subjectId, orgId]);
      if (!cls || !subj) {
        res.status(400).json({ error: 'Valid class and subject in your institution are required.' });
        return;
      }

      if (sectionId !== null) {
        const sec = await queryOne('SELECT id FROM sections WHERE id = ? AND class_id = ? AND organization_id = ?', [sectionId, classId, orgId]);
        if (!sec) {
          res.status(400).json({ error: 'Selected section does not belong to the chosen class.' });
          return;
        }
      }

      if (teacherId !== null) {
        const teacher = await queryOne('SELECT id FROM users WHERE id = ? AND organization_id = ?', [teacherId, orgId]);
        if (!teacher) {
          res.status(403).json({ error: 'Teacher must belong to your institution.' });
          return;
        }
      }

      const prev = await queryOne<{ teacher_id: number | null; full_marks: number; pass_marks: number }>(
        'SELECT teacher_id, full_marks, pass_marks FROM class_subjects WHERE organization_id = ? AND session_id IS ? AND class_id = ? AND subject_id = ?',
        [orgId, sessionId, classId, subjectId]
      );

      if (prev) {
        await execSql(
          `UPDATE class_subjects SET section_id = ?, teacher_id = ?, full_marks = ?, pass_marks = ?, weightage = ?
           WHERE organization_id = ? AND session_id IS ? AND class_id = ? AND subject_id = ?`,
          [sectionId, teacherId, fullMarks, passMarks, weightage, orgId, sessionId, classId, subjectId]
        );
        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'UPDATE',
          module: 'Academic',
          entityType: 'ClassSubject',
          entityId: `${classId}-${subjectId}`,
          fieldName: 'teacher_or_marks',
          previousValue: `teacher:${prev.teacher_id},full:${prev.full_marks},pass:${prev.pass_marks}`,
          newValue: `teacher:${teacherId},full:${fullMarks},pass:${passMarks}`,
        });
      } else {
        await execSql(
          `INSERT INTO class_subjects (organization_id, session_id, class_id, section_id, subject_id, teacher_id, full_marks, pass_marks, weightage)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [orgId, sessionId, classId, sectionId, subjectId, teacherId, fullMarks, passMarks, weightage]
        );
      }

      res.status(201).json({ message: 'Class subject and teacher assignment saved.' });
    } catch (err) {
      console.error('Assign class subject failed:', err);
      res.status(500).json({ error: 'Failed to assign subject.' });
    }
  });

  app.patch('/api/org/class-subjects/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>(
        'SELECT * FROM class_subjects WHERE id = ? AND organization_id = ?',
        [id, orgId]
      );
      if (!existing) {
        res.status(404).json({ error: 'Teacher assignment not found.' });
        return;
      }

      const sessionId = req.body?.sessionId !== undefined ? (req.body.sessionId ? Number(req.body.sessionId) : null) : (existing.session_id ? Number(existing.session_id) : null);
      const classId = req.body?.classId !== undefined ? Number(req.body.classId) : Number(existing.class_id);
      const sectionId = req.body?.sectionId !== undefined ? (req.body.sectionId ? Number(req.body.sectionId) : null) : (existing.section_id ? Number(existing.section_id) : null);
      const subjectId = req.body?.subjectId !== undefined ? Number(req.body.subjectId) : Number(existing.subject_id);
      const teacherId = req.body?.teacherId !== undefined ? (req.body.teacherId ? Number(req.body.teacherId) : null) : (existing.teacher_id ? Number(existing.teacher_id) : null);
      const fullMarks = req.body?.fullMarks !== undefined ? Number(req.body.fullMarks) : Number(existing.full_marks);
      const passMarks = req.body?.passMarks !== undefined ? Number(req.body.passMarks) : Number(existing.pass_marks);
      const weightage = req.body?.weightage !== undefined ? Number(req.body.weightage) : Number(existing.weightage);

      const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
      const subj = await queryOne('SELECT id FROM subjects WHERE id = ? AND organization_id = ?', [subjectId, orgId]);
      if (!cls || !subj) {
        res.status(400).json({ error: 'Valid class and subject in your institution are required.' });
        return;
      }
      if (sectionId !== null) {
        const sec = await queryOne('SELECT id FROM sections WHERE id = ? AND class_id = ? AND organization_id = ?', [sectionId, classId, orgId]);
        if (!sec) {
          res.status(400).json({ error: 'Selected section does not belong to the chosen class.' });
          return;
        }
      }
      if (teacherId !== null) {
        const teacher = await queryOne('SELECT id FROM users WHERE id = ? AND organization_id = ?', [teacherId, orgId]);
        if (!teacher) {
          res.status(403).json({ error: 'Teacher must belong to your institution.' });
          return;
        }
      }

      const conflict = await queryOne(
        'SELECT id FROM class_subjects WHERE organization_id = ? AND session_id IS ? AND class_id = ? AND subject_id = ? AND id != ?',
        [orgId, sessionId, classId, subjectId, id]
      );
      if (conflict) {
        res.status(409).json({ error: 'Another assignment already exists for this session, class, and subject.' });
        return;
      }

      await execSql(
        `UPDATE class_subjects
         SET session_id = ?, class_id = ?, section_id = ?, subject_id = ?, teacher_id = ?, full_marks = ?, pass_marks = ?, weightage = ?
         WHERE id = ? AND organization_id = ?`,
        [sessionId, classId, sectionId, subjectId, teacherId, fullMarks, passMarks, weightage, id, orgId]
      );

      await logAuditEvent({
        organizationId: orgId,
        actor: req.user!,
        actionType: 'UPDATE',
        module: 'Academic',
        entityType: 'ClassSubject',
        entityId: id,
        fieldName: 'assignment',
        previousValue: `class:${existing.class_id},subject:${existing.subject_id},teacher:${existing.teacher_id}`,
        newValue: `class:${classId},subject:${subjectId},teacher:${teacherId}`,
        ipAddress: getClientIp(req),
      });

      res.json({ message: 'Teacher assignment updated.' });
    } catch (err) {
      console.error('Update class-subject failed:', err);
      res.status(500).json({ error: 'Failed to update assignment.' });
    }
  });

  app.delete('/api/org/class-subjects/:id', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      await execSql('DELETE FROM class_subjects WHERE id = ? AND organization_id = ?', [id, orgId]);
      res.json({ message: 'Assignment removed.' });
    } catch (err) {
      console.error('Delete class-subject failed:', err);
      res.status(500).json({ error: 'Failed to remove assignment.' });
    }
  });

  // =========================================================================
  // INSTITUTION STAFF / USER CREATION (8-ROLE READY)
  // =========================================================================

  app.get('/api/org/users', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const role = sanitizeText(req.query.role, 30);
      const search = sanitizeText(req.query.search, 120).toLowerCase();
      const status = sanitizeText(req.query.status, 20);
      const classId = req.query.classId ? Number(req.query.classId) : null;

      let whereClause = 'WHERE u.organization_id = ?';
      const params: Array<string | number> = [orgId];

      if (role && role !== 'super_admin') {
        whereClause += ' AND r.name = ?';
        params.push(role);
      }
      if (search) {
        whereClause += ' AND (LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(sp.student_code, \'\')) LIKE ? OR LOWER(COALESCE(sp.roll_number, \'\')) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like, like);
      }
      if (status === 'active' || status === 'inactive') {
        whereClause += ' AND u.status = ?';
        params.push(status);
      }
      if (classId && Number.isInteger(classId)) {
        whereClause += ' AND sp.class_id = ?';
        params.push(classId);
      }

      const [rawUsers, settings] = await Promise.all([
        queryAll<Record<string, unknown>>(
          `SELECT
             u.id, u.full_name, u.email, u.status, u.created_at,
             COALESCE(NULLIF(u.mobile, ''), NULLIF(tp.mobile, ''), NULLIF(sp.guardian_phone, ''), '') as mobile,
             r.name as role, r.display_name as role_display,
             tp.employee_code, tp.designation, tp.department, tp.qualification, tp.mobile as teacher_mobile, tp.address as teacher_address, tp.hire_date,
             sp.student_code, sp.admission_number, sp.roll_number, sp.class_id, sp.section_id,
             sp.date_of_birth, sp.gender, sp.blood_group, sp.birth_reg_no,
             sp.father_name, sp.father_mobile, sp.mother_name, sp.mother_mobile,
             sp.guardian_name, sp.guardian_phone, sp.guardian_email, sp.guardian_relation,
             sp.present_address, sp.permanent_address, sp.emergency_contact, sp.previous_institution, sp.enrollment_date,
             c.name as class_name, c.code as class_code,
             sec.name as section_name
           FROM users u
           JOIN user_roles ur ON ur.user_id = u.id
           JOIN roles r ON r.id = ur.role_id
           LEFT JOIN teacher_profiles tp ON tp.user_id = u.id AND tp.organization_id = u.organization_id
           LEFT JOIN student_profiles sp ON sp.user_id = u.id AND sp.organization_id = u.organization_id
           LEFT JOIN classes c ON c.id = sp.class_id AND c.organization_id = u.organization_id
           LEFT JOIN sections sec ON sec.id = sp.section_id AND sec.organization_id = u.organization_id
           ${whereClause}
           ORDER BY u.id DESC`,
          params
        ),
        getInstitutionSettings(orgId),
      ]);

      const users = rawUsers.map((u) =>
        u.role === 'student' ? sanitizeStudentRecordForRole(u, req.user!.primaryRole, settings.fieldPermissions) : u
      );

      res.json({ users });
    } catch (err) {
      console.error('Org list users failed:', err);
      res.status(500).json({ error: 'Failed to load institution users.' });
    }
  });

  app.post('/api/org/users', requireAuth, requireRole([...ORG_ADMIN_ROLES, 'academic_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const limitCheck = await checkOrgUserLimit(orgId);
      if (!limitCheck.allowed) {
        res.status(403).json({ error: limitCheck.reason });
        return;
      }

      const fullName = sanitizeText(req.body?.fullName, 120);
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = sanitizeText(req.body?.role, 30) as RoleName;
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      const allowedCreatableRoles: RoleName[] = ORG_ADMIN_ROLES.includes(req.user!.primaryRole)
        ? ['org_admin', 'academic_admin', 'accountant', 'teacher', 'student', 'guardian']
        : ['teacher', 'student', 'guardian'];

      if (!allowedCreatableRoles.includes(role)) {
        res.status(403).json({ error: 'You do not have permission to create an account with this role.' });
        return;
      }
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
      if (dup) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      let classId: number | null = req.body?.classId ? Number(req.body.classId) : null;
      let sectionId: number | null = req.body?.sectionId ? Number(req.body.sectionId) : null;
      let sessionId: number | null = req.body?.sessionId ? Number(req.body.sessionId) : null;

      if (role === 'student' && classId) {
        const cls = await queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [classId, orgId]);
        if (!cls) {
          res.status(403).json({ error: 'Selected class does not belong to your institution.' });
          return;
        }
      } else {
        classId = null;
        sectionId = null;
      }

      if (role === 'student' && !sessionId) {
        const activeSession = await queryOne<{ id: number }>(
          "SELECT id FROM academic_sessions WHERE organization_id = ? AND status = 'active' LIMIT 1",
          [orgId]
        );
        if (activeSession) sessionId = Number(activeSession.id);
      }

      const passwordHash = hashPassword(password);

      const mobileInput = sanitizeText(req.body?.mobile || req.body?.guardianPhone, 40);
      const userId = await withTransaction(async (tx) => {
        const result = await execSql(
          `INSERT INTO users (organization_id, full_name, email, mobile, password_hash, status, email_verified)
           VALUES (?, ?, ?, ?, ?, ?, 1)`,
          [orgId, fullName, email, mobileInput, passwordHash, status],
          tx
        );
        const createdId = result.lastInsertRowid;
        await setUserRole(createdId, role, tx);

        if (role === 'teacher') {
          await execSql(
            `INSERT INTO teacher_profiles (user_id, organization_id, employee_code, designation, department, qualification, mobile, address)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              createdId,
              orgId,
              sanitizeText(req.body?.employeeCode, 40) || `TCH-${String(createdId).padStart(3, '0')}`,
              sanitizeText(req.body?.designation, 80) || 'Assistant Teacher',
              sanitizeText(req.body?.department, 80),
              sanitizeText(req.body?.qualification, 120),
              sanitizeText(req.body?.mobile, 40),
              sanitizeText(req.body?.address, 200),
            ],
            tx
          );
        } else if (role === 'student') {
          const studentCode = sanitizeText(req.body?.studentCode, 40) || `ST-${String(createdId).padStart(4, '0')}`;
          const admissionNumber = sanitizeText(req.body?.admissionNumber, 40) || `ADM-${new Date().getFullYear()}-${createdId}`;
          const rollNumber = sanitizeText(req.body?.rollNumber, 20) || String(createdId);

          await execSql(
            `INSERT INTO student_profiles (
               user_id, organization_id, class_id, section_id, student_code, admission_number, roll_number,
               date_of_birth, gender, blood_group, birth_reg_no,
               father_name, father_mobile, mother_name, mother_mobile,
               guardian_name, guardian_phone, guardian_email, guardian_relation,
               present_address, permanent_address, emergency_contact, previous_institution
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              createdId,
              orgId,
              classId,
              sectionId,
              studentCode,
              admissionNumber,
              rollNumber,
              sanitizeText(req.body?.dateOfBirth, 20),
              sanitizeText(req.body?.gender, 20),
              sanitizeText(req.body?.bloodGroup, 10),
              sanitizeText(req.body?.birthRegNo, 40),
              sanitizeText(req.body?.fatherName, 120),
              sanitizeText(req.body?.fatherMobile, 40),
              sanitizeText(req.body?.motherName, 120),
              sanitizeText(req.body?.motherMobile, 40),
              sanitizeText(req.body?.guardianName, 120),
              sanitizeText(req.body?.guardianPhone, 40),
              sanitizeText(req.body?.guardianEmail, 160),
              sanitizeText(req.body?.guardianRelation, 40) || 'Father',
              sanitizeText(req.body?.presentAddress, 240),
              sanitizeText(req.body?.permanentAddress, 240),
              sanitizeText(req.body?.emergencyContact, 40),
              sanitizeText(req.body?.previousInstitution, 160),
            ],
            tx
          );

          if (sessionId && classId) {
            await execSql(
              `INSERT OR IGNORE INTO student_enrollments (organization_id, student_user_id, session_id, class_id, section_id, roll_number, status)
               VALUES (?, ?, ?, ?, ?, ?, 'active')`,
              [orgId, createdId, sessionId, classId, sectionId, rollNumber],
              tx
            );
          }
        } else if (role === 'guardian' && Array.isArray(req.body?.studentUserIds)) {
          for (const sid of req.body.studentUserIds) {
            const studentUserId = Number(sid);
            if (!Number.isInteger(studentUserId)) continue;
            const st = await queryOne('SELECT id FROM users WHERE id = ? AND organization_id = ?', [studentUserId, orgId], tx);
            if (st) {
              await execSql(
                `INSERT OR IGNORE INTO guardian_links (organization_id, guardian_user_id, student_user_id, relationship)
                 VALUES (?, ?, ?, ?)`,
                [orgId, createdId, studentUserId, sanitizeText(req.body?.relationship, 40) || 'Parent'],
                tx
              );
            }
          }
        }

        return createdId;
      });

      const clientIp = getClientIp(req);
      await Promise.all([
        logActivity({
          organizationId: orgId,
          actorUserId: req.user!.id,
          actorName: req.user!.fullName,
          actorRole: req.user!.primaryRole,
          action: `Created ${role} account`,
          module: 'Users',
          details: `${fullName} (${email})`,
        }),
        logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'CREATE',
          module: role === 'student' ? 'Student' : 'Users',
          entityType: role,
          entityId: userId,
          entityLabel: `${fullName} (${email})`,
          fieldName: 'account',
          previousValue: '',
          newValue: `${role}:${status}`,
          reason: 'Created institution user account',
          ipAddress: clientIp,
        }),
      ]);

      res.status(201).json({ user: await loadUserById(userId), message: 'Account created successfully.' });
    } catch (err) {
      console.error('Org create user failed:', err);
      res.status(500).json({ error: 'Failed to create account.' });
    }
  });

  app.patch('/api/org/users/:id', requireAuth, requireRole([...ORG_ADMIN_ROLES, 'academic_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const targetId = Number(req.params.id);
      const target = await loadUserById(targetId);
      if (!target || target.organizationId !== orgId) {
        res.status(404).json({ error: 'User not found in your institution.' });
        return;
      }
      if (target.primaryRole === 'super_admin' || (target.primaryRole === 'org_owner' && req.user!.primaryRole !== 'org_owner')) {
        res.status(403).json({ error: 'Cannot modify this administrator account.' });
        return;
      }

      const callerIsOrgAdmin = ORG_ADMIN_ROLES.includes(req.user!.primaryRole);
      const allowedManagedRoles: RoleName[] = callerIsOrgAdmin
        ? ['org_admin', 'academic_admin', 'accountant', 'teacher', 'student', 'guardian']
        : ['teacher', 'student', 'guardian'];

      if (!callerIsOrgAdmin && !allowedManagedRoles.includes(target.primaryRole)) {
        res.status(403).json({ error: 'Academic Admins cannot modify institution-level admin or accountant accounts.' });
        return;
      }

      const requestedRole = req.body?.role !== undefined ? (sanitizeText(req.body.role, 30) as RoleName) : target.primaryRole;
      const nextRole: RoleName = target.primaryRole === 'org_owner' ? 'org_owner' : requestedRole;
      if (nextRole !== target.primaryRole && !allowedManagedRoles.includes(nextRole)) {
        res.status(403).json({ error: 'You do not have permission to assign this role.' });
        return;
      }

      const fullName = req.body?.fullName !== undefined ? sanitizeText(req.body.fullName, 120) : target.fullName;
      const email = req.body?.email !== undefined ? sanitizeText(req.body.email, 160).toLowerCase() : target.email;
      const status = req.body?.status === 'active' || req.body?.status === 'inactive' ? req.body.status : target.status;
      const userMobile = req.body?.mobile !== undefined ? sanitizeText(req.body.mobile, 40) : undefined;

      if (!fullName || !isValidEmail(email)) {
        res.status(400).json({ error: 'Valid name and email are required.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [email, targetId]);
      if (dup) {
        res.status(409).json({ error: 'Email already used.' });
        return;
      }

      const corrId = crypto.randomUUID().slice(0, 12);
      const clientIp = getClientIp(req);

      await withTransaction(async (tx) => {
        if (fullName !== target.fullName) {
          await logAuditEvent({
            organizationId: orgId,
            actor: req.user!,
            actionType: 'UPDATE',
            module: target.primaryRole === 'student' ? 'Student' : 'Users',
            entityType: target.primaryRole,
            entityId: targetId,
            entityLabel: target.fullName,
            fieldName: 'full_name',
            previousValue: target.fullName,
            newValue: fullName,
            correlationId: corrId,
            ipAddress: clientIp,
          }, tx);
        }
        if (email !== target.email) {
          await logAuditEvent({
            organizationId: orgId,
            actor: req.user!,
            actionType: 'UPDATE',
            module: 'Users',
            entityType: target.primaryRole,
            entityId: targetId,
            entityLabel: fullName,
            fieldName: 'email',
            previousValue: target.email,
            newValue: email,
            correlationId: corrId,
            ipAddress: clientIp,
          }, tx);
        }
        if (status !== target.status) {
          await logAuditEvent({
            organizationId: orgId,
            actor: req.user!,
            actionType: 'STATUS_CHANGE',
            module: 'Security',
            entityType: 'User',
            entityId: targetId,
            entityLabel: fullName,
            fieldName: 'status',
            previousValue: target.status,
            newValue: status,
            correlationId: corrId,
            ipAddress: clientIp,
          }, tx);
        }
        if (nextRole !== target.primaryRole) {
          await setUserRole(targetId, nextRole, tx);
          await logAuditEvent({
            organizationId: orgId,
            actor: req.user!,
            actionType: 'UPDATE',
            module: 'Users',
            entityType: 'User',
            entityId: targetId,
            entityLabel: fullName,
            fieldName: 'role',
            previousValue: target.primaryRole,
            newValue: nextRole,
            correlationId: corrId,
            ipAddress: clientIp,
          }, tx);
          if (nextRole === 'teacher') {
            await execSql(
              `INSERT OR IGNORE INTO teacher_profiles (user_id, organization_id, employee_code, designation, mobile)
               VALUES (?, ?, ?, 'Assistant Teacher', ?)`,
              [targetId, orgId, `TCH-${String(targetId).padStart(3, '0')}`, userMobile || ''],
              tx
            );
          }
        }

        if (userMobile !== undefined) {
          await execSql(
            "UPDATE users SET full_name = ?, email = ?, mobile = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND organization_id = ?",
            [fullName, email, userMobile, status, targetId, orgId],
            tx
          );
        } else {
          await execSql(
            "UPDATE users SET full_name = ?, email = ?, status = ?, updated_at = datetime('now') WHERE id = ? AND organization_id = ?",
            [fullName, email, status, targetId, orgId],
            tx
          );
        }

        if (nextRole === 'teacher') {
          const prev = await queryOne<Record<string, unknown>>('SELECT * FROM teacher_profiles WHERE user_id = ?', [targetId], tx);
          const nextEmpCode = req.body?.employeeCode !== undefined ? sanitizeText(req.body.employeeCode, 40) : String(prev?.employee_code || '');
          const nextDesig = req.body?.designation !== undefined ? sanitizeText(req.body.designation, 80) : String(prev?.designation || '');
          const nextDept = req.body?.department !== undefined ? sanitizeText(req.body.department, 80) : String(prev?.department || '');
          const nextQual = req.body?.qualification !== undefined ? sanitizeText(req.body.qualification, 120) : String(prev?.qualification || '');
          const nextMobile = req.body?.mobile !== undefined ? sanitizeText(req.body.mobile, 40) : String(prev?.mobile || '');
          const nextAddress = req.body?.address !== undefined ? sanitizeText(req.body.address, 200) : String(prev?.address || '');

          if (prev && nextMobile !== String(prev.mobile || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Users',
              entityType: 'Teacher',
              entityId: String(prev.employee_code || targetId),
              entityLabel: fullName,
              fieldName: 'mobile',
              previousValue: String(prev.mobile || ''),
              newValue: nextMobile,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextDesig !== String(prev.designation || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Users',
              entityType: 'Teacher',
              entityId: String(prev.employee_code || targetId),
              entityLabel: fullName,
              fieldName: 'designation',
              previousValue: String(prev.designation || ''),
              newValue: nextDesig,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }

          await execSql(
            `UPDATE teacher_profiles SET employee_code = ?, designation = ?, department = ?, qualification = ?, mobile = ?, address = ?
             WHERE user_id = ? AND organization_id = ?`,
            [nextEmpCode, nextDesig, nextDept, nextQual, nextMobile, nextAddress, targetId, orgId],
            tx
          );
        } else if (target.primaryRole === 'student') {
          const prev = await queryOne<Record<string, unknown>>('SELECT * FROM student_profiles WHERE user_id = ?', [targetId], tx);
          const nextClassId = req.body?.classId !== undefined ? (req.body.classId ? Number(req.body.classId) : null) : (prev?.class_id ? Number(prev.class_id) : null);
          const nextSectionId = req.body?.sectionId !== undefined ? (req.body.sectionId ? Number(req.body.sectionId) : null) : (prev?.section_id ? Number(prev.section_id) : null);
          const nextRoll = req.body?.rollNumber !== undefined ? sanitizeText(req.body.rollNumber, 20) : String(prev?.roll_number || '');
          const nextGuardianPhone = req.body?.guardianPhone !== undefined ? sanitizeText(req.body.guardianPhone, 40) : String(prev?.guardian_phone || '');
          const nextGuardianName = req.body?.guardianName !== undefined ? sanitizeText(req.body.guardianName, 120) : String(prev?.guardian_name || '');
          const nextPresentAddr = req.body?.presentAddress !== undefined ? sanitizeText(req.body.presentAddress, 240) : String(prev?.present_address || '');
          const nextFatherMobile = req.body?.fatherMobile !== undefined ? sanitizeText(req.body.fatherMobile, 40) : String(prev?.father_mobile || '');
          const nextMotherMobile = req.body?.motherMobile !== undefined ? sanitizeText(req.body.motherMobile, 40) : String(prev?.mother_mobile || '');

          const studentLabel = `${fullName} (${String(prev?.student_code || targetId)})`;
          const reasonText = sanitizeText(req.body?.reason, 160) || 'Profile update';

          if (prev && nextGuardianPhone !== String(prev.guardian_phone || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'guardian_phone',
              previousValue: String(prev.guardian_phone || ''),
              newValue: nextGuardianPhone,
              reason: reasonText,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextFatherMobile !== String(prev.father_mobile || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'father_mobile',
              previousValue: String(prev.father_mobile || ''),
              newValue: nextFatherMobile,
              reason: reasonText,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextMotherMobile !== String(prev.mother_mobile || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'mother_mobile',
              previousValue: String(prev.mother_mobile || ''),
              newValue: nextMotherMobile,
              reason: reasonText,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextGuardianName !== String(prev.guardian_name || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'guardian_name',
              previousValue: String(prev.guardian_name || ''),
              newValue: nextGuardianName,
              reason: reasonText,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextPresentAddr !== String(prev.present_address || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'present_address',
              previousValue: String(prev.present_address || ''),
              newValue: nextPresentAddr,
              reason: reasonText,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && String(nextClassId ?? '') !== String(prev.class_id ?? '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'class_id',
              previousValue: String(prev.class_id ?? ''),
              newValue: String(nextClassId ?? ''),
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }
          if (prev && nextRoll !== String(prev.roll_number || '')) {
            await logAuditEvent({
              organizationId: orgId,
              actor: req.user!,
              actionType: 'UPDATE',
              module: 'Student',
              entityType: 'Student',
              entityId: String(prev.student_code || targetId),
              entityLabel: studentLabel,
              fieldName: 'roll_number',
              previousValue: String(prev.roll_number || ''),
              newValue: nextRoll,
              correlationId: corrId,
              ipAddress: clientIp,
            }, tx);
          }

          await execSql(
            `UPDATE student_profiles
             SET class_id = ?, section_id = ?, roll_number = ?, guardian_name = ?, guardian_phone = ?,
                 present_address = ?, father_name = ?, father_mobile = ?, mother_name = ?, mother_mobile = ?,
                 date_of_birth = ?, gender = ?, blood_group = ?, emergency_contact = ?
             WHERE user_id = ? AND organization_id = ?`,
            [
              nextClassId,
              nextSectionId,
              nextRoll,
              nextGuardianName,
              nextGuardianPhone,
              nextPresentAddr,
              req.body?.fatherName !== undefined ? sanitizeText(req.body.fatherName, 120) : String(prev?.father_name || ''),
              nextFatherMobile,
              req.body?.motherName !== undefined ? sanitizeText(req.body.motherName, 120) : String(prev?.mother_name || ''),
              nextMotherMobile,
              req.body?.dateOfBirth !== undefined ? sanitizeText(req.body.dateOfBirth, 20) : String(prev?.date_of_birth || ''),
              req.body?.gender !== undefined ? sanitizeText(req.body.gender, 20) : String(prev?.gender || ''),
              req.body?.bloodGroup !== undefined ? sanitizeText(req.body.bloodGroup, 10) : String(prev?.blood_group || ''),
              req.body?.emergencyContact !== undefined ? sanitizeText(req.body.emergencyContact, 40) : String(prev?.emergency_contact || ''),
              targetId,
              orgId,
            ],
            tx
          );
        }

        if (status === 'inactive') {
          await execSql('DELETE FROM sessions WHERE user_id = ?', [targetId], tx);
        }
      });

      res.json({ user: await loadUserById(targetId), message: 'User updated successfully.' });
    } catch (err) {
      console.error('Org update user failed:', err);
      res.status(500).json({ error: 'Failed to update user.' });
    }
  });

  app.post('/api/org/users/:id/reset-password', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const targetId = Number(req.params.id);
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }

      const target = await loadUserById(targetId);
      if (!target || target.organizationId !== orgId || target.primaryRole === 'super_admin') {
        res.status(404).json({ error: 'User not found in your institution.' });
        return;
      }

      await execSql("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ? AND organization_id = ?", [
        hashPassword(newPassword),
        targetId,
        orgId,
      ]);
      await execSql('DELETE FROM sessions WHERE user_id = ?', [targetId]);
      await logAuditEvent({
        organizationId: orgId,
        actor: req.user!,
        actionType: 'UPDATE',
        module: 'Security',
        entityType: 'User',
        entityId: targetId,
        entityLabel: target.fullName,
        fieldName: 'password_reset',
        previousValue: '***',
        newValue: 'reset_completed',
        ipAddress: getClientIp(req),
      });

      res.json({ message: 'Password reset successfully.' });
    } catch (err) {
      console.error('Reset password failed:', err);
      res.status(500).json({ error: 'Failed to reset password.' });
    }
  });

  app.delete('/api/org/users/:id', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const targetId = Number(req.params.id);
      const target = await loadUserById(targetId);
      if (!target || target.organizationId !== orgId || target.primaryRole === 'org_owner' || target.id === req.user!.id) {
        res.status(403).json({ error: 'Cannot delete this account.' });
        return;
      }
      await execSql('DELETE FROM users WHERE id = ? AND organization_id = ?', [targetId, orgId]);
      await logAuditEvent({
        organizationId: orgId,
        actor: req.user!,
        actionType: 'DELETE',
        module: 'Users',
        entityType: target.primaryRole,
        entityId: targetId,
        entityLabel: `${target.fullName} (${target.email})`,
        fieldName: 'account',
        previousValue: `${target.primaryRole}:${target.status}`,
        newValue: 'deleted',
        ipAddress: getClientIp(req),
      });
      res.json({ message: 'User removed.' });
    } catch (err) {
      console.error('Delete user failed:', err);
      res.status(500).json({ error: 'Failed to remove user.' });
    }
  });

  // =========================================================================
  // STUDENT 360 PROFILE & GUARDIAN LINKING
  // =========================================================================

  app.get('/api/org/students/:id/full-profile', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const studentUserId = Number(req.params.id);
      const settings = await getInstitutionSettings(orgId);

      const rawStudent = await queryOne<Record<string, unknown>>(
        `SELECT u.id, u.full_name, u.email, u.status, u.created_at,
                sp.*, c.name as class_name, c.code as class_code, sec.name as section_name
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN classes c ON c.id = sp.class_id
         LEFT JOIN sections sec ON sec.id = sp.section_id
         WHERE u.id = ? AND u.organization_id = ?`,
        [studentUserId, orgId]
      );

      if (!rawStudent) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      const student = sanitizeStudentRecordForRole(rawStudent, req.user!.primaryRole, settings.fieldPermissions);

      const canViewStudentAudit = [...ORG_ADMIN_ROLES, 'academic_admin'].includes(req.user!.primaryRole);

      const [enrollments, promotions, results, assignments, payments, dues, auditHistory] = await Promise.all([
        queryAll(
          `SELECT se.*, s.name as session_name, c.name as class_name, sec.name as section_name
           FROM student_enrollments se
           JOIN academic_sessions s ON s.id = se.session_id
           JOIN classes c ON c.id = se.class_id
           LEFT JOIN sections sec ON sec.id = se.section_id
           WHERE se.student_user_id = ? AND se.organization_id = ?
           ORDER BY s.start_date DESC`,
          [studentUserId, orgId]
        ),
        queryAll(
          `SELECT pr.*, fc.name as from_class_name, tc.name as to_class_name, pb.status as batch_status, s.name as session_name
           FROM promotion_records pr
           JOIN promotion_batches pb ON pb.id = pr.batch_id
           JOIN classes fc ON fc.id = pr.from_class_id
           JOIN classes tc ON tc.id = pr.to_class_id
           JOIN academic_sessions s ON s.id = pb.to_session_id
           WHERE pr.student_user_id = ? AND pr.organization_id = ?
           ORDER BY pr.id DESC`,
          [studentUserId, orgId]
        ),
        queryAll(
          `SELECT r.*, e.name as examination_name, e.category, s.name as session_name
           FROM results r
           JOIN examinations e ON e.id = r.examination_id
           JOIN academic_sessions s ON s.id = e.session_id
           WHERE r.student_user_id = ? AND r.organization_id = ?
           ORDER BY r.id DESC`,
          [studentUserId, orgId]
        ),
        queryAll(
          `SELECT a.id, a.title, a.deadline, a.total_marks, sub.name as subject_name,
                  asub.status as submission_status, asub.obtained_marks, asub.feedback, asub.submitted_at
           FROM assignments a
           JOIN subjects sub ON sub.id = a.subject_id
           LEFT JOIN assignment_submissions asub ON asub.assignment_id = a.id AND asub.student_user_id = ?
           WHERE a.organization_id = ? AND a.class_id = ?
           ORDER BY a.id DESC`,
          [studentUserId, orgId, Number(rawStudent.class_id || 0)]
        ),
        queryAll(
          `SELECT * FROM payment_transactions
           WHERE student_user_id = ? AND organization_id = ?
           ORDER BY id DESC`,
          [studentUserId, orgId]
        ),
        queryAll(
          `SELECT d.*, fp.name as fee_name
           FROM student_fee_dues d
           JOIN fee_purposes fp ON fp.id = d.fee_purpose_id
           WHERE d.student_user_id = ? AND d.organization_id = ?
           ORDER BY d.id DESC`,
          [studentUserId, orgId]
        ),
        canViewStudentAudit
          ? queryAll(
              `SELECT * FROM audit_logs
               WHERE organization_id = ? AND (entity_id = ? OR entity_id = ?)
               ORDER BY id DESC LIMIT 30`,
              [orgId, String(rawStudent.student_code || ''), String(studentUserId)]
            )
          : Promise.resolve([]),
      ]);

      res.json({
        student,
        enrollments,
        promotions,
        results,
        assignments,
        payments: req.user!.primaryRole === 'teacher' ? [] : payments,
        dues: req.user!.primaryRole === 'teacher' ? [] : dues,
        auditHistory: canViewStudentAudit ? auditHistory : [],
      });
    } catch (err) {
      console.error('Student 360 failed:', err);
      res.status(500).json({ error: 'Failed to load student profile.' });
    }
  });

  app.get('/api/org/guardians', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const guardians = await queryAll(
        `SELECT u.id, u.full_name, u.email, u.status, u.created_at
         FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id
         WHERE u.organization_id = ? AND r.name = 'guardian'
         ORDER BY u.id DESC`,
        [orgId]
      );
      const links = await queryAll(
        `SELECT gl.*, stu.full_name as student_name, sp.student_code, c.name as class_name
         FROM guardian_links gl
         JOIN users stu ON stu.id = gl.student_user_id
         LEFT JOIN student_profiles sp ON sp.user_id = stu.id
         LEFT JOIN classes c ON c.id = sp.class_id
         WHERE gl.organization_id = ?`,
        [orgId]
      );
      res.json({ guardians, links });
    } catch (err) {
      console.error('List guardians failed:', err);
      res.status(500).json({ error: 'Failed to load guardians.' });
    }
  });

  app.post('/api/org/guardian-links', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const guardianUserId = Number(req.body?.guardianUserId);
      const studentUserId = Number(req.body?.studentUserId);
      const relationship = sanitizeText(req.body?.relationship, 40) || 'Parent';
      const canViewResults = req.body?.canViewResults === false ? 0 : 1;
      const canViewPayments = req.body?.canViewPayments === false ? 0 : 1;

      const g = await queryOne('SELECT id FROM users WHERE id = ? AND organization_id = ?', [guardianUserId, orgId]);
      const s = await queryOne('SELECT id FROM users WHERE id = ? AND organization_id = ?', [studentUserId, orgId]);
      if (!g || !s) {
        res.status(400).json({ error: 'Guardian and student must belong to your institution.' });
        return;
      }

      await execSql(
        `INSERT INTO guardian_links (organization_id, guardian_user_id, student_user_id, relationship, can_view_results, can_view_payments)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(organization_id, guardian_user_id, student_user_id) DO UPDATE SET
           relationship = excluded.relationship,
           can_view_results = excluded.can_view_results,
           can_view_payments = excluded.can_view_payments`,
        [orgId, guardianUserId, studentUserId, relationship, canViewResults, canViewPayments]
      );

      res.status(201).json({ message: 'Guardian linked to student.' });
    } catch (err) {
      console.error('Guardian link failed:', err);
      res.status(500).json({ error: 'Failed to link guardian.' });
    }
  });

  // =========================================================================
  // STUDENT PROMOTION & PROGRESSION
  // =========================================================================

  app.get('/api/org/promotions', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const batches = await queryAll(
        `SELECT pb.*,
                fs.name as from_session_name, ts.name as to_session_name,
                fc.name as from_class_name, tc.name as to_class_name,
                u.full_name as processed_by_name
         FROM promotion_batches pb
         JOIN academic_sessions fs ON fs.id = pb.from_session_id
         JOIN academic_sessions ts ON ts.id = pb.to_session_id
         JOIN classes fc ON fc.id = pb.from_class_id
         JOIN classes tc ON tc.id = pb.to_class_id
         JOIN users u ON u.id = pb.processed_by_user_id
         WHERE pb.organization_id = ?
         ORDER BY pb.id DESC`,
        [orgId]
      );
      res.json({ batches });
    } catch (err) {
      console.error('List promotion batches failed:', err);
      res.status(500).json({ error: 'Failed to load promotion history.' });
    }
  });

  app.get('/api/org/promotions/preview', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const fromSessionId = Number(req.query.fromSessionId);
      const fromClassId = Number(req.query.fromClassId);
      const examId = req.query.examId ? Number(req.query.examId) : null;

      const students = await queryAll<{
        user_id: number;
        full_name: string;
        student_code: string;
        roll_number: string;
      }>(
        `SELECT u.id as user_id, u.full_name, sp.student_code, sp.roll_number
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN student_enrollments se ON se.student_user_id = u.id AND se.session_id = ? AND se.organization_id = ?
         WHERE u.organization_id = ? AND (se.class_id = ? OR (se.id IS NULL AND sp.class_id = ?))
         ORDER BY CAST(sp.roll_number AS INTEGER) ASC, u.full_name ASC`,
        [fromSessionId, orgId, orgId, fromClassId, fromClassId]
      );

      const results = examId
        ? await queryAll<{ student_user_id: number; pass_fail: string; percentage: number; grade: string }>(
            'SELECT student_user_id, pass_fail, percentage, grade FROM results WHERE examination_id = ? AND organization_id = ?',
            [examId, orgId]
          )
        : [];

      const resultMap = new Map(results.map((r) => [Number(r.student_user_id), r]));
      const preview = students.map((s) => {
        const resRow = resultMap.get(Number(s.user_id));
        const decision = resRow ? (resRow.pass_fail === 'Pass' ? 'promoted' : 'repeated') : 'promoted';
        return {
          ...s,
          passFail: resRow?.pass_fail || 'No Exam',
          percentage: resRow?.percentage ?? null,
          grade: resRow?.grade || '—',
          suggestedDecision: decision,
        };
      });

      res.json({ students: preview });
    } catch (err) {
      console.error('Promotion preview failed:', err);
      res.status(500).json({ error: 'Failed to preview promotion list.' });
    }
  });

  app.post('/api/org/promotions/execute', requireAuth, requireRole(ACADEMIC_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const fromSessionId = Number(req.body?.fromSessionId);
      const toSessionId = Number(req.body?.toSessionId);
      const fromClassId = Number(req.body?.fromClassId);
      const toClassId = Number(req.body?.toClassId);
      const decisions = Array.isArray(req.body?.decisions) ? req.body.decisions : [];

      if (!fromSessionId || !toSessionId || !fromClassId || !toClassId || fromSessionId === toSessionId || decisions.length === 0) {
        res.status(400).json({ error: 'Valid source/target sessions, classes, and student decisions are required.' });
        return;
      }

      const [fs, ts, fc, tc] = await Promise.all([
        queryOne('SELECT id FROM academic_sessions WHERE id = ? AND organization_id = ?', [fromSessionId, orgId]),
        queryOne('SELECT id FROM academic_sessions WHERE id = ? AND organization_id = ?', [toSessionId, orgId]),
        queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [fromClassId, orgId]),
        queryOne('SELECT id FROM classes WHERE id = ? AND organization_id = ?', [toClassId, orgId]),
      ]);
      if (!fs || !ts || !fc || !tc) {
        res.status(403).json({ error: 'Sessions and classes must belong to your institution.' });
        return;
      }

      const summary = await withTransaction(async (tx) => {
        let promoted = 0;
        let repeated = 0;

        const batchRes = await execSql(
          `INSERT INTO promotion_batches (organization_id, from_session_id, to_session_id, from_class_id, to_class_id, processed_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [orgId, fromSessionId, toSessionId, fromClassId, toClassId, req.user!.id],
          tx
        );
        const batchId = batchRes.lastInsertRowid;

        for (const item of decisions) {
          const studentUserId = Number(item.studentUserId);
          const decision = ['promoted', 'repeated', 'graduated', 'transferred', 'withdrawn'].includes(item.decision)
            ? item.decision
            : 'promoted';
          const targetClassId = decision === 'promoted' ? toClassId : fromClassId;
          if (decision === 'promoted') promoted++;
          else repeated++;

          const sp = await queryOne<{ roll_number: string }>('SELECT roll_number FROM student_profiles WHERE user_id = ? AND organization_id = ?', [studentUserId, orgId], tx);
          if (!sp) continue;

          // Mark previous session enrollment completed/promoted/repeated without altering historical grades
          await execSql(
            `INSERT INTO student_enrollments (organization_id, student_user_id, session_id, class_id, roll_number, status)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(organization_id, student_user_id, session_id) DO UPDATE SET status = excluded.status`,
            [orgId, studentUserId, fromSessionId, fromClassId, sp.roll_number, decision],
            tx
          );

          // Create next session enrollment (idempotent: no duplicates)
          if (decision === 'promoted' || decision === 'repeated') {
            await execSql(
              `INSERT INTO student_enrollments (organization_id, student_user_id, session_id, class_id, roll_number, status)
               VALUES (?, ?, ?, ?, ?, 'active')
               ON CONFLICT(organization_id, student_user_id, session_id) DO UPDATE SET class_id = excluded.class_id, status = 'active'`,
              [orgId, studentUserId, toSessionId, targetClassId, sp.roll_number],
              tx
            );
            await execSql(
              'UPDATE student_profiles SET class_id = ?, section_id = NULL WHERE user_id = ? AND organization_id = ?',
              [targetClassId, studentUserId, orgId],
              tx
            );
          }

          await execSql(
            `INSERT INTO promotion_records (organization_id, batch_id, student_user_id, from_class_id, to_class_id, decision)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [orgId, batchId, studentUserId, fromClassId, targetClassId, decision],
            tx
          );
        }

        await execSql(
          'UPDATE promotion_batches SET total_promoted = ?, total_repeated = ? WHERE id = ?',
          [promoted, repeated, batchId],
          tx
        );

        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'CREATE',
          module: 'Promotion',
          entityType: 'PromotionBatch',
          entityId: batchId,
          fieldName: 'batch_execution',
          previousValue: '',
          newValue: `promoted:${promoted},repeated:${repeated}`,
        }, tx);

        return { batchId, promoted, repeated };
      });

      res.status(201).json({ ...summary, message: `Promotion processed: ${summary.promoted} promoted, ${summary.repeated} repeated.` });
    } catch (err) {
      console.error('Promotion failed:', err);
      res.status(500).json({ error: 'Failed to process promotion batch.' });
    }
  });

  app.post('/api/org/promotions/:batchId/reverse', requireAuth, requireRole(ORG_ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const batchId = Number(req.params.batchId);
      const batch = await queryOne<{
        id: number;
        from_session_id: number;
        to_session_id: number;
        from_class_id: number;
        status: string;
      }>('SELECT * FROM promotion_batches WHERE id = ? AND organization_id = ?', [batchId, orgId]);
      if (!batch || batch.status === 'reversed') {
        res.status(400).json({ error: 'Promotion batch not found or already reversed.' });
        return;
      }

      const records = await queryAll<{ student_user_id: number; from_class_id: number }>(
        'SELECT student_user_id, from_class_id FROM promotion_records WHERE batch_id = ? AND organization_id = ?',
        [batchId, orgId]
      );

      await withTransaction(async (tx) => {
        for (const r of records) {
          await execSql(
            'DELETE FROM student_enrollments WHERE organization_id = ? AND student_user_id = ? AND session_id = ?',
            [orgId, r.student_user_id, batch.to_session_id],
            tx
          );
          await execSql(
            "UPDATE student_enrollments SET status = 'active' WHERE organization_id = ? AND student_user_id = ? AND session_id = ?",
            [orgId, r.student_user_id, batch.from_session_id],
            tx
          );
          await execSql(
            'UPDATE student_profiles SET class_id = ? WHERE user_id = ? AND organization_id = ?',
            [r.from_class_id, r.student_user_id, orgId],
            tx
          );
        }
        await execSql("UPDATE promotion_batches SET status = 'reversed' WHERE id = ?", [batchId], tx);
        await logAuditEvent({
          organizationId: orgId,
          actor: req.user!,
          actionType: 'REVERSE',
          module: 'Promotion',
          entityType: 'PromotionBatch',
          entityId: batchId,
          fieldName: 'status',
          previousValue: 'completed',
          newValue: 'reversed',
          reason: sanitizeText(req.body?.reason, 160) || 'Admin reversal',
        }, tx);
      });

      res.json({ message: 'Promotion batch reversed with audit trail.' });
    } catch (err) {
      console.error('Reverse promotion failed:', err);
      res.status(500).json({ error: 'Failed to reverse promotion batch.' });
    }
  });

  // =========================================================================
  // NOTICES, ACTIVITY LOGS & APPEND-ONLY AUDIT LOGS
  // =========================================================================

  app.get('/api/org/notices', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId;
      if (!orgId) {
        res.json({ notices: [] });
        return;
      }
      const role = req.user!.primaryRole;
      const notices = await queryAll(
        `SELECT n.*, u.full_name as author_name, c.name as class_name
         FROM notices n
         LEFT JOIN users u ON u.id = n.published_by_user_id
         LEFT JOIN classes c ON c.id = n.target_class_id
         WHERE n.organization_id = ?
           AND (
             ? IN ('org_owner', 'org_admin', 'academic_admin', 'accountant')
             OR n.target_audience = 'all'
             OR (? = 'teacher' AND n.target_audience = 'teachers')
             OR (? = 'student' AND n.target_audience IN ('students', 'class'))
             OR (? = 'guardian' AND n.target_audience = 'guardians')
           )
         ORDER BY n.id DESC`,
        [orgId, role, role, role, role]
      );
      res.json({ notices });
    } catch (err) {
      console.error('List notices failed:', err);
      res.status(500).json({ error: 'Failed to load notices.' });
    }
  });

  app.post('/api/org/notices', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const title = sanitizeText(req.body?.title, 160);
      const content = sanitizeText(req.body?.content, 2000);
      const noticeType = sanitizeText(req.body?.noticeType, 30) || 'general';
      const targetAudience = sanitizeText(req.body?.targetAudience, 30) || 'all';
      const targetClassId = req.body?.targetClassId ? Number(req.body.targetClassId) : null;

      if (!title || !content) {
        res.status(400).json({ error: 'Notice title and content are required.' });
        return;
      }

      const info = await execSql(
        `INSERT INTO notices (organization_id, title, content, notice_type, target_audience, target_class_id, published_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orgId, title, content, noticeType, targetAudience, targetClassId, req.user!.id]
      );
      res.status(201).json({ notice: await queryOne('SELECT * FROM notices WHERE id = ?', [info.lastInsertRowid]), message: 'Notice published.' });
    } catch (err) {
      console.error('Create notice failed:', err);
      res.status(500).json({ error: 'Failed to publish notice.' });
    }
  });

  app.delete('/api/org/notices/:id', requireAuth, requireRole([...ORG_ADMIN_ROLES, 'academic_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const id = Number(req.params.id);
      await execSql('DELETE FROM notices WHERE id = ? AND organization_id = ?', [id, orgId]);
      res.json({ message: 'Notice deleted.' });
    } catch (err) {
      console.error('Delete notice failed:', err);
      res.status(500).json({ error: 'Failed to delete notice.' });
    }
  });

  app.get('/api/org/logs', requireAuth, requireRole([...ORG_ADMIN_ROLES, 'academic_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const search = sanitizeText(req.query.search, 120).toLowerCase();
      const moduleFilter = sanitizeText(req.query.module, 40);
      const actionFilter = sanitizeText(req.query.actionType, 30);
      const specificDate = sanitizeText(req.query.specificDate, 20);
      const dateFrom = sanitizeText(req.query.dateFrom, 20);
      const dateTo = sanitizeText(req.query.dateTo, 20);

      let auditWhere = 'WHERE organization_id = ?';
      const auditParams: Array<string | number> = [orgId];
      let actWhere = 'WHERE organization_id = ?';
      const actParams: Array<string | number> = [orgId];

      if (req.user!.primaryRole === 'academic_admin') {
        auditWhere += " AND module IN ('Academic', 'Examination', 'Result', 'Promotion', 'Student', 'Branding')";
      }

      if (search) {
        auditWhere +=
          " AND (LOWER(entity_id) LIKE ? OR LOWER(entity_label) LIKE ? OR LOWER(actor_name) LIKE ? OR LOWER(CAST(actor_user_id AS TEXT)) LIKE ? OR LOWER(field_name) LIKE ? OR LOWER(COALESCE(ip_address, '')) LIKE ? OR LOWER(previous_value) LIKE ? OR LOWER(new_value) LIKE ?)";
        const like = `%${search}%`;
        auditParams.push(like, like, like, like, like, like, like, like);
        actWhere += ' AND (LOWER(actor_name) LIKE ? OR LOWER(action) LIKE ? OR LOWER(details) LIKE ?)';
        actParams.push(like, like, like);
      }
      if (moduleFilter && moduleFilter !== 'all') {
        auditWhere += ' AND module = ?';
        auditParams.push(moduleFilter);
        actWhere += ' AND module = ?';
        actParams.push(moduleFilter);
      }
      if (actionFilter && actionFilter !== 'all') {
        auditWhere += ' AND action_type = ?';
        auditParams.push(actionFilter);
      }
      if (isValidIsoDate(specificDate)) {
        auditWhere += ' AND date(created_at) = ?';
        auditParams.push(specificDate);
        actWhere += ' AND date(created_at) = ?';
        actParams.push(specificDate);
      } else {
        if (isValidIsoDate(dateFrom)) {
          auditWhere += ' AND date(created_at) >= ?';
          auditParams.push(dateFrom);
          actWhere += ' AND date(created_at) >= ?';
          actParams.push(dateFrom);
        }
        if (isValidIsoDate(dateTo)) {
          auditWhere += ' AND date(created_at) <= ?';
          auditParams.push(dateTo);
          actWhere += ' AND date(created_at) <= ?';
          actParams.push(dateTo);
        }
      }

      const [organization, auditLogs, activityLogs] = await Promise.all([
        queryOne('SELECT id, name, code, logo_url, brand_color, address, phone FROM organizations WHERE id = ?', [orgId]),
        queryAll(`SELECT * FROM audit_logs ${auditWhere} ORDER BY id DESC LIMIT 500`, auditParams),
        queryAll(`SELECT * FROM activity_logs ${actWhere} ORDER BY id DESC LIMIT 300`, actParams),
      ]);

      res.json({ organization, auditLogs, activityLogs });
    } catch (err) {
      console.error('Load logs failed:', err);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  });

  // =========================================================================
  // GUARDIAN PORTAL ROUTE (STRICTLY LINKED CHILDREN ONLY)
  // =========================================================================

  app.get('/api/guardian/dashboard', requireAuth, requireRole(['guardian']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = req.user!.organizationId!;
      const guardianId = req.user!.id;

      const children = await queryAll<{
        student_user_id: number;
        full_name: string;
        email: string;
        student_code: string;
        roll_number: string;
        class_id: number | null;
        class_name: string | null;
        section_name: string | null;
        relationship: string;
        can_view_results: number;
        can_view_payments: number;
      }>(
        `SELECT gl.student_user_id, gl.relationship, gl.can_view_results, gl.can_view_payments,
                u.full_name, u.email, sp.student_code, sp.roll_number, sp.class_id,
                c.name as class_name, sec.name as section_name
         FROM guardian_links gl
         JOIN users u ON u.id = gl.student_user_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN classes c ON c.id = sp.class_id
         LEFT JOIN sections sec ON sec.id = sp.section_id
         WHERE gl.guardian_user_id = ? AND gl.organization_id = ?`,
        [guardianId, orgId]
      );

      const childIds = children.map((c) => Number(c.student_user_id));
      let results: Record<string, unknown>[] = [];
      let dues: Record<string, unknown>[] = [];
      let payments: Record<string, unknown>[] = [];
      let assignments: Record<string, unknown>[] = [];

      if (childIds.length > 0) {
        const placeholders = childIds.map(() => '?').join(',');
        [results, dues, payments] = await Promise.all([
          queryAll(
            `SELECT r.*, e.name as examination_name, e.category, s.name as session_name
             FROM results r
             JOIN examinations e ON e.id = r.examination_id
             JOIN academic_sessions s ON s.id = e.session_id
             WHERE r.student_user_id IN (${placeholders}) AND r.organization_id = ? AND r.status = 'published'
             ORDER BY r.id DESC`,
            [...childIds, orgId]
          ),
          queryAll(
            `SELECT d.*, fp.name as fee_name, fp.code as fee_code
             FROM student_fee_dues d
             JOIN fee_purposes fp ON fp.id = d.fee_purpose_id
             WHERE d.student_user_id IN (${placeholders}) AND d.organization_id = ?
             ORDER BY d.id DESC`,
            [...childIds, orgId]
          ),
          queryAll(
            `SELECT * FROM payment_transactions
             WHERE student_user_id IN (${placeholders}) AND organization_id = ?
             ORDER BY id DESC`,
            [...childIds, orgId]
          ),
        ]);

        const classIds = [...new Set(children.map((c) => c.class_id).filter((id): id is number => id !== null))];
        if (classIds.length > 0) {
          const cPlaceholders = classIds.map(() => '?').join(',');
          assignments = await queryAll(
            `SELECT a.*, sub.name as subject_name, c.name as class_name
             FROM assignments a
             JOIN subjects sub ON sub.id = a.subject_id
             JOIN classes c ON c.id = a.class_id
             WHERE a.organization_id = ? AND a.class_id IN (${cPlaceholders}) AND a.status = 'published'
             ORDER BY a.id DESC`,
            [orgId, ...classIds]
          );
        }
      }

      const organization = await queryOne('SELECT id, name, code, email, phone, address, currency FROM organizations WHERE id = ?', [orgId]);

      res.json({ organization, children, results, dues, payments, assignments });
    } catch (err) {
      console.error('Guardian dashboard failed:', err);
      res.status(500).json({ error: 'Failed to load guardian portal.' });
    }
  });
}
