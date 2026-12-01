import type { UiThemeConfig } from '../types/index.ts';

export type UiTextCategory =
  | 'Global & Navigation'
  | 'Sign-In & Profile'
  | 'Dashboards & Overview'
  | 'Academic & Users'
  | 'Examinations & Results'
  | 'Finance & Counter Cash'
  | 'Governance & Common UI';

export interface UiTextRegistryItem {
  key: string;
  category: UiTextCategory;
  label: string;
  defaultValue: string;
  elementType: 'Menu' | 'Tab' | 'Heading' | 'Button' | 'Label' | 'Dialog' | 'Option';
}

export const DEFAULT_UI_THEME: Required<UiThemeConfig> = {
  primaryColor: '#1d4ed8',
  primaryHoverColor: '#1e40af',
  primaryTextColor: '#ffffff',
  selectedBgColor: '#eff6ff',
  selectedTextColor: '#1e40af',
  hoverBgColor: '#f1f5f9',
  backgroundColor: '#f8fafc',
  surfaceColor: '#ffffff',
  textColor: '#0f172a',
  mutedTextColor: '#64748b',
  borderColor: '#e2e8f0',
  buttonSecondaryBg: '#f1f5f9',
  buttonSecondaryText: '#334155',
  sidebarBgColor: '#ffffff',
  sidebarTextColor: '#334155',
  sidebarActiveBgColor: '#eff6ff',
  sidebarActiveTextColor: '#1e40af',
  sidebarIconColor: '#64748b',
  topbarBgColor: '#ffffff',
  topbarTextColor: '#0f172a',
  topbarIconColor: '#475569',
  topbarMenuBgColor: '#ffffff',
  topbarMenuTextColor: '#1e293b',
  fontScale: 'standard',
  borderRadius: 'standard',
};

export const BRAND_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Royal Blue', hex: '#1d4ed8' },
  { name: 'Deep Teal', hex: '#0f766e' },
  { name: 'Forest Emerald', hex: '#047857' },
  { name: 'Imperial Indigo', hex: '#4338ca' },
  { name: 'Crimson Maroon', hex: '#b91c1c' },
  { name: 'Amber Ochre', hex: '#b45309' },
  { name: 'Plum Violet', hex: '#7e22ce' },
  { name: 'Charcoal Slate', hex: '#334155' },
];

export const UI_TEXT_REGISTRY: UiTextRegistryItem[] = [
  // Global & Navigation
  { key: 'app.brandName', category: 'Global & Navigation', label: 'Platform / App Brand Title', defaultValue: 'EduManage', elementType: 'Heading' },
  { key: 'nav.overview', category: 'Global & Navigation', label: 'Menu: Overview', defaultValue: 'Overview', elementType: 'Menu' },
  { key: 'nav.ledger', category: 'Global & Navigation', label: 'Menu: Ledger', defaultValue: 'Ledger', elementType: 'Menu' },
  { key: 'nav.userRoles', category: 'Global & Navigation', label: 'Menu: User & Roles', defaultValue: 'User & Roles', elementType: 'Menu' },
  { key: 'nav.userManagement', category: 'Global & Navigation', label: 'Menu: User Management', defaultValue: 'User Management', elementType: 'Menu' },
  { key: 'nav.addTeacherStaff', category: 'Global & Navigation', label: 'Menu: Add Teacher & Staff', defaultValue: 'Add Teacher & Staff', elementType: 'Menu' },
  { key: 'nav.studentAdmissionGroup', category: 'Global & Navigation', label: 'Menu: Student Admission Group', defaultValue: 'Student Admission', elementType: 'Menu' },
  { key: 'nav.studentAdmission', category: 'Global & Navigation', label: 'Menu: Student Admission', defaultValue: 'Student Admission', elementType: 'Menu' },
  { key: 'nav.studentInfo', category: 'Global & Navigation', label: 'Menu: Student Information', defaultValue: 'Student Information', elementType: 'Menu' },
  { key: 'nav.admissionManagement', category: 'Global & Navigation', label: 'Menu: Admission Management', defaultValue: 'Admission Management', elementType: 'Menu' },
  { key: 'nav.sessions', category: 'Global & Navigation', label: 'Menu: Academic Sessions', defaultValue: 'Academic Sessions', elementType: 'Menu' },
  { key: 'nav.classManagement', category: 'Global & Navigation', label: 'Menu: Class Management', defaultValue: 'Class Management', elementType: 'Menu' },
  { key: 'nav.sectionManagement', category: 'Global & Navigation', label: 'Menu: Section Management', defaultValue: 'Section Management', elementType: 'Menu' },
  { key: 'nav.subjectManagement', category: 'Global & Navigation', label: 'Menu: Subject Management', defaultValue: 'Subject Management', elementType: 'Menu' },
  { key: 'nav.teacherAssignment', category: 'Global & Navigation', label: 'Menu: Teacher Assignment', defaultValue: 'Teacher Assignment', elementType: 'Menu' },
  { key: 'nav.classes', category: 'Global & Navigation', label: 'Menu: Classes & Sections', defaultValue: 'Classes & Sections', elementType: 'Menu' },
  { key: 'nav.subjects', category: 'Global & Navigation', label: 'Menu: Subjects & Teachers', defaultValue: 'Subjects & Teachers', elementType: 'Menu' },
  { key: 'nav.users', category: 'Global & Navigation', label: 'Menu: Admissions & Staff', defaultValue: 'Admissions & Staff', elementType: 'Menu' },
  { key: 'nav.guardians', category: 'Global & Navigation', label: 'Menu: Guardian Links', defaultValue: 'Guardian Links', elementType: 'Menu' },
  { key: 'nav.exams', category: 'Global & Navigation', label: 'Menu: Exams & Promotions', defaultValue: 'Exams & Promotions', elementType: 'Menu' },
  { key: 'nav.assignments', category: 'Global & Navigation', label: 'Menu: Assignments', defaultValue: 'Assignments', elementType: 'Menu' },
  { key: 'nav.finance', category: 'Global & Navigation', label: 'Menu: Accounts & Fees', defaultValue: 'Accounts & Fees', elementType: 'Menu' },
  { key: 'nav.feePurposes', category: 'Global & Navigation', label: 'Menu: Fee Purpose & Structures', defaultValue: 'Fee Purpose & Structures', elementType: 'Menu' },
  { key: 'nav.incomeExpense', category: 'Global & Navigation', label: 'Menu: Income & Expense', defaultValue: 'Income & Expense', elementType: 'Menu' },
  { key: 'nav.paymentSetup', category: 'Global & Navigation', label: 'Menu: Payment & Bank Setup', defaultValue: 'Payment & Bank Setup', elementType: 'Menu' },
  { key: 'nav.governance', category: 'Global & Navigation', label: 'Menu: Notices & Audit', defaultValue: 'Notices & Audit', elementType: 'Menu' },
  { key: 'nav.noticesOnly', category: 'Global & Navigation', label: 'Menu: Notices (Accountant)', defaultValue: 'Notices', elementType: 'Menu' },
  { key: 'nav.subscription', category: 'Global & Navigation', label: 'Menu: Subscription', defaultValue: 'Subscription', elementType: 'Menu' },
  { key: 'nav.uiCustomization', category: 'Global & Navigation', label: 'Menu: UI Customization', defaultValue: 'UI Customization', elementType: 'Menu' },
  { key: 'nav.profile', category: 'Global & Navigation', label: 'Menu: Personal Profile', defaultValue: 'Personal Profile', elementType: 'Menu' },
  { key: 'nav.signOut', category: 'Global & Navigation', label: 'Button: Sign Out', defaultValue: 'Sign Out', elementType: 'Button' },

  // Role Portal Menus
  { key: 'nav.teacherOverview', category: 'Global & Navigation', label: 'Teacher Menu: Overview', defaultValue: 'Teacher Overview', elementType: 'Menu' },
  { key: 'nav.teacherClasses', category: 'Global & Navigation', label: 'Teacher Menu: Assigned Classes', defaultValue: 'Assigned Classes', elementType: 'Menu' },
  { key: 'nav.teacherMarks', category: 'Global & Navigation', label: 'Teacher Menu: Marks Entry', defaultValue: 'Marks Entry', elementType: 'Menu' },
  { key: 'nav.teacherResults', category: 'Global & Navigation', label: 'Teacher Menu: Class Results', defaultValue: 'Class Results', elementType: 'Menu' },
  { key: 'nav.teacherNotices', category: 'Global & Navigation', label: 'Portal Menu: Notice Board', defaultValue: 'Notice Board', elementType: 'Menu' },
  { key: 'nav.studentOverview', category: 'Global & Navigation', label: 'Student Menu: Overview', defaultValue: 'Student Overview', elementType: 'Menu' },
  { key: 'nav.studentResults', category: 'Global & Navigation', label: 'Student Menu: Published Results', defaultValue: 'Published Results', elementType: 'Menu' },
  { key: 'nav.studentFees', category: 'Global & Navigation', label: 'Student Menu: Fees & Invoices', defaultValue: 'Fees & Invoices', elementType: 'Menu' },
  { key: 'nav.studentClass', category: 'Global & Navigation', label: 'Student Menu: Class & History', defaultValue: 'Class & History', elementType: 'Menu' },
  { key: 'nav.guardianOverview', category: 'Global & Navigation', label: 'Guardian Menu: Overview', defaultValue: 'Guardian Overview', elementType: 'Menu' },
  { key: 'nav.guardianResults', category: 'Global & Navigation', label: 'Guardian Menu: Child Results', defaultValue: 'Child Results', elementType: 'Menu' },
  { key: 'nav.guardianFees', category: 'Global & Navigation', label: 'Guardian Menu: Fees & Online Pay', defaultValue: 'Fees & Online Pay', elementType: 'Menu' },

  // Sign-In & Profile
  { key: 'auth.heading', category: 'Sign-In & Profile', label: 'Sign-In Form Heading', defaultValue: 'Sign in to your account', elementType: 'Heading' },
  { key: 'auth.subheading', category: 'Sign-In & Profile', label: 'Sign-In Subtitle', defaultValue: 'Use the credentials assigned by your Super Admin or institution.', elementType: 'Label' },
  { key: 'auth.emailLabel', category: 'Sign-In & Profile', label: 'Sign-In Email Field Label', defaultValue: 'Email Address', elementType: 'Label' },
  { key: 'auth.passwordLabel', category: 'Sign-In & Profile', label: 'Sign-In Password Field Label', defaultValue: 'Password', elementType: 'Label' },
  { key: 'auth.rememberLabel', category: 'Sign-In & Profile', label: 'Sign-In Remember Checkbox', defaultValue: 'Remember this session for 30 days', elementType: 'Option' },
  { key: 'auth.submitButton', category: 'Sign-In & Profile', label: 'Sign-In Submit Button', defaultValue: 'Sign In', elementType: 'Button' },
  { key: 'profile.heading', category: 'Sign-In & Profile', label: 'Personal Profile Heading', defaultValue: 'Personal Profile & Security', elementType: 'Heading' },
  { key: 'profile.saveButton', category: 'Sign-In & Profile', label: 'Profile Save Button', defaultValue: 'Save Changes', elementType: 'Button' },

  // Dashboards & Overview
  { key: 'dashboard.statStudents', category: 'Dashboards & Overview', label: 'Overview Metric: Students & Guardians', defaultValue: 'Students & Guardians', elementType: 'Label' },
  { key: 'dashboard.statFaculty', category: 'Dashboards & Overview', label: 'Overview Metric: Faculty & Classes', defaultValue: 'Faculty & Classes', elementType: 'Label' },
  { key: 'dashboard.statPendingResults', category: 'Dashboards & Overview', label: 'Overview Metric: Pending Result Approvals', defaultValue: 'Pending Result Approvals', elementType: 'Label' },
  { key: 'dashboard.statPendingDues', category: 'Dashboards & Overview', label: 'Overview Metric: Pending Fee Dues', defaultValue: 'Pending Fee Dues', elementType: 'Label' },
  { key: 'dashboard.quickWorkflowsTitle', category: 'Dashboards & Overview', label: 'Quick Workflows Card Title', defaultValue: 'Quick Workflows', elementType: 'Heading' },
  { key: 'dashboard.recentAccountsTitle', category: 'Dashboards & Overview', label: 'Recent Accounts Table Title', defaultValue: 'Recent Institution Accounts', elementType: 'Heading' },
  { key: 'dashboard.settingsShortcut', category: 'Dashboards & Overview', label: 'Button: Institution Settings & Privacy', defaultValue: 'Institution Settings & Privacy', elementType: 'Button' },

  // Academic & Users
  { key: 'academic.sessionsTitle', category: 'Academic & Users', label: 'Sessions Heading', defaultValue: 'Academic Sessions', elementType: 'Heading' },
  { key: 'academic.classesTitle', category: 'Academic & Users', label: 'Classes & Sections Heading', defaultValue: 'Classes & Sections', elementType: 'Heading' },
  { key: 'academic.subjectsTitle', category: 'Academic & Users', label: 'Subjects & Teachers Heading', defaultValue: 'Subjects & Teacher Assignment', elementType: 'Heading' },
  { key: 'academic.usersTitle', category: 'Academic & Users', label: 'Admissions & Staff Heading', defaultValue: 'Admissions, Students & Staff Directory', elementType: 'Heading' },
  { key: 'academic.guardiansTitle', category: 'Academic & Users', label: 'Guardian Links Heading', defaultValue: 'Parent & Guardian Portal Linking', elementType: 'Heading' },
  { key: 'academic.importCsvButton', category: 'Academic & Users', label: 'Button: Import CSV', defaultValue: 'Import CSV', elementType: 'Button' },
  { key: 'academic.exportCsvButton', category: 'Academic & Users', label: 'Button: Export CSV', defaultValue: 'Export CSV', elementType: 'Button' },

  // Examinations & Results
  { key: 'exams.title', category: 'Examinations & Results', label: 'Examinations Heading', defaultValue: 'Examinations, Grading & Promotions', elementType: 'Heading' },
  { key: 'exams.tabExams', category: 'Examinations & Results', label: 'Tab: Examinations', defaultValue: 'Examinations', elementType: 'Tab' },
  { key: 'exams.tabMarks', category: 'Examinations & Results', label: 'Tab: Marks Entry', defaultValue: 'Marks Entry', elementType: 'Tab' },
  { key: 'exams.tabResults', category: 'Examinations & Results', label: 'Tab: Results & Tabulation', defaultValue: 'Results & Tabulation', elementType: 'Tab' },
  { key: 'exams.tabPromotions', category: 'Examinations & Results', label: 'Tab: Student Promotions', defaultValue: 'Student Promotions', elementType: 'Tab' },
  { key: 'exams.saveMarksButton', category: 'Examinations & Results', label: 'Button: Save Marks', defaultValue: 'Save Marks', elementType: 'Button' },

  // Finance & Counter Cash
  { key: 'finance.title', category: 'Finance & Counter Cash', label: 'Finance Module Heading', defaultValue: 'Fee Management & Payment Collection', elementType: 'Heading' },
  { key: 'finance.tabOverview', category: 'Finance & Counter Cash', label: 'Tab: Collection Overview', defaultValue: 'Collection Overview', elementType: 'Tab' },
  { key: 'finance.tabDues', category: 'Finance & Counter Cash', label: 'Tab: Student Fee Dues', defaultValue: 'Student Fee Dues', elementType: 'Tab' },
  { key: 'finance.tabCash', category: 'Finance & Counter Cash', label: 'Tab: Counter Cash Collection', defaultValue: 'Counter Cash Collection', elementType: 'Tab' },
  { key: 'finance.tabPurposes', category: 'Finance & Counter Cash', label: 'Tab: Fee Purposes & Structures', defaultValue: 'Fee Purposes & Structures', elementType: 'Tab' },
  { key: 'finance.tabTransactions', category: 'Finance & Counter Cash', label: 'Tab: Transactions & Invoices', defaultValue: 'Transactions & Invoices', elementType: 'Tab' },
  { key: 'finance.tabGateways', category: 'Finance & Counter Cash', label: 'Tab: Payment & Bank Setup', defaultValue: 'Payment & Bank Setup', elementType: 'Tab' },
  { key: 'finance.cashTitle', category: 'Finance & Counter Cash', label: 'Counter Cash Heading', defaultValue: 'Counter Cash Payment Collection', elementType: 'Heading' },
  { key: 'finance.cashStudentLabel', category: 'Finance & Counter Cash', label: 'Counter Cash: Select Student ID Label', defaultValue: 'Select Student ID', elementType: 'Label' },
  { key: 'finance.cashAddPurposeButton', category: 'Finance & Counter Cash', label: 'Counter Cash: Add Purpose Button', defaultValue: 'Add Payment Purpose', elementType: 'Button' },
  { key: 'finance.cashSummaryTitle', category: 'Finance & Counter Cash', label: 'Counter Cash: Summary Panel Heading', defaultValue: 'Payment Collection Summary', elementType: 'Heading' },
  { key: 'finance.cashGrandTotalLabel', category: 'Finance & Counter Cash', label: 'Counter Cash: Grand Total Label', defaultValue: 'Grand Total', elementType: 'Label' },
  { key: 'finance.cashReviewButton', category: 'Finance & Counter Cash', label: 'Counter Cash: Review Button', defaultValue: 'Review & Confirm', elementType: 'Button' },
  { key: 'finance.cashConfirmButton', category: 'Finance & Counter Cash', label: 'Counter Cash: Complete Collection Button', defaultValue: 'Confirm & Complete Cash Collection', elementType: 'Button' },

  // Governance & Common UI
  { key: 'governance.title', category: 'Governance & Common UI', label: 'Governance Heading', defaultValue: 'Governance, Notices & Audit Logs', elementType: 'Heading' },
  { key: 'governance.tabNotices', category: 'Governance & Common UI', label: 'Tab: Notice Board', defaultValue: 'Notice Board', elementType: 'Tab' },
  { key: 'governance.tabAudit', category: 'Governance & Common UI', label: 'Tab: Audit Logs', defaultValue: 'Audit Logs', elementType: 'Tab' },
  { key: 'governance.tabSettings', category: 'Governance & Common UI', label: 'Tab: Settings & Privacy', defaultValue: 'Settings & Privacy', elementType: 'Tab' },
  { key: 'common.saveButton', category: 'Governance & Common UI', label: 'Dialog/Form Button: Save', defaultValue: 'Save', elementType: 'Button' },
  { key: 'common.cancelButton', category: 'Governance & Common UI', label: 'Dialog Button: Cancel', defaultValue: 'Cancel', elementType: 'Dialog' },
  { key: 'common.confirmButton', category: 'Governance & Common UI', label: 'Dialog Button: Confirm', defaultValue: 'Confirm', elementType: 'Dialog' },
  { key: 'common.closeButton', category: 'Governance & Common UI', label: 'Dialog Button: Close', defaultValue: 'Close', elementType: 'Dialog' },
];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '1d4ed8';
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

export function mixHexColors(hexA: string, hexB: string, weightA: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightA));
  return rgbToHex(r1 * w + r2 * (1 - w), g1 * w + g2 * (1 - w), b1 * w + b2 * (1 - w));
}

export function getContrastingTextColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? '#0f172a' : '#ffffff';
}

export function buildThemeCssVariables(theme: UiThemeConfig, fallbackBrandColor = '#1d4ed8'): Record<string, string> {
  const primary = theme.primaryColor || fallbackBrandColor || DEFAULT_UI_THEME.primaryColor;
  const primaryHover = theme.primaryHoverColor || mixHexColors(primary, '#0f172a', 0.82);
  const primaryText = theme.primaryTextColor || getContrastingTextColor(primary);
  const selectedBg = theme.selectedBgColor || mixHexColors(primary, '#ffffff', 0.1);
  const selectedText = theme.selectedTextColor || mixHexColors(primary, '#0f172a', 0.85);
  const hoverBg = theme.hoverBgColor || DEFAULT_UI_THEME.hoverBgColor;
  const bg = theme.backgroundColor || DEFAULT_UI_THEME.backgroundColor;
  const surface = theme.surfaceColor || DEFAULT_UI_THEME.surfaceColor;
  const text = theme.textColor || DEFAULT_UI_THEME.textColor;
  const muted = theme.mutedTextColor || DEFAULT_UI_THEME.mutedTextColor;
  const border = theme.borderColor || DEFAULT_UI_THEME.borderColor;
  const secBg = theme.buttonSecondaryBg || DEFAULT_UI_THEME.buttonSecondaryBg;
  const secText = theme.buttonSecondaryText || DEFAULT_UI_THEME.buttonSecondaryText;

  const sidebarBg = theme.sidebarBgColor || surface;
  const sidebarText = theme.sidebarTextColor || DEFAULT_UI_THEME.sidebarTextColor;
  const sidebarActiveBg = theme.sidebarActiveBgColor || selectedBg;
  const sidebarActiveText = theme.sidebarActiveTextColor || selectedText;
  const sidebarIcon = theme.sidebarIconColor || muted;

  const topbarBg = theme.topbarBgColor || surface;
  const topbarText = theme.topbarTextColor || text;
  const topbarIcon = theme.topbarIconColor || DEFAULT_UI_THEME.topbarIconColor;
  const topbarMenuBg = theme.topbarMenuBgColor || surface;
  const topbarMenuText = theme.topbarMenuTextColor || text;

  const radiusMd =
    theme.borderRadius === 'sharp' ? '2px' : theme.borderRadius === 'rounded' ? '10px' : '6px';
  const radiusLg =
    theme.borderRadius === 'sharp' ? '4px' : theme.borderRadius === 'rounded' ? '14px' : '8px';

  const scaleFactor =
    theme.fontScale === 'compact' ? '13.5px' : theme.fontScale === 'comfortable' ? '15.5px' : '14.5px';

  return {
    '--color-blue-50': selectedBg,
    '--color-blue-100': mixHexColors(primary, '#ffffff', 0.18),
    '--color-blue-200': mixHexColors(primary, '#ffffff', 0.34),
    '--color-blue-300': mixHexColors(primary, '#ffffff', 0.52),
    '--color-blue-500': mixHexColors(primary, '#ffffff', 0.8),
    '--color-blue-600': mixHexColors(primary, '#ffffff', 0.92),
    '--color-blue-700': primary,
    '--color-blue-800': primaryHover,
    '--color-blue-900': mixHexColors(primary, '#0f172a', 0.65),
    '--ui-btn-bg': primary,
    '--ui-btn-hover': primaryHover,
    '--ui-btn-text': primaryText,
    '--ui-selected-bg': selectedBg,
    '--ui-selected-text': selectedText,
    '--ui-hover-bg': hoverBg,
    '--ui-bg': bg,
    '--ui-surface': surface,
    '--ui-text': text,
    '--ui-muted': muted,
    '--ui-border': border,
    '--ui-btn-sec-bg': secBg,
    '--ui-btn-sec-text': secText,
    '--ui-sidebar-bg': sidebarBg,
    '--ui-sidebar-text': sidebarText,
    '--ui-sidebar-active-bg': sidebarActiveBg,
    '--ui-sidebar-active-text': sidebarActiveText,
    '--ui-sidebar-icon': sidebarIcon,
    '--ui-topbar-bg': topbarBg,
    '--ui-topbar-text': topbarText,
    '--ui-topbar-icon': topbarIcon,
    '--ui-topbar-menu-bg': topbarMenuBg,
    '--ui-topbar-menu-text': topbarMenuText,
    '--ui-radius-md': radiusMd,
    '--ui-radius-lg': radiusLg,
    '--ui-font-base': scaleFactor,
  };
}
