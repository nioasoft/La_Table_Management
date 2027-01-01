import { database } from "@/db";
import { formatDateAsLocal } from "@/lib/date-utils";
import {
  fileRequest,
  uploadLink,
  uploadedFile,
  emailTemplate,
  emailLog,
  brand,
  supplier,
  franchisee,
  type FileRequest,
  type CreateFileRequestData,
  type UpdateFileRequestData,
  type FileRequestStatus,
  type UploadLink,
  type EmailTemplate,
} from "@/db/schema";
import { eq, and, count, desc, lt, lte, or, isNull, sql, inArray } from "drizzle-orm";
import { getPeriodByKey } from "@/lib/settlement-periods";
import { supplierOwesPeriod } from "@/lib/supplier-activity";
import { randomUUID } from "crypto";
import {
  generateSecureUploadLink,
  type UploadLinkEntityType,
  UPLOAD_LINK_DEFAULT_EXPIRY_DAYS,
} from "./uploadLinks";
import { sendEmailWithTemplate } from "@/lib/email/service";

// ============================================================================
// TYPES
// ============================================================================

// Extended file request type with related data
export type FileRequestWithDetails = FileRequest & {
  entityName?: string | null;
  uploadLink?: UploadLink | null;
  emailTemplate?: EmailTemplate | null;
  uploadUrl?: string | null;
  filesUploaded?: number;
};

// Options for creating a file request
export interface CreateFileRequestOptions {
  entityType: UploadLinkEntityType;
  entityId: string;
  documentType: string;
  description?: string;
  recipientEmail: string;
  recipientName?: string;
  emailTemplateId?: string;
  scheduledFor?: Date;
  dueDate?: string;
  expiryDays?: number;
  maxFiles?: number;
  metadata?: Record<string, unknown>;
  createdBy?: string;
  sendImmediately?: boolean;
}

// Options for sending file request email
export interface SendFileRequestEmailOptions {
  fileRequestId: string;
  templateId?: string;
  variables?: Record<string, string>;
}

// Options for filtering file requests
export interface GetFileRequestsOptions {
  status?: FileRequestStatus;
  entityType?: string;
  entityId?: string;
  /** Settlement period the request was sent for (metadata.periodKey) */
  periodKey?: string;
  createdBy?: string;
  limit?: number;
  offset?: number;
  includeExpired?: boolean;
}

// ============================================================================
// CRUD OPERATIONS
// ============================================================================

/**
 * Get a file request by ID with related data
 */
export async function getFileRequestById(
  id: string
): Promise<FileRequestWithDetails | null> {
  const results = await database
    .select()
    .from(fileRequest)
    .where(eq(fileRequest.id, id))
    .limit(1);

  if (results.length === 0) return null;

  const [request] = await enrichFileRequests(results);
  return request;
}

/**
 * Get file requests with optional filters
 */
export async function getFileRequests(
  options?: GetFileRequestsOptions
): Promise<FileRequestWithDetails[]> {
  let query = database
    .select()
    .from(fileRequest)
    .orderBy(desc(fileRequest.createdAt))
    .$dynamic();

  const conditions = [];

  if (options?.status) {
    conditions.push(eq(fileRequest.status, options.status));
  }

  if (options?.entityType) {
    conditions.push(eq(fileRequest.entityType, options.entityType));
  }

  if (options?.entityId) {
    conditions.push(eq(fileRequest.entityId, options.entityId));
  }

  if (options?.periodKey) {
    // jsonb equality, like ===: a number or a missing key never matches
    conditions.push(
      sql`${fileRequest.metadata}->'periodKey' = to_jsonb(${options.periodKey}::text)`
    );
  }

  if (options?.createdBy) {
    conditions.push(eq(fileRequest.createdBy, options.createdBy));
  }

  // By default, exclude expired requests unless specified
  if (!options?.includeExpired) {
    conditions.push(
      or(
        isNull(fileRequest.expiresAt),
        sql`${fileRequest.expiresAt} > NOW()`
      )
    );
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions));
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  if (options?.offset) {
    query = query.offset(options.offset);
  }

  const results = await query;

  // Enrich with related data
  return enrichFileRequests(results);
}

/**
 * Get file requests for an entity
 */
export async function getFileRequestsForEntity(
  entityType: string,
  entityId: string
): Promise<FileRequestWithDetails[]> {
  return getFileRequests({ entityType, entityId, includeExpired: true });
}

/**
 * Get pending scheduled file requests that are due to be sent
 */
export async function getPendingScheduledRequests(): Promise<FileRequest[]> {
  return database
    .select()
    .from(fileRequest)
    .where(
      and(
        eq(fileRequest.status, "pending"),
        lte(fileRequest.scheduledFor, new Date())
      )
    )
    .orderBy(fileRequest.scheduledFor) as unknown as Promise<FileRequest[]>;
}

/**
 * Create a new file request with upload link generation
 */
export async function createFileRequest(
  options: CreateFileRequestOptions
): Promise<FileRequestWithDetails> {
  const {
    entityType,
    entityId,
    documentType,
    description,
    recipientEmail,
    recipientName,
    emailTemplateId,
    scheduledFor,
    dueDate,
    expiryDays = UPLOAD_LINK_DEFAULT_EXPIRY_DAYS,
    maxFiles,
    metadata,
    createdBy,
    sendImmediately = false,
  } = options;

  const id = randomUUID();
  const now = new Date();

  // Calculate expiry date
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + expiryDays);

  // Map document types to Hebrew names for the upload page
  const documentTypeLabels: Record<string, string> = {
    settlement_report: "העלאת דוח עמלות רשת",
    bkmv: "העלאת קובץ מבנה אחיד BKMV",
  };

  // Allowed MIME types per document type (must match file.type in browser).
  //
  // BKMVDATA files are plain text but Chrome — especially on Windows — often
  // reports them as `application/octet-stream` or with an empty MIME type.
  // The actual content check (magic-byte / text-validation) is enforced
  // server-side, so we widen the client-allowed list to keep the upload
  // dialog from rejecting legitimate BKMVDATA.txt files.
  const documentTypeFileTypes: Record<string, string> = {
    settlement_report: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/csv",
    bkmv: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/csv,text/plain,application/octet-stream",
  };

  // Generate secure upload link
  const generatedLink = await generateSecureUploadLink({
    entityType,
    entityId,
    name: documentTypeLabels[documentType] || description || `בקשת קובץ: ${documentType}`,
    description: description || `Request for ${documentType}`,
    allowedFileTypes: documentTypeFileTypes[documentType] || undefined,
    maxFiles: maxFiles ?? 1,
    expiryDays,
    createdBy,
  });

  // Create the file request record
  const [newRequest] = (await database
    .insert(fileRequest)
    .values({
      id,
      entityType,
      entityId,
      uploadLinkId: generatedLink.id,
      documentType,
      description: description || null,
      recipientEmail,
      recipientName: recipientName || null,
      status: scheduledFor && scheduledFor > now ? "pending" : "pending",
      emailTemplateId: emailTemplateId || null,
      scheduledFor: scheduledFor || null,
      dueDate: dueDate || null,
      expiresAt,
      metadata: metadata || null,
      createdBy: createdBy || null,
    })
    .returning()) as unknown as FileRequest[];

  // Send email immediately if requested and no scheduling.
  // We surface failures by throwing so callers (cron jobs, admin endpoints)
  // can count them as failed instead of silently reporting success while no
  // email actually went out. The file_request row stays in DB with
  // status=pending and sent_at=null, which is the truthful state.
  if (sendImmediately && (!scheduledFor || scheduledFor <= now)) {
    const sendResult = await sendFileRequestEmail({
      fileRequestId: id,
      templateId: emailTemplateId,
    });
    if (!sendResult.success) {
      throw new Error(
        `Failed to send file request email: ${sendResult.error ?? "unknown error"}`
      );
    }
  }

  const [created] = await enrichFileRequests([newRequest]);
  return created;
}

/**
 * Update a file request
 */
export async function updateFileRequest(
  id: string,
  data: UpdateFileRequestData
): Promise<FileRequest | null> {
  const results = (await database
    .update(fileRequest)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(fileRequest.id, id))
    .returning()) as unknown as FileRequest[];
  return results[0] || null;
}

/**
 * Update file request status
 */
/**
 * Cancel open supplier report requests the supplier no longer owes because it
 * was deactivated (see supplierOwesPeriod). Called right after a supplier is
 * deactivated and at the start of the reminder crons, so an inactive supplier
 * never gets another "please upload" email for a period it didn't work.
 * Returns the cancelled request ids.
 */
export async function cancelFileRequestsNoLongerOwed(
  supplierId?: string
): Promise<string[]> {
  const rows = await database
    .select({
      id: fileRequest.id,
      metadata: fileRequest.metadata,
      isActive: supplier.isActive,
      inactiveFrom: supplier.inactiveFrom,
      fiscalYearStartMonth: supplier.fiscalYearStartMonth,
    })
    .from(fileRequest)
    .innerJoin(supplier, eq(supplier.id, fileRequest.entityId))
    .where(
      and(
        eq(fileRequest.entityType, "supplier"),
        inArray(fileRequest.status, ["pending", "sent"]),
        eq(supplier.isActive, false),
        supplierId ? eq(supplier.id, supplierId) : undefined
      )
    );

  const cancelled: string[] = [];
  for (const row of rows) {
    const periodKey = (row.metadata as Record<string, unknown> | null)?.periodKey;
    const period =
      typeof periodKey === "string"
        ? getPeriodByKey(periodKey, row.fiscalYearStartMonth ?? 1)
        : null;
    const periodStart = period ? formatDateAsLocal(period.startDate) : null;
    if (supplierOwesPeriod(row, periodStart)) continue;
    await updateFileRequestStatus(row.id, "cancelled");
    cancelled.push(row.id);
  }
  return cancelled;
}

export async function updateFileRequestStatus(
  id: string,
  status: FileRequestStatus,
  additionalData?: {
    sentAt?: Date;
    submittedAt?: Date;
  }
): Promise<FileRequest | null> {
  const updateData: Record<string, unknown> = {
    status,
    updatedAt: new Date(),
  };

  if (additionalData?.sentAt) {
    updateData.sentAt = additionalData.sentAt;
  }

  if (additionalData?.submittedAt) {
    updateData.submittedAt = additionalData.submittedAt;
  }

  const results = (await database
    .update(fileRequest)
    .set(updateData)
    .where(eq(fileRequest.id, id))
    .returning()) as unknown as FileRequest[];
  return results[0] || null;
}

/**
 * Cancel a file request and its associated upload link
 */
export async function cancelFileRequest(id: string): Promise<FileRequest | null> {
  // Get the file request first
  const request = await getFileRequestById(id);
  if (!request) return null;

  // Cancel the upload link if it exists
  if (request.uploadLinkId) {
    await database
      .update(uploadLink)
      .set({
        status: "cancelled",
        updatedAt: new Date(),
      })
      .where(eq(uploadLink.id, request.uploadLinkId));
  }

  // Update the file request status
  return updateFileRequestStatus(id, "cancelled");
}

/**
 * Delete a file request
 */
export async function deleteFileRequest(id: string): Promise<boolean> {
  const result = await database
    .delete(fileRequest)
    .where(eq(fileRequest.id, id));
  return (result.rowCount ?? 0) > 0;
}

// ============================================================================
// EMAIL OPERATIONS
// ============================================================================

/**
 * Send file request email
 */
export async function sendFileRequestEmail(
  options: SendFileRequestEmailOptions
): Promise<{ success: boolean; error?: string; messageId?: string }> {
  const { fileRequestId, templateId, variables = {} } = options;

  // Get the file request with details
  const request = await getFileRequestById(fileRequestId);
  if (!request) {
    return { success: false, error: "File request not found" };
  }

  // Determine template to use
  const templateToUse = templateId || request.emailTemplateId;
  if (!templateToUse) {
    return { success: false, error: "No email template specified" };
  }

  // Build template variables
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL || "http://localhost:3000";
  const uploadUrl = request.uploadLink
    ? `${baseUrl}/upload/${request.uploadLink.token}`
    : null;

  // Extract extra variables from file request metadata
  const meta = request.metadata as Record<string, unknown> | null;
  const metaVariables: Record<string, string> = {};
  if (meta?.brandNames) {
    metaVariables.brand_names = String(meta.brandNames);
    metaVariables.brand_name = String(meta.brandNames);
  }
  if (meta?.periodDescription) metaVariables.period = String(meta.periodDescription);
  // Prefer the actual period end date recorded on the request. Fall back to
  // due date only when a period end wasn't captured (e.g. legacy requests).
  if (meta?.periodEndDate) metaVariables.period_end_date = String(meta.periodEndDate);
  // BKMV cron writes startDate to metadata; the bkmv_request template uses
  // {{start_date}} (snake_case) so map it across.
  if (meta?.startDate) metaVariables.start_date = String(meta.startDate);

  // Some templates address the franchisee directly (e.g. bkmv_request uses
  // {{franchisee_name}}). Mirror entity_name into franchisee_name when the
  // request targets a franchisee so those templates render correctly.
  const franchiseeName =
    request.entityType === "franchisee"
      ? request.entityName || request.recipientName || ""
      : "";

  const templateVariables: Record<string, string> = {
    recipient_name: request.recipientName || request.recipientEmail,
    entity_name: request.entityName || "Unknown",
    franchisee_name: franchiseeName,
    document_type: request.documentType,
    upload_link: uploadUrl || "",
    due_date: request.dueDate || "",
    period_end_date: request.dueDate || "",
    description: request.description || "",
    ...metaVariables,
    ...variables,
  };

  // Send the email
  const result = await sendEmailWithTemplate(templateToUse, templateVariables, {
    to: request.recipientEmail,
    toName: request.recipientName || undefined,
    entityType: "file_request",
    entityId: request.id,
    metadata: {
      fileRequestId: request.id,
      documentType: request.documentType,
    },
  });

  if (result.success) {
    // Update file request status to sent
    await updateFileRequestStatus(fileRequestId, "sent", {
      sentAt: new Date(),
    });
  }

  return result;
}

/**
 * Send reminder for a file request
 */
export async function sendFileRequestReminder(
  fileRequestId: string,
  templateId?: string
): Promise<{ success: boolean; error?: string; messageId?: string }> {
  const request = await getFileRequestById(fileRequestId);
  if (!request) {
    return { success: false, error: "File request not found" };
  }

  // Only send reminders for sent requests that haven't been submitted
  if (request.status !== "sent") {
    return { success: false, error: "File request is not in 'sent' status" };
  }

  const result = await sendFileRequestEmail({
    fileRequestId,
    templateId,
    variables: {
      is_reminder: "true",
    },
  });

  if (result.success) {
    // Track the reminder
    const remindersSent = (request.remindersSent || []) as string[];
    remindersSent.push(new Date().toISOString());
    await updateFileRequest(fileRequestId, {
      remindersSent,
    });
  }

  return result;
}

// ============================================================================
// SCHEDULED JOBS / CRON OPERATIONS
// ============================================================================

/**
 * Process scheduled file requests - sends emails for requests that are due
 */
export async function processScheduledFileRequests(): Promise<{
  processed: number;
  failed: number;
  errors: string[];
}> {
  const pendingRequests = await getPendingScheduledRequests();
  const results = {
    processed: 0,
    failed: 0,
    errors: [] as string[],
  };

  for (const request of pendingRequests) {
    try {
      const sendResult = await sendFileRequestEmail({
        fileRequestId: request.id,
        templateId: request.emailTemplateId || undefined,
      });

      if (sendResult.success) {
        results.processed++;
      } else {
        results.failed++;
        results.errors.push(`Request ${request.id}: ${sendResult.error}`);
      }
    } catch (error) {
      results.failed++;
      results.errors.push(
        `Request ${request.id}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return results;
}

/**
 * Expire outdated file requests
 */
export async function expireOutdatedFileRequests(): Promise<number> {
  // Update file requests that have expired
  const result = await database
    .update(fileRequest)
    .set({
      status: "expired",
      updatedAt: new Date(),
    })
    .where(
      and(
        or(eq(fileRequest.status, "pending"), eq(fileRequest.status, "sent")),
        lt(fileRequest.expiresAt, new Date())
      )
    );

  return result.rowCount ?? 0;
}

/**
 * Send reminders for file requests approaching due date
 */
export async function sendDueDateReminders(
  daysBeforeDue: number = 3
): Promise<{
  sent: number;
  failed: number;
  errors: string[];
}> {
  // Calculate the reminder date
  const reminderDate = new Date();
  reminderDate.setDate(reminderDate.getDate() + daysBeforeDue);
  const reminderDateStr = formatDateAsLocal(reminderDate);

  // Find file requests that are due soon and haven't had a recent reminder
  const requests = await database
    .select()
    .from(fileRequest)
    .where(
      and(
        eq(fileRequest.status, "sent"),
        eq(fileRequest.dueDate, reminderDateStr)
      )
    );

  const results = {
    sent: 0,
    failed: 0,
    errors: [] as string[],
  };

  for (const request of requests) {
    try {
      const sendResult = await sendFileRequestReminder(request.id);
      if (sendResult.success) {
        results.sent++;
      } else {
        results.failed++;
        results.errors.push(`Request ${request.id}: ${sendResult.error}`);
      }
    } catch (error) {
      results.failed++;
      results.errors.push(
        `Request ${request.id}: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  return results;
}

// ============================================================================
// STATISTICS
// ============================================================================

/**
 * Get file request statistics
 */
export async function getFileRequestStats(): Promise<{
  total: number;
  byStatus: Record<FileRequestStatus, number>;
  submissionRate: number;
  averageResponseDays: number | null;
}> {
  // Whole days from sent to submitted, rounded down per request
  const responseDays = sql`floor(extract(epoch from ${fileRequest.submittedAt} - ${fileRequest.sentAt}) / 86400)`;
  const rows = await database
    .select({
      status: fileRequest.status,
      requests: count(),
      // Requests with both dates: a missing one makes the difference null
      answered: sql<number>`count(${responseDays})`.mapWith(Number),
      responseDays: sql<number>`coalesce(sum(${responseDays}), 0)`.mapWith(Number),
    })
    .from(fileRequest)
    .groupBy(fileRequest.status);

  const stats = {
    total: 0,
    byStatus: {
      pending: 0,
      sent: 0,
      in_progress: 0,
      submitted: 0,
      expired: 0,
      cancelled: 0,
    } as Record<FileRequestStatus, number>,
    submissionRate: 0,
    averageResponseDays: null as number | null,
  };

  for (const row of rows) {
    stats.total += row.requests;
    stats.byStatus[row.status] = row.requests;
  }

  // Calculate submission rate (submitted / (sent + submitted))
  const completedRequests = stats.byStatus.submitted + stats.byStatus.sent;
  if (completedRequests > 0) {
    stats.submissionRate = (stats.byStatus.submitted / completedRequests) * 100;
  }

  // Calculate average response days
  const submitted = rows.find((row) => row.status === "submitted");
  if (submitted && submitted.answered > 0) {
    stats.averageResponseDays = submitted.responseDays / submitted.answered;
  }

  return stats;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Enrich file requests with related data, one query per related table.
 * Keeps the order of the given requests.
 */
async function enrichFileRequests(
  requests: FileRequest[]
): Promise<FileRequestWithDetails[]> {
  const entityIds = (entityType: string) =>
    uniqueIds(requests.map((r) => (r.entityType === entityType ? r.entityId : null)));
  const brandIds = entityIds("brand");
  const supplierIds = entityIds("supplier");
  const franchiseeIds = entityIds("franchisee");
  const linkIds = uniqueIds(requests.map((r) => r.uploadLinkId));
  const templateIds = uniqueIds(requests.map((r) => r.emailTemplateId));

  const [brands, suppliers, franchisees, links, fileCounts, templates] = await Promise.all([
    brandIds.length > 0
      ? database.select({ id: brand.id, name: brand.nameHe }).from(brand).where(inArray(brand.id, brandIds))
      : [],
    supplierIds.length > 0
      ? database.select({ id: supplier.id, name: supplier.name }).from(supplier).where(inArray(supplier.id, supplierIds))
      : [],
    franchiseeIds.length > 0
      ? database.select({ id: franchisee.id, name: franchisee.name }).from(franchisee).where(inArray(franchisee.id, franchiseeIds))
      : [],
    linkIds.length > 0
      ? database.select().from(uploadLink).where(inArray(uploadLink.id, linkIds))
      : [],
    linkIds.length > 0
      ? database
          .select({ linkId: uploadedFile.uploadLinkId, files: count() })
          .from(uploadedFile)
          .where(inArray(uploadedFile.uploadLinkId, linkIds))
          .groupBy(uploadedFile.uploadLinkId)
      : [],
    templateIds.length > 0
      ? database.select().from(emailTemplate).where(inArray(emailTemplate.id, templateIds))
      : [],
  ]);

  const toNames = (rows: { id: string; name: string }[]) =>
    new Map(rows.map((row) => [row.id, row.name]));
  const entityNames = new Map([
    ["brand", toNames(brands)],
    ["supplier", toNames(suppliers)],
    ["franchisee", toNames(franchisees)],
  ]);
  const linksById = new Map(links.map((link) => [link.id, link as UploadLink]));
  const filesByLink = new Map(fileCounts.map((row) => [row.linkId, row.files]));
  const templatesById = new Map(templates.map((template) => [template.id, template as EmailTemplate]));
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL || "http://localhost:3000";

  return requests.map((request) => {
    const link = request.uploadLinkId ? linksById.get(request.uploadLinkId) ?? null : null;
    const template = request.emailTemplateId
      ? templatesById.get(request.emailTemplateId) ?? null
      : null;
    return {
      ...request,
      entityName: entityNames.get(request.entityType)?.get(request.entityId) || null,
      uploadLink: link,
      emailTemplate: template,
      uploadUrl: link ? `${baseUrl}/upload/${link.token}` : null,
      filesUploaded: link ? filesByLink.get(link.id) ?? 0 : 0,
    };
  });
}

function uniqueIds(ids: (string | null)[]): string[] {
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/**
 * Get the file_request that generated a given upload_link.
 *
 * Used by the public upload route to recover the period that was actually
 * REQUESTED (file_request.metadata.periodKey, e.g. "2026-Q2") so a supplier
 * file with no dates of its own is stamped to the requested period instead
 * of being guessed from the upload date. Returns null for ad-hoc links with
 * no backing request.
 */
export async function getFileRequestByUploadLinkId(
  uploadLinkId: string
): Promise<FileRequest | null> {
  const results = await database
    .select()
    .from(fileRequest)
    .where(eq(fileRequest.uploadLinkId, uploadLinkId))
    .limit(1);

  return results[0] ?? null;
}

/**
 * Mark file request as submitted when files are uploaded
 */
export async function markFileRequestAsSubmitted(
  uploadLinkId: string
): Promise<FileRequest | null> {
  // Find the file request for this upload link
  const results = await database
    .select()
    .from(fileRequest)
    .where(eq(fileRequest.uploadLinkId, uploadLinkId))
    .limit(1);

  if (results.length === 0) return null;

  const request = results[0];

  // Update status to submitted
  return updateFileRequestStatus(request.id, "submitted", {
    submittedAt: new Date(),
  });
}

/**
 * Mark the most recent open BKMV file_request for a franchisee as submitted.
 * Used by the admin BKMV upload flow (no upload_link involved) so that
 * reminder/escalation crons stop pinging once the operations team has
 * uploaded the file out-of-band.
 *
 * Only updates rows currently in "sent" or "in_progress" status. Skips
 * already-submitted/cancelled/expired requests.
 */
export async function markFranchiseeBkmvRequestSubmitted(
  franchiseeId: string,
  submittedAt: Date = new Date()
): Promise<FileRequest | null> {
  const results = await database
    .select()
    .from(fileRequest)
    .where(
      and(
        eq(fileRequest.entityType, "franchisee"),
        eq(fileRequest.entityId, franchiseeId),
        eq(fileRequest.documentType, "bkmv"),
        or(
          eq(fileRequest.status, "sent"),
          eq(fileRequest.status, "in_progress")
        )
      )
    )
    .orderBy(desc(fileRequest.createdAt))
    .limit(1);

  if (results.length === 0) return null;

  return updateFileRequestStatus(results[0].id, "submitted", { submittedAt });
}

/**
 * Mark open supplier settlement_report file_requests as submitted once the
 * supplier file is saved via the admin upload flow (POST /api/supplier-files).
 *
 * Why: the admin path writes to supplier_file_upload, NOT uploaded_file, so
 * the upload-reminders cron's self-heal (which only inspects uploaded_file)
 * could not detect the submission and kept sending reminders + escalations.
 *
 * Matches by (supplierId, periodKey) when metadata.periodKey is present, and
 * falls back to (periodStartDate, periodEndDate) for legacy rows. Returns the
 * count of file_requests transitioned to "submitted".
 */
export async function markSupplierSettlementRequestSubmitted(
  supplierId: string,
  periodStartDate: string,
  periodEndDate: string,
  periodKey: string | null,
  submittedAt: Date = new Date()
): Promise<number> {
  const candidates = await database
    .select()
    .from(fileRequest)
    .where(
      and(
        eq(fileRequest.entityType, "supplier"),
        eq(fileRequest.entityId, supplierId),
        eq(fileRequest.documentType, "settlement_report"),
        or(
          eq(fileRequest.status, "sent"),
          eq(fileRequest.status, "in_progress")
        )
      )
    );

  let updated = 0;
  for (const req of candidates) {
    const meta = req.metadata as Record<string, unknown> | null;
    const metaKey = meta?.periodKey as string | undefined;
    const metaEnd = meta?.periodEndDate as string | undefined;

    // Match strategy: prefer periodKey equality; fall back to periodEndDate
    // (stored as DD/MM/YYYY in metadata) matching the supplied period end.
    let match = false;
    if (periodKey && metaKey) {
      match = periodKey === metaKey;
    } else if (metaEnd) {
      const [endYear, endMonth, endDay] = periodEndDate.split("-");
      const ddmmyyyy = `${endDay}/${endMonth}/${endYear}`;
      match = metaEnd === ddmmyyyy;
    }
    if (!match) continue;

    await updateFileRequestStatus(req.id, "submitted", { submittedAt });
    updated++;
  }

  return updated;
}
