import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { execSql, queryAll, queryOne, type SqlExecutor } from './db.ts';

export type RoleName =
  | 'super_admin'
  | 'org_owner'
  | 'org_admin'
  | 'academic_admin'
  | 'accountant'
  | 'teacher'
  | 'student'
  | 'guardian';

export const ALL_ROLES: RoleName[] = [
  'super_admin',
  'org_owner',
  'org_admin',
  'academic_admin',
  'accountant',
  'teacher',
  'student',
  'guardian',
];

export const ORG_ADMIN_ROLES: RoleName[] = ['org_owner', 'org_admin'];
export const ACADEMIC_ROLES: RoleName[] = ['org_owner', 'org_admin', 'academic_admin'];
export const FINANCE_ROLES: RoleName[] = ['org_owner', 'org_admin', 'accountant'];
export const STAFF_ROLES: RoleName[] = ['org_owner', 'org_admin', 'academic_admin', 'accountant', 'teacher'];

export interface AuthenticatedUser {
  id: number;
  organizationId: number | null;
  organizationName: string | null;
  organizationCode: string | null;
  organizationStatus: string | null;
  organizationType: string | null;
  organizationLogoUrl: string;
  organizationBrandColor: string;
  currency: string;
  fullName: string;
  email: string;
  status: string;
  emailVerified: boolean;
  pendingEmail: string | null;
  roles: RoleName[];
  primaryRole: RoleName;
  canCustomizeUi: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  sessionToken?: string;
}

export const SESSION_COOKIE_NAME = 'edumanage_session';

// Server-side AES-256-GCM key derivation for payment gateway secrets
const runtimeFallbackKey = crypto.randomBytes(32);
function getEncryptionKey(): Buffer {
  const seed = (process.env.SESSION_SECRET || process.env.TURSO_AUTH_TOKEN || '').trim();
  if (!seed) return runtimeFallbackKey;
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSession(
  userId: number,
  remember: boolean
): Promise<{ token: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const ttlMs = remember ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await execSql("DELETE FROM sessions WHERE expires_at < datetime('now')");
  await execSql(
    `INSERT INTO sessions (token_hash, user_id, remember, expires_at)
     VALUES (?, ?, ?, ?)`,
    [tokenHash, userId, remember ? 1 : 0, expiresAt.toISOString()]
  );

  return { token: rawToken, expiresAt };
}

export async function revokeSession(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await execSql('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
}

export function getEnvSuperAdminConfig(): { email: string; password: string } | null {
  const envPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
  if (!envPassword) return null;
  const envEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@edumanage.local').trim().toLowerCase();
  return { email: envEmail, password: envPassword };
}

export async function hasSuperAdminInDb(executor?: SqlExecutor): Promise<boolean> {
  const row = await queryOne<{ count: number }>(
    `SELECT COUNT(*) as count
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.name = 'super_admin'`,
    [],
    executor
  );
  return Number(row?.count ?? 0) > 0;
}

export async function loadUserById(userId: number): Promise<AuthenticatedUser | null> {
  const userRow = await queryOne<{
    id: number;
    organization_id: number | null;
    full_name: string;
    email: string;
    status: string;
    email_verified: number;
    pending_email: string | null;
    org_name: string | null;
    org_code: string | null;
    org_status: string | null;
    org_type: string | null;
    org_logo_url: string | null;
    org_brand_color: string | null;
    currency: string | null;
  }>(
    `SELECT
       u.id,
       u.organization_id,
       u.full_name,
       u.email,
       u.status,
       u.email_verified,
       u.pending_email,
       o.name as org_name,
       o.code as org_code,
       o.status as org_status,
       o.institution_type as org_type,
       o.logo_url as org_logo_url,
       o.brand_color as org_brand_color,
       o.currency
     FROM users u
     LEFT JOIN organizations o ON o.id = u.organization_id
     WHERE u.id = ?`,
    [userId]
  );

  if (!userRow) return null;

  const [roleRows, permRow] = await Promise.all([
    queryAll<{ name: RoleName }>(
      `SELECT r.name
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ?`,
      [userId]
    ),
    queryOne<{ can_customize_ui: number; organization_id: number }>(
      'SELECT can_customize_ui, organization_id FROM ui_customization_permissions WHERE user_id = ?',
      [userId]
    ),
  ]);

  const roles = roleRows.map((r) => r.name);
  const primaryRole = ALL_ROLES.find((r) => roles.includes(r)) || 'student';
  const canCustomizeUi =
    primaryRole === 'super_admin' ||
    (primaryRole === 'academic_admin' &&
      userRow.organization_id !== null &&
      permRow !== undefined &&
      Number(permRow.organization_id) === Number(userRow.organization_id) &&
      Number(permRow.can_customize_ui) === 1);

  return {
    id: Number(userRow.id),
    organizationId: userRow.organization_id !== null ? Number(userRow.organization_id) : null,
    organizationName: userRow.org_name,
    organizationCode: userRow.org_code,
    organizationStatus: userRow.org_status,
    organizationType: userRow.org_type,
    organizationLogoUrl: userRow.org_logo_url || '',
    organizationBrandColor: userRow.org_brand_color || '#1d4ed8',
    currency: userRow.currency || 'BDT',
    fullName: userRow.full_name,
    email: userRow.email,
    status: userRow.status,
    emailVerified: Number(userRow.email_verified) === 1,
    pendingEmail: userRow.pending_email,
    roles,
    primaryRole,
    canCustomizeUi,
  };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(value);
    }
  }
  return result;
}

export function extractTokenFromRequest(req: Request): { token: string | null; fromCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], fromCookie: true };
  }
  return { token: null, fromCookie: false };
}

function isMutatingMethod(method: string): boolean {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
}

function verifyCsrfForCookieAuth(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token, fromCookie } = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (fromCookie && isMutatingMethod(req.method) && !verifyCsrfForCookieAuth(req)) {
      res.status(403).json({ error: 'Cross-site request blocked' });
      return;
    }

    const tokenHash = hashSessionToken(token);
    const sessionRow = await queryOne<{ user_id: number; expires_at: string }>(
      `SELECT user_id, expires_at
       FROM sessions
       WHERE token_hash = ?`,
      [tokenHash]
    );

    if (!sessionRow) {
      res.status(401).json({ error: 'Session invalid or expired' });
      return;
    }

    if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
      await execSql('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const user = await loadUserById(Number(sessionRow.user_id));
    if (!user) {
      res.status(401).json({ error: 'User account not found' });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'Your account is currently inactive. Contact an administrator.' });
      return;
    }

    if (!user.roles.includes('super_admin') && user.organizationId !== null && user.organizationStatus !== 'active') {
      res.status(403).json({ error: 'Your institution account is currently inactive. Contact support.' });
      return;
    }

    req.user = user;
    req.sessionToken = token;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

export function requireRole(allowedRoles: RoleName[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const hasAccess = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!hasAccess) {
      res.status(403).json({ error: 'Forbidden: Insufficient role permissions' });
      return;
    }
    next();
  };
}

export function setSessionCookie(res: Response, req: Request, token: string, expiresAt: Date): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAgeSeconds = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function logActivity(params: {
  organizationId: number | null;
  actorUserId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  details?: string;
}, executor?: SqlExecutor): Promise<void> {
  await execSql(
    `INSERT INTO activity_logs (organization_id, actor_user_id, actor_name, actor_role, action, module, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      params.organizationId,
      params.actorUserId,
      params.actorName,
      params.actorRole,
      params.action,
      params.module,
      params.details || '',
    ],
    executor
  );
}

export async function logAuditEvent(params: {
  organizationId: number;
  actor: AuthenticatedUser;
  actionType: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVE' | 'PUBLISH' | 'REVERSE' | 'PAYMENT';
  module: string;
  entityType: string;
  entityId: string | number;
  entityLabel?: string;
  fieldName: string;
  previousValue?: string | number | null;
  newValue?: string | number | null;
  reason?: string;
  correlationId?: string;
}, executor?: SqlExecutor): Promise<void> {
  const prevStr = params.previousValue === undefined || params.previousValue === null ? '' : String(params.previousValue);
  const nextStr = params.newValue === undefined || params.newValue === null ? '' : String(params.newValue);
  if (params.actionType === 'UPDATE' && prevStr === nextStr) return;

  await execSql(
    `INSERT INTO audit_logs (
       organization_id, actor_user_id, actor_name, actor_role, action_type, module,
       entity_type, entity_id, entity_label, field_name, previous_value, new_value, reason, correlation_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      params.organizationId,
      params.actor.id,
      params.actor.fullName,
      params.actor.primaryRole,
      params.actionType,
      params.module,
      params.entityType,
      String(params.entityId),
      params.entityLabel || '',
      params.fieldName,
      prevStr,
      nextStr,
      params.reason || '',
      params.correlationId || crypto.randomUUID().slice(0, 12),
    ],
    executor
  );
}
