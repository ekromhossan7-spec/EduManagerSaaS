import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { ensureInstitutionDefaults, execSql, queryAll, queryOne, withTransaction } from './db.ts';
import {
  ALL_ROLES,
  clearSessionCookie,
  createSession,
  extractTokenFromRequest,
  getEnvSuperAdminConfig,
  hashPassword,
  hasSuperAdminInDb,
  loadUserById,
  logActivity,
  ORG_ADMIN_ROLES,
  requireAuth,
  requireRole,
  revokeSession,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
  type RoleName,
} from './auth.ts';
import {
  addDaysToIsoDate,
  generateOrgCode,
  getCurrentSubscriptionForOrg,
  getInstitutionSettings,
  getTodayIsoDate,
  isValidEmail,
  sanitizeHexColor,
  sanitizeLogoUrl,
  sanitizeStudentRecordForRole,
  sanitizeText,
  setUserRole,
} from './helpers.ts';
import { registerAcademicRoutes } from './routes/academic.ts';
import { registerBulkRoutes } from './routes/bulk.ts';
import { registerExamRoutes } from './routes/exams.ts';
import { registerFinanceRoutes } from './routes/finance.ts';
import { registerUiCustomizationRoutes } from './routes/uiCustomization.ts';

export function registerRoutes(app: Express): void {
  // =========================================================================
  // AUTH & BOOTSTRAP ROUTES
  // =========================================================================

  app.get('/api/auth/bootstrap-status', async (_req: Request, res: Response) => {
    try {
      const envAdmin = getEnvSuperAdminConfig();
      const needsSuperAdminSetup = !envAdmin && !(await hasSuperAdminInDb());
      res.json({
        needsSuperAdminSetup,
        envConfigured: Boolean(envAdmin),
      });
    } catch (err) {
      console.error('Bootstrap status failed:', err);
      res.status(500).json({ error: 'Failed to inspect platform status.' });
    }
  });

  app.post('/api/auth/setup-super-admin', async (req: Request, res: Response) => {
    try {
      const envAdmin = getEnvSuperAdminConfig();
      if (envAdmin || (await hasSuperAdminInDb())) {
        res.status(403).json({ error: 'Super Admin account has already been configured.' });
        return;
      }

      const fullName = sanitizeText(req.body?.fullName, 120);
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const existingEmail = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
      if (existingEmail) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const outcome = await withTransaction(async (tx) => {
        if (await hasSuperAdminInDb(tx)) {
          return { conflict: true as const, userId: 0 };
        }
        const info = await execSql(
          `INSERT INTO users (organization_id, full_name, email, password_hash, status, email_verified)
           VALUES (NULL, ?, ?, ?, 'active', 1)`,
          [fullName, email, passwordHash],
          tx
        );
        const userId = info.lastInsertRowid;
        await setUserRole(userId, 'super_admin', tx);
        return { conflict: false as const, userId };
      });

      if (outcome.conflict) {
        res.status(403).json({ error: 'Super Admin account has already been claimed.' });
        return;
      }

      const user = await loadUserById(outcome.userId);
      const { token, expiresAt } = await createSession(outcome.userId, true);
      setSessionCookie(res, req, token, expiresAt);

      res.status(201).json({
        token,
        user,
        message: 'Super Admin account created and signed in.',
      });
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(500).json({ error: 'Failed to create Super Admin account.' });
    }
  });

  app.post('/api/auth/register', (_req: Request, res: Response) => {
    res.status(403).json({
      error: 'Public organization registration is disabled. Only the Super Admin can register and configure institutions.',
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const remember = Boolean(req.body?.remember);

      if (!isValidEmail(email) || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const envAdmin = getEnvSuperAdminConfig();
      if (envAdmin && email === envAdmin.email) {
        const envPassBuf = Buffer.from(envAdmin.password);
        const reqPassBuf = Buffer.from(password);
        const matches = envPassBuf.length === reqPassBuf.length && crypto.timingSafeEqual(envPassBuf, reqPassBuf);
        if (!matches) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }

        let existingAdmin = await queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [envAdmin.email]);
        if (!existingAdmin) {
          const info = await execSql(
            `INSERT INTO users (organization_id, full_name, email, password_hash, status, email_verified)
             VALUES (NULL, 'Platform Super Admin', ?, ?, 'active', 1)`,
            [envAdmin.email, hashPassword(envAdmin.password)]
          );
          await setUserRole(info.lastInsertRowid, 'super_admin');
          existingAdmin = { id: info.lastInsertRowid };
        } else {
          await setUserRole(Number(existingAdmin.id), 'super_admin');
        }

        const user = await loadUserById(Number(existingAdmin.id));
        const { token, expiresAt } = await createSession(Number(existingAdmin.id), remember);
        if (remember) {
          setSessionCookie(res, req, token, expiresAt);
        } else {
          clearSessionCookie(res, req);
        }
        res.json({ token, user });
        return;
      }

      const userRow = await queryOne<{
        id: number;
        password_hash: string;
        status: string;
        organization_id: number | null;
      }>('SELECT id, password_hash, status, organization_id FROM users WHERE email = ?', [email]);

      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (userRow.status !== 'active') {
        res.status(403).json({ error: 'Your user account is inactive. Please contact your administrator.' });
        return;
      }

      const fullUser = await loadUserById(Number(userRow.id));
      if (!fullUser) {
        res.status(401).json({ error: 'Account unavailable.' });
        return;
      }

      if (!fullUser.roles.includes('super_admin') && fullUser.organizationId !== null && fullUser.organizationStatus !== 'active') {
        res.status(403).json({ error: 'Your institution is currently inactive. Please contact platform support.' });
        return;
      }

      const { token, expiresAt } = await createSession(Number(userRow.id), remember);
      if (remember) {
        setSessionCookie(res, req, token, expiresAt);
      } else {
        clearSessionCookie(res, req);
      }

      res.json({ token, user: fullUser });
    } catch (err) {
      console.error('Login failed:', err);
      res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({
      user: req.user,
      token: req.sessionToken,
    });
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    try {
      const { token } = extractTokenFromRequest(req);
      if (token) {
        await revokeSession(token);
      }
      clearSessionCookie(res, req);
      res.json({ message: 'Logged out successfully.' });
    } catch (err) {
      console.error('Logout error:', err);
      clearSessionCookie(res, req);
      res.json({ message: 'Logged out.' });
    }
  });

  // =========================================================================
  // PERSONAL PROFILE ROUTES (ALL AUTHENTICATED USERS)
  // =========================================================================

  app.get('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user!;
      let roleProfile: Record<string, unknown> | undefined = undefined;

      if (user.primaryRole === 'teacher') {
        roleProfile = await queryOne(
          `SELECT employee_code, designation, department, qualification, mobile, hire_date
           FROM teacher_profiles WHERE user_id = ?`,
          [user.id]
        );
      } else if (user.primaryRole === 'student') {
        roleProfile = await queryOne(
          `SELECT sp.student_code, sp.admission_number, sp.roll_number, sp.enrollment_date,
                  sp.guardian_name, sp.guardian_phone, sp.date_of_birth, sp.gender, sp.blood_group,
                  c.id as class_id, c.name as class_name, c.code as class_code, c.grade_level,
                  sec.name as section_name
           FROM student_profiles sp
           LEFT JOIN classes c ON c.id = sp.class_id
           LEFT JOIN sections sec ON sec.id = sp.section_id
           WHERE sp.user_id = ?`,
          [user.id]
        );
      }

      res.json({
        user,
        roleProfile: roleProfile || null,
      });
    } catch (err) {
      console.error('Profile fetch failed:', err);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.patch('/api/profile/name', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const fullName = sanitizeText(req.body?.fullName, 120);
      if (!fullName || fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }

      await execSql("UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?", [
        fullName,
        req.user!.id,
      ]);

      const updatedUser = await loadUserById(req.user!.id);
      res.json({ user: updatedUser, message: 'Name updated successfully.' });
    } catch (err) {
      console.error('Profile name update failed:', err);
      res.status(500).json({ error: 'Failed to update name.' });
    }
  });

  app.post('/api/profile/email-request', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const newEmail = sanitizeText(req.body?.newEmail, 160).toLowerCase();
      if (!isValidEmail(newEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (newEmail === req.user!.email) {
        res.status(400).json({ error: 'New email must be different from your current email.' });
        return;
      }

      const conflict = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [
        newEmail,
        req.user!.id,
      ]);
      if (conflict) {
        res.status(409).json({ error: 'That email address is already in use.' });
        return;
      }

      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await execSql(
        `UPDATE users
         SET pending_email = ?, email_verify_code = ?, email_verify_expires_at = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [newEmail, code, expiresAt, req.user!.id]
      );

      const updatedUser = await loadUserById(req.user!.id);
      res.json({
        user: updatedUser,
        verificationCode: code,
        message: 'Verification code generated. Enter the 6-digit code to confirm your new email.',
      });
    } catch (err) {
      console.error('Email request failed:', err);
      res.status(500).json({ error: 'Failed to request email update.' });
    }
  });

  app.post('/api/profile/email-verify', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const code = sanitizeText(req.body?.code, 16);
      if (!code) {
        res.status(400).json({ error: 'Verification code is required.' });
        return;
      }

      const row = await queryOne<{
        pending_email: string | null;
        email_verify_code: string | null;
        email_verify_expires_at: string | null;
      }>('SELECT pending_email, email_verify_code, email_verify_expires_at FROM users WHERE id = ?', [req.user!.id]);

      if (!row || !row.pending_email || !row.email_verify_code) {
        res.status(400).json({ error: 'No pending email verification request found.' });
        return;
      }

      if (row.email_verify_expires_at && new Date(row.email_verify_expires_at).getTime() < Date.now()) {
        res.status(400).json({ error: 'Verification code has expired. Please request a new one.' });
        return;
      }

      if (row.email_verify_code !== code) {
        res.status(400).json({ error: 'Incorrect verification code.' });
        return;
      }

      const conflict = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [
        row.pending_email,
        req.user!.id,
      ]);
      if (conflict) {
        res.status(409).json({ error: 'That email address is no longer available.' });
        return;
      }

      await execSql(
        `UPDATE users
         SET email = ?, pending_email = NULL, email_verify_code = NULL, email_verify_expires_at = NULL,
             email_verified = 1, updated_at = datetime('now')
         WHERE id = ?`,
        [row.pending_email, req.user!.id]
      );

      const updatedUser = await loadUserById(req.user!.id);
      res.json({ user: updatedUser, message: 'Email verified and updated successfully.' });
    } catch (err) {
      console.error('Email verify failed:', err);
      res.status(500).json({ error: 'Failed to verify email.' });
    }
  });

  app.patch('/api/profile/password', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: 'Current and new passwords are required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }

      const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [
        req.user!.id,
      ]);
      if (!row || !verifyPassword(currentPassword, row.password_hash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }

      await execSql("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", [
        hashPassword(newPassword),
        req.user!.id,
      ]);

      res.json({ message: 'Password updated successfully.' });
    } catch (err) {
      console.error('Password change failed:', err);
      res.status(500).json({ error: 'Failed to update password.' });
    }
  });

  // =========================================================================
  // SUPER ADMIN ROUTES (PLATFORM GOVERNANCE ONLY — NO TENANT ACADEMIC/FINANCIAL DATA)
  // =========================================================================

  app.get('/api/super-admin/overview', requireAuth, requireRole(['super_admin']), async (_req: AuthRequest, res: Response) => {
    try {
      const [totalOrgsRow, activeOrgsRow, pendingOrgsRow, totalUsersRow, activeSubsRow, expiredSubsRow, recentOrganizations] =
        await Promise.all([
          queryOne<{ count: number }>('SELECT COUNT(*) as count FROM organizations'),
          queryOne<{ count: number }>("SELECT COUNT(*) as count FROM organizations WHERE status = 'active'"),
          queryOne<{ count: number }>("SELECT COUNT(*) as count FROM organizations WHERE approval_status = 'pending'"),
          queryOne<{ count: number }>('SELECT COUNT(*) as count FROM users'),
          queryOne<{ count: number }>(
            "SELECT COUNT(*) as count FROM subscriptions WHERE is_current = 1 AND status IN ('active', 'trial')"
          ),
          queryOne<{ count: number }>(
            "SELECT COUNT(*) as count FROM subscriptions WHERE is_current = 1 AND status IN ('expired', 'inactive', 'cancelled')"
          ),
          queryAll(
            `SELECT
               o.id, o.name, o.code, o.email, o.institution_type, o.approval_status, o.status, o.created_at,
               (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as user_count,
               s.status as subscription_status,
               s.expiry_date as subscription_expiry,
               p.name as plan_name
             FROM organizations o
             LEFT JOIN subscriptions s ON s.organization_id = o.id AND s.is_current = 1
             LEFT JOIN subscription_plans p ON p.id = s.plan_id
             ORDER BY o.id DESC
             LIMIT 6`
          ),
        ]);

      res.json({
        stats: {
          totalOrganizations: Number(totalOrgsRow?.count ?? 0),
          totalUsers: Number(totalUsersRow?.count ?? 0),
          activeOrganizations: Number(activeOrgsRow?.count ?? 0),
          pendingApprovals: Number(pendingOrgsRow?.count ?? 0),
          activeSubscriptions: Number(activeSubsRow?.count ?? 0),
          expiredSubscriptions: Number(expiredSubsRow?.count ?? 0),
        },
        recentOrganizations,
      });
    } catch (err) {
      console.error('Super admin overview failed:', err);
      res.status(500).json({ error: 'Failed to load platform overview.' });
    }
  });

  app.get('/api/super-admin/organizations', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const search = sanitizeText(req.query.search, 120).toLowerCase();
      const status = sanitizeText(req.query.status, 20);
      const institutionType = sanitizeText(req.query.institutionType, 30);

      let whereClause = 'WHERE 1=1';
      const params: Array<string | number> = [];

      if (search) {
        whereClause += ' AND (LOWER(o.name) LIKE ? OR LOWER(o.code) LIKE ? OR LOWER(o.email) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like);
      }
      if (status === 'active' || status === 'inactive') {
        whereClause += ' AND o.status = ?';
        params.push(status);
      }
      if (institutionType && ['school', 'college', 'madrasa', 'other'].includes(institutionType)) {
        whereClause += ' AND o.institution_type = ?';
        params.push(institutionType);
      }

      const rows = await queryAll(
        `SELECT
           o.id, o.name, o.code, o.email, o.phone, o.address, o.institution_type, o.logo_url, o.brand_color, o.website, o.approval_status, o.status, o.created_at, o.updated_at,
           (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as user_count,
           s.id as subscription_id,
           s.plan_id,
           s.status as subscription_status,
           s.start_date as subscription_start,
           s.expiry_date as subscription_expiry,
           p.name as plan_name,
           p.max_users
         FROM organizations o
         LEFT JOIN subscriptions s ON s.organization_id = o.id AND s.is_current = 1
         LEFT JOIN subscription_plans p ON p.id = s.plan_id
         ${whereClause}
         ORDER BY o.id DESC`,
        params
      );

      res.json({ organizations: rows });
    } catch (err) {
      console.error('List organizations failed:', err);
      res.status(500).json({ error: 'Failed to load organizations.' });
    }
  });

  app.get('/api/super-admin/organizations/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = Number(req.params.id);
      if (!Number.isInteger(orgId) || orgId <= 0) {
        res.status(400).json({ error: 'Invalid organization ID.' });
        return;
      }

      const org = await queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]);
      if (!org) {
        res.status(404).json({ error: 'Organization not found.' });
        return;
      }

      // Platform-level summary only: no student private details, marks, or payments exposed to Super Admin
      const [subscription, adminUsers, userCountsRow] = await Promise.all([
        getCurrentSubscriptionForOrg(orgId),
        queryAll(
          `SELECT u.id, u.full_name, u.email, u.status, u.created_at, r.name as role, r.display_name as role_display
           FROM users u
           JOIN user_roles ur ON ur.user_id = u.id
           JOIN roles r ON r.id = ur.role_id
           WHERE u.organization_id = ? AND r.name IN ('org_owner', 'org_admin', 'academic_admin', 'accountant')
           ORDER BY u.id DESC`,
          [orgId]
        ),
        queryOne<{ total_users: number }>(
          'SELECT COUNT(*) as total_users FROM users WHERE organization_id = ?',
          [orgId]
        ),
      ]);

      res.json({
        organization: org,
        subscription,
        users: adminUsers,
        totalUsers: Number(userCountsRow?.total_users ?? 0),
      });
    } catch (err) {
      console.error('Get organization details failed:', err);
      res.status(500).json({ error: 'Failed to load organization details.' });
    }
  });

  app.post('/api/super-admin/organizations', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const name = sanitizeText(req.body?.name, 140);
      const rawCode = sanitizeText(req.body?.code, 40).toUpperCase();
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const phone = sanitizeText(req.body?.phone, 40);
      const address = sanitizeText(req.body?.address, 250);
      const institutionType = ['school', 'college', 'madrasa', 'other'].includes(req.body?.institutionType)
        ? req.body.institutionType
        : 'school';
      const website = sanitizeText(req.body?.website, 200);
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
      const planId = req.body?.planId ? Number(req.body.planId) : null;
      const brandColor = sanitizeHexColor(req.body?.brandColor, '#1d4ed8');
      let logoUrl = '';
      try {
        logoUrl = sanitizeLogoUrl(req.body?.logoUrl);
      } catch (logoErr) {
        res.status(400).json({ error: logoErr instanceof Error ? logoErr.message : 'Invalid logo format.' });
        return;
      }

      const ownerName = sanitizeText(req.body?.ownerName, 120);
      const ownerEmail = sanitizeText(req.body?.ownerEmail, 160).toLowerCase();
      const ownerPassword = typeof req.body?.ownerPassword === 'string' ? req.body.ownerPassword : '';

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Institution name must be at least 2 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid institution email.' });
        return;
      }
      if (ownerEmail || ownerName || ownerPassword) {
        if (!ownerName || ownerName.length < 2 || !isValidEmail(ownerEmail) || ownerPassword.length < 8) {
          res.status(400).json({
            error: 'When creating an initial Owner account, valid owner name, email, and 8+ character password are required.',
          });
          return;
        }
        const dupOwner = await queryOne('SELECT id FROM users WHERE email = ?', [ownerEmail]);
        if (dupOwner) {
          res.status(409).json({ error: 'An account with the specified owner email already exists.' });
          return;
        }
      }

      const code = rawCode || (await generateOrgCode(name));
      const dupCode = await queryOne('SELECT id FROM organizations WHERE code = ?', [code]);
      if (dupCode) {
        res.status(409).json({ error: 'An institution with this code already exists.' });
        return;
      }

      const plan = planId
        ? await queryOne<{ id: number; name: string; duration_days: number }>(
            'SELECT id, name, duration_days FROM subscription_plans WHERE id = ?',
            [planId]
          )
        : await queryOne<{ id: number; name: string; duration_days: number }>(
            "SELECT id, name, duration_days FROM subscription_plans WHERE LOWER(name) = 'trial' LIMIT 1"
          );

      const currentYear = new Date().getFullYear();

      const orgId = await withTransaction(async (tx) => {
        const result = await execSql(
          `INSERT INTO organizations (name, code, email, phone, address, institution_type, logo_url, brand_color, website, approval_status, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
          [name, code, email, phone, address, institutionType, logoUrl, brandColor, website, status],
          tx
        );
        const createdOrgId = result.lastInsertRowid;

        if (plan) {
          const subStatus = plan.name.toLowerCase() === 'trial' ? 'trial' : 'active';
          await execSql(
            `INSERT INTO subscriptions (organization_id, plan_id, status, start_date, expiry_date, is_current)
             VALUES (?, ?, ?, ?, ?, 1)`,
            [createdOrgId, plan.id, subStatus, getTodayIsoDate(), addDaysToIsoDate(Number(plan.duration_days))],
            tx
          );
        }

        await execSql(
          `INSERT INTO academic_sessions (organization_id, name, start_date, end_date, status)
           VALUES (?, ?, ?, ?, 'active')`,
          [createdOrgId, `${currentYear}`, `${currentYear}-01-01`, `${currentYear}-12-31`],
          tx
        );

        if (ownerEmail && ownerName && ownerPassword) {
          const ownerRes = await execSql(
            `INSERT INTO users (organization_id, full_name, email, password_hash, status, email_verified)
             VALUES (?, ?, ?, ?, 'active', 1)`,
            [createdOrgId, ownerName, ownerEmail, hashPassword(ownerPassword)],
            tx
          );
          await setUserRole(ownerRes.lastInsertRowid, 'org_owner', tx);
        }

        return createdOrgId;
      });

      await ensureInstitutionDefaults(orgId);
      await logActivity({
        organizationId: null,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: 'super_admin',
        action: 'Created Institution',
        module: 'Platform',
        details: `${name} (${code})${ownerEmail ? ` with owner ${ownerEmail}` : ''}`,
      });

      const created = await queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]);
      res.status(201).json({
        organization: created,
        message: ownerEmail
          ? 'Institution and primary Owner account created successfully.'
          : 'Institution created successfully.',
      });
    } catch (err) {
      console.error('Create organization failed:', err);
      res.status(500).json({ error: 'Failed to create institution.' });
    }
  });

  app.patch('/api/super-admin/organizations/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>('SELECT * FROM organizations WHERE id = ?', [orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Institution not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 140) : String(existing.name);
      const code = req.body?.code !== undefined ? sanitizeText(req.body.code, 40).toUpperCase() : String(existing.code);
      const email = req.body?.email !== undefined ? sanitizeText(req.body.email, 160).toLowerCase() : String(existing.email);
      const phone = req.body?.phone !== undefined ? sanitizeText(req.body.phone, 40) : String(existing.phone || '');
      const address = req.body?.address !== undefined ? sanitizeText(req.body.address, 250) : String(existing.address || '');
      const institutionType = req.body?.institutionType !== undefined ? sanitizeText(req.body.institutionType, 30) : String(existing.institution_type || 'school');
      const website = req.body?.website !== undefined ? sanitizeText(req.body.website, 200) : String(existing.website || '');
      const brandColor =
        req.body?.brandColor !== undefined
          ? sanitizeHexColor(req.body.brandColor, String(existing.brand_color || '#1d4ed8'))
          : sanitizeHexColor(existing.brand_color, '#1d4ed8');
      let logoUrl = String(existing.logo_url || '');
      if (req.body?.logoUrl !== undefined) {
        try {
          logoUrl = sanitizeLogoUrl(req.body.logoUrl);
        } catch (logoErr) {
          res.status(400).json({ error: logoErr instanceof Error ? logoErr.message : 'Invalid logo format.' });
          return;
        }
      }
      const approvalStatus = ['pending', 'approved', 'rejected'].includes(req.body?.approvalStatus) ? req.body.approvalStatus : String(existing.approval_status || 'approved');
      const status = req.body?.status === 'inactive' || req.body?.status === 'active' ? req.body.status : String(existing.status);

      if (!name || !code || !isValidEmail(email)) {
        res.status(400).json({ error: 'Valid name, code, and email are required.' });
        return;
      }

      const dupCode = await queryOne('SELECT id FROM organizations WHERE code = ? AND id != ?', [code, orgId]);
      if (dupCode) {
        res.status(409).json({ error: 'Institution code is already in use.' });
        return;
      }

      await execSql(
        `UPDATE organizations
         SET name = ?, code = ?, email = ?, phone = ?, address = ?, institution_type = ?, logo_url = ?, brand_color = ?, website = ?, approval_status = ?, status = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [name, code, email, phone, address, institutionType, logoUrl, brandColor, website, approvalStatus, status, orgId]
      );

      await logActivity({
        organizationId: null,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: 'super_admin',
        action: 'Updated Institution',
        module: 'Platform',
        details: `${name} (${status}, ${approvalStatus})`,
      });

      res.json({ organization: await queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]), message: 'Institution updated.' });
    } catch (err) {
      console.error('Update organization failed:', err);
      res.status(500).json({ error: 'Failed to update institution.' });
    }
  });

  app.delete('/api/super-admin/organizations/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = Number(req.params.id);
      const existing = await queryOne<{ name: string }>('SELECT name FROM organizations WHERE id = ?', [orgId]);
      if (!existing) {
        res.status(404).json({ error: 'Institution not found.' });
        return;
      }
      await execSql('DELETE FROM organizations WHERE id = ?', [orgId]);
      await logActivity({
        organizationId: null,
        actorUserId: req.user!.id,
        actorName: req.user!.fullName,
        actorRole: 'super_admin',
        action: 'Deleted Institution',
        module: 'Platform',
        details: existing.name,
      });
      res.json({ message: 'Institution deleted.' });
    } catch (err) {
      console.error('Delete organization failed:', err);
      res.status(500).json({ error: 'Failed to delete institution.' });
    }
  });

  app.get('/api/super-admin/roles', requireAuth, requireRole(['super_admin']), async (_req: AuthRequest, res: Response) => {
    try {
      const roles = await queryAll('SELECT * FROM roles ORDER BY id ASC');
      res.json({ roles });
    } catch (err) {
      console.error('List roles failed:', err);
      res.status(500).json({ error: 'Failed to load roles.' });
    }
  });

  app.get('/api/super-admin/users', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const search = sanitizeText(req.query.search, 120).toLowerCase();
      const role = sanitizeText(req.query.role, 30);
      const orgId = req.query.organizationId ? Number(req.query.organizationId) : null;
      const status = sanitizeText(req.query.status, 20);

      let whereClause = 'WHERE 1=1';
      const params: Array<string | number> = [];

      if (search) {
        whereClause += ' AND (LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like);
      }
      if (role) {
        whereClause += ' AND r.name = ?';
        params.push(role);
      }
      if (orgId && Number.isInteger(orgId)) {
        whereClause += ' AND u.organization_id = ?';
        params.push(orgId);
      }
      if (status === 'active' || status === 'inactive') {
        whereClause += ' AND u.status = ?';
        params.push(status);
      }

      const users = await queryAll(
        `SELECT
           u.id, u.full_name, u.email, u.status, u.organization_id, u.email_verified, u.created_at,
           o.name as organization_name, o.code as organization_code,
           r.name as role, r.display_name as role_display
         FROM users u
         LEFT JOIN organizations o ON o.id = u.organization_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         ${whereClause}
         ORDER BY u.id DESC`,
        params
      );

      res.json({ users });
    } catch (err) {
      console.error('List users failed:', err);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  app.post('/api/super-admin/users', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const fullName = sanitizeText(req.body?.fullName, 120);
      const email = sanitizeText(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const role = sanitizeText(req.body?.role, 30) as RoleName;
      const organizationId = req.body?.organizationId ? Number(req.body.organizationId) : null;
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      if (!fullName || fullName.length < 2 || !isValidEmail(email) || password.length < 8) {
        res.status(400).json({ error: 'Valid name, email, and 8+ char password are required.' });
        return;
      }
      if (!ALL_ROLES.includes(role)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }
      if (role !== 'super_admin' && (!organizationId || !Number.isInteger(organizationId))) {
        res.status(400).json({ error: 'An institution must be selected for this role.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
      if (dup) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const finalOrgId = role === 'super_admin' ? null : organizationId;

      const userId = await withTransaction(async (tx) => {
        const result = await execSql(
          `INSERT INTO users (organization_id, full_name, email, password_hash, status, email_verified)
           VALUES (?, ?, ?, ?, ?, 1)`,
          [finalOrgId, fullName, email, passwordHash, status],
          tx
        );
        const createdUserId = result.lastInsertRowid;
        await setUserRole(createdUserId, role, tx);

        if (role === 'teacher' && finalOrgId) {
          await execSql(
            `INSERT INTO teacher_profiles (user_id, organization_id, employee_code) VALUES (?, ?, ?)`,
            [createdUserId, finalOrgId, `TCH-${createdUserId}`],
            tx
          );
        } else if (role === 'student' && finalOrgId) {
          await execSql(
            `INSERT INTO student_profiles (user_id, organization_id, student_code) VALUES (?, ?, ?)`,
            [createdUserId, finalOrgId, `ST-${String(createdUserId).padStart(4, '0')}`],
            tx
          );
        }

        return createdUserId;
      });

      res.status(201).json({ user: await loadUserById(userId), message: 'User created successfully.' });
    } catch (err) {
      console.error('Create user failed:', err);
      res.status(500).json({ error: 'Failed to create user.' });
    }
  });

  app.patch('/api/super-admin/users/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const userId = Number(req.params.id);
      const current = await loadUserById(userId);
      if (!current) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const fullName = req.body?.fullName !== undefined ? sanitizeText(req.body.fullName, 120) : current.fullName;
      const email = req.body?.email !== undefined ? sanitizeText(req.body.email, 160).toLowerCase() : current.email;
      const role = (req.body?.role ? sanitizeText(req.body.role, 30) : current.primaryRole) as RoleName;
      const status = req.body?.status === 'active' || req.body?.status === 'inactive' ? req.body.status : current.status;
      let organizationId: number | null =
        req.body?.organizationId !== undefined
          ? req.body.organizationId
            ? Number(req.body.organizationId)
            : null
          : current.organizationId;

      if (!fullName || !isValidEmail(email) || !ALL_ROLES.includes(role)) {
        res.status(400).json({ error: 'Invalid user details or role.' });
        return;
      }
      if (role === 'super_admin') organizationId = null;
      else if (!organizationId) {
        res.status(400).json({ error: 'Institution required for non-Super Admin roles.' });
        return;
      }

      if (userId === req.user!.id && (status !== 'active' || role !== 'super_admin')) {
        res.status(400).json({ error: 'Cannot deactivate or demote your own Super Admin account.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM users WHERE email = ? AND id != ?', [email, userId]);
      if (dup) {
        res.status(409).json({ error: 'Email already used by another user.' });
        return;
      }

      await withTransaction(async (tx) => {
        await execSql(
          `UPDATE users SET organization_id = ?, full_name = ?, email = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
          [organizationId, fullName, email, status, userId],
          tx
        );
        await setUserRole(userId, role, tx);
        if (status === 'inactive') {
          await execSql('DELETE FROM sessions WHERE user_id = ?', [userId], tx);
        }
      });

      res.json({ user: await loadUserById(userId), message: 'User updated successfully.' });
    } catch (err) {
      console.error('Update user failed:', err);
      res.status(500).json({ error: 'Failed to update user.' });
    }
  });

  app.post('/api/super-admin/users/:id/reset-password', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const userId = Number(req.params.id);
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!Number.isInteger(userId) || userId <= 0 || newPassword.length < 8) {
        res.status(400).json({ error: 'Valid user ID and 8+ character password are required.' });
        return;
      }
      await execSql("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", [
        hashPassword(newPassword),
        userId,
      ]);
      await execSql('DELETE FROM sessions WHERE user_id = ? AND user_id != ?', [userId, req.user!.id]);
      res.json({ message: 'User password reset.' });
    } catch (err) {
      console.error('Reset password failed:', err);
      res.status(500).json({ error: 'Failed to reset user password.' });
    }
  });

  app.delete('/api/super-admin/users/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const userId = Number(req.params.id);
      if (userId === req.user!.id) {
        res.status(400).json({ error: 'Cannot delete your own active account.' });
        return;
      }
      await execSql('DELETE FROM users WHERE id = ?', [userId]);
      res.json({ message: 'User deleted.' });
    } catch (err) {
      console.error('Delete user failed:', err);
      res.status(500).json({ error: 'Failed to delete user.' });
    }
  });

  app.get('/api/super-admin/plans', requireAuth, requireRole(['super_admin']), async (_req: AuthRequest, res: Response) => {
    try {
      const plans = await queryAll(
        `SELECT p.*,
           (SELECT COUNT(*) FROM subscriptions s WHERE s.plan_id = p.id AND s.is_current = 1) as active_org_count
         FROM subscription_plans p
         ORDER BY p.monthly_price ASC`
      );
      res.json({ plans });
    } catch (err) {
      console.error('List plans failed:', err);
      res.status(500).json({ error: 'Failed to load subscription plans.' });
    }
  });

  app.post('/api/super-admin/plans', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const name = sanitizeText(req.body?.name, 80);
      const description = sanitizeText(req.body?.description, 240);
      const monthlyPrice = Number(req.body?.monthlyPrice ?? 0);
      const yearlyPrice = Number(req.body?.yearlyPrice ?? monthlyPrice * 10);
      const maxUsers = Number(req.body?.maxUsers ?? 100);
      const maxStudents = Number(req.body?.maxStudents ?? Math.max(50, maxUsers - 20));
      const maxTeachers = Number(req.body?.maxTeachers ?? 25);
      const durationDays = Number(req.body?.durationDays ?? 30);
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

      if (!name || monthlyPrice < 0 || maxUsers < 1 || durationDays < 1) {
        res.status(400).json({ error: 'Valid plan name, price, limits, and duration are required.' });
        return;
      }

      const dup = await queryOne('SELECT id FROM subscription_plans WHERE LOWER(name) = LOWER(?)', [name]);
      if (dup) {
        res.status(409).json({ error: 'A plan with this name already exists.' });
        return;
      }

      const info = await execSql(
        `INSERT INTO subscription_plans (name, description, monthly_price, yearly_price, max_users, max_students, max_teachers, duration_days, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, description, monthlyPrice, yearlyPrice, maxUsers, maxStudents, maxTeachers, durationDays, status]
      );

      res.status(201).json({ plan: await queryOne('SELECT * FROM subscription_plans WHERE id = ?', [info.lastInsertRowid]), message: 'Subscription plan created.' });
    } catch (err) {
      console.error('Create plan failed:', err);
      res.status(500).json({ error: 'Failed to create subscription plan.' });
    }
  });

  app.patch('/api/super-admin/plans/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const planId = Number(req.params.id);
      const existing = await queryOne<Record<string, unknown>>('SELECT * FROM subscription_plans WHERE id = ?', [planId]);
      if (!existing) {
        res.status(404).json({ error: 'Plan not found.' });
        return;
      }

      const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 80) : String(existing.name);
      const description = req.body?.description !== undefined ? sanitizeText(req.body.description, 240) : String(existing.description);
      const monthlyPrice = req.body?.monthlyPrice !== undefined ? Number(req.body.monthlyPrice) : Number(existing.monthly_price);
      const yearlyPrice = req.body?.yearlyPrice !== undefined ? Number(req.body.yearlyPrice) : Number(existing.yearly_price ?? 0);
      const maxUsers = req.body?.maxUsers !== undefined ? Number(req.body.maxUsers) : Number(existing.max_users);
      const maxStudents = req.body?.maxStudents !== undefined ? Number(req.body.maxStudents) : Number(existing.max_students ?? 300);
      const maxTeachers = req.body?.maxTeachers !== undefined ? Number(req.body.maxTeachers) : Number(existing.max_teachers ?? 40);
      const durationDays = req.body?.durationDays !== undefined ? Number(req.body.durationDays) : Number(existing.duration_days);
      const status = req.body?.status === 'active' || req.body?.status === 'inactive' ? req.body.status : String(existing.status);

      await execSql(
        `UPDATE subscription_plans
         SET name = ?, description = ?, monthly_price = ?, yearly_price = ?, max_users = ?, max_students = ?, max_teachers = ?, duration_days = ?, status = ?
         WHERE id = ?`,
        [name, description, monthlyPrice, yearlyPrice, maxUsers, maxStudents, maxTeachers, durationDays, status, planId]
      );

      res.json({ plan: await queryOne('SELECT * FROM subscription_plans WHERE id = ?', [planId]), message: 'Subscription plan updated.' });
    } catch (err) {
      console.error('Update plan failed:', err);
      res.status(500).json({ error: 'Failed to update subscription plan.' });
    }
  });

  app.get('/api/super-admin/subscriptions', requireAuth, requireRole(['super_admin']), async (_req: AuthRequest, res: Response) => {
    try {
      const subscriptions = await queryAll(
        `SELECT
           o.id as organization_id,
           o.name as organization_name,
           o.code as organization_code,
           o.status as organization_status,
           (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as user_count,
           s.id as subscription_id,
           s.plan_id,
           s.status as subscription_status,
           s.start_date,
           s.expiry_date,
           s.updated_at,
           p.name as plan_name,
           p.monthly_price,
           p.max_users,
           p.duration_days
         FROM organizations o
         LEFT JOIN subscriptions s ON s.organization_id = o.id AND s.is_current = 1
         LEFT JOIN subscription_plans p ON p.id = s.plan_id
         ORDER BY o.id DESC`
      );
      res.json({ subscriptions });
    } catch (err) {
      console.error('List subscriptions failed:', err);
      res.status(500).json({ error: 'Failed to load subscriptions.' });
    }
  });

  app.put('/api/super-admin/organizations/:id/subscription', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res: Response) => {
    try {
      const orgId = Number(req.params.id);
      const planId = Number(req.body?.planId);
      const status = sanitizeText(req.body?.status, 20);
      const startDate = sanitizeText(req.body?.startDate, 20) || getTodayIsoDate();
      let expiryDate = sanitizeText(req.body?.expiryDate, 20);

      const org = await queryOne('SELECT id FROM organizations WHERE id = ?', [orgId]);
      const plan = await queryOne<{ id: number; duration_days: number }>('SELECT id, duration_days FROM subscription_plans WHERE id = ?', [planId]);
      if (!org || !plan || !['active', 'trial', 'expired', 'inactive', 'cancelled'].includes(status)) {
        res.status(400).json({ error: 'Valid institution, plan, and status are required.' });
        return;
      }

      if (!expiryDate) expiryDate = addDaysToIsoDate(Number(plan.duration_days));

      await withTransaction(async (tx) => {
        await execSql('UPDATE subscriptions SET is_current = 0 WHERE organization_id = ?', [orgId], tx);
        await execSql(
          `INSERT INTO subscriptions (organization_id, plan_id, status, start_date, expiry_date, is_current)
           VALUES (?, ?, ?, ?, ?, 1)`,
          [orgId, plan.id, status, startDate, expiryDate],
          tx
        );
      });

      res.json({ subscription: await getCurrentSubscriptionForOrg(orgId), message: 'Institution subscription updated.' });
    } catch (err) {
      console.error('Update subscription failed:', err);
      res.status(500).json({ error: 'Failed to update subscription.' });
    }
  });

  app.get('/api/super-admin/activity-logs', requireAuth, requireRole(['super_admin']), async (_req: AuthRequest, res: Response) => {
    try {
      const logs = await queryAll(
        `SELECT * FROM activity_logs
         WHERE module = 'Platform' OR organization_id IS NULL
         ORDER BY id DESC LIMIT 100`
      );
      res.json({ logs });
    } catch (err) {
      console.error('Platform logs failed:', err);
      res.status(500).json({ error: 'Failed to load platform activity logs.' });
    }
  });

  // =========================================================================
  // INSTITUTION OVERVIEW (OWNER, ADMIN, ACADEMIC ADMIN, ACCOUNTANT)
  // =========================================================================

  app.get(
    '/api/org/overview',
    requireAuth,
    requireRole([...ORG_ADMIN_ROLES, 'academic_admin', 'accountant']),
    async (req: AuthRequest, res: Response) => {
      try {
        const orgId = req.user!.organizationId!;
        const [
          organization,
          subscription,
          activeSession,
          totalUsersRow,
          totalTeachersRow,
          totalStudentsRow,
          totalGuardiansRow,
          totalClassesRow,
          pendingExamsRow,
          pendingDuesRow,
          recentUsers,
        ] = await Promise.all([
          queryOne('SELECT * FROM organizations WHERE id = ?', [orgId]),
          getCurrentSubscriptionForOrg(orgId),
          queryOne("SELECT * FROM academic_sessions WHERE organization_id = ? AND status = 'active' LIMIT 1", [orgId]),
          queryOne<{ count: number }>('SELECT COUNT(*) as count FROM users WHERE organization_id = ?', [orgId]),
          queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE u.organization_id = ? AND r.name = 'teacher'`,
            [orgId]
          ),
          queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE u.organization_id = ? AND r.name = 'student'`,
            [orgId]
          ),
          queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE u.organization_id = ? AND r.name = 'guardian'`,
            [orgId]
          ),
          queryOne<{ count: number }>('SELECT COUNT(*) as count FROM classes WHERE organization_id = ?', [orgId]),
          queryOne<{ count: number }>(
            "SELECT COUNT(*) as count FROM examinations WHERE organization_id = ? AND approval_status IN ('submitted', 'reviewed', 'approved')",
            [orgId]
          ),
          queryOne<{ total: number }>(
            "SELECT COALESCE(SUM(MAX(0, amount - discount_amount + late_fee - paid_amount)), 0) as total FROM student_fee_dues WHERE organization_id = ? AND status IN ('due', 'partial')",
            [orgId]
          ),
          queryAll(
            `SELECT u.id, u.full_name, u.email, u.status, u.created_at, r.name as role, r.display_name as role_display
             FROM users u
             JOIN user_roles ur ON ur.user_id = u.id
             JOIN roles r ON r.id = ur.role_id
             WHERE u.organization_id = ?
             ORDER BY u.id DESC
             LIMIT 6`,
            [orgId]
          ),
        ]);

        res.json({
          organization,
          subscription,
          activeSession: activeSession || null,
          stats: {
            totalUsers: Number(totalUsersRow?.count ?? 0),
            totalTeachers: Number(totalTeachersRow?.count ?? 0),
            totalStudents: Number(totalStudentsRow?.count ?? 0),
            totalGuardians: Number(totalGuardiansRow?.count ?? 0),
            totalClasses: Number(totalClassesRow?.count ?? 0),
            pendingResultApprovals: Number(pendingExamsRow?.count ?? 0),
            totalPendingDues: Number(pendingDuesRow?.total ?? 0),
          },
          recentUsers,
        });
      } catch (err) {
        console.error('Org overview failed:', err);
        res.status(500).json({ error: 'Failed to load institution overview.' });
      }
    }
  );

  // =========================================================================
  // TEACHER DASHBOARD ROUTES (TENANT-ISOLATED & ASSIGNED CLASSES/SUBJECTS ONLY)
  // =========================================================================

  app.get('/api/teacher/dashboard', requireAuth, requireRole(['teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user!;
      const orgId = user.organizationId!;

      const [organization, teacherProfile, classes, subjectAssignments, activeSession, pendingSubmissionsRow] = await Promise.all([
        queryOne('SELECT id, name, code, email, phone, address, institution_type, logo_url, brand_color, status FROM organizations WHERE id = ?', [orgId]),
        queryOne(
          `SELECT employee_code, designation, department, qualification, mobile, hire_date
           FROM teacher_profiles WHERE user_id = ? AND organization_id = ?`,
          [user.id, orgId]
        ),
        queryAll(
          `SELECT DISTINCT
             c.id, c.name, c.code, c.grade_level, c.schedule, c.room,
             (SELECT COUNT(*) FROM student_profiles sp WHERE sp.class_id = c.id AND sp.organization_id = c.organization_id) as student_count
           FROM classes c
           LEFT JOIN class_subjects cs ON cs.class_id = c.id AND cs.organization_id = c.organization_id
           WHERE c.organization_id = ? AND (c.teacher_id = ? OR cs.teacher_id = ?)
           ORDER BY c.class_order ASC, c.name ASC`,
          [orgId, user.id, user.id]
        ),
        queryAll(
          `SELECT cs.*, c.name as class_name, c.code as class_code, s.name as subject_name, s.code as subject_code
           FROM class_subjects cs
           JOIN classes c ON c.id = cs.class_id
           JOIN subjects s ON s.id = cs.subject_id
           WHERE cs.organization_id = ? AND cs.teacher_id = ?
           ORDER BY c.class_order ASC, s.name ASC`,
          [orgId, user.id]
        ),
        queryOne("SELECT * FROM academic_sessions WHERE organization_id = ? AND status = 'active' LIMIT 1", [orgId]),
        queryOne<{ count: number }>(
          `SELECT COUNT(*) as count
           FROM assignment_submissions sub
           JOIN assignments a ON a.id = sub.assignment_id
           WHERE a.organization_id = ? AND a.teacher_user_id = ? AND sub.status IN ('submitted', 'late')`,
          [orgId, user.id]
        ),
      ]);

      res.json({
        organization,
        teacherProfile,
        classes,
        subjectAssignments,
        activeSession: activeSession || null,
        pendingGradingCount: Number(pendingSubmissionsRow?.count ?? 0),
      });
    } catch (err) {
      console.error('Teacher dashboard failed:', err);
      res.status(500).json({ error: 'Failed to load teacher dashboard.' });
    }
  });

  app.get('/api/teacher/classes/:id/students', requireAuth, requireRole(['teacher']), async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user!;
      const orgId = user.organizationId!;
      const classId = Number(req.params.id);

      const cls = await queryOne(
        `SELECT DISTINCT c.id, c.name, c.code
         FROM classes c
         LEFT JOIN class_subjects cs ON cs.class_id = c.id AND cs.organization_id = c.organization_id
         WHERE c.id = ? AND c.organization_id = ? AND (c.teacher_id = ? OR cs.teacher_id = ?)`,
        [classId, orgId, user.id, user.id]
      );
      if (!cls) {
        res.status(403).json({ error: 'Forbidden: Class not assigned to you in this institution.' });
        return;
      }

      const [rawStudents, settings] = await Promise.all([
        queryAll<Record<string, unknown>>(
          `SELECT u.id, u.full_name, u.email, u.status, sp.student_code, sp.roll_number, sp.enrollment_date,
                  sp.guardian_name, sp.guardian_phone, sp.present_address
           FROM student_profiles sp
           JOIN users u ON u.id = sp.user_id
           WHERE sp.class_id = ? AND sp.organization_id = ?
           ORDER BY CAST(NULLIF(sp.roll_number, '') AS INTEGER) ASC, u.full_name ASC`,
          [classId, orgId]
        ),
        getInstitutionSettings(orgId),
      ]);

      const students = rawStudents.map((s) => sanitizeStudentRecordForRole(s, 'teacher', settings.fieldPermissions));
      res.json({ classInfo: cls, students });
    } catch (err) {
      console.error('Teacher roster failed:', err);
      res.status(500).json({ error: 'Failed to load class roster.' });
    }
  });

  // =========================================================================
  // STUDENT DASHBOARD ROUTE (TENANT-ISOLATED & OWN DATA ONLY)
  // =========================================================================

  app.get('/api/student/dashboard', requireAuth, requireRole(['student']), async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user!;
      const orgId = user.organizationId!;

      const [organization, studentProfile, enrollments, publishedResultsCount, pendingAssignmentsCount, duesSummary] =
        await Promise.all([
          queryOne('SELECT id, name, code, email, phone, address, institution_type, logo_url, brand_color, currency FROM organizations WHERE id = ?', [orgId]),
          queryOne(
            `SELECT
               sp.*,
               c.name as class_name, c.code as class_code, c.grade_level, c.schedule, c.room,
               sec.name as section_name,
               t.full_name as teacher_name, t.email as teacher_email
             FROM student_profiles sp
             LEFT JOIN classes c ON c.id = sp.class_id AND c.organization_id = sp.organization_id
             LEFT JOIN sections sec ON sec.id = sp.section_id AND sec.organization_id = sp.organization_id
             LEFT JOIN users t ON t.id = c.teacher_id AND t.organization_id = sp.organization_id
             WHERE sp.user_id = ? AND sp.organization_id = ?`,
            [user.id, orgId]
          ),
          queryAll(
            `SELECT se.*, ses.name as session_name, c.name as class_name, sec.name as section_name
             FROM student_enrollments se
             JOIN academic_sessions ses ON ses.id = se.session_id
             JOIN classes c ON c.id = se.class_id
             LEFT JOIN sections sec ON sec.id = se.section_id
             WHERE se.student_user_id = ? AND se.organization_id = ?
             ORDER BY ses.start_date DESC`,
            [user.id, orgId]
          ),
          queryOne<{ count: number }>(
            "SELECT COUNT(*) as count FROM results WHERE student_user_id = ? AND organization_id = ? AND status = 'published'",
            [user.id, orgId]
          ),
          queryOne<{ count: number }>(
            `SELECT COUNT(*) as count FROM assignments a
             JOIN student_profiles sp ON sp.class_id = a.class_id AND sp.organization_id = a.organization_id
             LEFT JOIN assignment_submissions s ON s.assignment_id = a.id AND s.student_user_id = sp.user_id
             WHERE sp.user_id = ? AND a.organization_id = ? AND a.status = 'published' AND s.id IS NULL`,
            [user.id, orgId]
          ),
          queryOne<{ total_due: number }>(
            `SELECT COALESCE(SUM(MAX(0, amount - discount_amount + late_fee - paid_amount)), 0) as total_due
             FROM student_fee_dues
             WHERE student_user_id = ? AND organization_id = ? AND status IN ('due', 'partial')`,
            [user.id, orgId]
          ),
        ]);

      res.json({
        organization,
        studentProfile,
        enrollments,
        stats: {
          publishedResults: Number(publishedResultsCount?.count ?? 0),
          pendingAssignments: Number(pendingAssignmentsCount?.count ?? 0),
          totalDueAmount: Number(duesSummary?.total_due ?? 0),
        },
      });
    } catch (err) {
      console.error('Student dashboard failed:', err);
      res.status(500).json({ error: 'Failed to load student dashboard.' });
    }
  });

  // Mount modular PRD v4.0 domain routes
  registerAcademicRoutes(app);
  registerBulkRoutes(app);
  registerExamRoutes(app);
  registerFinanceRoutes(app);
  registerUiCustomizationRoutes(app);
}
