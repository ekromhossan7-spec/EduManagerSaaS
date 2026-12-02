import crypto from 'node:crypto';
import {
  DEFAULT_FIELD_PERMISSIONS,
  DEFAULT_GRADING_SCALE,
  DEFAULT_PROMOTION_RULES,
  ensureInstitutionDefaults,
  execSql,
  queryOne,
  type SqlExecutor,
} from './db.ts';
import type { RoleName } from './auth.ts';

export interface FieldPermissions {
  teacherViewGuardianPhone: boolean;
  teacherViewStudentAddress: boolean;
  accountantViewGuardianPhone: boolean;
  accountantViewStudentAddress: boolean;
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email) && email.length <= 160;
}

export function sanitizeHexColor(value: unknown, fallback = '#1d4ed8'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function sanitizeLogoUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 900_000) {
    throw new Error('Logo image exceeds maximum allowed size (650 KB).');
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    // invalid URL
  }
  throw new Error('Logo must be a valid PNG, JPG, WebP, or GIF image or HTTP(S) image URL.');
}

export function sanitizeAttachmentUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 900_000) {
    throw new Error('Attachment exceeds maximum allowed size (650 KB).');
  }
  if (/^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    // invalid URL
  }
  throw new Error('Attachment must be a valid PNG, JPG, WebP, GIF, PDF file or HTTP(S) URL.');
}

export function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysToIsoDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function generateOrgCode(orgName: string): Promise<string> {
  const base =
    orgName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'INST';
  let candidate = `${base}-${crypto.randomInt(100, 999)}`;
  let attempts = 0;
  while (attempts < 10) {
    const existing = await queryOne('SELECT id FROM organizations WHERE code = ?', [candidate]);
    if (!existing) return candidate;
    candidate = `${base}-${crypto.randomInt(1000, 9999)}`;
    attempts++;
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

export async function getCurrentSubscriptionForOrg(orgId: number) {
  return queryOne<{
    id: number;
    organization_id: number;
    plan_id: number;
    status: string;
    start_date: string;
    expiry_date: string;
    updated_at: string;
    plan_name: string;
    plan_description: string;
    monthly_price: number;
    yearly_price: number;
    max_users: number;
    max_students: number;
    max_teachers: number;
    duration_days: number;
  }>(
    `SELECT
       s.id,
       s.organization_id,
       s.plan_id,
       s.status,
       s.start_date,
       s.expiry_date,
       s.updated_at,
       p.name as plan_name,
       p.description as plan_description,
       p.monthly_price,
       p.yearly_price,
       p.max_users,
       p.max_students,
       p.max_teachers,
       p.duration_days
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.organization_id = ? AND s.is_current = 1
     ORDER BY s.id DESC
     LIMIT 1`,
    [orgId]
  );
}

export async function checkOrgUserLimit(orgId: number): Promise<{ allowed: boolean; reason?: string }> {
  const sub = await getCurrentSubscriptionForOrg(orgId);
  if (!sub) {
    return { allowed: false, reason: 'No active subscription found for this institution.' };
  }
  if (sub.status !== 'active' && sub.status !== 'trial') {
    return {
      allowed: false,
      reason: `Subscription is currently ${sub.status}. Active or trial subscription required to add users.`,
    };
  }
  const countRow = await queryOne<{ count: number }>(
    'SELECT COUNT(*) as count FROM users WHERE organization_id = ?',
    [orgId]
  );
  if (Number(countRow?.count ?? 0) >= Number(sub.max_users)) {
    return { allowed: false, reason: `User limit (${sub.max_users}) reached for the ${sub.plan_name} plan.` };
  }
  return { allowed: true };
}

export async function setUserRole(userId: number, roleName: RoleName, executor?: SqlExecutor): Promise<void> {
  const roleRow = await queryOne<{ id: number }>('SELECT id FROM roles WHERE name = ?', [roleName], executor);
  if (!roleRow) {
    throw new Error(`Invalid role: ${roleName}`);
  }
  await execSql('DELETE FROM user_roles WHERE user_id = ?', [userId], executor);
  await execSql('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleRow.id], executor);
}

export interface GradingRule {
  grade: string;
  minPercent: number;
  maxPercent: number;
  gpa: number;
}

export interface StudentConfig {
  studentIdPrefix: string;
  admissionNumberPrefix: string;
  defaultAdmissionStatus: string;
  requiredFields: string[];
  requiredDocuments: string[];
  enableGroups?: boolean;
  availableGroups?: string[];
  enableShifts?: boolean;
  availableShifts?: string[];
}

export const DEFAULT_STUDENT_CONFIG: StudentConfig = {
  studentIdPrefix: 'ST-',
  admissionNumberPrefix: 'ADM-',
  defaultAdmissionStatus: 'approved',
  requiredFields: ['fullName', 'email', 'classId', 'gender'],
  requiredDocuments: ['Birth Certificate', 'Previous Transcripts'],
  enableGroups: false,
  availableGroups: [],
  enableShifts: false,
  availableShifts: [],
};

export interface PromotionRules {
  minGpa: number;
  minPercentage: number;
  allowWithFailedSubjects: boolean;
  maxFailedSubjects: number;
  requirePublishedExam: boolean;
}

export async function getInstitutionSettings(orgId: number, executor?: SqlExecutor): Promise<{
  gradingScale: GradingRule[];
  passingPercentage: number;
  enableMeritRank: boolean;
  fieldPermissions: FieldPermissions;
  studentConfig: StudentConfig;
  promotionRules: PromotionRules;
}> {
  await ensureInstitutionDefaults(orgId, executor);
  const row = await queryOne<{
    grading_scale_json: string;
    passing_percentage: number;
    enable_merit_rank: number;
    field_permissions_json: string;
    student_config_json: string;
    promotion_rules_json?: string;
  }>('SELECT * FROM institution_settings WHERE organization_id = ?', [orgId], executor);

  let gradingScale: GradingRule[] = DEFAULT_GRADING_SCALE;
  let fieldPermissions: FieldPermissions = DEFAULT_FIELD_PERMISSIONS;
  let studentConfig: StudentConfig = DEFAULT_STUDENT_CONFIG;
  let promotionRules: PromotionRules = { ...DEFAULT_PROMOTION_RULES };

  if (row?.grading_scale_json) {
    try {
      gradingScale = JSON.parse(row.grading_scale_json);
    } catch {
      gradingScale = DEFAULT_GRADING_SCALE;
    }
  }
  if (row?.field_permissions_json) {
    try {
      fieldPermissions = { ...DEFAULT_FIELD_PERMISSIONS, ...JSON.parse(row.field_permissions_json) };
    } catch {
      fieldPermissions = DEFAULT_FIELD_PERMISSIONS;
    }
  }
  if (row?.student_config_json) {
    try {
      studentConfig = { ...DEFAULT_STUDENT_CONFIG, ...JSON.parse(row.student_config_json) };
    } catch {
      studentConfig = DEFAULT_STUDENT_CONFIG;
    }
  }
  if (row?.promotion_rules_json) {
    try {
      promotionRules = { ...DEFAULT_PROMOTION_RULES, ...JSON.parse(row.promotion_rules_json) };
    } catch {
      promotionRules = { ...DEFAULT_PROMOTION_RULES };
    }
  }

  return {
    gradingScale,
    passingPercentage: Number(row?.passing_percentage ?? 33),
    enableMeritRank: Number(row?.enable_merit_rank ?? 1) === 1,
    fieldPermissions,
    studentConfig,
    promotionRules,
  };
}

export function sanitizeStudentRecordForRole<T extends Record<string, unknown>>(
  row: T,
  role: RoleName,
  fieldPermissions: FieldPermissions
): T {
  if (role === 'org_owner' || role === 'org_admin' || role === 'academic_admin' || role === 'student' || role === 'guardian') {
    return row;
  }

  const clone = { ...row } as Record<string, unknown>;
  const canViewPhone =
    role === 'teacher'
      ? fieldPermissions.teacherViewGuardianPhone
      : role === 'accountant'
        ? fieldPermissions.accountantViewGuardianPhone
        : false;
  const canViewAddress =
    role === 'teacher'
      ? fieldPermissions.teacherViewStudentAddress
      : role === 'accountant'
        ? fieldPermissions.accountantViewStudentAddress
        : false;

  if (!canViewPhone) {
    if ('guardian_phone' in clone) clone.guardian_phone = 'Restricted';
    if ('father_mobile' in clone) clone.father_mobile = 'Restricted';
    if ('mother_mobile' in clone) clone.mother_mobile = 'Restricted';
    if ('emergency_contact' in clone) clone.emergency_contact = 'Restricted';
  }
  if (!canViewAddress) {
    if ('present_address' in clone) clone.present_address = 'Restricted';
    if ('permanent_address' in clone) clone.permanent_address = 'Restricted';
  }

  return clone as T;
}
