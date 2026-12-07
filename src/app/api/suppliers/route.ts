import { NextRequest, NextResponse } from "next/server";
import {
  requireAdminOrSuperUser,
  isAuthError,
} from "@/lib/api-middleware";
import {
  createSupplier,
  getSupplierStats,
  isSupplierCodeUnique,
  setSupplierBrands,
  getSupplierBrands,
  validateFileMapping,
  getSuppliersWithBrands,
} from "@/data-access/suppliers";
import { randomUUID } from "crypto";
import { inactiveFromError } from "@/lib/supplier-activity";
import { paymentDaySchema, paymentEmailSchema } from "@/schemas/debt-aging";
import type { SupplierFileMapping, CommissionException } from "@/db/schema";

/**
 * GET /api/suppliers - Get all suppliers (Admin/Super User only)
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAdminOrSuperUser(request);
    if (isAuthError(authResult)) return authResult;

    const searchParams = request.nextUrl.searchParams;
    const filter = searchParams.get("filter");
    const hasHashavshevet = searchParams.get("hasHashavshevet") === "true";

    // Use optimized single-query function instead of N+1 pattern
    const activeOnly = filter === "active";
    let suppliersWithBrands = await getSuppliersWithBrands(activeOnly);

    // Filter to only suppliers with hashavshevet code if requested
    if (hasHashavshevet) {
      suppliersWithBrands = suppliersWithBrands.filter(s => s.hashavshevetCode);
    }

    // Get stats if requested
    const includeStats = searchParams.get("stats") === "true";
    const stats = includeStats ? await getSupplierStats() : null;

    return NextResponse.json({ suppliers: suppliersWithBrands, stats });
  } catch (error) {
    console.error("Error fetching suppliers:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/suppliers - Create a new supplier (Admin/Super User only)
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAdminOrSuperUser(request);
    if (isAuthError(authResult)) return authResult;
    const { user } = authResult;

    const body = await request.json();
    const {
      code,
      name,
      companyId,
      description,
      contactName,
      contactEmail,
      contactPhone,
      secondaryContactName,
      secondaryContactEmail,
      secondaryContactPhone,
      address,
      taxId,
      paymentTerms,
      defaultCommissionRate,
      commissionType,
      settlementFrequency,
      vatIncluded,
      vatExempt,
      isActive,
      inactiveFrom,
      brandIds,
      fileMapping,
      commissionExceptions,
      bkmvAliases,
      franchiseeFundEnabled,
      franchiseeFundPercentage,
      isKosher,
      paymentEmail,
      paymentDayOfMonth,
    } = body;

    // Validate required fields
    if (!code || !name) {
      return NextResponse.json(
        { error: "Code and name are required" },
        { status: 400 }
      );
    }

    // Check if code is unique
    const isUnique = await isSupplierCodeUnique(code);
    if (!isUnique) {
      return NextResponse.json(
        { error: "Supplier code already exists" },
        { status: 400 }
      );
    }

    // Validate file mapping if provided
    let validatedFileMapping: SupplierFileMapping | null = null;
    if (fileMapping) {
      const fileMappingData: SupplierFileMapping = {
        fileType: fileMapping.fileType,
        columnMappings: {
          franchiseeColumn: fileMapping.columnMappings?.franchiseeColumn || "",
          amountColumn: fileMapping.columnMappings?.amountColumn || "",
          dateColumn: fileMapping.columnMappings?.dateColumn || "",
        },
        headerRow: Number(fileMapping.headerRow) || 1,
        dataStartRow: Number(fileMapping.dataStartRow) || 2,
        rowsToSkip: fileMapping.rowsToSkip !== undefined && fileMapping.rowsToSkip !== null
          ? Number(fileMapping.rowsToSkip)
          : undefined,
        skipKeywords: Array.isArray(fileMapping.skipKeywords) ? fileMapping.skipKeywords : [],
      };

      const validationErrors = validateFileMapping(fileMappingData);
      if (validationErrors.length > 0) {
        return NextResponse.json(
          { error: "File mapping validation failed", details: validationErrors },
          { status: 400 }
        );
      }
      validatedFileMapping = fileMappingData;
    }

    // Validate commission exceptions if provided
    let validatedCommissionExceptions: CommissionException[] | null = null;
    if (commissionExceptions && Array.isArray(commissionExceptions)) {
      validatedCommissionExceptions = commissionExceptions
        .filter((e: CommissionException) => e.identifier && e.identifier.trim() !== "")
        .map((e: CommissionException) => ({
          identifier: e.identifier.trim(),
          rate: typeof e.rate === "number" ? e.rate : parseFloat(e.rate) || 0,
          matchType: e.matchType || "keyword",
          notes: e.notes || undefined,
        }));
    }

    // Validate bkmvAliases if provided
    const validatedBkmvAliases = Array.isArray(bkmvAliases)
      ? bkmvAliases.filter((a: string) => typeof a === "string" && a.trim() !== "").map((a: string) => a.trim())
      : null;

    // Debt-aging reminders: where they go and the supplier's fixed payment day.
    const parsedPaymentEmail = paymentEmailSchema.safeParse(paymentEmail ?? null);
    if (!parsedPaymentEmail.success) {
      return NextResponse.json({ error: parsedPaymentEmail.error.issues[0]?.message }, { status: 400 });
    }
    const parsedPaymentDay = paymentDaySchema.safeParse(paymentDayOfMonth ?? null);
    if (!parsedPaymentDay.success) {
      return NextResponse.json({ error: parsedPaymentDay.error.issues[0]?.message }, { status: 400 });
    }

    const supplierId = randomUUID();
    const dateError = inactiveFromError(isActive !== false, inactiveFrom);
    if (dateError) {
      return NextResponse.json({ error: dateError }, { status: 400 });
    }

    const newSupplier = await createSupplier({
      id: supplierId,
      code,
      name,
      companyId: companyId || null,
      description: description || null,
      contactName: contactName || null,
      contactEmail: contactEmail || null,
      contactPhone: contactPhone || null,
      secondaryContactName: secondaryContactName || null,
      secondaryContactEmail: secondaryContactEmail || null,
      secondaryContactPhone: secondaryContactPhone || null,
      address: address || null,
      taxId: taxId || null,
      paymentTerms: paymentTerms || null,
      defaultCommissionRate: defaultCommissionRate || null,
      commissionType: commissionType || "percentage",
      settlementFrequency: settlementFrequency || "monthly",
      vatIncluded: vatIncluded !== undefined ? vatIncluded : false,
      vatExempt: vatExempt !== undefined ? vatExempt : false,
      fileMapping: validatedFileMapping,
      commissionExceptions: validatedCommissionExceptions,
      bkmvAliases: validatedBkmvAliases,
      franchiseeFundEnabled: franchiseeFundEnabled ?? false,
      franchiseeFundPercentage: franchiseeFundEnabled && franchiseeFundPercentage
        ? String(franchiseeFundPercentage)
        : null,
      isActive: isActive !== undefined ? isActive : true,
      inactiveFrom: isActive === false ? inactiveFrom : null,
      isKosher: isKosher !== undefined ? isKosher : true,
      paymentEmail: parsedPaymentEmail.data || null,
      paymentDayOfMonth: parsedPaymentDay.data,
      createdBy: user.id,
    });

    // Set brand associations if provided
    if (brandIds && Array.isArray(brandIds) && brandIds.length > 0) {
      await setSupplierBrands(supplierId, brandIds);
    }

    // Fetch the brands for the response
    const brands = await getSupplierBrands(supplierId);

    return NextResponse.json(
      { supplier: { ...newSupplier, brands } },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating supplier:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
