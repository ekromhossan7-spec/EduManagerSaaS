export type RoleName =
  | 'super_admin'
  | 'org_owner'
  | 'org_admin'
  | 'academic_admin'
  | 'accountant'
  | 'teacher'
  | 'student'
  | 'guardian';

export interface AuthUser {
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
  status: 'active' | 'inactive';
  emailVerified: boolean;
  pendingEmail: string | null;
  roles: RoleName[];
  primaryRole: RoleName;
  canCustomizeUi: boolean;
}

export interface OrganizationRecord {
  id: number;
  name: string;
  code: string;
  email: string;
  phone: string;
  address: string;
  institution_type: 'school' | 'college' | 'madrasa' | 'other';
  logo_url?: string;
  brand_color?: string;
  website?: string;
  timezone?: string;
  currency?: string;
  date_format?: string;
  approval_status?: 'pending' | 'approved' | 'rejected';
  status: 'active' | 'inactive';
  created_at: string;
  updated_at?: string;
  user_count?: number;
  subscription_id?: number | null;
  plan_id?: number | null;
  subscription_status?: string | null;
  subscription_start?: string | null;
  subscription_expiry?: string | null;
  plan_name?: string | null;
  max_users?: number | null;
}

export interface SubscriptionPlanRecord {
  id: number;
  name: string;
  description: string;
  monthly_price: number;
  yearly_price: number;
  max_users: number;
  max_students: number;
  max_teachers: number;
  duration_days: number;
  status: 'active' | 'inactive';
  created_at: string;
  active_org_count?: number;
}

export interface SubscriptionRecord {
  id?: number;
  organization_id: number;
  organization_name?: string;
  organization_code?: string;
  organization_status?: string;
  user_count?: number;
  subscription_id?: number | null;
  plan_id: number | null;
  status?: string;
  subscription_status?: string | null;
  start_date: string | null;
  expiry_date: string | null;
  updated_at?: string | null;
  plan_name: string | null;
  plan_description?: string;
  monthly_price: number | null;
  yearly_price?: number | null;
  max_users: number | null;
  max_students?: number | null;
  max_teachers?: number | null;
  duration_days?: number | null;
}

export interface PlatformUserRecord {
  id: number;
  full_name: string;
  email: string;
  status: 'active' | 'inactive';
  organization_id: number | null;
  organization_name?: string | null;
  organization_code?: string | null;
  role: RoleName;
  role_display: string;
  email_verified?: number;
  created_at: string;
  employee_code?: string;
  designation?: string;
  department?: string;
  qualification?: string;
  teacher_mobile?: string;
  teacher_address?: string;
  hire_date?: string;
  student_code?: string;
  admission_number?: string;
  roll_number?: string;
  class_id?: number | null;
  section_id?: number | null;
  class_name?: string | null;
  class_code?: string | null;
  section_name?: string | null;
  date_of_birth?: string;
  gender?: string;
  blood_group?: string;
  birth_reg_no?: string;
  father_name?: string;
  father_mobile?: string;
  mother_name?: string;
  mother_mobile?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_email?: string;
  guardian_relation?: string;
  present_address?: string;
  permanent_address?: string;
  emergency_contact?: string;
  previous_institution?: string;
  enrollment_date?: string;
}

export interface AcademicSessionRecord {
  id: number;
  organization_id: number;
  name: string;
  start_date: string;
  end_date: string;
  status: 'planned' | 'active' | 'closed';
  enrollment_count?: number;
}

export interface ClassRecord {
  id: number;
  organization_id: number;
  name: string;
  code: string;
  grade_level: string;
  class_order: number;
  capacity: number;
  teacher_id: number | null;
  teacher_name?: string | null;
  teacher_email?: string | null;
  schedule: string;
  room: string;
  student_count?: number;
  created_at: string;
}

export interface SectionRecord {
  id: number;
  organization_id: number;
  class_id: number;
  name: string;
  capacity: number;
}

export interface SubjectRecord {
  id: number;
  organization_id: number;
  name: string;
  code: string;
  default_full_marks: number;
  default_pass_marks: number;
}

export interface ClassSubjectRecord {
  id: number;
  organization_id: number;
  session_id: number | null;
  class_id: number;
  subject_id: number;
  teacher_id: number | null;
  full_marks: number;
  pass_marks: number;
  weightage: number;
  class_name?: string;
  class_code?: string;
  subject_name?: string;
  subject_code?: string;
  teacher_name?: string | null;
  session_name?: string | null;
}

export interface ExaminationSubjectRecord {
  id: number;
  examination_id: number;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  full_marks: number;
  pass_marks: number;
  exam_date: string;
}

export interface ExaminationRecord {
  id: number;
  organization_id: number;
  session_id: number;
  class_id: number;
  name: string;
  category: string;
  start_date: string;
  end_date: string;
  result_publish_date: string;
  weightage: number;
  status: 'active' | 'disabled';
  approval_status: 'draft' | 'submitted' | 'reviewed' | 'approved' | 'published';
  class_name?: string;
  class_code?: string;
  session_name?: string;
  subjects?: ExaminationSubjectRecord[];
}

export interface ResultRecord {
  id: number;
  examination_id: number;
  student_user_id: number;
  student_name: string;
  student_code: string;
  roll_number: string;
  class_id: number;
  class_name: string;
  session_id: number;
  session_name: string;
  examination_name: string;
  examination_category: string;
  examination_weightage: number;
  total_obtained: number;
  total_full: number;
  percentage: number;
  gpa: number;
  grade: string;
  pass_fail: 'Pass' | 'Fail';
  merit_rank: number | null;
  status: 'draft' | 'approved' | 'published';
  published_at: string | null;
  subject_marks?: Array<{
    subject_id: number;
    subject_name: string;
    subject_code: string;
    obtained_marks: number;
    full_marks: number;
    pass_marks: number;
  }>;
}

export interface AssignmentRecord {
  id: number;
  organization_id: number;
  session_id: number;
  class_id: number;
  subject_id: number;
  teacher_user_id: number;
  title: string;
  description: string;
  assignment_date: string;
  deadline: string;
  total_marks: number;
  attachment_name: string;
  status: 'draft' | 'published';
  class_name?: string;
  subject_name?: string;
  subject_code?: string;
  teacher_name?: string;
  session_name?: string;
  submission_count?: number;
  my_submission?: AssignmentSubmissionRecord | null;
}

export interface AssignmentSubmissionRecord {
  id: number;
  assignment_id: number;
  student_user_id: number;
  student_name?: string;
  student_code?: string;
  roll_number?: string;
  submission_text: string;
  attachment_name: string;
  submitted_at: string;
  obtained_marks: number | null;
  feedback: string;
  status: 'submitted' | 'late' | 'reviewed' | 'returned';
}

export interface FeePurposeRecord {
  id: number;
  name: string;
  code: string;
  description: string;
  frequency: string;
  is_mandatory: number;
  status: 'active' | 'inactive';
}

export interface FeeStructureRecord {
  id: number;
  session_id: number;
  class_id: number;
  fee_purpose_id: number;
  amount: number;
  due_date: string;
  late_fee: number;
  class_name?: string;
  purpose_name?: string;
  purpose_code?: string;
  frequency?: string;
  session_name?: string;
}

export interface StudentFeeDueRecord {
  id: number;
  student_user_id: number;
  student_name?: string;
  student_code?: string;
  roll_number?: string;
  class_id: number;
  class_name?: string;
  session_id: number;
  session_name?: string;
  fee_purpose_id: number;
  fee_name?: string;
  fee_code?: string;
  billing_period: string;
  amount: number;
  discount_amount: number;
  late_fee: number;
  paid_amount: number;
  status: 'due' | 'partial' | 'paid' | 'waived';
  due_date: string;
}

export type PaymentMethodType =
  | 'cash'
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'upay'
  | 'sslcommerz'
  | 'bank_transfer'
  | 'other_mfs';

export type GatewayProviderType = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'sslcommerz' | 'other_mfs';

export interface PaymentGatewayConfigRecord {
  id?: number;
  provider: GatewayProviderType;
  custom_provider_name?: string;
  merchant_name: string;
  merchant_id?: string;
  account_number?: string;
  mode: 'sandbox' | 'live';
  status: 'active' | 'inactive';
  has_credentials?: number;
  notes?: string;
  updated_at?: string;
}

export interface BankAccountRecord {
  id: number;
  organization_id: number;
  bank_name: string;
  branch_name: string;
  account_title: string;
  account_number: string;
  routing_number: string;
  swift_code: string;
  iban: string;
  notes: string;
  status: 'active' | 'inactive';
  created_at?: string;
  updated_at?: string;
}

export interface FinanceConfig {
  paymentMode: 'flexible' | 'manual_cash_only';
  allowOnlinePayments: boolean;
  allowBankTransfers: boolean;
  financeNotes: string;
}

export interface PaymentTransactionRecord {
  id: number;
  student_user_id: number;
  student_name?: string;
  student_code?: string;
  class_name?: string;
  internal_txn_id: string;
  gateway_txn_id: string;
  invoice_number: string;
  payment_method: PaymentMethodType;
  bank_account_id?: number | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  total_amount: number;
  status: 'pending' | 'paid' | 'failed' | 'verified' | 'refunded';
  notes: string;
  created_at: string;
}

export interface NoticeRecord {
  id: number;
  title: string;
  content: string;
  notice_type: string;
  target_audience: string;
  target_class_id: number | null;
  class_name?: string | null;
  author_name?: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  actor_user_id: number | null;
  actor_name: string;
  actor_role: string;
  action_type: string;
  module: string;
  entity_type: string;
  entity_id: string;
  entity_label: string;
  field_name: string;
  previous_value: string;
  new_value: string;
  reason: string;
  correlation_id: string;
  created_at: string;
}

export interface ActivityLogRecord {
  id: number;
  organization_id: number | null;
  actor_user_id: number | null;
  actor_name: string;
  actor_role: string;
  action: string;
  module: string;
  details: string;
  created_at: string;
}

export interface GradingRule {
  grade: string;
  minPercent: number;
  maxPercent: number;
  gpa: number;
}

export interface FieldPermissions {
  teacherViewGuardianPhone: boolean;
  teacherViewStudentAddress: boolean;
  accountantViewGuardianPhone: boolean;
  accountantViewStudentAddress: boolean;
}

export interface RoleRecord {
  id: number;
  name: RoleName;
  display_name: string;
  description: string;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface UiThemeConfig {
  primaryColor?: string;
  primaryHoverColor?: string;
  primaryTextColor?: string;
  selectedBgColor?: string;
  selectedTextColor?: string;
  hoverBgColor?: string;
  backgroundColor?: string;
  surfaceColor?: string;
  textColor?: string;
  mutedTextColor?: string;
  borderColor?: string;
  buttonSecondaryBg?: string;
  buttonSecondaryText?: string;
  fontScale?: 'compact' | 'standard' | 'comfortable';
  borderRadius?: 'sharp' | 'standard' | 'rounded';
}

export interface AcademicAdminUiPermissionRecord {
  user_id: number;
  full_name: string;
  email: string;
  status: 'active' | 'inactive';
  organization_id: number | null;
  organization_name: string | null;
  organization_code: string | null;
  can_customize_ui: number;
  permission_updated_at: string | null;
}

