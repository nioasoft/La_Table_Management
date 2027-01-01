import {
  pgTable,
  text,
  timestamp,
  boolean,
  index,
  integer,
  decimal,
  pgEnum,
  date,
  jsonb,
  uniqueIndex,
  check,
  bigint,
  primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import type { RoyaltyTier, RoyaltyTierBasis } from "@/lib/royalty";
import { HASHAVSHEVET_SEND_STATUSES } from "@/lib/hashavshevet/types";
import type { AgingKind, AgingReportKind, SupplierRule } from "@/lib/agings/types";
import type { RefreshSummary } from "@/lib/pnl/refresh";
import type { PnlMovementRow } from "@/data-access/pnl";
import type { PnlReport } from "@/lib/pnl/build-report";

// ============================================================================
// ENUMS
// ============================================================================

export const franchiseeStatusEnum = pgEnum("franchisee_status", [
  "active",
  "inactive",
  "pending",
  "suspended",
  "terminated",
]);

// Franchisee category enum - distinguishes regular franchisees from other income sources
export const franchiseeCategoryEnum = pgEnum("franchisee_category", [
  "regular", // Regular franchisees
  "other", // Other income sources (e.g., Don Pedro)
]);

export const documentStatusEnum = pgEnum("document_status", [
  "draft",
  "active",
  "expired",
  "archived",
]);

export const reminderStatusEnum = pgEnum("reminder_status", [
  "pending",
  "sent",
  "acknowledged",
  "dismissed",
  "handled",
]);

export const reminderTypeEnum = pgEnum("reminder_type", [
  "document_expiry",
  "settlement",
  "commission",
  "custom",
]);

// Franchisee-specific reminder types
export const franchiseeReminderTypeEnum = pgEnum("franchisee_reminder_type", [
  "lease_option",
  "franchise_agreement",
  "custom",
]);

// Important date type enum for franchisee important dates
export const importantDateTypeEnum = pgEnum("important_date_type", [
  "franchise_agreement",
  "rental_contract",
  "lease_option",
  "custom",
]);

// Duration unit enum for important dates
export const durationUnitEnum = pgEnum("duration_unit", ["months", "years"]);

export const uploadLinkStatusEnum = pgEnum("upload_link_status", [
  "active",
  "expired",
  "used",
  "cancelled",
]);

export const settlementStatusEnum = pgEnum("settlement_status", [
  "draft",
  "pending",
  "approved",
  "completed",
  "cancelled",
  // New enhanced statuses for lifecycle management
  "open",
  "processing",
  "pending_approval",
  "invoiced",
]);

// Settlement period type enum for period duration types
export const settlementPeriodTypeEnum = pgEnum("settlement_period_type", [
  "monthly",
  "quarterly",
  "semi_annual",
  "annual",
]);

export const adjustmentTypeEnum = pgEnum("adjustment_type", [
  "credit",
  "debit",
  "refund",
  "penalty",
  "bonus",
  // Manual discrepancy adjustment types (Hebrew names in comments)
  "deposit", // פיקדון
  "supplier_error", // טעות ספק
  "timing", // הפרשי עיתוי
  "other", // אחר - requires description
]);

export const commissionStatusEnum = pgEnum("commission_status", [
  "pending",
  "calculated",
  "approved",
  "paid",
  "cancelled",
]);

export const emailStatusEnum = pgEnum("email_status", [
  "pending",
  "sent",
  "delivered",
  "failed",
  "bounced",
]);

export const fileRequestStatusEnum = pgEnum("file_request_status", [
  "pending", // Created but not sent
  "sent", // Email has been sent
  "in_progress", // Recipient has started uploading
  "submitted", // File(s) have been uploaded
  "expired", // Request has expired
  "cancelled", // Request was cancelled
]);

export const userStatusEnum = pgEnum("user_status", [
  "pending",
  "active",
  "suspended",
]);

export const userRoleEnum = pgEnum("user_role", [
  "super_user",
  "admin",
  "franchisee_owner",
]);

export const contactRoleEnum = pgEnum("contact_role", [
  "owner", // בעלים
  "manager", // מנהל
  "accountant", // מנהל/ת חשבונות
  "chef", // שף
  "staff", // עובד מטה
  "operations", // תפעול
  "marketing", // שיווק
  "other", // אחר
]);

// Reconciliation session status enum (shared by supplier and client reconciliation)
export const reconciliationSessionStatusEnum = pgEnum("reconciliation_session_status", [
  "in_progress",
  "completed",
  "file_approved",
  "file_rejected",
]);

// Reconciliation comparison status enum (shared by supplier and client reconciliation)
export const reconciliationComparisonStatusEnum = pgEnum("reconciliation_comparison_status", [
  "pending",
  "auto_approved",
  "needs_review",
  "manually_approved",
  "sent_to_review_queue",
]);

// Reconciliation review queue status enum
export const reconciliationReviewQueueStatusEnum = pgEnum("reconciliation_review_queue_status", [
  "pending",
  "resolved",
]);

// Client document type enum
export const clientDocumentTypeEnum = pgEnum("client_document_type", [
  "client_report",  // Document from client (Cibus, Tenbis, etc.)
  "tabit_report",   // Tabit POS report
  "commission_invoice", // Commission invoice FROM the client/platform charging the franchisee (e.g. HAAT "חשבונית מס מרכזת" SI… invoice)
  "income_invoice", // Tax invoice the FRANCHISEE issued TO the platform (e.g. HAAT ezcount 10NNN). Kept for the record; NOT used in reconciliation or commission verification.
]);

// Client document source enum
export const clientDocumentSourceEnum = pgEnum("client_document_source", [
  "manual_upload",
  "gmail_fetch",
]);

// Gmail sync status enum
export const gmailSyncStatusEnum = pgEnum("gmail_sync_status", [
  "running",
  "completed",
  "failed",
]);

// Uploaded file review status for BKMVDATA automatic processing workflow
export const uploadedFileReviewStatusEnum = pgEnum("uploaded_file_review_status", [
  "pending", // Initial state, not processed yet
  "processing", // Currently being processed
  "auto_approved", // Automatically approved (100% match)
  "needs_review", // Has unmatched or fuzzy matches, requires manual review
  "approved", // Manually approved after review
  "rejected", // Rejected during review
]);

// User role type (defined early for use in permissions)
export type UserRole = (typeof userRoleEnum.enumValues)[number];

// ============================================================================
// MODULE PERMISSIONS TYPES (defined early for use in user table JSONB)
// ============================================================================

// Available permission actions
export type PermissionAction = "view" | "edit" | "create" | "delete" | "approve";

// Available system modules
export type SystemModule =
  | "brands"
  | "suppliers"
  | "franchisees"
  | "documents"
  | "settlements"
  | "commissions"
  | "reminders"
  | "users"
  | "email_templates"
  | "management_companies"
  | "clients"
  | "pnl";

// Permission for a single module
export type ModulePermission = {
  view: boolean;
  edit: boolean;
  create: boolean;
  delete: boolean;
  approve: boolean;
};

// User permissions object (stored as JSONB)
export type UserPermissions = {
  [K in SystemModule]?: ModulePermission;
};

// Default permissions by role
export const DEFAULT_PERMISSIONS: Record<UserRole, UserPermissions> = {
  super_user: {
    brands: { view: true, edit: true, create: true, delete: true, approve: true },
    suppliers: { view: true, edit: true, create: true, delete: true, approve: true },
    franchisees: { view: true, edit: true, create: true, delete: true, approve: true },
    documents: { view: true, edit: true, create: true, delete: true, approve: true },
    settlements: { view: true, edit: true, create: true, delete: true, approve: true },
    commissions: { view: true, edit: true, create: true, delete: true, approve: true },
    reminders: { view: true, edit: true, create: true, delete: true, approve: true },
    users: { view: true, edit: true, create: true, delete: true, approve: true },
    email_templates: { view: true, edit: true, create: true, delete: true, approve: true },
    management_companies: { view: true, edit: true, create: true, delete: true, approve: true },
    clients: { view: true, edit: true, create: true, delete: true, approve: true },
    pnl: { view: true, edit: true, create: true, delete: true, approve: true },
  },
  admin: {
    brands: { view: true, edit: true, create: true, delete: false, approve: false },
    suppliers: { view: true, edit: true, create: true, delete: false, approve: false },
    franchisees: { view: true, edit: true, create: true, delete: false, approve: false },
    documents: { view: true, edit: true, create: true, delete: false, approve: true },
    settlements: { view: true, edit: true, create: false, delete: false, approve: false },
    commissions: { view: true, edit: true, create: false, delete: false, approve: false },
    reminders: { view: true, edit: true, create: true, delete: true, approve: false },
    users: { view: true, edit: false, create: false, delete: false, approve: false },
    email_templates: { view: true, edit: true, create: true, delete: false, approve: false },
    management_companies: { view: true, edit: true, create: false, delete: false, approve: false },
    clients: { view: true, edit: true, create: true, delete: false, approve: true },
    pnl: { view: false, edit: false, create: false, delete: false, approve: false },
  },
  franchisee_owner: {
    brands: { view: true, edit: false, create: false, delete: false, approve: false },
    suppliers: { view: true, edit: false, create: false, delete: false, approve: false },
    franchisees: { view: true, edit: false, create: false, delete: false, approve: false },
    documents: { view: true, edit: false, create: false, delete: false, approve: false },
    settlements: { view: true, edit: false, create: false, delete: false, approve: false },
    commissions: { view: true, edit: false, create: false, delete: false, approve: false },
    reminders: { view: true, edit: false, create: true, delete: false, approve: false },
    users: { view: false, edit: false, create: false, delete: false, approve: false },
    email_templates: { view: false, edit: false, create: false, delete: false, approve: false },
    management_companies: { view: true, edit: false, create: false, delete: false, approve: false },
    clients: { view: true, edit: false, create: false, delete: false, approve: false },
    pnl: { view: false, edit: false, create: false, delete: false, approve: false },
  },
};

// List of all system modules (for iteration)
export const SYSTEM_MODULES: SystemModule[] = [
  "brands",
  "suppliers",
  "franchisees",
  "documents",
  "settlements",
  "commissions",
  "reminders",
  "users",
  "email_templates",
  "management_companies",
  "clients",
  "pnl",
];

// List of all permission actions (for iteration)
export const PERMISSION_ACTIONS: PermissionAction[] = [
  "view",
  "edit",
  "create",
  "delete",
  "approve",
];

// User table - Core user information for authentication
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  // Optional email for notifications (uses email if null)
  notificationEmail: text("notification_email"),
  emailVerified: boolean("email_verified")
    .$defaultFn(() => false)
    .notNull(),
  image: text("image"),
  isAdmin: boolean("is_admin")
    .$default(() => false)
    .notNull(),
  // User role (super_user, admin, franchisee_owner)
  role: userRoleEnum("role"),
  // User account status (pending, active, suspended)
  status: userStatusEnum("status")
    .$default(() => "pending")
    .notNull(),
  // Who approved this user and when
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at"),
  // Module-level granular permissions stored as JSONB
  permissions: jsonb("permissions").$type<UserPermissions>(),
  // Subscription fields
  stripeCustomerId: text("stripe_customer_id"),
  subscriptionId: text("subscription_id"),
  plan: text("plan")
    .$default(() => "free")
    .notNull(),
  subscriptionStatus: text("subscription_status"),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  createdAt: timestamp("created_at")
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp("updated_at")
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// Session table - Better Auth session management
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

// Account table - Better Auth OAuth provider accounts
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

// Verification table - Better Auth email verification
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").$defaultFn(
    () => /* @__PURE__ */ new Date()
  ),
  updatedAt: timestamp("updated_at").$defaultFn(
    () => /* @__PURE__ */ new Date()
  ),
});

// User Profile - Extended profile information
export const userProfile = pgTable(
  "user_profile",
  {
    id: text("id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    bio: text("bio"),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("idx_user_profile_id").on(table.id)]
);

// Relations
export const userRelations = relations(user, ({ one }) => ({
  profile: one(userProfile, {
    fields: [user.id],
    references: [userProfile.id],
  }),
}));

export const userProfileRelations = relations(userProfile, ({ one }) => ({
  user: one(user, {
    fields: [userProfile.id],
    references: [user.id],
  }),
}));

// Type exports
export type User = typeof user.$inferSelect;
export type CreateUserData = typeof user.$inferInsert;
export type UpdateUserData = Partial<Omit<CreateUserData, "id" | "createdAt">>;

export type UserProfile = typeof userProfile.$inferSelect;
export type CreateUserProfileData = typeof userProfile.$inferInsert;
export type UpdateUserProfileData = Partial<Omit<CreateUserProfileData, "id">>;

// User status type
export type UserStatus = (typeof userStatusEnum.enumValues)[number];

// Subscription types
export type SubscriptionPlan = "free" | "basic" | "pro";
export type SubscriptionStatus =
  | "active"
  | "canceled"
  | "past_due"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "trialing"
  | null;

// ============================================================================
// CORE BUSINESS TABLES
// ============================================================================

// ============================================================================
// MANAGEMENT COMPANIES TABLE
// ============================================================================

// Management Companies table - Tracks invoice-issuing companies
// Companies: פנקון (Panikon), פדווילי (Pedvili), ונתמי (Ventami)
export const managementCompany = pgTable(
  "management_company",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(), // Short code (e.g., PANIKON, PEDVILI, VENTAMI)
    nameHe: text("name_he").notNull(), // Hebrew name (פנקון, פדווילי, ונתמי)
    nameEn: text("name_en"), // English name (optional)
    description: text("description"),
    // Contact information
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    // Company registration
    companyId: text("company_id"), // Registration/Tax ID (ח.פ.)
    address: text("address"),
    taxId: text("tax_id"), // מספר עוסק מורשה
    // Invoice settings
    invoicePrefix: text("invoice_prefix"), // Prefix for invoice numbers (e.g., "PNK-", "PDV-")
    nextInvoiceNumber: integer("next_invoice_number")
      .$default(() => 1)
      .notNull(),
    // Bank details for payments
    bankName: text("bank_name"),
    bankBranch: text("bank_branch"),
    bankAccountNumber: text("bank_account_number"),
    // Status
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    // Audit fields
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_management_company_code").on(table.code),
    index("idx_management_company_is_active").on(table.isActive),
  ]
);

// Hashavshevet (H-Connect) companies. `fileName` is the value sent as `company`
// in the API call; `liveFrom` NULL means the company is not enabled for sending.
export const hashavshevetCompany = pgTable(
  "hashavshevet_company",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    fileName: text("file_name").notNull().unique(),
    /** Company id inside Hashavshevet, for display and terminal-2 log matching. */
    compId: integer("comp_id"),
    nameHe: text("name_he").notNull(),
    /** YYYY-MM-DD. NULL = not live, sending is blocked. Periods ending before it are blocked. */
    liveFrom: date("live_from"),
    /** true: sends land in Hashavshevet's temp batch and wait for approval. */
    requiresApproval: boolean("requires_approval").default(true).notNull(),
    /** Debt-aging reminders to suppliers. false = the cron only plans (dry run), never emails. */
    debtRemindersEnabled: boolean("debt_reminders_enabled").default(false).notNull(),
    /** Last successful aging pull; reminders only trust a snapshot pulled today. */
    debtSyncedAt: timestamp("debt_synced_at"),
    /** Last aging pull failure (e.g. no `reports` permission); null after a success. */
    debtSyncError: text("debt_sync_error"),
    /**
     * Sort code (קוד מיון) of the commission-supplier accounts in this company.
     * null = the company collects no supplier commissions; its aging is never pulled.
     */
    debtSortCode: integer("debt_sort_code"),
    /** The company is a restaurant with a monthly P&L report (/admin/pnl). */
    pnlEnabled: boolean("pnl_enabled").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
);

export type HashavshevetCompany = typeof hashavshevetCompany.$inferSelect;

// Brands table - Franchise brands managed in the system
// Supports Pat Vini, Mina Tomai, and King Kong brands
export const brand = pgTable(
  "brand",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    nameHe: text("name_he").notNull(), // Hebrew name (primary for RTL)
    nameEn: text("name_en"), // English name (optional)
    description: text("description"),
    logoUrl: text("logo_url"),
    website: text("website"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    address: text("address"),
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    // System brands are hidden from regular UI (e.g., "שונות" for other income)
    isSystemBrand: boolean("is_system_brand")
      .$default(() => false)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    // Hashavshevet management company this brand's exports are sent to
    hashavshevetCompanyId: text("hashavshevet_company_id").references(
      () => hashavshevetCompany.id,
      { onDelete: "set null" }
    ),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_brand_code").on(table.code),
    index("idx_brand_is_active").on(table.isActive),
    index("idx_brand_is_system_brand").on(table.isSystemBrand),
  ]
);

// Commission type enum
export const commissionTypeEnum = pgEnum("commission_type", [
  "percentage",
  "per_item",
]);

// Settlement frequency enum
export const settlementFrequencyEnum = pgEnum("settlement_frequency", [
  "weekly",
  "bi_weekly",
  "monthly",
  "quarterly",
  "semi_annual",
  "annual",
]);

// Commission exception type for item-level commission overrides
export type CommissionException = {
  identifier: string; // Keyword or SKU to match in supplier reports
  rate: number; // Commission rate (0-100) for this item
  matchType: "keyword" | "sku"; // How to match (keyword matches anywhere, sku exact match)
  notes?: string; // Optional notes
};

// Suppliers table - Suppliers that provide goods/services
export const supplier = pgTable(
  "supplier",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull().unique(),
    companyId: text("company_id"), // Company registration ID
    description: text("description"),
    // Primary contact
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    // Secondary contact
    secondaryContactName: text("secondary_contact_name"),
    secondaryContactEmail: text("secondary_contact_email"),
    secondaryContactPhone: text("secondary_contact_phone"),
    address: text("address"),
    taxId: text("tax_id"),
    paymentTerms: text("payment_terms"),
    // Commission settings
    defaultCommissionRate: decimal("default_commission_rate", {
      precision: 5,
      scale: 2,
    }),
    commissionType: commissionTypeEnum("commission_type").$default(() => "percentage"),
    // Settlement settings
    settlementFrequency: settlementFrequencyEnum("settlement_frequency").$default(() => "monthly"),
    vatIncluded: boolean("vat_included").$default(() => false),
    vatExempt: boolean("vat_exempt").$default(() => false).notNull(),
    // File mapping configuration for parsing supplier reports
    fileMapping: jsonb("file_mapping").$type<SupplierFileMapping>(),
    // Commission exceptions for item-level rate overrides
    // e.g., "פיקדון" at 0%, "קפסולות" at 8%
    commissionExceptions: jsonb("commission_exceptions").$type<CommissionException[]>(),
    // BKMV aliases - alternative names as they appear in franchisee unified reports (מבנה אחיד)
    // Used for matching supplier names from BKMVDATA files to this supplier
    bkmvAliases: jsonb("bkmv_aliases").$type<string[]>(),
    // Hashavshevet code - supplier's code in the Hashavshevet accounting system
    // Used for exporting commission data for import into Hashavshevet
    hashavshevetCode: text("hashavshevet_code"),
    // Where payment (debt-aging) reminders go; null = contactEmail, then secondaryContactEmail.
    paymentEmail: text("payment_email"),
    // Stops debt-aging reminders for this supplier (e.g. a disputed invoice).
    debtRemindersPaused: boolean("debt_reminders_paused").default(false).notNull(),
    // Day of the month (1-31) this supplier always pays; null = plain שוטף+30.
    // Payment is then expected on that day on or after שוטף+30, and the first
    // reminder goes out the day after it. 31 in a short month = its last day.
    paymentDayOfMonth: integer("payment_day_of_month"),
    // Fiscal year start month (1-12) for suppliers with non-calendar fiscal years
    // null = January (default calendar year). Example: 4 = April (Leumi Card: Apr-Mar)
    fiscalYearStartMonth: integer("fiscal_year_start_month"),
    // Franchisee Fund - portion of commission allocated to franchisee fund
    // When enabled, the fund percentage is deducted from the gross amount (not commission)
    // Example: 12% commission with 2% fund = 10% regular commission + 2% fund
    franchiseeFundEnabled: boolean("franchisee_fund_enabled").$default(() => false).notNull(),
    franchiseeFundPercentage: decimal("franchisee_fund_percentage", { precision: 5, scale: 2 }),
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    // When an inactive supplier stopped working with us (YYYY-MM-DD). Periods
    // that began before it are still owed a report; later ones are never
    // requested. null + inactive = owes nothing. See supplierOwesPeriod().
    inactiveFrom: date("inactive_from"),
    // Hidden suppliers are excluded from commission reports but preserved in database
    // Used for irrelevant suppliers like pest control, insurance, payment processing
    isHidden: boolean("is_hidden")
      .$default(() => false)
      .notNull(),
    // Kosher flag: non-kosher suppliers only match non-kosher franchisees
    isKosher: boolean("is_kosher")
      .$default(() => true)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_supplier_code").on(table.code),
    index("idx_supplier_is_active").on(table.isActive),
    index("idx_supplier_is_hidden").on(table.isHidden),
    check(
      "supplier_payment_day_of_month_check",
      sql`${table.paymentDayOfMonth} IS NULL OR ${table.paymentDayOfMonth} BETWEEN 1 AND 31`,
    ),
  ]
);

// Supplier-Brand junction table for many-to-many relationship
export const supplierBrand = pgTable(
  "supplier_brand",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    brandId: text("brand_id")
      .notNull()
      .references(() => brand.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_supplier_brand_supplier").on(table.supplierId),
    index("idx_supplier_brand_brand").on(table.brandId),
    uniqueIndex("idx_supplier_brand_unique").on(table.supplierId, table.brandId),
  ]
);

// Owner type for franchisee owners array
export type FranchiseeOwner = {
  name: string;
  phone: string;
  email: string;
  ownershipPercentage: number;
};

// ============================================================================
// SUPPLIER FILE MAPPING TYPES
// ============================================================================

// Column mapping configuration for supplier files
export type ColumnMapping = {
  franchiseeColumn: string; // Column identifier (e.g., "A", "B", "column_name")
  amountColumn: string; // Column identifier for amount
  dateColumn: string; // Column identifier for date
};

// File type enum for supplier file mapping
export type SupplierFileType = "xlsx" | "csv" | "xls" | "zip";

// Complete file mapping configuration stored as JSONB
export type SupplierFileMapping = {
  fileType: SupplierFileType;
  columnMappings: ColumnMapping;
  headerRow: number; // Row number where headers are located (1-indexed)
  dataStartRow: number; // Row number where data starts (1-indexed)
  rowsToSkip?: number; // Optional: number of rows to skip at the end
  skipKeywords?: string[]; // Keywords to skip rows (e.g., 'פיקדון', 'deposit')
  sheetName?: string; // Optional: specific sheet name to read
  customParser?: boolean; // If true, use custom parser from custom-parsers module
  maxUploadFiles?: number; // Max files per upload link (default 1, >1 for suppliers who send one file per franchisee)
};

// Franchisees table - Franchise operators/owners
export const franchisee = pgTable(
  "franchisee",
  {
    id: text("id").primaryKey(),
    brandId: text("brand_id")
      .notNull()
      .references(() => brand.id, { onDelete: "restrict" }),
    // Management company that issues invoices for this franchisee
    managementCompanyId: text("management_company_id").references(
      () => managementCompany.id,
      { onDelete: "set null" }
    ),
    // Category: 'regular' for actual franchisees, 'other' for other income sources (e.g., Don Pedro)
    category: franchiseeCategoryEnum("category")
      .$default(() => "regular")
      .notNull(),
    name: text("name").notNull(),
    code: text("code").notNull().unique(),
    // New fields
    aliases: jsonb("aliases").$type<string[]>(), // Array of alternative names
    companyId: text("company_id"), // Company registration ID
    // Address fields
    address: text("address"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    country: text("country"),
    // Primary contact
    primaryContactName: text("primary_contact_name"),
    primaryContactEmail: text("primary_contact_email"),
    primaryContactPhone: text("primary_contact_phone"),
    // Owners array (name, phone, email, ownership %)
    owners: jsonb("owners").$type<FranchiseeOwner[]>(),
    // Legacy owner fields (kept for backward compatibility)
    ownerName: text("owner_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    // Important dates
    openingDate: date("opening_date"),
    leaseOption1End: date("lease_option_1_end"),
    leaseOption2End: date("lease_option_2_end"),
    leaseOption3End: date("lease_option_3_end"),
    franchiseAgreementEnd: date("franchise_agreement_end"),
    // Legacy agreement dates (kept for backward compatibility)
    agreementStartDate: date("agreement_start_date"),
    agreementEndDate: date("agreement_end_date"),
    // Financial
    royaltyRate: decimal("royalty_rate", { precision: 5, scale: 2 }),
    marketingFeeRate: decimal("marketing_fee_rate", { precision: 5, scale: 2 }),
    royaltyTiers: jsonb("royalty_tiers").$type<RoyaltyTier[]>(),
    royaltyTierBasis: text("royalty_tier_basis")
      .$type<RoyaltyTierBasis>()
      .default("gross")
      .notNull(),
    royaltyTiersConfirmed: boolean("royalty_tiers_confirmed")
      .default(false)
      .notNull(),
    royaltyTiersNote: text("royalty_tiers_note"),
    royaltyIncludeTips: boolean("royalty_include_tips")
      .default(false)
      .notNull(),
    tipsAbsenceAcknowledged: boolean("tips_absence_acknowledged")
      .default(false)
      .notNull(),
    hashavshevetAccountKey: text("hashavshevet_account_key"),
    // Hashavshevet company of the franchisee's own restaurant (NULL = none, send disabled)
    hashavshevetCompanyId: text("hashavshevet_company_id").references(
      () => hashavshevetCompany.id,
      { onDelete: "set null" }
    ),
    // Status and notes
    status: franchiseeStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    notes: text("notes"),
    // Hashavshevet item key - used in export for "מפתח פריט" column
    hashavshevetItemKey: text("hashavshevet_item_key"),
    // Revenue account code from BKMVDATA - for auto-matching revenue accounts in future uploads
    revenueAccountCode: text("revenue_account_code"),
    // Per-franchisee override for the journal-entries `חן זכות 1` column
    // (replaces the old hardcoded FRANCHISEE_REVENUE_OVERRIDES array in
    // /api/reports/hashavshevet/franchisee-journal-entries-export). When
    // null the export falls back to the global default `הכנסות`.
    // Set to e.g. `הכנסותנ` for נתנזון.
    hashavshevetRevenueAccount: text("hashavshevet_revenue_account"),
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    // Kosher flag: non-kosher suppliers only match non-kosher franchisees
    isKosher: boolean("is_kosher")
      .$default(() => true)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_franchisee_brand_id").on(table.brandId),
    index("idx_franchisee_management_company_id").on(table.managementCompanyId),
    index("idx_franchisee_code").on(table.code),
    index("idx_franchisee_status").on(table.status),
    index("idx_franchisee_is_active").on(table.isActive),
    index("idx_franchisee_category").on(table.category),
    // Composite index for brand-based report queries with active filter
    index("idx_franchisee_brand_active").on(table.brandId, table.isActive),
    // Composite index for filtering regular franchisees
    index("idx_franchisee_category_active").on(table.category, table.isActive),
    check(
      "franchisee_royalty_tier_basis_check",
      sql`${table.royaltyTierBasis} IN ('gross', 'net')`,
    ),
  ]
);

// Documents table - Legal and business documents
export const document = pgTable(
  "document",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    documentType: text("document_type").notNull(),
    status: documentStatusEnum("status")
      .$default(() => "draft")
      .notNull(),
    // Polymorphic association
    entityType: text("entity_type").notNull(), // 'brand', 'supplier', 'franchisee'
    entityId: text("entity_id").notNull(),
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    mimeType: text("mime_type"),
    version: integer("version")
      .$default(() => 1)
      .notNull(),
    effectiveDate: date("effective_date"),
    expirationDate: date("expiration_date"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_document_entity").on(table.entityType, table.entityId),
    index("idx_document_status").on(table.status),
    index("idx_document_type").on(table.documentType),
    index("idx_document_expiration").on(table.expirationDate),
  ]
);

// Reminders table - Scheduled reminders and notifications
export const reminder = pgTable(
  "reminder",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    reminderType: reminderTypeEnum("reminder_type").notNull(),
    status: reminderStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    dueDate: timestamp("due_date").notNull(),
    remindAt: timestamp("remind_at").notNull(),
    // Polymorphic association
    entityType: text("entity_type"), // 'document', 'settlement', 'commission', etc.
    entityId: text("entity_id"),
    assignedTo: text("assigned_to").references(() => user.id, {
      onDelete: "set null",
    }),
    acknowledgedAt: timestamp("acknowledged_at"),
    acknowledgedBy: text("acknowledged_by").references(() => user.id, {
      onDelete: "set null",
    }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_reminder_status").on(table.status),
    index("idx_reminder_due_date").on(table.dueDate),
    index("idx_reminder_remind_at").on(table.remindAt),
    index("idx_reminder_assigned_to").on(table.assignedTo),
    index("idx_reminder_entity").on(table.entityType, table.entityId),
  ]
);

// Franchisee Reminders table - Reminders specific to franchisees
// Types: lease_option, franchise_agreement, custom
// Tracks status: pending, sent, dismissed
export const franchiseeReminder = pgTable(
  "franchisee_reminder",
  {
    id: text("id").primaryKey(),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    reminderType: franchiseeReminderTypeEnum("reminder_type").notNull(),
    status: reminderStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // The date that this reminder is for (e.g., lease expiration date)
    reminderDate: date("reminder_date").notNull(),
    // Days before the reminder date to send notification
    daysBeforeNotification: integer("days_before_notification")
      .$default(() => 30)
      .notNull(),
    // Recipients - array of email addresses
    recipients: jsonb("recipients").$type<string[]>().notNull(),
    // When the notification should be sent (calculated from reminderDate - daysBeforeNotification)
    notificationDate: date("notification_date").notNull(),
    // When the reminder was actually sent
    sentAt: timestamp("sent_at"),
    // When the reminder was dismissed
    dismissedAt: timestamp("dismissed_at"),
    dismissedBy: text("dismissed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    // Additional metadata
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_franchisee_reminder_franchisee").on(table.franchiseeId),
    index("idx_franchisee_reminder_type").on(table.reminderType),
    index("idx_franchisee_reminder_status").on(table.status),
    index("idx_franchisee_reminder_date").on(table.reminderDate),
    index("idx_franchisee_reminder_notification_date").on(table.notificationDate),
  ]
);

// Franchisee Important Dates table - Track important dates like franchise agreements, rental contracts
// Each entry has a start date + duration → auto-calculated end date, with reminder configuration
export const franchiseeImportantDate = pgTable(
  "franchisee_important_date",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),

    // Date type
    dateType: importantDateTypeEnum("date_type").notNull(),
    customTypeName: text("custom_type_name"), // Only for 'custom' type

    // Date configuration
    startDate: date("start_date").notNull(),
    durationMonths: integer("duration_months").notNull(),
    displayUnit: durationUnitEnum("display_unit").default("months").notNull(),
    endDate: date("end_date").notNull(), // Calculated: startDate + durationMonths

    // Reminder configuration
    reminderMonthsBefore: integer("reminder_months_before").default(3).notNull(),
    reminderDate: date("reminder_date").notNull(), // Calculated: endDate - reminderMonthsBefore

    // Optional
    description: text("description"),
    notes: text("notes"),
    isActive: boolean("is_active").default(true).notNull(),

    // Audit
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_franchisee_important_date_franchisee").on(table.franchiseeId),
    index("idx_franchisee_important_date_type").on(table.dateType),
    index("idx_franchisee_important_date_end_date").on(table.endDate),
    index("idx_franchisee_important_date_reminder_date").on(table.reminderDate),
    index("idx_franchisee_important_date_is_active").on(table.isActive),
  ]
);

// Upload Links table - Secure links for external document uploads
export const uploadLink = pgTable(
  "upload_link",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    status: uploadLinkStatusEnum("status")
      .$default(() => "active")
      .notNull(),
    // Target entity for the upload
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    allowedFileTypes: text("allowed_file_types"), // Comma-separated MIME types
    maxFileSize: integer("max_file_size"), // In bytes
    maxFiles: integer("max_files")
      .$default(() => 1)
      .notNull(),
    expiresAt: timestamp("expires_at"),
    usedAt: timestamp("used_at"),
    usedByEmail: text("used_by_email"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("idx_upload_link_token").on(table.token),
    index("idx_upload_link_status").on(table.status),
    index("idx_upload_link_entity").on(table.entityType, table.entityId),
    index("idx_upload_link_expires_at").on(table.expiresAt),
  ]
);

// Uploaded Files table - Files uploaded through upload links or admin uploads
export const uploadedFile = pgTable(
  "uploaded_file",
  {
    id: text("id").primaryKey(),
    // uploadLinkId is nullable for admin uploads
    uploadLinkId: text("upload_link_id")
      .references(() => uploadLink.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    originalFileName: text("original_file_name").notNull(),
    fileUrl: text("file_url").notNull(),
    fileSize: integer("file_size").notNull(),
    mimeType: text("mime_type").notNull(),
    checksum: text("checksum"),
    uploadedByEmail: text("uploaded_by_email"),
    uploadedByIp: text("uploaded_by_ip"),
    metadata: jsonb("metadata"),
    // BKMVDATA processing fields
    processingStatus: uploadedFileReviewStatusEnum("processing_status").$default(() => "pending"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),
    bkmvProcessingResult: jsonb("bkmv_processing_result").$type<BkmvProcessingResult>(),
    // Direct franchisee reference for admin uploads (bypasses uploadLink)
    franchiseeId: text("franchisee_id").references(() => franchisee.id, { onDelete: "set null" }),
    // Period dates for organizing BKMVDATA history
    periodStartDate: date("period_start_date"),
    periodEndDate: date("period_end_date"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_uploaded_file_upload_link").on(table.uploadLinkId),
    index("idx_uploaded_file_created_at").on(table.createdAt),
    index("idx_uploaded_file_processing_status").on(table.processingStatus),
    index("idx_uploaded_file_franchisee").on(table.franchiseeId),
    index("idx_uploaded_file_period").on(table.periodStartDate, table.periodEndDate),
  ]
);

export type FranchiseeBillingItemType = "royalty" | "marketing";
export type FranchiseeBillingStatus = "draft" | "approved";

// One export batch per generated Hashavshevet file.
export const franchiseeBillingExport = pgTable(
  "franchisee_billing_export",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    brandId: text("brand_id")
      .notNull()
      .references(() => brand.id, { onDelete: "restrict" }),
    itemType: text("item_type").$type<FranchiseeBillingItemType>().notNull(),
    periodYear: integer("period_year").notNull(),
    periodMonth: integer("period_month").notNull(),
    exportedAt: timestamp("exported_at").defaultNow().notNull(),
    exportedBy: text("exported_by").references(() => user.id, {
      onDelete: "set null",
    }),
    rowCount: integer("row_count").notNull(),
    blobUrl: text("blob_url").notNull(),
  },
  (table) => [
    index("idx_franchisee_billing_export_brand_period").on(
      table.brandId,
      table.periodYear,
      table.periodMonth,
    ),
    check(
      "franchisee_billing_export_item_type_check",
      sql`${table.itemType} IN ('royalty', 'marketing')`,
    ),
    check(
      "franchisee_billing_export_period_month_check",
      sql`${table.periodMonth} BETWEEN 1 AND 12`,
    ),
    check(
      "franchisee_billing_export_row_count_check",
      sql`${table.rowCount} >= 0`,
    ),
  ],
);

// One monthly royalty and marketing charge per franchisee.
export const franchiseeBilling = pgTable(
  "franchisee_billing",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "restrict" }),
    periodYear: integer("period_year").notNull(),
    periodMonth: integer("period_month").notNull(),
    receipts: decimal("receipts", { precision: 16, scale: 6 }).notNull(),
    tips: decimal("tips", { precision: 16, scale: 6 }).notNull(),
    includeTips: boolean("include_tips").notNull(),
    grossBase: decimal("gross_base", { precision: 16, scale: 6 }).notNull(),
    netBase: decimal("net_base", { precision: 16, scale: 6 }).notNull(),
    tierRate: decimal("tier_rate", { precision: 5, scale: 2 }).notNull(),
    discountRatePoints: decimal("discount_rate_points", {
      precision: 5,
      scale: 2,
    })
      .default("0")
      .notNull(),
    effectiveRate: decimal("effective_rate", {
      precision: 5,
      scale: 2,
    }).notNull(),
    royaltyFull: decimal("royalty_full", {
      precision: 16,
      scale: 6,
    }).notNull(),
    royalty: decimal("royalty", { precision: 16, scale: 6 }).notNull(),
    discountValue: decimal("discount_value", {
      precision: 16,
      scale: 6,
    }).notNull(),
    marketing: decimal("marketing", { precision: 16, scale: 6 }).notNull(),
    subtotal: decimal("subtotal", { precision: 16, scale: 6 }).notNull(),
    total: decimal("total", { precision: 16, scale: 6 }).notNull(),
    tiersSnapshot: jsonb("tiers_snapshot").$type<RoyaltyTier[]>(),
    tierBasisSnapshot: text("tier_basis_snapshot").$type<RoyaltyTierBasis>(),
    marketingRateSnapshot: decimal("marketing_rate_snapshot", {
      precision: 5,
      scale: 2,
    }),
    vatRateSnapshot: decimal("vat_rate_snapshot", {
      precision: 5,
      scale: 4,
    }),
    accountKeySnapshot: text("account_key_snapshot"),
    sourceFileId: text("source_file_id").references(() => uploadedFile.id, {
      onDelete: "set null",
    }),
    status: text("status")
      .$type<FranchiseeBillingStatus>()
      .default("draft")
      .notNull(),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    royaltyExportedAt: timestamp("royalty_exported_at"),
    royaltyExportBatchId: text("royalty_export_batch_id").references(
      () => franchiseeBillingExport.id,
      { onDelete: "restrict" },
    ),
    marketingExportedAt: timestamp("marketing_exported_at"),
    marketingExportBatchId: text("marketing_export_batch_id").references(
      () => franchiseeBillingExport.id,
      { onDelete: "restrict" },
    ),
    noRevenueReason: text("no_revenue_reason"),
    /**
     * An admin's decision to bill this row from a superseded file anyway. Set
     * from the screen and cleared by any upload that rewrites the row, so it
     * only ever silences the source it was given for.
     */
    staleSourceAcknowledged: boolean("stale_source_acknowledged")
      .default(false)
      .notNull(),
  },
  (table) => [
    uniqueIndex("idx_franchisee_billing_unique_period").on(
      table.franchiseeId,
      table.periodYear,
      table.periodMonth,
    ),
    index("idx_franchisee_billing_period").on(
      table.periodYear,
      table.periodMonth,
    ),
    index("idx_franchisee_billing_status").on(table.status),
    index("idx_franchisee_billing_royalty_export_batch").on(
      table.royaltyExportBatchId,
    ),
    index("idx_franchisee_billing_marketing_export_batch").on(
      table.marketingExportBatchId,
    ),
    check(
      "franchisee_billing_period_month_check",
      sql`${table.periodMonth} BETWEEN 1 AND 12`,
    ),
    check(
      "franchisee_billing_status_check",
      sql`${table.status} IN ('draft', 'approved')`,
    ),
    check(
      "franchisee_billing_tier_basis_snapshot_check",
      sql`${table.tierBasisSnapshot} IS NULL OR ${table.tierBasisSnapshot} IN ('gross', 'net')`,
    ),
    check(
      "franchisee_billing_discount_rate_check",
      sql`${table.discountRatePoints} >= 0`,
    ),
  ],
);

// Signed ledger: positive amounts defer a charge; negative amounts collect it.
export const franchiseeDeferralLedger = pgTable(
  "franchisee_deferral_ledger",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "restrict" }),
    amount: decimal("amount", { precision: 16, scale: 6 }).notNull(),
    billingId: text("billing_id").references(() => franchiseeBilling.id, {
      onDelete: "restrict",
    }),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_franchisee_deferral_ledger_franchisee").on(table.franchiseeId),
    index("idx_franchisee_deferral_ledger_billing").on(table.billingId),
    index("idx_franchisee_deferral_ledger_created_at").on(table.createdAt),
  ],
);

export type FranchiseeBillingExport =
  typeof franchiseeBillingExport.$inferSelect;
export type CreateFranchiseeBillingExportData =
  typeof franchiseeBillingExport.$inferInsert;
export type FranchiseeBilling = typeof franchiseeBilling.$inferSelect;
export type CreateFranchiseeBillingData =
  typeof franchiseeBilling.$inferInsert;
export type FranchiseeDeferralLedger =
  typeof franchiseeDeferralLedger.$inferSelect;
export type CreateFranchiseeDeferralLedgerData =
  typeof franchiseeDeferralLedger.$inferInsert;

// BKMV Blacklist table - Names to exclude from supplier matching
// These are names that appear in BKMVDATA files but are not actual suppliers
// (e.g., "ביגי", "מור מזון" - internal accounts or irrelevant entries)
export const bkmvBlacklist = pgTable(
  "bkmv_blacklist",
  {
    id: text("id").primaryKey(),
    // Original name as it appears in the BKMVDATA file
    name: text("name").notNull(),
    // Normalized name for matching (lowercase, trimmed, etc.)
    normalizedName: text("normalized_name").notNull(),
    // Who added this to the blacklist
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    // Optional notes explaining why this was blacklisted
    notes: text("notes"),
    // Timestamps
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_bkmv_blacklist_normalized_name").on(table.normalizedName),
    uniqueIndex("idx_bkmv_blacklist_name_unique").on(table.normalizedName),
  ]
);

// BKMV Blacklist relations
export const bkmvBlacklistRelations = relations(bkmvBlacklist, ({ one }) => ({
  createdByUser: one(user, {
    fields: [bkmvBlacklist.createdBy],
    references: [user.id],
  }),
}));

// BKMV Blacklist types
export type BkmvBlacklist = typeof bkmvBlacklist.$inferSelect;
export type CreateBkmvBlacklistData = typeof bkmvBlacklist.$inferInsert;

// BKMV Small Supplier table - Names to include in purchase reports without commission
// These are suppliers that appear in BKMVDATA files but don't have a formal supplier record.
// Their amounts are included in the commission-revenue report (purchase percentage).
export const bkmvSmallSupplier = pgTable(
  "bkmv_small_supplier",
  {
    id: text("id").primaryKey(),
    // Original name as it appears in the BKMVDATA file
    name: text("name").notNull(),
    // Normalized name for matching (lowercase, trimmed, etc.)
    normalizedName: text("normalized_name").notNull(),
    // Who added this entry
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    // Optional notes explaining why this was marked as small supplier
    notes: text("notes"),
    // Timestamps
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_bkmv_small_supplier_normalized_name").on(table.normalizedName),
    uniqueIndex("idx_bkmv_small_supplier_name_unique").on(table.normalizedName),
  ]
);

// BKMV Small Supplier relations
export const bkmvSmallSupplierRelations = relations(bkmvSmallSupplier, ({ one }) => ({
  createdByUser: one(user, {
    fields: [bkmvSmallSupplier.createdBy],
    references: [user.id],
  }),
}));

// BKMV Small Supplier types
export type BkmvSmallSupplier = typeof bkmvSmallSupplier.$inferSelect;
export type CreateBkmvSmallSupplierData = typeof bkmvSmallSupplier.$inferInsert;

// ============================================================================
// FRANCHISEE BKMV YEAR - Year-based BKMV data archiving
// ============================================================================

export const franchiseeBkmvYear = pgTable(
  "franchisee_bkmv_year",
  {
    id: text("id").primaryKey(),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    // Monthly breakdown for this year only (same structure as BkmvProcessingResult.monthlyBreakdown)
    monthlyBreakdown: jsonb("monthly_breakdown").notNull(),
    // Aggregated supplier matches for this year
    supplierMatches: jsonb("supplier_matches"),
    // How many months have data (0-12)
    monthCount: integer("month_count").notNull().default(0),
    // Which months are covered (e.g., [1,2,3,...,12])
    monthsCovered: jsonb("months_covered"),
    // Whether this year has all 12 months (locked from overwrite)
    isComplete: boolean("is_complete").notNull().default(false),
    // Most recent source file that contributed data
    latestSourceFileId: text("latest_source_file_id").references(
      () => uploadedFile.id,
      { onDelete: "set null" }
    ),
    // All source file IDs that contributed data
    sourceFileIds: jsonb("source_file_ids"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("idx_franchisee_bkmv_year_unique").on(
      table.franchiseeId,
      table.year
    ),
    index("idx_franchisee_bkmv_year_franchisee").on(table.franchiseeId),
    index("idx_franchisee_bkmv_year_year").on(table.year),
  ]
);

// Franchisee BKMV Year relations
export const franchiseeBkmvYearRelations = relations(
  franchiseeBkmvYear,
  ({ one }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeBkmvYear.franchiseeId],
      references: [franchisee.id],
    }),
    latestSourceFile: one(uploadedFile, {
      fields: [franchiseeBkmvYear.latestSourceFileId],
      references: [uploadedFile.id],
    }),
  })
);

// Franchisee BKMV Year types
export type FranchiseeBkmvYear = typeof franchiseeBkmvYear.$inferSelect;
export type CreateFranchiseeBkmvYearData =
  typeof franchiseeBkmvYear.$inferInsert;

// ============================================================================
// FRANCHISEE REVENUE CODE - Multiple revenue account codes per franchisee
// ============================================================================

export const franchiseeRevenueCode = pgTable(
  "franchisee_revenue_code",
  {
    id: text("id").primaryKey(),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    accountCode: text("account_code").notNull(),
    accountName: text("account_name"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("idx_franchisee_revenue_code_unique").on(
      table.franchiseeId,
      table.accountCode
    ),
    index("idx_franchisee_revenue_code_franchisee").on(table.franchiseeId),
  ]
);

// Franchisee Revenue Code relations
export const franchiseeRevenueCodeRelations = relations(
  franchiseeRevenueCode,
  ({ one }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeRevenueCode.franchiseeId],
      references: [franchisee.id],
    }),
    creator: one(user, {
      fields: [franchiseeRevenueCode.createdBy],
      references: [user.id],
    }),
  })
);

// Franchisee Revenue Code types
export type FranchiseeRevenueCode = typeof franchiseeRevenueCode.$inferSelect;
export type CreateFranchiseeRevenueCodeData =
  typeof franchiseeRevenueCode.$inferInsert;

// ============================================================================
// FRANCHISEE ACCOUNT CLASSIFICATION TABLE
// ============================================================================

// Account classification categories
export type AccountCategory = 'supplier' | 'revenue' | 'employee' | 'expense' | 'uncategorized';

// Franchisee Account Classification table
export const franchiseeAccountClassification = pgTable(
  "franchisee_account_classification",
  {
    id: text("id").primaryKey(),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    accountName: text("account_name"),
    category: text("category").$type<AccountCategory>().notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("idx_franchisee_account_classification_unique").on(
      table.franchiseeId,
      table.accountKey
    ),
    index("idx_franchisee_account_classification_franchisee").on(table.franchiseeId),
    index("idx_franchisee_account_classification_category").on(
      table.franchiseeId,
      table.category
    ),
  ]
);

// Franchisee Account Classification relations
export const franchiseeAccountClassificationRelations = relations(
  franchiseeAccountClassification,
  ({ one }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeAccountClassification.franchiseeId],
      references: [franchisee.id],
    }),
    creator: one(user, {
      fields: [franchiseeAccountClassification.createdBy],
      references: [user.id],
    }),
  })
);

// Franchisee Account Classification types
export type FranchiseeAccountClassification = typeof franchiseeAccountClassification.$inferSelect;
export type CreateFranchiseeAccountClassificationData =
  typeof franchiseeAccountClassification.$inferInsert;

// ============================================================================
// SUPPLIER FILE PROCESSING RESULT TYPE
// ============================================================================

// Type for supplier file processing result stored in JSONB
export interface SupplierFileProcessingResult {
  totalRows: number;
  processedRows: number;
  skippedRows: number;
  totalGrossAmount: number;
  totalNetAmount: number;
  vatAdjusted: boolean;

  matchStats: {
    total: number;
    exactMatches: number;
    fuzzyMatches: number;
    unmatched: number;
  };

  franchiseeMatches: Array<{
    originalName: string;
    rowNumber: number;
    grossAmount: number;
    netAmount: number;
    matchedFranchiseeId: string | null;
    matchedFranchiseeName: string | null;
    confidence: number;
    matchType: "exact" | "exact_code" | "fuzzy" | "manual" | "blacklisted" | "none";
    requiresReview: boolean;
    preCalculatedCommission?: number;
  }>;

  processedAt: string;

  // Set when the parser failed and we still want a record in the review queue.
  // The review UI surfaces this as a red badge and disables the approve action.
  error?: string;

  /**
   * Non-fatal anomalies (filtered rows, unknown business IDs, etc.) raised by
   * parsers and the franchisee matcher. Persisted so the admin UI can replay
   * the pre-save review modal even when revisiting a file later.
   */
  anomalies?: import("@/types/file-anomalies").Anomaly[];
}

// ============================================================================
// SUPPLIER FILE UPLOAD TABLE
// ============================================================================

// Supplier file upload table - Tracks supplier file uploads for review queue
export const supplierFileUpload = pgTable(
  "supplier_file_upload",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "restrict" }),
    originalFileName: text("original_file_name").notNull(),
    fileUrl: text("file_url"),
    fileSize: integer("file_size"),
    filePath: text("file_path"),

    // Processing
    processingStatus: uploadedFileReviewStatusEnum("processing_status")
      .$default(() => "pending")
      .notNull(),
    processingResult: jsonb("processing_result").$type<SupplierFileProcessingResult>(),

    // Review
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),

    // Period
    periodStartDate: date("period_start_date"),
    periodEndDate: date("period_end_date"),

    // Timestamps
    createdAt: timestamp("created_at").$defaultFn(() => new Date()).notNull(),
    updatedAt: timestamp("updated_at").$defaultFn(() => new Date()).notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    index("idx_supplier_file_upload_supplier").on(table.supplierId),
    index("idx_supplier_file_upload_status").on(table.processingStatus),
    index("idx_supplier_file_upload_created").on(table.createdAt),
  ]
);

// Supplier File Upload relations
export const supplierFileUploadRelations = relations(supplierFileUpload, ({ one }) => ({
  supplier: one(supplier, {
    fields: [supplierFileUpload.supplierId],
    references: [supplier.id],
  }),
  reviewedByUser: one(user, {
    fields: [supplierFileUpload.reviewedBy],
    references: [user.id],
    relationName: "reviewedSupplierFiles",
  }),
  createdByUser: one(user, {
    fields: [supplierFileUpload.createdBy],
    references: [user.id],
    relationName: "createdSupplierFiles",
  }),
}));

// Supplier File Upload types
export type SupplierFileUpload = typeof supplierFileUpload.$inferSelect;
export type CreateSupplierFileUploadData = typeof supplierFileUpload.$inferInsert;
export type UpdateSupplierFileUploadData = Partial<
  Omit<CreateSupplierFileUploadData, "id" | "createdAt">
>;

// ============================================================================
// SUPPLIER FILE BLACKLIST TABLE
// ============================================================================

// Blacklist for irrelevant franchisee names in supplier files
// These are names that appear in supplier files but are not actual franchisees
// (e.g., "סה״כ", "total", "summary" - summary rows or irrelevant entries)
export const supplierFileBlacklist = pgTable(
  "supplier_file_blacklist",
  {
    id: text("id").primaryKey(),
    // Original name as it appears in the supplier file
    name: text("name").notNull(),
    // Normalized name for matching (lowercase, trimmed, etc.)
    normalizedName: text("normalized_name").notNull().unique(),
    // Optional: specific to a supplier (null means applies to all suppliers)
    supplierId: text("supplier_id").references(() => supplier.id, { onDelete: "cascade" }),
    // Optional notes explaining why this was blacklisted
    notes: text("notes"),
    // Who added this to the blacklist
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    // Timestamps
    createdAt: timestamp("created_at").$defaultFn(() => new Date()).notNull(),
  },
  (table) => [
    index("idx_supplier_file_blacklist_normalized").on(table.normalizedName),
    index("idx_supplier_file_blacklist_supplier").on(table.supplierId),
  ]
);

// Supplier File Blacklist relations
export const supplierFileBlacklistRelations = relations(supplierFileBlacklist, ({ one }) => ({
  supplier: one(supplier, {
    fields: [supplierFileBlacklist.supplierId],
    references: [supplier.id],
  }),
  createdByUser: one(user, {
    fields: [supplierFileBlacklist.createdBy],
    references: [user.id],
  }),
}));

// Supplier File Blacklist types
export type SupplierFileBlacklist = typeof supplierFileBlacklist.$inferSelect;
export type CreateSupplierFileBlacklistData = typeof supplierFileBlacklist.$inferInsert;

// ============================================================================
// SUPPLIER PRODUCT TABLE
// ============================================================================

// Tracks individual products per supplier for per-item VAT management
// Products are auto-extracted from supplier files (e.g., ale-ale) and stored here.
// Users can toggle vatApplicable per product to control VAT calculation.
export const supplierProduct = pgTable(
  "supplier_product",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    vatApplicable: boolean("vat_applicable").$default(() => false).notNull(),
    lastSeenAt: timestamp("last_seen_at").$defaultFn(() => new Date()).notNull(),
    createdAt: timestamp("created_at").$defaultFn(() => new Date()).notNull(),
  },
  (table) => [
    index("idx_supplier_product_supplier").on(table.supplierId),
    uniqueIndex("idx_supplier_product_unique").on(table.supplierId, table.normalizedName),
  ]
);

// Supplier Product relations
export const supplierProductRelations = relations(supplierProduct, ({ one }) => ({
  supplier: one(supplier, {
    fields: [supplierProduct.supplierId],
    references: [supplier.id],
  }),
}));

// Supplier Product types
export type SupplierProduct = typeof supplierProduct.$inferSelect;
export type CreateSupplierProductData = typeof supplierProduct.$inferInsert;

// Type for BKMV processing result stored in JSONB
export type BkmvProcessingResult = {
  /** Company ID from the file */
  companyId: string | null;
  /** File version */
  fileVersion: string;
  /** Total records parsed */
  totalRecords: number;
  /** Date range in the file */
  dateRange: { startDate: string; endDate: string } | null;
  /** Match statistics */
  matchStats: {
    total: number;
    exactMatches: number;
    fuzzyMatches: number;
    unmatched: number;
  };
  /** Matched franchisee ID if detected */
  matchedFranchiseeId: string | null;
  /** Supplier matching results (cumulative totals) */
  supplierMatches: Array<{
    bkmvName: string;
    amount: number;
    transactionCount: number;
    matchedSupplierId: string | null;
    matchedSupplierName: string | null;
    confidence: number;
    matchType: string;
    requiresReview: boolean;
  }>;
  /** Monthly breakdown per supplier - for precise period matching */
  monthlyBreakdown?: Record<string, Array<{
    supplierId: string | null;
    supplierName: string;
    amount: number;
    transactionCount: number;
    /** Counted credits that may be a refund (src/lib/bkmvdata/cancelled-payments.ts) */
    bankCredits?: Array<{ date: string; amount: number }>;
  }>>;
  /** Revenue accounts found in file (auto-detected by keywords) */
  revenueAccounts?: Array<{
    accountCode: string;
    accountName: string;
    totalAmount: number;
    transactionCount: number;
    isConfirmed: boolean;
    monthlyBreakdown?: Record<string, number>;
    b110CreditTurnover?: number; // Raw B110 credit turnover when B110 fallback was used
  }>;
  /** ALL accounts from the BKMV file (superset — for manual revenue classification) */
  allAccountSummaries?: Array<{
    accountCode: string;
    accountName: string;
    accountType: string;
    accountSort: string;
    totalAmount: number;
    transactionCount: number;
    monthlyBreakdown?: Record<string, number>;
    autoDetectedAsRevenue: boolean;
  }>;
  /** Monthly revenue breakdown - YYYY-MM -> amount */
  revenueMonthlyBreakdown?: Record<string, number>;
  /** Confirmed revenue account codes (selected by user) - new multi-select format */
  confirmedRevenueAccountCodes?: string[];
  /** Confirmed revenue account code (legacy - kept for backward compatibility) */
  confirmedRevenueAccountCode?: string | null;
  /** Timestamp of processing */
  processedAt: string;
};

// Settlement Periods table - Financial settlement periods
export const settlementPeriod = pgTable(
  "settlement_period",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    // Optional: null for period-based settlements, set for per-franchisee settlements
    franchiseeId: text("franchisee_id")
      .references(() => franchisee.id, { onDelete: "restrict" }),
    // Period type: monthly, quarterly, semi_annual, annual
    periodType: settlementPeriodTypeEnum("period_type")
      .$default(() => "monthly")
      .notNull(),
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    status: settlementStatusEnum("status")
      .$default(() => "open")
      .notNull(),
    grossSales: decimal("gross_sales", { precision: 12, scale: 2 }),
    netSales: decimal("net_sales", { precision: 12, scale: 2 }),
    royaltyAmount: decimal("royalty_amount", { precision: 12, scale: 2 }),
    marketingFeeAmount: decimal("marketing_fee_amount", {
      precision: 12,
      scale: 2,
    }),
    totalDeductions: decimal("total_deductions", { precision: 12, scale: 2 }),
    totalAdjustments: decimal("total_adjustments", { precision: 12, scale: 2 }),
    netPayable: decimal("net_payable", { precision: 12, scale: 2 }),
    dueDate: date("due_date"),
    paidDate: date("paid_date"),
    notes: text("notes"),
    metadata: jsonb("metadata"),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_settlement_franchisee").on(table.franchiseeId),
    index("idx_settlement_status").on(table.status),
    index("idx_settlement_period_type").on(table.periodType),
    index("idx_settlement_period_dates").on(
      table.periodStartDate,
      table.periodEndDate
    ),
    index("idx_settlement_due_date").on(table.dueDate),
  ]
);

// Cross References table - Linking entities for reconciliation
export const crossReference = pgTable(
  "cross_reference",
  {
    id: text("id").primaryKey(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    referenceCode: text("reference_code"),
    referenceType: text("reference_type"),
    description: text("description"),
    metadata: jsonb("metadata"),
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_cross_ref_source").on(table.sourceType, table.sourceId),
    index("idx_cross_ref_target").on(table.targetType, table.targetId),
    index("idx_cross_ref_code").on(table.referenceCode),
    uniqueIndex("idx_cross_ref_unique").on(
      table.sourceType,
      table.sourceId,
      table.targetType,
      table.targetId,
      table.referenceType
    ),
  ]
);

// Adjustments table - Financial adjustments to settlements
export const adjustment = pgTable(
  "adjustment",
  {
    id: text("id").primaryKey(),
    settlementPeriodId: text("settlement_period_id")
      .notNull()
      .references(() => settlementPeriod.id, { onDelete: "cascade" }),
    adjustmentType: adjustmentTypeEnum("adjustment_type").notNull(),
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    reason: text("reason").notNull(),
    description: text("description"),
    referenceNumber: text("reference_number"),
    effectiveDate: date("effective_date"),
    metadata: jsonb("metadata"),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_adjustment_settlement").on(table.settlementPeriodId),
    index("idx_adjustment_type").on(table.adjustmentType),
    index("idx_adjustment_effective_date").on(table.effectiveDate),
  ]
);

// Commissions table - Supplier commission records
export const commission = pgTable(
  "commission",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "restrict" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "restrict" }),
    settlementPeriodId: text("settlement_period_id").references(
      () => settlementPeriod.id,
      { onDelete: "set null" }
    ),
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    status: commissionStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    grossAmount: decimal("gross_amount", { precision: 12, scale: 2 }).notNull(),
    // Net amount before VAT (used for commission calculation)
    netAmount: decimal("net_amount", { precision: 12, scale: 2 }),
    // Whether VAT adjustment was applied when calculating this commission
    vatAdjusted: boolean("vat_adjusted").$default(() => false),
    commissionRate: decimal("commission_rate", {
      precision: 5,
      scale: 2,
    }).notNull(),
    commissionAmount: decimal("commission_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    sourceFileId: text("source_file_id").references(
      () => supplierFileUpload.id,
      { onDelete: "set null" }
    ),
    invoiceNumber: text("invoice_number"),
    invoiceDate: date("invoice_date"),
    notes: text("notes"),
    metadata: jsonb("metadata"),
    calculatedAt: timestamp("calculated_at"),
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    paidAt: timestamp("paid_at"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_commission_supplier").on(table.supplierId),
    index("idx_commission_franchisee").on(table.franchiseeId),
    index("idx_commission_settlement").on(table.settlementPeriodId),
    index("idx_commission_status").on(table.status),
    index("idx_commission_period").on(table.periodStartDate, table.periodEndDate),
    // Composite indexes for report query optimization
    index("idx_commission_supplier_period").on(table.supplierId, table.periodStartDate),
    index("idx_commission_franchisee_status").on(table.franchiseeId, table.status),
    index("idx_commission_status_period").on(table.status, table.periodStartDate),
    index("idx_commission_source_file").on(table.sourceFileId),
  ]
);

// Email Templates table - Reusable email templates
export const emailTemplate = pgTable(
  "email_template",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().unique(),
    code: text("code").notNull().unique(),
    subject: text("subject").notNull(),
    bodyHtml: text("body_html").notNull(),
    bodyText: text("body_text"),
    description: text("description"),
    category: text("category"),
    variables: jsonb("variables"), // Array of variable names used in template
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("idx_email_template_code").on(table.code),
    index("idx_email_template_category").on(table.category),
    index("idx_email_template_is_active").on(table.isActive),
  ]
);

// Cron Execution Log - tracks every cron job execution
export const cronExecutionLog = pgTable(
  "cron_execution_log",
  {
    id: text("id").primaryKey(),
    jobName: text("job_name").notNull(),
    startedAt: timestamp("started_at").notNull(),
    completedAt: timestamp("completed_at"),
    status: text("status").notNull().$default(() => "running"),
    triggerType: text("trigger_type").notNull().$default(() => "cron"),
    emailsSent: integer("emails_sent").default(0),
    emailsFailed: integer("emails_failed").default(0),
    totalProcessed: integer("total_processed").default(0),
    totalSkipped: integer("total_skipped").default(0),
    totalFailed: integer("total_failed").default(0),
    resultSummary: jsonb("result_summary"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  }
);

// Supplier File Processing Diagnostics - per-upload snapshot for forensic analysis.
// Captures the exact state at processing time so we can later explain why two
// uploads of the same file produced different match results (file content
// changed? aliases added? franchisees added?).
export const supplierFileProcessingDiagnostics = pgTable(
  "supplier_file_processing_diagnostics",
  {
    id: text("id").primaryKey(),
    supplierFileUploadId: text("supplier_file_upload_id"),
    supplierId: text("supplier_id").references(() => supplier.id, {
      onDelete: "set null",
    }),
    fileName: text("file_name").notNull(),
    fileSizeBytes: integer("file_size_bytes"),
    fileSha256: text("file_sha256"),
    franchiseesSnapshotCount: integer("franchisees_snapshot_count"),
    aliasesSnapshotCount: integer("aliases_snapshot_count"),
    matchStats: jsonb("match_stats"),
    processedAt: timestamp("processed_at")
      .$defaultFn(() => new Date())
      .notNull(),
  }
);

// Email Logs table - Log of sent emails
export const emailLog = pgTable(
  "email_log",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id").references(() => emailTemplate.id, {
      onDelete: "set null",
    }),
    toEmail: text("to_email").notNull(),
    toName: text("to_name"),
    fromEmail: text("from_email").notNull(),
    fromName: text("from_name"),
    subject: text("subject").notNull(),
    bodyHtml: text("body_html"),
    bodyText: text("body_text"),
    status: emailStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // Related entity
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    // Delivery tracking
    messageId: text("message_id"),
    sentAt: timestamp("sent_at"),
    deliveredAt: timestamp("delivered_at"),
    failedAt: timestamp("failed_at"),
    errorMessage: text("error_message"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_email_log_template").on(table.templateId),
    index("idx_email_log_status").on(table.status),
    index("idx_email_log_to_email").on(table.toEmail),
    index("idx_email_log_entity").on(table.entityType, table.entityId),
    index("idx_email_log_sent_at").on(table.sentAt),
    index("idx_email_log_created_at").on(table.createdAt),
  ]
);

// File Requests table - Manage file upload requests sent to external parties
export const fileRequest = pgTable(
  "file_request",
  {
    id: text("id").primaryKey(),
    // Target entity for the file request
    entityType: text("entity_type").notNull(), // 'supplier', 'franchisee', 'brand'
    entityId: text("entity_id").notNull(),
    // Associated upload link
    uploadLinkId: text("upload_link_id").references(() => uploadLink.id, {
      onDelete: "set null",
    }),
    // Request details
    documentType: text("document_type").notNull(), // e.g., 'sales_report', 'commission_statement'
    description: text("description"),
    recipientEmail: text("recipient_email").notNull(),
    recipientName: text("recipient_name"),
    // Status tracking
    status: fileRequestStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // Email template used
    emailTemplateId: text("email_template_id").references(() => emailTemplate.id, {
      onDelete: "set null",
    }),
    // Scheduling
    scheduledFor: timestamp("scheduled_for"), // null = send immediately
    dueDate: date("due_date"),
    // Reminders tracking (array of timestamps when reminders were sent)
    remindersSent: jsonb("reminders_sent").$type<string[]>(),
    // Timeline
    sentAt: timestamp("sent_at"),
    submittedAt: timestamp("submitted_at"),
    expiresAt: timestamp("expires_at"),
    // Additional metadata
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_file_request_entity").on(table.entityType, table.entityId),
    index("idx_file_request_status").on(table.status),
    index("idx_file_request_scheduled_for").on(table.scheduledFor),
    index("idx_file_request_due_date").on(table.dueDate),
    index("idx_file_request_upload_link").on(table.uploadLinkId),
    index("idx_file_request_created_at").on(table.createdAt),
  ]
);

// ============================================================================
// HISTORY TABLES
// ============================================================================

// Supplier Commission History - Track changes to supplier commission rates
export const supplierCommissionHistory = pgTable(
  "supplier_commission_history",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    previousRate: decimal("previous_rate", { precision: 5, scale: 2 }),
    newRate: decimal("new_rate", { precision: 5, scale: 2 }).notNull(),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason"),
    notes: text("notes"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_supplier_commission_history_supplier").on(table.supplierId),
    index("idx_supplier_commission_history_effective").on(table.effectiveDate),
    index("idx_supplier_commission_history_created").on(table.createdAt),
  ]
);

// Franchisee Status History - Track franchisee status changes
export const franchiseeStatusHistory = pgTable(
  "franchisee_status_history",
  {
    id: text("id").primaryKey(),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    previousStatus: franchiseeStatusEnum("previous_status"),
    newStatus: franchiseeStatusEnum("new_status").notNull(),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason"),
    notes: text("notes"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_franchisee_status_history_franchisee").on(table.franchiseeId),
    index("idx_franchisee_status_history_effective").on(table.effectiveDate),
    index("idx_franchisee_status_history_created").on(table.createdAt),
  ]
);

// ============================================================================
// COMPREHENSIVE AUDIT LOG TABLE
// ============================================================================

// Audit action types enum
export const auditActionEnum = pgEnum("audit_action", [
  "create",
  "update",
  "delete",
  "approve",
  "reject",
  "status_change",
  "commission_change",
  "adjustment_create",
  "adjustment_update",
  "adjustment_delete",
  "settlement_approve",
  "settlement_status_change",
  "user_approve",
  "user_suspend",
  "user_reactivate",
  "permission_change",
  // File processing actions
  "file_process",
  "file_process_error",
  "file_process_flagged",
]);

// Entity types enum for audit logging
export const auditEntityTypeEnum = pgEnum("audit_entity_type", [
  "user",
  "supplier",
  "franchisee",
  "commission",
  "adjustment",
  "settlement_period",
  "brand",
  "document",
  "file_processing",
  "management_company",
  "client_document",
  "client_reconciliation",
]);

// Comprehensive Audit Log - Track all sensitive actions across the system
export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    // Who performed the action
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    userName: text("user_name"), // Cached for historical accuracy
    userEmail: text("user_email"), // Cached for historical accuracy
    // When the action occurred
    timestamp: timestamp("timestamp")
      .$defaultFn(() => new Date())
      .notNull(),
    // What action was performed
    action: auditActionEnum("action").notNull(),
    // What entity was affected
    entityType: auditEntityTypeEnum("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    entityName: text("entity_name"), // Cached entity name for display
    // Before and after values (JSONB for flexibility)
    beforeValue: jsonb("before_value"),
    afterValue: jsonb("after_value"),
    // Additional context
    reason: text("reason"),
    notes: text("notes"),
    // Request context
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    // Additional metadata
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_audit_log_user").on(table.userId),
    index("idx_audit_log_timestamp").on(table.timestamp),
    index("idx_audit_log_action").on(table.action),
    index("idx_audit_log_entity").on(table.entityType, table.entityId),
    index("idx_audit_log_entity_type").on(table.entityType),
    index("idx_audit_log_created_at").on(table.createdAt),
  ]
);

// ============================================================================
// RELATIONS FOR NEW TABLES
// ============================================================================

// Management Company relations
export const managementCompanyRelations = relations(managementCompany, ({ one, many }) => ({
  franchisees: many(franchisee),
  createdByUser: one(user, {
    fields: [managementCompany.createdBy],
    references: [user.id],
  }),
}));

// Brand relations
export const brandRelations = relations(brand, ({ many, one }) => ({
  franchisees: many(franchisee),
  supplierBrands: many(supplierBrand),
  franchiseeBillingExports: many(franchiseeBillingExport),
  createdByUser: one(user, {
    fields: [brand.createdBy],
    references: [user.id],
  }),
}));

// Supplier relations
export const supplierRelations = relations(supplier, ({ many, one }) => ({
  commissions: many(commission),
  commissionHistory: many(supplierCommissionHistory),
  supplierBrands: many(supplierBrand),
  products: many(supplierProduct),
  createdByUser: one(user, {
    fields: [supplier.createdBy],
    references: [user.id],
  }),
}));

// Supplier-Brand junction relations
export const supplierBrandRelations = relations(supplierBrand, ({ one }) => ({
  supplier: one(supplier, {
    fields: [supplierBrand.supplierId],
    references: [supplier.id],
  }),
  brand: one(brand, {
    fields: [supplierBrand.brandId],
    references: [brand.id],
  }),
}));

// Franchisee relations
export const franchiseeRelations = relations(franchisee, ({ one, many }) => ({
  brand: one(brand, {
    fields: [franchisee.brandId],
    references: [brand.id],
  }),
  managementCompany: one(managementCompany, {
    fields: [franchisee.managementCompanyId],
    references: [managementCompany.id],
  }),
  settlementPeriods: many(settlementPeriod),
  commissions: many(commission),
  statusHistory: many(franchiseeStatusHistory),
  reminders: many(franchiseeReminder),
  importantDates: many(franchiseeImportantDate),
  revenueCodes: many(franchiseeRevenueCode),
  billings: many(franchiseeBilling),
  deferralLedgerEntries: many(franchiseeDeferralLedger),
  createdByUser: one(user, {
    fields: [franchisee.createdBy],
    references: [user.id],
  }),
}));

// Franchisee Reminder relations
export const franchiseeReminderRelations = relations(franchiseeReminder, ({ one }) => ({
  franchisee: one(franchisee, {
    fields: [franchiseeReminder.franchiseeId],
    references: [franchisee.id],
  }),
  dismissedByUser: one(user, {
    fields: [franchiseeReminder.dismissedBy],
    references: [user.id],
    relationName: "dismissedReminders",
  }),
  createdByUser: one(user, {
    fields: [franchiseeReminder.createdBy],
    references: [user.id],
    relationName: "createdFranchiseeReminders",
  }),
}));

// Franchisee Important Date relations
export const franchiseeImportantDateRelations = relations(franchiseeImportantDate, ({ one }) => ({
  franchisee: one(franchisee, {
    fields: [franchiseeImportantDate.franchiseeId],
    references: [franchisee.id],
  }),
  createdByUser: one(user, {
    fields: [franchiseeImportantDate.createdBy],
    references: [user.id],
  }),
}));

// Document relations
export const documentRelations = relations(document, ({ one }) => ({
  createdByUser: one(user, {
    fields: [document.createdBy],
    references: [user.id],
  }),
}));

// Reminder relations
export const reminderRelations = relations(reminder, ({ one }) => ({
  assignedToUser: one(user, {
    fields: [reminder.assignedTo],
    references: [user.id],
    relationName: "assignedReminders",
  }),
  acknowledgedByUser: one(user, {
    fields: [reminder.acknowledgedBy],
    references: [user.id],
    relationName: "acknowledgedReminders",
  }),
  createdByUser: one(user, {
    fields: [reminder.createdBy],
    references: [user.id],
    relationName: "createdReminders",
  }),
}));

// Upload Link relations
export const uploadLinkRelations = relations(uploadLink, ({ one, many }) => ({
  uploadedFiles: many(uploadedFile),
  createdByUser: one(user, {
    fields: [uploadLink.createdBy],
    references: [user.id],
  }),
}));

// Uploaded File relations
export const uploadedFileRelations = relations(uploadedFile, ({ one, many }) => ({
  uploadLink: one(uploadLink, {
    fields: [uploadedFile.uploadLinkId],
    references: [uploadLink.id],
  }),
  franchisee: one(franchisee, {
    fields: [uploadedFile.franchiseeId],
    references: [franchisee.id],
  }),
  franchiseeBillings: many(franchiseeBilling),
}));

export const franchiseeBillingExportRelations = relations(
  franchiseeBillingExport,
  ({ one, many }) => ({
    brand: one(brand, {
      fields: [franchiseeBillingExport.brandId],
      references: [brand.id],
    }),
    royaltyBillings: many(franchiseeBilling, {
      relationName: "royaltyExportBatch",
    }),
    marketingBillings: many(franchiseeBilling, {
      relationName: "marketingExportBatch",
    }),
    exportedByUser: one(user, {
      fields: [franchiseeBillingExport.exportedBy],
      references: [user.id],
      relationName: "franchiseeBillingExports",
    }),
  }),
);

export const franchiseeBillingRelations = relations(
  franchiseeBilling,
  ({ one, many }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeBilling.franchiseeId],
      references: [franchisee.id],
    }),
    sourceFile: one(uploadedFile, {
      fields: [franchiseeBilling.sourceFileId],
      references: [uploadedFile.id],
    }),
    approvedByUser: one(user, {
      fields: [franchiseeBilling.approvedBy],
      references: [user.id],
      relationName: "approvedFranchiseeBillings",
    }),
    royaltyExportBatch: one(franchiseeBillingExport, {
      fields: [franchiseeBilling.royaltyExportBatchId],
      references: [franchiseeBillingExport.id],
      relationName: "royaltyExportBatch",
    }),
    marketingExportBatch: one(franchiseeBillingExport, {
      fields: [franchiseeBilling.marketingExportBatchId],
      references: [franchiseeBillingExport.id],
      relationName: "marketingExportBatch",
    }),
    deferralLedgerEntries: many(franchiseeDeferralLedger),
  }),
);

export const franchiseeDeferralLedgerRelations = relations(
  franchiseeDeferralLedger,
  ({ one }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeDeferralLedger.franchiseeId],
      references: [franchisee.id],
    }),
    billing: one(franchiseeBilling, {
      fields: [franchiseeDeferralLedger.billingId],
      references: [franchiseeBilling.id],
    }),
    createdByUser: one(user, {
      fields: [franchiseeDeferralLedger.createdBy],
      references: [user.id],
      relationName: "createdFranchiseeDeferrals",
    }),
  }),
);

// Settlement Period relations
export const settlementPeriodRelations = relations(
  settlementPeriod,
  ({ one, many }) => ({
    franchisee: one(franchisee, {
      fields: [settlementPeriod.franchiseeId],
      references: [franchisee.id],
    }),
    adjustments: many(adjustment),
    commissions: many(commission),
    approvedByUser: one(user, {
      fields: [settlementPeriod.approvedBy],
      references: [user.id],
      relationName: "approvedSettlements",
    }),
    createdByUser: one(user, {
      fields: [settlementPeriod.createdBy],
      references: [user.id],
      relationName: "createdSettlements",
    }),
  })
);

// Adjustment relations
export const adjustmentRelations = relations(adjustment, ({ one }) => ({
  settlementPeriod: one(settlementPeriod, {
    fields: [adjustment.settlementPeriodId],
    references: [settlementPeriod.id],
  }),
  approvedByUser: one(user, {
    fields: [adjustment.approvedBy],
    references: [user.id],
    relationName: "approvedAdjustments",
  }),
  createdByUser: one(user, {
    fields: [adjustment.createdBy],
    references: [user.id],
    relationName: "createdAdjustments",
  }),
}));

// Commission relations
export const commissionRelations = relations(commission, ({ one }) => ({
  supplier: one(supplier, {
    fields: [commission.supplierId],
    references: [supplier.id],
  }),
  franchisee: one(franchisee, {
    fields: [commission.franchiseeId],
    references: [franchisee.id],
  }),
  settlementPeriod: one(settlementPeriod, {
    fields: [commission.settlementPeriodId],
    references: [settlementPeriod.id],
  }),
  approvedByUser: one(user, {
    fields: [commission.approvedBy],
    references: [user.id],
    relationName: "approvedCommissions",
  }),
  createdByUser: one(user, {
    fields: [commission.createdBy],
    references: [user.id],
    relationName: "createdCommissions",
  }),
}));

// Email Template relations
export const emailTemplateRelations = relations(
  emailTemplate,
  ({ one, many }) => ({
    emailLogs: many(emailLog),
    createdByUser: one(user, {
      fields: [emailTemplate.createdBy],
      references: [user.id],
    }),
  })
);

// Email Log relations
export const emailLogRelations = relations(emailLog, ({ one }) => ({
  template: one(emailTemplate, {
    fields: [emailLog.templateId],
    references: [emailTemplate.id],
  }),
  createdByUser: one(user, {
    fields: [emailLog.createdBy],
    references: [user.id],
  }),
}));

// File Request relations
export const fileRequestRelations = relations(fileRequest, ({ one }) => ({
  uploadLink: one(uploadLink, {
    fields: [fileRequest.uploadLinkId],
    references: [uploadLink.id],
  }),
  emailTemplate: one(emailTemplate, {
    fields: [fileRequest.emailTemplateId],
    references: [emailTemplate.id],
  }),
  createdByUser: one(user, {
    fields: [fileRequest.createdBy],
    references: [user.id],
  }),
}));

// Supplier Commission History relations
export const supplierCommissionHistoryRelations = relations(
  supplierCommissionHistory,
  ({ one }) => ({
    supplier: one(supplier, {
      fields: [supplierCommissionHistory.supplierId],
      references: [supplier.id],
    }),
    createdByUser: one(user, {
      fields: [supplierCommissionHistory.createdBy],
      references: [user.id],
    }),
  })
);

// Franchisee Status History relations
export const franchiseeStatusHistoryRelations = relations(
  franchiseeStatusHistory,
  ({ one }) => ({
    franchisee: one(franchisee, {
      fields: [franchiseeStatusHistory.franchiseeId],
      references: [franchisee.id],
    }),
    createdByUser: one(user, {
      fields: [franchiseeStatusHistory.createdBy],
      references: [user.id],
    }),
  })
);

// Audit Log relations
export const auditLogRelations = relations(auditLog, ({ one }) => ({
  performedByUser: one(user, {
    fields: [auditLog.userId],
    references: [user.id],
  }),
}));

// ============================================================================
// TYPE EXPORTS FOR NEW TABLES
// ============================================================================

// Management Company types
export type ManagementCompany = typeof managementCompany.$inferSelect;
export type CreateManagementCompanyData = typeof managementCompany.$inferInsert;
export type UpdateManagementCompanyData = Partial<
  Omit<CreateManagementCompanyData, "id" | "createdAt">
>;

// Brand types
export type Brand = typeof brand.$inferSelect;
export type CreateBrandData = typeof brand.$inferInsert;
export type UpdateBrandData = Partial<Omit<CreateBrandData, "id" | "createdAt">>;

// Supplier types
export type Supplier = typeof supplier.$inferSelect;
export type CreateSupplierData = typeof supplier.$inferInsert;
export type UpdateSupplierData = Partial<
  Omit<CreateSupplierData, "id" | "createdAt">
>;
export type CommissionType = (typeof commissionTypeEnum.enumValues)[number];
export type SettlementFrequency = (typeof settlementFrequencyEnum.enumValues)[number];

// Supplier-Brand junction types
export type SupplierBrand = typeof supplierBrand.$inferSelect;
export type CreateSupplierBrandData = typeof supplierBrand.$inferInsert;

// Franchisee types
export type Franchisee = typeof franchisee.$inferSelect;
export type CreateFranchiseeData = typeof franchisee.$inferInsert;
export type UpdateFranchiseeData = Partial<
  Omit<CreateFranchiseeData, "id" | "createdAt">
>;
export type FranchiseeStatus = (typeof franchiseeStatusEnum.enumValues)[number];
export type FranchiseeCategory = (typeof franchiseeCategoryEnum.enumValues)[number];

// Document types
export type Document = typeof document.$inferSelect;
export type CreateDocumentData = typeof document.$inferInsert;
export type UpdateDocumentData = Partial<
  Omit<CreateDocumentData, "id" | "createdAt">
>;
export type DocumentStatus = (typeof documentStatusEnum.enumValues)[number];

// Reminder types
export type Reminder = typeof reminder.$inferSelect;
export type CreateReminderData = typeof reminder.$inferInsert;
export type UpdateReminderData = Partial<
  Omit<CreateReminderData, "id" | "createdAt">
>;
export type ReminderStatus = (typeof reminderStatusEnum.enumValues)[number];
export type ReminderType = (typeof reminderTypeEnum.enumValues)[number];

// Franchisee Reminder types
export type FranchiseeReminder = typeof franchiseeReminder.$inferSelect;
export type CreateFranchiseeReminderData = typeof franchiseeReminder.$inferInsert;
export type UpdateFranchiseeReminderData = Partial<
  Omit<CreateFranchiseeReminderData, "id" | "createdAt">
>;
export type FranchiseeReminderType = (typeof franchiseeReminderTypeEnum.enumValues)[number];

// Franchisee Important Date types
export type FranchiseeImportantDate = typeof franchiseeImportantDate.$inferSelect;
export type CreateFranchiseeImportantDateData = typeof franchiseeImportantDate.$inferInsert;
export type UpdateFranchiseeImportantDateData = Partial<
  Omit<CreateFranchiseeImportantDateData, "id" | "createdAt">
>;
export type ImportantDateType = (typeof importantDateTypeEnum.enumValues)[number];
export type DurationUnit = (typeof durationUnitEnum.enumValues)[number];

// Upload Link types
export type UploadLink = typeof uploadLink.$inferSelect;
export type CreateUploadLinkData = typeof uploadLink.$inferInsert;
export type UpdateUploadLinkData = Partial<
  Omit<CreateUploadLinkData, "id" | "createdAt">
>;
export type UploadLinkStatus = (typeof uploadLinkStatusEnum.enumValues)[number];

// Uploaded File types
export type UploadedFile = typeof uploadedFile.$inferSelect;
export type CreateUploadedFileData = typeof uploadedFile.$inferInsert;

// Settlement Period types
export type SettlementPeriod = typeof settlementPeriod.$inferSelect;
export type CreateSettlementPeriodData = typeof settlementPeriod.$inferInsert;
export type UpdateSettlementPeriodData = Partial<
  Omit<CreateSettlementPeriodData, "id" | "createdAt">
>;
export type SettlementStatus = (typeof settlementStatusEnum.enumValues)[number];
export type SettlementPeriodType = (typeof settlementPeriodTypeEnum.enumValues)[number];

// Cross Reference types
export type CrossReference = typeof crossReference.$inferSelect;
export type CreateCrossReferenceData = typeof crossReference.$inferInsert;
export type UpdateCrossReferenceData = Partial<
  Omit<CreateCrossReferenceData, "id" | "createdAt">
>;

// Adjustment types
export type Adjustment = typeof adjustment.$inferSelect;
export type CreateAdjustmentData = typeof adjustment.$inferInsert;
export type UpdateAdjustmentData = Partial<
  Omit<CreateAdjustmentData, "id" | "createdAt">
>;
export type AdjustmentType = (typeof adjustmentTypeEnum.enumValues)[number];

// Commission types
export type Commission = typeof commission.$inferSelect;
export type CreateCommissionData = typeof commission.$inferInsert;
export type UpdateCommissionData = Partial<
  Omit<CreateCommissionData, "id" | "createdAt">
>;
export type CommissionStatus = (typeof commissionStatusEnum.enumValues)[number];

// Email Template types
export type EmailTemplate = typeof emailTemplate.$inferSelect;
export type CreateEmailTemplateData = typeof emailTemplate.$inferInsert;
export type UpdateEmailTemplateData = Partial<
  Omit<CreateEmailTemplateData, "id" | "createdAt">
>;

// Email Log types
export type EmailLog = typeof emailLog.$inferSelect;
export type CreateEmailLogData = typeof emailLog.$inferInsert;
export type EmailStatus = (typeof emailStatusEnum.enumValues)[number];

// File Request types
export type FileRequest = typeof fileRequest.$inferSelect;
export type CreateFileRequestData = typeof fileRequest.$inferInsert;
export type UpdateFileRequestData = Partial<
  Omit<CreateFileRequestData, "id" | "createdAt">
>;
export type FileRequestStatus = (typeof fileRequestStatusEnum.enumValues)[number];

// Supplier Commission History types
export type SupplierCommissionHistory =
  typeof supplierCommissionHistory.$inferSelect;
export type CreateSupplierCommissionHistoryData =
  typeof supplierCommissionHistory.$inferInsert;

// Franchisee Status History types
export type FranchiseeStatusHistory =
  typeof franchiseeStatusHistory.$inferSelect;
export type CreateFranchiseeStatusHistoryData =
  typeof franchiseeStatusHistory.$inferInsert;

// Audit Log types
export type AuditLog = typeof auditLog.$inferSelect;
export type CreateAuditLogData = typeof auditLog.$inferInsert;
export type AuditAction = (typeof auditActionEnum.enumValues)[number];
export type AuditEntityType = (typeof auditEntityTypeEnum.enumValues)[number];
export type UploadedFileReviewStatus = (typeof uploadedFileReviewStatusEnum.enumValues)[number];

// ============================================================================
// VAT RATE TABLE
// ============================================================================

// VAT Rate table - Track historical VAT rates with effective dates
// This allows for accurate historical commission calculations when VAT rates change
export const vatRate = pgTable(
  "vat_rate",
  {
    id: text("id").primaryKey(),
    // The VAT rate as a decimal (e.g., 0.18 for 18%)
    rate: decimal("rate", { precision: 5, scale: 4 }).notNull(),
    // The date from which this rate is effective
    effectiveFrom: date("effective_from").notNull(),
    // Optional description (e.g., "Standard VAT rate increase")
    description: text("description"),
    // Optional notes for internal documentation
    notes: text("notes"),
    // Audit fields
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_vat_rate_effective_from").on(table.effectiveFrom),
    // Only one rate per effective date
    uniqueIndex("idx_vat_rate_effective_from_unique").on(table.effectiveFrom),
  ]
);

// VAT Rate relations
export const vatRateRelations = relations(vatRate, ({ one }) => ({
  createdByUser: one(user, {
    fields: [vatRate.createdBy],
    references: [user.id],
  }),
}));

// VAT Rate types
export type VatRate = typeof vatRate.$inferSelect;
export type CreateVatRateData = typeof vatRate.$inferInsert;
export type UpdateVatRateData = Partial<Omit<CreateVatRateData, "id" | "createdAt">>;

// ============================================================================
// FILE PROCESSING LOG TABLE
// ============================================================================

// File processing status enum
export const fileProcessingStatusEnum = pgEnum("file_processing_status", [
  "success",
  "partial_success",
  "failed",
  "flagged",
]);

// File processing error category enum
export const fileProcessingErrorCategoryEnum = pgEnum("file_processing_error_category", [
  "file_format",
  "missing_columns",
  "invalid_data",
  "unmatched_franchisee",
  "configuration",
  "parsing",
  "validation",
  "system",
]);

// File Processing Log table - Track all file processing attempts
export const fileProcessingLog = pgTable(
  "file_processing_log",
  {
    id: text("id").primaryKey(),
    // Supplier information
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    supplierName: text("supplier_name").notNull(),
    // File information
    fileName: text("file_name").notNull(),
    fileSize: integer("file_size").notNull(),
    mimeType: text("mime_type"),
    // Processing status
    status: fileProcessingStatusEnum("status").notNull(),
    // Statistics
    totalRows: integer("total_rows").$default(() => 0).notNull(),
    processedRows: integer("processed_rows").$default(() => 0).notNull(),
    skippedRows: integer("skipped_rows").$default(() => 0).notNull(),
    errorCount: integer("error_count").$default(() => 0).notNull(),
    warningCount: integer("warning_count").$default(() => 0).notNull(),
    // Amounts
    totalGrossAmount: decimal("total_gross_amount", { precision: 12, scale: 2 }),
    totalNetAmount: decimal("total_net_amount", { precision: 12, scale: 2 }),
    // Franchisee matching summary
    matchedFranchisees: integer("matched_franchisees").$default(() => 0).notNull(),
    unmatchedFranchisees: integer("unmatched_franchisees").$default(() => 0).notNull(),
    franchiseesNeedingReview: integer("franchisees_needing_review").$default(() => 0).notNull(),
    // Error details (JSONB for detailed error information)
    errors: jsonb("errors").$type<Array<{
      code: string;
      category: string;
      severity: string;
      message: string;
      details?: string;
      rowNumber?: number;
      columnName?: string;
      value?: string;
      suggestion?: string;
    }>>(),
    warnings: jsonb("warnings").$type<Array<{
      code: string;
      category: string;
      severity: string;
      message: string;
      details?: string;
      rowNumber?: number;
      columnName?: string;
      value?: string;
      suggestion?: string;
    }>>(),
    // Unmatched franchisee details
    unmatchedFranchiseeSummary: jsonb("unmatched_franchisee_summary").$type<Array<{
      name: string;
      occurrences: number;
      rowNumbers: number[];
      totalAmount: number;
      suggestedMatches?: Array<{
        franchiseeName: string;
        franchiseeId: string;
        confidence: number;
      }>;
    }>>(),
    // Processing duration
    processingDurationMs: integer("processing_duration_ms"),
    // User context
    processedBy: text("processed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    processedByName: text("processed_by_name"),
    processedByEmail: text("processed_by_email"),
    // Additional metadata
    metadata: jsonb("metadata"),
    // Timestamps
    processedAt: timestamp("processed_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_file_processing_log_supplier").on(table.supplierId),
    index("idx_file_processing_log_status").on(table.status),
    index("idx_file_processing_log_processed_at").on(table.processedAt),
    index("idx_file_processing_log_processed_by").on(table.processedBy),
    index("idx_file_processing_log_created_at").on(table.createdAt),
  ]
);

// File Processing Log relations
export const fileProcessingLogRelations = relations(fileProcessingLog, ({ one }) => ({
  supplier: one(supplier, {
    fields: [fileProcessingLog.supplierId],
    references: [supplier.id],
  }),
  processedByUser: one(user, {
    fields: [fileProcessingLog.processedBy],
    references: [user.id],
  }),
}));

// File Processing Log types
export type FileProcessingLog = typeof fileProcessingLog.$inferSelect;
export type CreateFileProcessingLogData = typeof fileProcessingLog.$inferInsert;
export type FileProcessingStatus = (typeof fileProcessingStatusEnum.enumValues)[number];
export type FileProcessingErrorCategory = (typeof fileProcessingErrorCategoryEnum.enumValues)[number];

// ============================================================================
// CONTACTS TABLE
// ============================================================================

// Contacts table - General contacts for franchisees and brands
export const contact = pgTable(
  "contact",
  {
    id: text("id").primaryKey(),
    // קישור לזכיין (אופציונלי - יכול להיות null לאנשי קשר ברמת מותג)
    franchiseeId: text("franchisee_id").references(() => franchisee.id, {
      onDelete: "cascade",
    }),
    // קישור למותג (אופציונלי - לאנשי קשר ברמת רשת)
    brandId: text("brand_id").references(() => brand.id, {
      onDelete: "cascade",
    }),
    // פרטי איש קשר
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    // תפקיד
    role: contactRoleEnum("role")
      .$default(() => "other")
      .notNull(),
    // האם איש קשר ראשי
    isPrimary: boolean("is_primary")
      .$default(() => false)
      .notNull(),
    // הערות
    notes: text("notes"),
    // אחוז בעלות (רלוונטי רק לתפקיד owner)
    ownershipPercentage: decimal("ownership_percentage", { precision: 5, scale: 2 }),
    // סטטוס
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    // Audit
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_contact_franchisee").on(table.franchiseeId),
    index("idx_contact_brand").on(table.brandId),
    index("idx_contact_role").on(table.role),
    index("idx_contact_is_active").on(table.isActive),
  ]
);

// Contact relations
export const contactRelations = relations(contact, ({ one }) => ({
  franchisee: one(franchisee, {
    fields: [contact.franchiseeId],
    references: [franchisee.id],
  }),
  brand: one(brand, {
    fields: [contact.brandId],
    references: [brand.id],
  }),
  createdByUser: one(user, {
    fields: [contact.createdBy],
    references: [user.id],
  }),
}));

// Contact types
export type Contact = typeof contact.$inferSelect;
export type CreateContactData = typeof contact.$inferInsert;
export type UpdateContactData = Partial<Omit<CreateContactData, "id" | "createdAt">>;
export type ContactRole = (typeof contactRoleEnum.enumValues)[number];

// ============================================================================
// STAFF CONTACTS TABLE (HQ/Management Staff Directory)
// ============================================================================

export const staffRoleEnum = pgEnum("staff_role", [
  "back_office",   // בק אופיס
  "consultant",    // יועצים
  "owner",         // בעלים
  "chain_chef",    // שף רשת
  "brand_manager", // מנהל מותג
]);

export const staffContact = pgTable(
  "staff_contact",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    role: staffRoleEnum("role").notNull(),
    // null = group-level ("מינה טומאי גרופ"), otherwise brand-specific
    brandId: text("brand_id").references(() => brand.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active")
      .$default(() => true)
      .notNull(),
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_staff_contact_brand").on(table.brandId),
    index("idx_staff_contact_role").on(table.role),
    index("idx_staff_contact_is_active").on(table.isActive),
  ]
);

// Staff contact relations
export const staffContactRelations = relations(staffContact, ({ one }) => ({
  brand: one(brand, {
    fields: [staffContact.brandId],
    references: [brand.id],
  }),
  createdByUser: one(user, {
    fields: [staffContact.createdBy],
    references: [user.id],
  }),
}));

// Staff contact types
export type StaffContact = typeof staffContact.$inferSelect;
export type CreateStaffContactData = typeof staffContact.$inferInsert;
export type UpdateStaffContactData = Partial<Omit<CreateStaffContactData, "id" | "createdAt">>;
export type StaffRole = (typeof staffRoleEnum.enumValues)[number];

// ============================================================================
// CLIENT TABLES (Client/Platform Management Module)
// ============================================================================

export const client = pgTable(
  "client",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    companyId: text("company_id"),
    email: text("email"),
    contactName: text("contact_name"),
    hashavshevetName: text("hashavshevet_name"),
    // New fields for reconciliation module
    code: text("code"), // Unique client code e.g. "CIBUS", "TENBIS" (for parser registry)
    parserCode: text("parser_code"), // Nullable override, defaults to code
    hashavshevetCode: text("hashavshevet_code"), // Account key for Hashavshevet export
    // Per-brand override for the Hashavshevet account name. Key = brand.id (UUID),
    // value = name to use when exporting a row that belongs to a franchisee of that brand.
    // Falls back to hashavshevetCode / hashavshevetName / name when a brand has no entry.
    hashavshevetByBrand: jsonb("hashavshevet_by_brand").$type<
      Record<string, string>
    >(),
    // Hashavshevet "item key" (מפתח פריט) for the client-invoices export.
    // Lets a client override the default "ארוחות" (e.g. LATABLEMARK → "ארוחותש").
    // Resolution: hashavshevetItemKeyByBrand[brandId] → hashavshevetItemKey →
    // franchisee.hashavshevetRevenueAccount → default "ארוחות".
    hashavshevetItemKey: text("hashavshevet_item_key"),
    // Per-brand override for the Hashavshevet item key. Key = brand.id (UUID),
    // value = item key to use when exporting a row of a franchisee of that brand.
    // Falls back to hashavshevetItemKey when a brand has no entry.
    hashavshevetItemKeyByBrand: jsonb("hashavshevet_item_key_by_brand").$type<
      Record<string, string>
    >(),
    paymentTerms: text("payment_terms"), // תנאי תשלום מול הלקוח, טקסט חופשי
    fileFormat: text("file_format"), // Expected file format: "pdf", "excel", "csv"
    gmailSearchQuery: text("gmail_search_query"), // Gmail API search query for auto-fetch
    gmailSenderEmail: text("gmail_sender_email"), // Sender email for verification
    tabitColumnNames: jsonb("tabit_column_names").$type<string[]>(), // Tabit pivot table column names mapped to this client
    posTerminalCommission: decimal("pos_terminal_commission", {
      precision: 5,
      scale: 2,
    }),
    dineInCommission: decimal("dine_in_commission", {
      precision: 5,
      scale: 2,
    }),
    deliveryCommission: decimal("delivery_commission", {
      precision: 5,
      scale: 2,
    }),
    takeawayCommission: decimal("takeaway_commission", {
      precision: 5,
      scale: 2,
    }),
    eventsCommission: decimal("events_commission", {
      precision: 5,
      scale: 2,
    }),
    additionalBenefits: text("additional_benefits"),
    invoiceGeneration: boolean("invoice_generation")
      .notNull()
      .$default(() => false),
    journalEntryGeneration: boolean("journal_entry_generation")
      .notNull()
      .$default(() => false),
    notes: text("notes"),
    isActive: boolean("is_active")
      .notNull()
      .$default(() => true),
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_client_is_active").on(table.isActive),
    index("idx_client_name").on(table.name),
    uniqueIndex("idx_client_code").on(table.code),
  ]
);

export const clientFranchisee = pgTable(
  "client_franchisee",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clientId: text("client_id")
      .notNull()
      .references(() => client.id, { onDelete: "cascade" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("idx_client_franchisee_client").on(table.clientId),
    index("idx_client_franchisee_franchisee").on(table.franchiseeId),
    uniqueIndex("idx_client_franchisee_unique").on(
      table.clientId,
      table.franchiseeId
    ),
  ]
);

// Client relations
export const clientRelations = relations(client, ({ many, one }) => ({
  clientFranchisees: many(clientFranchisee),
  createdByUser: one(user, {
    fields: [client.createdBy],
    references: [user.id],
  }),
}));

export const clientFranchiseeRelations = relations(
  clientFranchisee,
  ({ one }) => ({
    client: one(client, {
      fields: [clientFranchisee.clientId],
      references: [client.id],
    }),
    franchisee: one(franchisee, {
      fields: [clientFranchisee.franchiseeId],
      references: [franchisee.id],
    }),
  })
);

// Client types
export type Client = typeof client.$inferSelect;
export type CreateClientData = typeof client.$inferInsert;
export type UpdateClientData = Partial<
  Omit<CreateClientData, "id" | "createdAt">
>;
export type ClientFranchisee = typeof clientFranchisee.$inferSelect;

// ============================================================================
// CLIENT DOCUMENT & RECONCILIATION TABLES
// ============================================================================

// Client Document table - tracks all documents (client reports + Tabit reports)
/**
 * One source file's contribution to a client_document.
 *
 * `client_document` holds a single client_report per (client, franchisee,
 * period). Platforms normally bill that way — one report per branch per
 * month — so the parent row IS the month, and every consumer reads it
 * directly.
 *
 * Wolt broke that in July 2026 by splitting קינג קונג מוצקין's month into two
 * payouts. The second file hit the overwrite guard and was parked, leaving
 * ₪97,869 stored against a real ₪212,273.
 *
 * Parts keep the parent row intact: when a second file covers a DIFFERENT
 * window of the same month, it is recorded here and the parent's totals
 * become the sum of its parts. Downstream code is untouched — it still reads
 * one row per slot, now holding the whole month. Overlapping windows are NOT
 * merged: that is the same money twice, and stays a conflict for a human.
 *
 * A document with a single source file has no part rows; parts appear only
 * once a month actually arrives in pieces.
 */
export const clientDocumentPart = pgTable(
  "client_document_part",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clientDocumentId: text("client_document_id")
      .notNull()
      .references(() => clientDocument.id, { onDelete: "cascade" }),
    originalFileName: text("original_file_name").notNull(),
    fileUrl: text("file_url"),
    /** Coverage window, YYYY-MM-DD. Parts of one document must not overlap. */
    coverageStart: date("coverage_start").notNull(),
    coverageEnd: date("coverage_end").notNull(),
    totalAmount: decimal("total_amount", { precision: 12, scale: 2 }),
    commissionAmount: decimal("commission_amount", { precision: 12, scale: 2 }),
    gmailMessageId: text("gmail_message_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idx_client_doc_part_unique").on(
      table.clientDocumentId,
      table.coverageStart,
      table.coverageEnd,
    ),
    index("idx_client_doc_part_doc").on(table.clientDocumentId),
  ],
);

export type ClientDocumentPart = typeof clientDocumentPart.$inferSelect;

export const clientDocument = pgTable(
  "client_document",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clientId: text("client_id").references(() => client.id, {
      onDelete: "set null",
    }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    documentType: clientDocumentTypeEnum("document_type").notNull(),
    source: clientDocumentSourceEnum("source").notNull(),
    // File info
    originalFileName: text("original_file_name").notNull(),
    fileUrl: text("file_url"),
    fileSize: integer("file_size"),
    mimeType: text("mime_type"),
    // Period
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    // Processing
    processingStatus: uploadedFileReviewStatusEnum("processing_status")
      .$default(() => "pending")
      .notNull(),
    processingResult: jsonb("processing_result"),
    ocrResult: jsonb("ocr_result"),
    // Parsed amounts (denormalized for quick queries)
    totalAmount: decimal("total_amount", { precision: 12, scale: 2 }),
    commissionAmount: decimal("commission_amount", { precision: 12, scale: 2 }),
    commissionRate: decimal("commission_rate", { precision: 5, scale: 2 }),
    netAmount: decimal("net_amount", { precision: 12, scale: 2 }),
    // Invoice number extracted by parser (used for Hashavshevet journal export)
    invoiceNumber: text("invoice_number"),
    // Israeli tax allocation number (מספר הקצאה) — 9 digits, required on
    // invoices over the threshold (₪10,000 today, dropping to ₪5,000).
    // Extracted by invoice parsers and surfaced in the Hashavshevet journal export.
    allocationNumber: text("allocation_number"),
    // Email tracking
    gmailMessageId: text("gmail_message_id"),
    // Review
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),
    // Audit
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_client_doc_client").on(table.clientId),
    index("idx_client_doc_franchisee").on(table.franchiseeId),
    index("idx_client_doc_period").on(table.periodMonth, table.periodYear),
    index("idx_client_doc_type").on(table.documentType),
    index("idx_client_doc_status").on(table.processingStatus),
    index("idx_client_doc_created").on(table.createdAt),
    // Partial unique constraints that back the inbound-email dedup + the
    // per-(client, franchisee, period) overwrite guard. These existed in
    // production (added via direct SQL) but were undeclared here — a fresh DB
    // built from this schema would silently lack them. Match production exactly.
    uniqueIndex("idx_client_doc_gmail_msg")
      .on(table.gmailMessageId)
      .where(sql`${table.gmailMessageId} IS NOT NULL`),
    uniqueIndex("idx_client_doc_unique_report")
      .on(table.clientId, table.franchiseeId, table.periodMonth, table.periodYear)
      .where(sql`${table.documentType} = 'client_report'`),
    uniqueIndex("idx_client_doc_unique_tabit")
      .on(table.clientId, table.franchiseeId, table.periodMonth, table.periodYear)
      .where(sql`${table.documentType} = 'tabit_report'`),
    uniqueIndex("idx_client_doc_unique_invoice")
      .on(table.clientId, table.franchiseeId, table.periodMonth, table.periodYear)
      .where(sql`${table.documentType} = 'commission_invoice'`),
  ]
);

// Client Reconciliation Session table
export const clientReconciliationSession = pgTable(
  "client_reconciliation_session",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clientId: text("client_id")
      .notNull()
      .references(() => client.id, { onDelete: "cascade" }),
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    status: reconciliationSessionStatusEnum("status")
      .$default(() => "in_progress")
      .notNull(),
    // Statistics
    totalFranchisees: integer("total_franchisees")
      .$default(() => 0)
      .notNull(),
    matchedCount: integer("matched_count")
      .$default(() => 0)
      .notNull(),
    needsReviewCount: integer("needs_review_count")
      .$default(() => 0)
      .notNull(),
    approvedCount: integer("approved_count")
      .$default(() => 0)
      .notNull(),
    // Totals
    totalClientAmount: decimal("total_client_amount", { precision: 12, scale: 2 }),
    totalTabitAmount: decimal("total_tabit_amount", { precision: 12, scale: 2 }),
    totalDifference: decimal("total_difference", { precision: 12, scale: 2 }),
    // Approval
    fileApprovedAt: timestamp("file_approved_at"),
    fileApprovedBy: text("file_approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    fileRejectionReason: text("file_rejection_reason"),
    // Audit
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_client_recon_session_client").on(table.clientId),
    index("idx_client_recon_session_status").on(table.status),
    index("idx_client_recon_session_period").on(table.periodMonth, table.periodYear),
    uniqueIndex("idx_client_recon_session_unique").on(
      table.clientId,
      table.periodMonth,
      table.periodYear
    ),
  ]
);

// Client Reconciliation Comparison table
export const clientReconciliationComparison = pgTable(
  "client_reconciliation_comparison",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sessionId: text("session_id")
      .notNull()
      .references(() => clientReconciliationSession.id, { onDelete: "cascade" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    // Document references
    clientDocumentId: text("client_document_id").references(() => clientDocument.id, {
      onDelete: "set null",
    }),
    tabitDocumentId: text("tabit_document_id").references(() => clientDocument.id, {
      onDelete: "set null",
    }),
    // Amounts
    clientAmount: decimal("client_amount", { precision: 12, scale: 2 }),
    tabitAmount: decimal("tabit_amount", { precision: 12, scale: 2 }),
    difference: decimal("difference", { precision: 12, scale: 2 }),
    absoluteDifference: decimal("absolute_difference", { precision: 12, scale: 2 }),
    // Commission validation
    expectedCommissionRate: decimal("expected_commission_rate", { precision: 5, scale: 2 }),
    actualCommissionRate: decimal("actual_commission_rate", { precision: 5, scale: 2 }),
    commissionAmount: decimal("commission_amount", { precision: 12, scale: 2 }),
    netAmount: decimal("net_amount", { precision: 12, scale: 2 }),
    // Status
    status: reconciliationComparisonStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // Review
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),
    notes: text("notes"),
  },
  (table) => [
    index("idx_client_recon_comp_session").on(table.sessionId),
    index("idx_client_recon_comp_franchisee").on(table.franchiseeId),
    index("idx_client_recon_comp_status").on(table.status),
    uniqueIndex("idx_client_recon_comp_unique").on(table.sessionId, table.franchiseeId),
  ]
);

// Client Reconciliation Approval table
// Persists per-(client, franchisee, period) approvals for the by-franchisee
// reconciliation view. Unlike clientReconciliationComparison, which is tied to
// a session, these approvals reference the computed by-franchisee grid directly.
export const clientReconciliationApproval = pgTable(
  "client_reconciliation_approval",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clientId: text("client_id")
      .notNull()
      .references(() => client.id, { onDelete: "cascade" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    // Nullable: a row may exist for a note-only entry (no approval yet).
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at")
      .notNull()
      .$defaultFn(() => new Date()),
    notes: text("notes"),
  },
  (table) => [
    uniqueIndex("client_reconciliation_approval_unq").on(
      table.clientId,
      table.franchiseeId,
      table.periodMonth,
      table.periodYear
    ),
    index("idx_client_reconciliation_approval_franchisee_period").on(
      table.franchiseeId,
      table.periodMonth,
      table.periodYear
    ),
  ]
);

// Gmail Sync Log table
export const gmailSyncLog = pgTable(
  "gmail_sync_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    runStartedAt: timestamp("run_started_at")
      .notNull()
      .$defaultFn(() => new Date()),
    runCompletedAt: timestamp("run_completed_at"),
    status: gmailSyncStatusEnum("status")
      .$default(() => "running")
      .notNull(),
    // Stats
    messagesScanned: integer("messages_scanned")
      .$default(() => 0)
      .notNull(),
    documentsCreated: integer("documents_created")
      .$default(() => 0)
      .notNull(),
    duplicatesSkipped: integer("duplicates_skipped")
      .$default(() => 0)
      .notNull(),
    errorCount: integer("error_count")
      .$default(() => 0)
      .notNull(),
    // Error details
    errorDetails: jsonb("error_details"),
    // Diagnostics (added 2026-05-03 to investigate Wolt failures)
    emailId: text("email_id"),
    fromAddress: text("from_address"),
    toAddresses: jsonb("to_addresses"),
    subject: text("subject"),
    clientCode: text("client_code"),
    identifiedBy: text("identified_by"),
    rawAttachments: jsonb("raw_attachments"),
    rawAttachmentCount: integer("raw_attachment_count"),
    filteredAttachmentCount: integer("filtered_attachment_count"),
    bodyExcerpt: text("body_excerpt"),
    // Audit
    triggeredBy: text("triggered_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("idx_gmail_sync_log_status").on(table.status),
    index("idx_gmail_sync_log_created").on(table.createdAt),
    index("idx_gmail_sync_log_email_id").on(table.emailId),
    index("idx_gmail_sync_log_client_code").on(table.clientCode),
  ]
);

// ---- Client Document Relations ----

export const clientDocumentRelations = relations(clientDocument, ({ one }) => ({
  client: one(client, {
    fields: [clientDocument.clientId],
    references: [client.id],
  }),
  franchisee: one(franchisee, {
    fields: [clientDocument.franchiseeId],
    references: [franchisee.id],
  }),
  reviewedByUser: one(user, {
    fields: [clientDocument.reviewedBy],
    references: [user.id],
    relationName: "reviewedClientDocuments",
  }),
  createdByUser: one(user, {
    fields: [clientDocument.createdBy],
    references: [user.id],
    relationName: "createdClientDocuments",
  }),
}));

// ---- Client Reconciliation Session Relations ----

export const clientReconciliationSessionRelations = relations(
  clientReconciliationSession,
  ({ one, many }) => ({
    client: one(client, {
      fields: [clientReconciliationSession.clientId],
      references: [client.id],
    }),
    comparisons: many(clientReconciliationComparison),
    approvedByUser: one(user, {
      fields: [clientReconciliationSession.fileApprovedBy],
      references: [user.id],
      relationName: "approvedClientReconciliationSessions",
    }),
    createdByUser: one(user, {
      fields: [clientReconciliationSession.createdBy],
      references: [user.id],
      relationName: "createdClientReconciliationSessions",
    }),
  })
);

// ---- Client Reconciliation Comparison Relations ----

export const clientReconciliationComparisonRelations = relations(
  clientReconciliationComparison,
  ({ one }) => ({
    session: one(clientReconciliationSession, {
      fields: [clientReconciliationComparison.sessionId],
      references: [clientReconciliationSession.id],
    }),
    franchisee: one(franchisee, {
      fields: [clientReconciliationComparison.franchiseeId],
      references: [franchisee.id],
    }),
    clientDocumentRef: one(clientDocument, {
      fields: [clientReconciliationComparison.clientDocumentId],
      references: [clientDocument.id],
      relationName: "clientDocComparisons",
    }),
    tabitDocumentRef: one(clientDocument, {
      fields: [clientReconciliationComparison.tabitDocumentId],
      references: [clientDocument.id],
      relationName: "tabitDocComparisons",
    }),
    reviewedByUser: one(user, {
      fields: [clientReconciliationComparison.reviewedBy],
      references: [user.id],
    }),
  })
);

// ---- Gmail Sync Log Relations ----

export const gmailSyncLogRelations = relations(gmailSyncLog, ({ one }) => ({
  triggeredByUser: one(user, {
    fields: [gmailSyncLog.triggeredBy],
    references: [user.id],
  }),
}));

// ============================================================================
// INBOUND REVIEW QUEUE (Layer 2 of inbound-pipeline overhaul, 2026-05-10)
// ============================================================================
//
// One row per inbound email processed by /api/clients/email-inbound.
// Captures the resolver's proposal (franchisee + doc-type + confidence +
// alternatives) and the outcome (auto_committed | failed | needs_review)
// so the admin UI can render every inbound event without scraping
// gmail_sync_log.error_details. See drizzle/0064_inbound_review_queue.sql
// for the SQL definition.
//
// Status taxonomy (currently used):
//   - auto_committed : Layer 1 acceptance gate passed; client_document was
//                      created. Normal happy path.
//   - failed         : resolver rejected (no_match / low_confidence /
//                      ambiguous) — no client_document created.
//   - needs_review   : reserved for Layer 2b. Will replace `failed` once the
//                      review modal is wired.

export const inboundReviewQueue = pgTable(
  "inbound_review_queue",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),

    gmailSyncLogId: text("gmail_sync_log_id").references(() => gmailSyncLog.id, {
      onDelete: "set null",
    }),
    gmailMessageId: text("gmail_message_id"),
    emailSubject: text("email_subject"),
    emailFrom: text("email_from"),
    emailReceivedAt: timestamp("email_received_at"),

    clientId: text("client_id").references(() => client.id, {
      onDelete: "set null",
    }),
    clientCode: text("client_code"),

    proposedFranchiseeId: text("proposed_franchisee_id").references(
      () => franchisee.id,
      { onDelete: "set null" },
    ),
    proposedFranchiseeName: text("proposed_franchisee_name"),
    franchiseeConfidence: decimal("franchisee_confidence", {
      precision: 4,
      scale: 3,
    }),
    franchiseeAlternatives: jsonb("franchisee_alternatives").$type<
      Array<{ id: string; name: string; confidence: number }>
    >(),
    resolutionStrategy: text("resolution_strategy"),

    proposedDocumentType: text("proposed_document_type"),
    docTypeSource: text("doc_type_source"),

    // Layer 2b: file context for failed-row recovery. Upload happens
    // ALWAYS (success or failure) so an admin can confirm with a different
    // franchisee from the inbox UI without re-fetching the email from
    // Resend (whose attachment retention is ~7 days).
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    mimeType: text("mime_type"),
    fileSize: integer("file_size"),
    parsedData: jsonb("parsed_data"),
    periodMonth: integer("period_month"),
    periodYear: integer("period_year"),

    status: text("status").notNull(),
    failureReason: text("failure_reason"),
    committedClientDocumentId: text("committed_client_document_id").references(
      () => clientDocument.id,
      { onDelete: "set null" },
    ),

    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),

    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("inbound_review_queue_created_at_idx").on(table.createdAt),
    index("inbound_review_queue_status_idx").on(table.status),
    index("inbound_review_queue_client_code_idx").on(table.clientCode),
    index("inbound_review_queue_committed_client_document_id_idx").on(
      table.committedClientDocumentId,
    ),
  ],
);

export type InboundReviewQueue = typeof inboundReviewQueue.$inferSelect;
export type CreateInboundReviewQueueData = typeof inboundReviewQueue.$inferInsert;
export type InboundReviewStatus =
  | "auto_committed"
  | "failed"
  | "needs_review"
  | "rejected";

// ---- Client Document & Reconciliation Types ----

export type ClientDocument = typeof clientDocument.$inferSelect;
export type CreateClientDocumentData = typeof clientDocument.$inferInsert;
export type UpdateClientDocumentData = Partial<Omit<CreateClientDocumentData, "id" | "createdAt">>;
export type ClientDocumentType = (typeof clientDocumentTypeEnum.enumValues)[number];
export type ClientDocumentSource = (typeof clientDocumentSourceEnum.enumValues)[number];

export type ClientReconciliationSession = typeof clientReconciliationSession.$inferSelect;
export type CreateClientReconciliationSessionData = typeof clientReconciliationSession.$inferInsert;
export type UpdateClientReconciliationSessionData = Partial<
  Omit<CreateClientReconciliationSessionData, "id" | "createdAt">
>;

export type ClientReconciliationComparison = typeof clientReconciliationComparison.$inferSelect;
export type CreateClientReconciliationComparisonData = typeof clientReconciliationComparison.$inferInsert;
export type UpdateClientReconciliationComparisonData = Partial<
  Omit<CreateClientReconciliationComparisonData, "id">
>;

export type GmailSyncLog = typeof gmailSyncLog.$inferSelect;
export type CreateGmailSyncLogData = typeof gmailSyncLog.$inferInsert;
export type GmailSyncStatus = (typeof gmailSyncStatusEnum.enumValues)[number];

// ============================================================================
// RECONCILIATION V2 TABLES (Supplier Reconciliation Module)
// ============================================================================

// Reconciliation Session table - Main session for supplier vs franchisee comparison
export const reconciliationSession = pgTable(
  "reconciliation_session",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    supplierFileId: text("supplier_file_id")
      .references(() => supplierFileUpload.id, { onDelete: "set null" }),
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    status: reconciliationSessionStatusEnum("status")
      .$default(() => "in_progress")
      .notNull(),
    // Statistics
    totalFranchisees: integer("total_franchisees")
      .$default(() => 0)
      .notNull(),
    matchedCount: integer("matched_count")
      .$default(() => 0)
      .notNull(),
    needsReviewCount: integer("needs_review_count")
      .$default(() => 0)
      .notNull(),
    approvedCount: integer("approved_count")
      .$default(() => 0)
      .notNull(),
    toReviewQueueCount: integer("to_review_queue_count")
      .$default(() => 0)
      .notNull(),
    // Totals
    totalSupplierAmount: decimal("total_supplier_amount", { precision: 12, scale: 2 }),
    totalFranchiseeAmount: decimal("total_franchisee_amount", { precision: 12, scale: 2 }),
    totalDifference: decimal("total_difference", { precision: 12, scale: 2 }),
    // File approval/rejection
    fileRejectionReason: text("file_rejection_reason"),
    fileApprovedAt: timestamp("file_approved_at"),
    fileApprovedBy: text("file_approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    // Run versioning: Match-All clones the active session into a new run and archives the source.
    runNumber: integer("run_number").$default(() => 1).notNull(),
    parentSessionId: text("parent_session_id"),
    archivedAt: timestamp("archived_at"),
    // Set when a newer supplier file or BKMV upload landed for this supplier+period
    // AFTER the session was built, so its stored amounts are out of date. The UI
    // surfaces a "rebuild" prompt; rebuilding archives this run and creates a fresh one.
    staleAt: timestamp("stale_at"),
    // Audit
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
    updatedAt: timestamp("updated_at")
      .$defaultFn(() => new Date())
      .notNull(),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("idx_reconciliation_session_supplier").on(table.supplierId),
    index("idx_reconciliation_session_supplier_file").on(table.supplierFileId),
    index("idx_reconciliation_session_period").on(table.periodStartDate, table.periodEndDate),
    index("idx_reconciliation_session_status").on(table.status),
    index("idx_reconciliation_session_created_at").on(table.createdAt),
    // Unique constraint for (supplier, period, run_number) — allows multiple runs per period
    uniqueIndex("idx_reconciliation_session_unique_run").on(
      table.supplierId,
      table.periodStartDate,
      table.periodEndDate,
      table.runNumber
    ),
  ]
);

// Reconciliation Comparison table - Individual comparison rows
export const reconciliationComparison = pgTable(
  "reconciliation_comparison",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    sessionId: text("session_id")
      .notNull()
      .references(() => reconciliationSession.id, { onDelete: "cascade" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "restrict" }),
    // Amounts
    supplierAmount: decimal("supplier_amount", { precision: 12, scale: 2 }).notNull(),
    franchiseeAmount: decimal("franchisee_amount", { precision: 12, scale: 2 }).notNull(),
    difference: decimal("difference", { precision: 12, scale: 2 }).notNull(),
    absoluteDifference: decimal("absolute_difference", { precision: 12, scale: 2 }).notNull(),
    // Original name from supplier file (for reference)
    supplierOriginalName: text("supplier_original_name"),
    // Reference to franchisee's BKMVDATA file
    franchiseeFileId: text("franchisee_file_id").references(() => uploadedFile.id, {
      onDelete: "set null",
    }),
    // Status
    status: reconciliationComparisonStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // Review info
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at"),
    reviewNotes: text("review_notes"),
    // Free-form user notes (separate from review workflow notes)
    notes: text("notes"),
  },
  (table) => [
    index("idx_reconciliation_comparison_session").on(table.sessionId),
    index("idx_reconciliation_comparison_franchisee").on(table.franchiseeId),
    index("idx_reconciliation_comparison_status").on(table.status),
    // Unique constraint for session + franchisee
    uniqueIndex("idx_reconciliation_comparison_unique").on(table.sessionId, table.franchiseeId),
  ]
);

// Reconciliation Review Queue table - Items flagged for review
export const reconciliationReviewQueue = pgTable(
  "reconciliation_review_queue",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    comparisonId: text("comparison_id")
      .notNull()
      .references(() => reconciliationComparison.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => reconciliationSession.id, { onDelete: "cascade" }),
    // Denormalized fields for quick access without joins
    supplierId: text("supplier_id").notNull(),
    supplierName: text("supplier_name").notNull(),
    franchiseeId: text("franchisee_id").notNull(),
    franchiseeName: text("franchisee_name").notNull(),
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    supplierAmount: decimal("supplier_amount", { precision: 12, scale: 2 }).notNull(),
    franchiseeAmount: decimal("franchisee_amount", { precision: 12, scale: 2 }).notNull(),
    difference: decimal("difference", { precision: 12, scale: 2 }).notNull(),
    // Status
    status: reconciliationReviewQueueStatusEnum("status")
      .$default(() => "pending")
      .notNull(),
    // Resolution
    resolvedBy: text("resolved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at"),
    resolutionNotes: text("resolution_notes"),
    // Timestamps
    createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
  },
  (table) => [
    index("idx_reconciliation_review_queue_comparison").on(table.comparisonId),
    index("idx_reconciliation_review_queue_session").on(table.sessionId),
    index("idx_reconciliation_review_queue_status").on(table.status),
    index("idx_reconciliation_review_queue_created_at").on(table.createdAt),
    // Unique constraint for comparison to prevent duplicate queue entries
    uniqueIndex("idx_reconciliation_review_queue_unique").on(table.comparisonId),
  ]
);

// Reconciliation Session relations
export const reconciliationSessionRelations = relations(reconciliationSession, ({ one, many }) => ({
  supplier: one(supplier, {
    fields: [reconciliationSession.supplierId],
    references: [supplier.id],
  }),
  supplierFile: one(supplierFileUpload, {
    fields: [reconciliationSession.supplierFileId],
    references: [supplierFileUpload.id],
  }),
  comparisons: many(reconciliationComparison),
  reviewQueueItems: many(reconciliationReviewQueue),
  approvedByUser: one(user, {
    fields: [reconciliationSession.fileApprovedBy],
    references: [user.id],
    relationName: "approvedReconciliationSessions",
  }),
  createdByUser: one(user, {
    fields: [reconciliationSession.createdBy],
    references: [user.id],
    relationName: "createdReconciliationSessions",
  }),
}));

// Reconciliation Comparison relations
export const reconciliationComparisonRelations = relations(reconciliationComparison, ({ one }) => ({
  session: one(reconciliationSession, {
    fields: [reconciliationComparison.sessionId],
    references: [reconciliationSession.id],
  }),
  franchisee: one(franchisee, {
    fields: [reconciliationComparison.franchiseeId],
    references: [franchisee.id],
  }),
  franchiseeFile: one(uploadedFile, {
    fields: [reconciliationComparison.franchiseeFileId],
    references: [uploadedFile.id],
  }),
  reviewedByUser: one(user, {
    fields: [reconciliationComparison.reviewedBy],
    references: [user.id],
  }),
}));

// Reconciliation Review Queue relations
export const reconciliationReviewQueueRelations = relations(reconciliationReviewQueue, ({ one }) => ({
  comparison: one(reconciliationComparison, {
    fields: [reconciliationReviewQueue.comparisonId],
    references: [reconciliationComparison.id],
  }),
  session: one(reconciliationSession, {
    fields: [reconciliationReviewQueue.sessionId],
    references: [reconciliationSession.id],
  }),
  resolvedByUser: one(user, {
    fields: [reconciliationReviewQueue.resolvedBy],
    references: [user.id],
  }),
}));

// Reconciliation Session types
export type ReconciliationSession = typeof reconciliationSession.$inferSelect;
export type CreateReconciliationSessionData = typeof reconciliationSession.$inferInsert;
export type UpdateReconciliationSessionData = Partial<Omit<CreateReconciliationSessionData, "id" | "createdAt">>;
export type ReconciliationSessionStatus = (typeof reconciliationSessionStatusEnum.enumValues)[number];

// Reconciliation Comparison types
export type ReconciliationComparison = typeof reconciliationComparison.$inferSelect;
export type CreateReconciliationComparisonData = typeof reconciliationComparison.$inferInsert;
export type UpdateReconciliationComparisonData = Partial<Omit<CreateReconciliationComparisonData, "id">>;
export type ReconciliationComparisonStatus = (typeof reconciliationComparisonStatusEnum.enumValues)[number];

// Reconciliation Review Queue types
export type ReconciliationReviewQueue = typeof reconciliationReviewQueue.$inferSelect;
export type CreateReconciliationReviewQueueData = typeof reconciliationReviewQueue.$inferInsert;
export type ReconciliationReviewQueueStatus = (typeof reconciliationReviewQueueStatusEnum.enumValues)[number];

// ============================================================================
// OCCASIONAL CLIENTS
// Tabit columns that don't map to a registered client. Registered globally by
// (trimmed, lowercased) column name. When the user fills in hashavshevetCode /
// hashavshevetName, they'll be included in the client-invoices Hashavshevet
// export for the franchisee that generated them.
// ============================================================================

export const occasionalClient = pgTable(
  "occasional_client",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Display name (trimmed, case-preserved) — what the user sees
    tabitColumnName: text("tabit_column_name").notNull(),
    // Matching key (trim + toLowerCase) — unique across the registry
    tabitColumnKey: text("tabit_column_key").notNull(),
    // Free-text account key used in the Hashavshevet export's "מפתח חשבון"
    // column. Falls back to tabitColumnName when empty.
    hashavshevetName: text("hashavshevet_name"),
    ignored: boolean("ignored")
      .notNull()
      .$default(() => false),
    firstSeenPeriodMonth: integer("first_seen_period_month"),
    firstSeenPeriodYear: integer("first_seen_period_year"),
    firstSeenAt: timestamp("first_seen_at")
      .notNull()
      .$defaultFn(() => new Date()),
    notes: text("notes"),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("idx_occasional_client_key").on(table.tabitColumnKey),
    index("idx_occasional_client_ignored").on(table.ignored),
  ]
);

export const occasionalClientDocument = pgTable(
  "occasional_client_document",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    occasionalClientId: text("occasional_client_id")
      .notNull()
      .references(() => occasionalClient.id, { onDelete: "cascade" }),
    franchiseeId: text("franchisee_id")
      .notNull()
      .references(() => franchisee.id, { onDelete: "cascade" }),
    periodMonth: integer("period_month").notNull(),
    periodYear: integer("period_year").notNull(),
    totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull(),
    sourceTabitFileUrl: text("source_tabit_file_url"),
    sourceTabitFileName: text("source_tabit_file_name"),
    createdAt: timestamp("created_at")
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("idx_occ_client_doc_uniq").on(
      table.occasionalClientId,
      table.franchiseeId,
      table.periodMonth,
      table.periodYear
    ),
    index("idx_occ_client_doc_franchisee_period").on(
      table.franchiseeId,
      table.periodYear,
      table.periodMonth
    ),
  ]
);

export const occasionalClientRelations = relations(
  occasionalClient,
  ({ many }) => ({
    documents: many(occasionalClientDocument),
  })
);

export const occasionalClientDocumentRelations = relations(
  occasionalClientDocument,
  ({ one }) => ({
    occasionalClient: one(occasionalClient, {
      fields: [occasionalClientDocument.occasionalClientId],
      references: [occasionalClient.id],
    }),
    franchisee: one(franchisee, {
      fields: [occasionalClientDocument.franchiseeId],
      references: [franchisee.id],
    }),
  })
);

export type OccasionalClient = typeof occasionalClient.$inferSelect;
export type CreateOccasionalClientData = typeof occasionalClient.$inferInsert;
export type UpdateOccasionalClientData = Partial<
  Omit<CreateOccasionalClientData, "id" | "tabitColumnKey" | "createdAt">
>;

export type OccasionalClientDocument =
  typeof occasionalClientDocument.$inferSelect;
export type CreateOccasionalClientDocumentData =
  typeof occasionalClientDocument.$inferInsert;

// ============================================================================
// HASHAVSHEVET API SEND (H-Connect)
// ============================================================================

export { HASHAVSHEVET_SEND_STATUSES };
export type HashavshevetSendStatus = (typeof HASHAVSHEVET_SEND_STATUSES)[number];

// One row per "send to Hashavshevet" click. Audit trail: never deleted.
export const hashavshevetSend = pgTable(
  "hashavshevet_send",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    exportType: text("export_type").notNull(),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "restrict" }),
    /** Company file name as sent, kept even if the company is renamed later. */
    targetFileName: text("target_file_name").notNull(),
    /** imovein (invoices) | movein (journal entries) */
    plugin: text("plugin").notNull(),
    params: jsonb("params").notNull(),
    rowCount: integer("row_count").notNull(),
    status: text("status")
      .$type<HashavshevetSendStatus>()
      .default("pending")
      .notNull(),
    httpStatus: integer("http_status"),
    /** Full API response, token excluded. */
    response: jsonb("response"),
    latencyMs: integer("latency_ms"),
    requestId: text("request_id"),
    sentBy: text("sent_by").references(() => user.id, { onDelete: "set null" }),
    sentAt: timestamp("sent_at").defaultNow().notNull(),
    resolvedBy: text("resolved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at"),
    resolutionNote: text("resolution_note"),
  },
  (table) => [
    index("idx_hashavshevet_send_status").on(table.status),
    index("idx_hashavshevet_send_company_type").on(
      table.companyId,
      table.exportType,
    ),
    index("idx_hashavshevet_send_sent_at").on(table.sentAt),
    check(
      "hashavshevet_send_status_check",
      sql`${table.status} IN (${sql.raw(
        HASHAVSHEVET_SEND_STATUSES.map((s) => `'${s}'`).join(", "),
      )})`,
    ),
  ],
);

export type HashavshevetSend = typeof hashavshevetSend.$inferSelect;

// The lock: a row sent to a company is not sent again until unlocked_at is set.
export const hashavshevetSentRow = pgTable(
  "hashavshevet_sent_row",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sendId: text("send_id")
      .notNull()
      .references(() => hashavshevetSend.id, { onDelete: "restrict" }),
    exportType: text("export_type").notNull(),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "restrict" }),
    rowKey: text("row_key").notNull(),
    /** Amount as sent; used to flag "changed since send". */
    amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
    /** The exact row sent to the API. */
    payload: jsonb("payload").notNull(),
    unlockedAt: timestamp("unlocked_at"),
    unlockedBy: text("unlocked_by").references(() => user.id, {
      onDelete: "set null",
    }),
    unlockReason: text("unlock_reason"),
  },
  (table) => [
    // Prevents double sends (double click / parallel tabs) at the DB level.
    uniqueIndex("uq_hashavshevet_sent_row_active")
      .on(table.exportType, table.companyId, table.rowKey)
      .where(sql`${table.unlockedAt} IS NULL`),
    index("idx_hashavshevet_sent_row_send").on(table.sendId),
  ],
);

export type HashavshevetSentRow = typeof hashavshevetSentRow.$inferSelect;

// Encrypted Hashavshevet report definitions (H-Connect `reports` plugin), as
// Hashavshevet support ships them: `{encrypt_reportData, params_data}`. Kept in
// the DB, not the (public) repo. Seeded by scripts/seed-hashavshevet-reports.ts.
export const hashavshevetReport = pgTable("hashavshevet_report", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  /** "aging" | "ledger" | "trial_balance" */
  code: text("code").notNull().unique(),
  nameHe: text("name_he").notNull(),
  encryptReportData: text("encrypt_report_data").notNull(),
  paramsData: jsonb("params_data").$type<Array<Record<string, string>>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type HashavshevetReport = typeof hashavshevetReport.$inferSelect;

// Latest aging snapshot: what each supplier owes each brand company. Replaced
// per company on every successful pull. openAmount > 0 = the supplier owes us.
export const supplierOpenDebt = pgTable(
  "supplier_open_debt",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    openAmount: decimal("open_amount", { precision: 14, scale: 2 }).notNull(),
    /** YYYY-MM-DD of the oldest open movement on the account. */
    oldestOpenDate: date("oldest_open_date").notNull(),
    oldestReference: text("oldest_reference"),
    syncedAt: timestamp("synced_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_supplier_open_debt_company_supplier").on(table.companyId, table.supplierId),
    index("idx_supplier_open_debt_supplier").on(table.supplierId),
  ],
);

export type SupplierOpenDebt = typeof supplierOpenDebt.$inferSelect;

// One row per supplier per day a reminder was attempted. The unique index is
// the dedup guard: a supplier never gets two reminders on the same day.
export const debtReminderLog = pgTable(
  "debt_reminder_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => supplier.id, { onDelete: "cascade" }),
    /** Israel-local YYYY-MM-DD. */
    sentOn: date("sent_on").notNull(),
    /** "sending" | "sent" | "failed" */
    status: text("status").notNull(),
    toEmail: text("to_email").notNull(),
    totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull(),
    oldestOpenDate: date("oldest_open_date").notNull(),
    dueDate: date("due_date").notNull(),
    /** Per-company amounts as they appeared in the email. */
    details: jsonb("details").$type<Array<{ companyName: string; amount: number; oldestOpenDate: string }>>(),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_debt_reminder_log_supplier_day").on(table.supplierId, table.sentOn)],
);

export type DebtReminderLog = typeof debtReminderLog.$inferSelect;

// ============================================================================
// AGINGS of customers (100), suppliers (200) and intercompany (250) accounts
// (src/lib/agings). Separate from the commission-supplier aging above.
// ============================================================================

const agingKindIs = (column: AnyPgColumn) => sql`${column} IN ('customers', 'suppliers', 'intercompany')`;

/** One row per company and aging: which sort code to pull, whether it emails, and its last pull. */
export const agingCompany = pgTable(
  "aging_company",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AgingKind>().notNull(),
    sortCode: integer("sort_code").notNull(),
    /** Customers: reminders to customers. Suppliers: the bookkeeper's report. Unused for intercompany. */
    sendingEnabled: boolean("sending_enabled").default(false).notNull(),
    /** Suppliers only: the company's bookkeeper. */
    reportEmail: text("report_email"),
    syncedAt: timestamp("synced_at"),
    syncError: text("sync_error"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ name: "aging_company_pk", columns: [table.companyId, table.kind] }),
    check("aging_company_kind_check", agingKindIs(table.kind)),
  ],
);

/** Latest snapshot, replaced per company and aging on every successful pull. openAmount > 0 = the account owes the company. */
export const agingBalance = pgTable(
  "aging_balance",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AgingKind>().notNull(),
    accountKey: text("account_key").notNull(),
    accountName: text("account_name").notNull(),
    openAmount: decimal("open_amount", { precision: 14, scale: 2 }).notNull(),
    oldestOpenDate: date("oldest_open_date").notNull(),
    oldestReference: text("oldest_reference"),
    /** Suppliers only: invoices of the last months by value month (YYYY-MM), to tell old debt from new. */
    recentCredits: jsonb("recent_credits").$type<Record<string, number>>(),
    syncedAt: timestamp("synced_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_aging_balance_account").on(table.kind, table.companyId, table.accountKey),
    check("aging_balance_kind_check", agingKindIs(table.kind)),
  ],
);

/** What the office set for one Hashavshevet account. Survives every pull. */
export const agingAccountSetting = pgTable(
  "aging_account_setting",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AgingKind>().notNull(),
    accountKey: text("account_key").notNull(),
    /** Customers: the client card of this account. */
    clientId: text("client_id").references(() => client.id, { onDelete: "set null" }),
    /** Intercompany: the company this account stands for. */
    counterCompanyId: text("counter_company_id").references(() => hashavshevetCompany.id, { onDelete: "set null" }),
    /** Customers without a client card. */
    email: text("email"),
    termsDays: integer("terms_days"),
    paused: boolean("paused").default(false).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ name: "aging_account_setting_pk", columns: [table.kind, table.companyId, table.accountKey] }),
    check("aging_account_setting_kind_check", agingKindIs(table.kind)),
    check("aging_account_setting_terms_check", sql`${table.termsDays} IS NULL OR ${table.termsDays} BETWEEN 0 AND 180`),
  ],
);

/** The client card's collection fields. A table of its own, so the client table stays as it is. */
export const agingClientSetting = pgTable(
  "aging_client_setting",
  {
    clientId: text("client_id")
      .primaryKey()
      .references(() => client.id, { onDelete: "cascade" }),
    /** The client's bookkeeping address; empty = the card's own email. */
    paymentEmail: text("payment_email"),
    /** שוטף + this many days; null = read from the card's free-text payment terms. */
    termsDays: integer("terms_days"),
    paused: boolean("paused").default(false).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    check("aging_client_setting_terms_check", sql`${table.termsDays} IS NULL OR ${table.termsDays} BETWEEN 0 AND 180`),
  ],
);

/** The two internal reports: when they go out, to whom, and the supplier rule. */
export const agingReportSetting = pgTable(
  "aging_report_setting",
  {
    kind: text("kind").$type<AgingReportKind>().primaryKey(),
    /** Intercompany only; suppliers are switched on per company. */
    sendingEnabled: boolean("sending_enabled").default(false).notNull(),
    /** Comma separated. */
    reportTo: text("report_to"),
    reportCc: text("report_cc"),
    /** 0 = Sunday … 4 = Thursday. */
    monthDay: integer("month_day").default(20).notNull(),
    supplierRule: text("supplier_rule").$type<SupplierRule>().default("previous_month").notNull(),
    supplierPaymentDay: integer("supplier_payment_day").default(5).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    check("aging_report_setting_kind_check", sql`${table.kind} IN ('suppliers', 'intercompany')`),
    check("aging_report_setting_month_day_check", sql`${table.monthDay} BETWEEN 1 AND 28`),
    check("aging_report_setting_rule_check", sql`${table.supplierRule} IN ('after_payment_day', 'previous_month')`),
    check("aging_report_setting_day_check", sql`${table.supplierPaymentDay} BETWEEN 1 AND 28`),
  ],
);

/** One row per customer per day a reminder was attempted; the unique index stops a second one that day. */
export const agingReminderLog = pgTable(
  "aging_reminder_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** "client:<id>" or "account:<companyId>:<accountKey>". */
    partyKey: text("party_key").notNull(),
    sentOn: date("sent_on").notNull(),
    /** "sending" | "sent" | "failed" */
    status: text("status").notNull(),
    toEmail: text("to_email").notNull(),
    totalAmount: decimal("total_amount", { precision: 14, scale: 2 }).notNull(),
    oldestOpenDate: date("oldest_open_date").notNull(),
    dueDate: date("due_date").notNull(),
    details: jsonb("details").$type<Array<{ companyName: string; amount: number; oldestOpenDate: string }>>(),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_aging_reminder_log_party_day").on(table.partyKey, table.sentOn)],
);

/** One row per internal report sent. `scope` = the company id, or "all" for intercompany. */
export const agingReportLog = pgTable(
  "aging_report_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kind: text("kind").$type<AgingReportKind>().notNull(),
    scope: text("scope").notNull(),
    sentOn: date("sent_on").notNull(),
    status: text("status").notNull(),
    toEmail: text("to_email").notNull(),
    itemCount: integer("item_count").notNull(),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("uq_aging_report_log_scope_day").on(table.kind, table.scope, table.sentOn)],
);

// ============================================================================
// P&L REPORT (src/lib/pnl) - Hashavshevet's layer is replaced on every refresh;
// Reut's layer is keyed by company + account and survives it.
// ============================================================================

/** The report's sections, one catalog for every company so branches can be compared. */
export const pnlSection = pgTable(
  "pnl_section",
  {
    /** A readable slug ("revenue", "food"). */
    id: text("id").primaryKey(),
    nameHe: text("name_he").notNull(),
    kind: text("kind").$type<"revenue" | "cost" | "expense" | "finance" | "excluded">().notNull(),
    position: integer("position").notNull(),
    defaultOpen: boolean("default_open").default(false).notNull(),
  },
  (table) => [check("pnl_section_kind_check", sql`${table.kind} IN ('revenue', 'cost', 'expense', 'finance', 'excluded')`)],
);

export type PnlSectionRow = typeof pnlSection.$inferSelect;

/** Reut's: which section a sort code belongs to. Per company, because the same code means different things. */
export const pnlSortCodeMap = pgTable(
  "pnl_sort_code_map",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    sortCode: integer("sort_code").notNull(),
    sectionId: text("section_id")
      .notNull()
      .references(() => pnlSection.id, { onDelete: "restrict" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [primaryKey({ name: "pnl_sort_code_map_pk", columns: [table.companyId, table.sortCode] })],
);

/** Hashavshevet's: the P&L accounts. Upserted on refresh, never deleted. */
export const pnlAccount = pgTable(
  "pnl_account",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    name: text("name").notNull(),
    /** null = no trial balance ever listed the account, so its sort code is unknown. */
    sortCode: integer("sort_code"),
    firstSeenAt: timestamp("first_seen_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [primaryKey({ name: "pnl_account_pk", columns: [table.companyId, table.accountKey] })],
);

/** One row per refresh. The partial unique index is the lock: one running refresh per company. */
export const pnlRefresh = pgTable(
  "pnl_refresh",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    status: text("status").$type<"running" | "ok" | "failed">().notNull(),
    startedBy: text("started_by").references(() => user.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    finishedAt: timestamp("finished_at"),
    years: jsonb("years").$type<number[]>(),
    movementCount: integer("movement_count"),
    accountCount: integer("account_count"),
    summary: jsonb("summary").$type<RefreshSummary>(),
    /** Hebrew, meant for the screen. */
    error: text("error"),
  },
  (table) => [
    uniqueIndex("uq_pnl_refresh_running")
      .on(table.companyId)
      .where(sql`${table.status} = 'running'`),
    index("idx_pnl_refresh_company_started").on(table.companyId, table.startedAt),
    check("pnl_refresh_status_check", sql`${table.status} IN ('running', 'ok', 'failed')`),
  ],
);

/** Hashavshevet's: ledger movements of sort codes 700-999, without year-end closing entries. */
export const pnlMovement = pgTable(
  "pnl_movement",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    refreshId: text("refresh_id")
      .notNull()
      .references(() => pnlRefresh.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    /** YYYY-MM of the value date. */
    month: text("month").notNull(),
    valueDate: date("value_date").notNull(),
    docDate: date("doc_date").notNull(),
    docType: text("doc_type"),
    reference1: text("reference1"),
    reference2: text("reference2"),
    details: text("details"),
    /** The other side of the entry. Blank on compound entries, and on rows pulled before the report had it. */
    counterKey: text("counter_key"),
    counterName: text("counter_name"),
    /** Hashavshevet's sign: income positive, expense negative. */
    amount: decimal("amount", { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [
    index("idx_pnl_movement_company_month").on(table.companyId, table.month),
    index("idx_pnl_movement_company_account_month").on(table.companyId, table.accountKey, table.month),
    check("pnl_movement_month_check", sql`${table.month} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
  ],
);

/** How much of the revenue a section may take in one company; above it the report marks the section. */
export const pnlSectionTarget = pgTable(
  "pnl_section_target",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    sectionId: text("section_id")
      .notNull()
      .references(() => pnlSection.id, { onDelete: "cascade" }),
    /** 0.31 = 31% of the revenue. */
    maxShare: decimal("max_share", { precision: 5, scale: 4 }).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ name: "pnl_section_target_pk", columns: [table.companyId, table.sectionId] }),
    check("pnl_section_target_share_check", sql`${table.maxShare} > 0 AND ${table.maxShare} <= 1`),
  ],
);

/** Reut's: her own name for an account, and a section of its own when its sort code's is wrong for it. */
export const pnlAccountSetting = pgTable(
  "pnl_account_setting",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    displayName: text("display_name"),
    sectionId: text("section_id").references(() => pnlSection.id, { onDelete: "restrict" }),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [primaryKey({ name: "pnl_account_setting_pk", columns: [table.companyId, table.accountKey] })],
);

/** A row = Reut checked this section of the month in software the system is not connected to. */
export const pnlOutsideCheck = pgTable(
  "pnl_outside_check",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    sectionId: text("section_id")
      .notNull()
      .references(() => pnlSection.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    checkedAt: timestamp("checked_at").defaultNow().notNull(),
    checkedBy: text("checked_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ name: "pnl_outside_check_pk", columns: [table.companyId, table.sectionId, table.month] }),
    check("pnl_outside_check_month_check", sql`${table.month} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
  ],
);

/** The restaurants a view-only user (role franchisee_owner) may see. No row = nothing. */
export const userCompanyAccess = pgTable(
  "user_company_access",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    grantedAt: timestamp("granted_at").defaultNow().notNull(),
    grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [primaryKey({ name: "user_company_access_pk", columns: [table.userId, table.companyId] })],
);

/**
 * A month Reut approved for viewing, frozen as it was: the viewers' report and its movements.
 * The current one is the highest version that was not withdrawn.
 */
export const pnlPublication = pgTable(
  "pnl_publication",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    version: integer("version").notNull(),
    report: jsonb("report").$type<PnlReport>().notNull(),
    movements: jsonb("movements").$type<PnlMovementRow[]>().notNull(),
    publishedAt: timestamp("published_at").defaultNow().notNull(),
    publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
    withdrawnAt: timestamp("withdrawn_at"),
  },
  (table) => [
    primaryKey({ name: "pnl_publication_pk", columns: [table.companyId, table.month, table.version] }),
    check("pnl_publication_month_check", sql`${table.month} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
  ],
);

/**
 * Reut's: her layer on one amount (account x month). It holds while the ledger
 * amount is still the one she saw; once Hashavshevet's changes, the ledger wins
 * and the row stays as a record.
 */
export const pnlCell = pgTable(
  "pnl_cell",
  {
    companyId: text("company_id")
      .notNull()
      .references(() => hashavshevetCompany.id, { onDelete: "cascade" }),
    accountKey: text("account_key").notNull(),
    month: text("month").notNull(),
    /** Hashavshevet's sign, like the movements. null = no manual amount. */
    manualAmount: decimal("manual_amount", { precision: 14, scale: 2 }),
    /** She looked at the flag and it is fine. */
    checked: boolean("checked").default(false).notNull(),
    /** She looked at the flag and it needs handling. */
    problem: boolean("problem").default(false).notNull(),
    note: text("note"),
    /** The ledger's amount when this was saved. */
    ledgerAmount: decimal("ledger_amount", { precision: 14, scale: 2 }).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ name: "pnl_cell_pk", columns: [table.companyId, table.accountKey, table.month] }),
    check("pnl_cell_month_check", sql`${table.month} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
  ],
);
