"use client";

import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { useState, useCallback, useMemo, useRef, useEffect, type DragEvent } from "react";
import { formatDateAsLocal } from "@/lib/date-utils";
import { useRouter } from "next/navigation";
import { useUrlTab } from "@/hooks/use-url-tab";
import Link from "next/link";
import { withBack } from "@/lib/back-link";
import { authClient } from "@/lib/auth-client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  FileUp,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Plus,
  FileSpreadsheet,
  Search,
  RefreshCw,
  Building2,
  Calendar,
  User,
  AlertCircle,
  Filter,
  X,
  History,
  Eye,
  Upload,
  Clock,
  FileCheck,
  Download,
  Ban,
  BarChart3,
  DollarSign,
  Check,
  Undo2,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { Supplier, Franchisee } from "@/db/schema";
// Imported per file, not through "@/lib/bkmvdata-parser": the barrel pulls in the
// Hebrew decoding tables, which this page loads only when a file is processed.
import { formatAmount } from "@/lib/bkmvdata/formatters";
import { getSupplierSummaryForPeriod } from "@/lib/bkmvdata/filters";
import {
  buildAllAccountsSummary,
  mergeRevenueSummaryIntoAllAccounts,
} from "@/lib/bkmvdata/summaries";
import {
  classifyAccounts,
  filterSuppliersByClassification,
  getCategoryCounts,
  mergeRevenueSummaryIntoClassified,
} from "@/lib/bkmvdata/classification";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CATEGORY_TAB_ORDER,
  CATEGORY_TAB_LABELS,
} from "@/lib/bkmvdata/constants";
import type {
  BkmvParseResult,
  BkmvTransaction,
  AccountCategory,
  CategoryTab,
  ClassifiedAccount,
} from "@/lib/bkmvdata/types";
import {
  matchBkmvSuppliers,
  type BkmvSupplierMatchingResult,
} from "@/lib/supplier-matcher";
import { normalizeName } from "@/lib/franchisee-matcher";
import { upload } from "@vercel/blob/client";
import { BkmvDataExplorer } from "@/components/bkmv-data-explorer";

// Type for franchisee with brand
interface FranchiseeWithBrand extends Franchisee {
  brand: {
    id: string;
    code: string;
    nameHe: string;
    nameEn: string | null;
  } | null;
}

// Type for history item
interface BkmvHistoryItem {
  id: string;
  fileName: string;
  fileSize: number;
  fileUrl: string;
  processingStatus: string;
  periodStartDate: string | null;
  periodEndDate: string | null;
  createdAt: string;
  franchisee: {
    id: string;
    name: string;
    code: string;
  } | null;
  matchStats: {
    total: number;
    exactMatches: number;
    fuzzyMatches: number;
    unmatched: number;
  } | null;
  companyId: string | null;
}

// Type for duplicate check response
interface DuplicateCheckResult {
  exists: boolean;
  existingFile?: {
    id: string;
    fileName: string;
    createdAt: string;
    processingStatus: string;
  };
}

// Helper to get date range from transactions
function getDateRange(transactions: BkmvTransaction[]): { minDate: Date | null; maxDate: Date | null } {
  if (transactions.length === 0) {
    return { minDate: null, maxDate: null };
  }

  let minDate = transactions[0].documentDate;
  let maxDate = transactions[0].documentDate;

  for (const tx of transactions) {
    if (tx.documentDate < minDate) {
      minDate = tx.documentDate;
    }
    if (tx.documentDate > maxDate) {
      maxDate = tx.documentDate;
    }
  }

  return { minDate, maxDate };
}

// Format date for display
function formatDateHebrew(date: Date | null): string {
  if (!date) return "לא זוהה";
  return new Intl.DateTimeFormat('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

const BKMV_TABS = ["upload", "history", "explorer"] as const;

export default function BkmvDataPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState<BkmvParseResult | null>(null);
  const [matchingResults, setMatchingResults] = useState<BkmvSupplierMatchingResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | "matched" | "unmatched" | "review">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [accountSearchQuery, setAccountSearchQuery] = useState("");
  const [matchedFranchisee, setMatchedFranchisee] = useState<FranchiseeWithBrand | null>(null);
  const [franchiseeError, setFranchiseeError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<{ minDate: Date | null; maxDate: Date | null }>({ minDate: null, maxDate: null });

  // A BKMV exported for the wrong year looks fine everywhere until the dashboard
  // still reports the franchisee as missing. Real late uploads top out at ~130
  // days behind; 180 flags only genuinely wrong exports.
  // ponytail: compared against today, not against a requested period — the admin
  // page has no "requested period" to compare to.
  const staleDaysThreshold = 180;
  const fileStaleDays = dateRange.maxDate
    ? Math.floor((Date.now() - dateRange.maxDate.getTime()) / 86_400_000)
    : 0;
  const isStaleFile = fileStaleDays > staleDaysThreshold;

  // Date filter state
  const [filterStartDate, setFilterStartDate] = useState<string>("");
  const [filterEndDate, setFilterEndDate] = useState<string>("");
  const [isDateFiltered, setIsDateFiltered] = useState(false);

  // Classification state
  const [classifiedAccounts, setClassifiedAccounts] = useState<Map<string, ClassifiedAccount>>(new Map());
  // Ref mirrors classifiedAccounts state — allows callbacks to read current values without stale closures
  const classifiedAccountsRef = useRef<Map<string, ClassifiedAccount>>(new Map());
  // Ref is the synchronous source of truth for saved DB classifications
  const savedClassificationsRef = useRef<Map<string, AccountCategory>>(new Map());
  const [activeCategory, setActiveCategory] = useState<CategoryTab>('uncategorized');

  // Helper: update both classifiedAccounts state and ref atomically
  const updateClassifiedAccounts = useCallback((
    updaterOrValue: Map<string, ClassifiedAccount> | ((prev: Map<string, ClassifiedAccount>) => Map<string, ClassifiedAccount>)
  ) => {
    if (typeof updaterOrValue === 'function') {
      setClassifiedAccounts(prev => {
        const next = updaterOrValue(prev);
        classifiedAccountsRef.current = next;
        return next;
      });
    } else {
      classifiedAccountsRef.current = updaterOrValue;
      setClassifiedAccounts(updaterOrValue);
    }
  }, []);

  // History and upload state. The tab is seeded from ?tab= so the review page's
  // "חזרה" can land back on the tab the file was opened from.
  const [activeTab, setActiveTab] = useUrlTab(BKMV_TABS, "upload");
  const [historyFilterFranchisee, setHistoryFilterFranchisee] = useState<string>("all");
  const [historyFilterStatus, setHistoryFilterStatus] = useState<string>("all");
  const [historySearchQuery, setHistorySearchQuery] = useState<string>("");
  const [debouncedHistorySearch, setDebouncedHistorySearch] = useState<string>("");
  const [historyFranchiseeSearch, setHistoryFranchiseeSearch] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<{ fileId: string; fuzzyMatches: number } | null>(null);
  const [duplicateDialog, setDuplicateDialog] = useState<{
    open: boolean;
    existingFile?: DuplicateCheckResult["existingFile"];
  }>({ open: false });
  const [lastBlobUrl, setLastBlobUrl] = useState<string | null>(null);

  // Revenue accounts selected in revenue tab (for saving)
  const [selectedRevenueAccounts, setSelectedRevenueAccounts] = useState<Set<string>>(new Set());
  // Classification save mutation
  const classifyMutation = useMutation({
    mutationFn: async ({
      franchiseeId,
      accountKey,
      category,
      accountName,
    }: {
      franchiseeId: string;
      accountKey: string;
      category: AccountCategory;
      accountName?: string;
    }) => {
      const response = await fetchWithTimeout(
        `/api/franchisees/${franchiseeId}/account-classifications`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountKey, category, accountName }),
        }
      );
      if (!response.ok) throw new Error("Failed to save classification");
      return response.json();
    },
  });

  const bulkClassifyMutation = useMutation({
    mutationFn: async ({
      franchiseeId,
      items,
    }: {
      franchiseeId: string;
      items: Array<{ accountKey: string; category: AccountCategory; accountName?: string }>;
    }) => {
      const response = await fetchWithTimeout(
        `/api/franchisees/${franchiseeId}/account-classifications`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items }),
        }
      );
      if (!response.ok) throw new Error("Failed to save classifications");
      return response.json();
    },
  });

  const { data: session, isPending } = authClient.useSession();
  const userRole = session ? (session.user as { role?: string })?.role : undefined;



  // Fetch suppliers
  const { data: suppliersData, isLoading: isLoadingSuppliers, error: suppliersError } = useQuery({
    queryKey: ["suppliers", "list", { filter: "all" }],
    queryFn: async () => {
      const response = await fetchWithTimeout("/api/suppliers?filter=all");
      if (!response.ok) throw new Error("Failed to fetch suppliers");
      return response.json();
    },
    enabled: !isPending && !!session,
  });

  const suppliers: Supplier[] = suppliersData?.suppliers || [];

  // Fetch blacklist for filtering
  const { data: blacklistData, refetch: refetchBlacklist } = useQuery({
    queryKey: ["bkmvdata", "blacklist"],
    queryFn: async () => {
      const response = await fetchWithTimeout("/api/bkmvdata/blacklist");
      if (!response.ok) throw new Error("Failed to fetch blacklist");
      return response.json();
    },
    enabled: !isPending && !!session,
  });

  // Convert blacklist to Set for matching
  const blacklistedNames = useMemo((): Set<string> => {
    if (!blacklistData?.items) return new Set<string>();
    return new Set<string>(blacklistData.items.map((item: { normalizedName: string }) => item.normalizedName));
  }, [blacklistData]);

  // Map normalized name -> blacklist ID for restoring
  const blacklistIdMap = useMemo((): Map<string, string> => {
    if (!blacklistData?.items) return new Map();
    return new Map(
      blacklistData.items.map((item: { id: string; normalizedName: string }) =>
        [item.normalizedName, item.id]
      )
    );
  }, [blacklistData]);

  // Fetch small suppliers for matching
  const { data: smallSupplierData } = useQuery({
    queryKey: ["bkmvdata", "small-supplier"],
    queryFn: async () => {
      const response = await fetchWithTimeout("/api/bkmvdata/small-supplier");
      if (!response.ok) throw new Error("Failed to fetch small suppliers");
      return response.json();
    },
    enabled: !isPending && !!session,
  });

  // Convert small suppliers to Set for matching
  const smallSupplierNames = useMemo((): Set<string> => {
    if (!smallSupplierData?.items) return new Set<string>();
    return new Set<string>(smallSupplierData.items.map((item: { normalizedName: string }) => item.normalizedName));
  }, [smallSupplierData]);

  // Fetch franchisees for filter dropdown
  const { data: franchiseesData } = useQuery({
    queryKey: ["franchisees", "list"],
    queryFn: async () => {
      const response = await fetchWithTimeout("/api/franchisees");
      if (!response.ok) throw new Error("Failed to fetch franchisees");
      return response.json();
    },
    enabled: !isPending && !!session,
  });

  const franchisees: FranchiseeWithBrand[] = franchiseesData?.franchisees || [];

  // Debounce the file-name search so we don't fire a request on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setDebouncedHistorySearch(historySearchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [historySearchQuery]);

  // Fetch upload history (search applied server-side so we're not capped by limit=50)
  const { data: historyData, isLoading: isLoadingHistory, refetch: refetchHistory } = useQuery({
    queryKey: ["bkmvdata", "history", historyFilterFranchisee, historyFilterStatus, debouncedHistorySearch],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (historyFilterFranchisee && historyFilterFranchisee !== "all") {
        params.set("franchiseeId", historyFilterFranchisee);
      }
      if (historyFilterStatus && historyFilterStatus !== "all") {
        params.set("status", historyFilterStatus);
      }
      if (debouncedHistorySearch) {
        params.set("search", debouncedHistorySearch);
      }
      params.set("limit", "50");
      const response = await fetchWithTimeout(`/api/bkmvdata/history?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch history");
      return response.json();
    },
    enabled: !isPending && !!session && activeTab === "history",
  });

  const historyItems: BkmvHistoryItem[] = historyData?.files || [];

  // Server already filtered by franchisee/status/search — no client-side filter needed
  const filteredHistoryItems = historyItems;

  // Sorted suppliers for dropdown (alphabetically by name)
  const sortedSuppliers = useMemo(() => {
    return [...suppliers].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }, [suppliers]);

  // Sorted franchisees for dropdown
  const sortedFranchisees = useMemo(() => {
    return [...franchisees].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }, [franchisees]);

  const filteredFranchiseesForHistory = useMemo(() => {
    const q = historyFranchiseeSearch.trim().toLowerCase();
    if (!q) return sortedFranchisees;
    return sortedFranchisees.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.code ?? "").toLowerCase().includes(q),
    );
  }, [sortedFranchisees, historyFranchiseeSearch]);

  // Category counts from classified accounts
  const categoryCounts = useMemo(() => {
    return getCategoryCounts(classifiedAccounts);
  }, [classifiedAccounts]);

  // Accounts filtered by active category (for display)
  const categoryAccounts = useMemo(() => {
    const accounts: ClassifiedAccount[] = [];
    for (const account of classifiedAccounts.values()) {
      if (activeCategory === 'all' || account.category === activeCategory) {
        accounts.push(account);
      }
    }
    // Apply search filter for non-supplier account tabs
    const query = accountSearchQuery.toLowerCase().trim();
    const filtered = query
      ? accounts.filter((a) =>
          (a.accountName && a.accountName.toLowerCase().includes(query)) ||
          (a.accountCode && a.accountCode.toLowerCase().includes(query)) ||
          (a.accountType && a.accountType.toLowerCase().includes(query))
        )
      : accounts;
    return filtered.sort((a, b) => Math.abs(b.totalAmount) - Math.abs(a.totalAmount));
  }, [classifiedAccounts, activeCategory, accountSearchQuery]);

  // Update supplier mutation (for adding aliases)
  const updateSupplierMutation = useMutation({
    mutationFn: async ({ supplierId, bkmvAliases }: { supplierId: string; bkmvAliases: string[] }) => {
      const response = await fetchWithTimeout(`/api/suppliers/${supplierId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bkmvAliases }),
      });
      if (!response.ok) throw new Error("Failed to update supplier");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });

  // Add to blacklist mutation (for marking as not relevant)
  const addToBlacklistMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await fetchWithTimeout("/api/bkmvdata/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          notes: "נוסף מדף BKMVDATA - לא רלוונטי להתאמות ספקים",
        }),
      });
      // 409 = already blacklisted, treat as success
      if (!response.ok && response.status !== 409) {
        const data = await response.json();
        throw new Error(data.error || "שגיאה בהוספה לרשימה");
      }
      return response.json();
    },
    retry: false, // Don't retry on error
    onSuccess: () => {
      // Just refresh blacklist - the useEffect will re-run matching automatically
      refetchBlacklist();
    },
  });

  // Remove from blacklist mutation (for restoring blacklisted items)
  const removeFromBlacklistMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetchWithTimeout(`/api/bkmvdata/blacklist?id=${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "שגיאה בהסרה מהרשימה");
      }
      return response.json();
    },
    onSuccess: () => { refetchBlacklist(); },
  });

  // Handle file selection
  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setParseResult(null);
      setMatchingResults([]);
      setError(null);
      setMatchedFranchisee(null);
      setFranchiseeError(null);
      setDateRange({ minDate: null, maxDate: null });
      setUploadSuccess(null);
      setLastBlobUrl(null);
      updateClassifiedAccounts(new Map());
      setActiveCategory('uncategorized');
      setSelectedRevenueAccounts(new Set());
    }
  }, [updateClassifiedAccounts]);

  // Handle drag events
  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    // Validate file type - only .txt files
    if (!file.name.toLowerCase().endsWith(".txt")) {
      setError("יש להעלות קובץ BKMVDATA בפורמט TXT בלבד");
      return;
    }

    setSelectedFile(file);
    setParseResult(null);
    setMatchingResults([]);
    setError(null);
    setMatchedFranchisee(null);
    setFranchiseeError(null);
    setDateRange({ minDate: null, maxDate: null });
    setUploadSuccess(null);
    setLastBlobUrl(null);
    updateClassifiedAccounts(new Map());
    setActiveCategory('uncategorized');
    setSelectedRevenueAccounts(new Set());
  }, [updateClassifiedAccounts]);

  // Generate unique filename with franchisee name, date, and random suffix
  function generateUniqueFileName(
    franchiseeName: string,
    periodDate: string | null,
    originalFileName: string
  ): string {
    // Sanitize franchisee name (keep Hebrew, remove special chars)
    const sanitizedName = franchiseeName
      .replace(/[^a-zA-Z0-9\u0590-\u05FF-_\s]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 30);

    // Format date or use 'unknown'
    const dateStr = periodDate || "unknown";

    // Random suffix
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 6);

    // Get extension
    const ext = originalFileName.includes(".")
      ? originalFileName.substring(originalFileName.lastIndexOf("."))
      : ".txt";

    return `${sanitizedName}_${dateStr}_${timestamp}_${random}${ext}`;
  }

  // Upload file to server using client-side Vercel Blob upload
  const handleUploadToServer = useCallback(async (forceReplace = false) => {
    if (!selectedFile || !parseResult || !matchedFranchisee) return;

    // Client-side file size validation (50MB limit - larger now that we use direct blob upload)
    const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
    if (selectedFile.size > MAX_FILE_SIZE) {
      setError("הקובץ גדול מדי. הגודל המקסימלי הוא 50MB");
      return;
    }

    setIsUploading(true);
    setError(null);

    try {
      // Step 1: Upload directly to Vercel Blob (or reuse existing URL on forceReplace)
      let blobUrl: string;
      if (forceReplace && lastBlobUrl) {
        // Reuse the blob from the first upload attempt - no need to upload again
        blobUrl = lastBlobUrl;
      } else {
        const uniqueFileName = generateUniqueFileName(
          matchedFranchisee.name,
          filterStartDate || null,
          selectedFile.name
        );
        const blob = await upload(uniqueFileName, selectedFile, {
          access: "public",
          handleUploadUrl: "/api/bkmvdata/admin-upload-url",
        });
        blobUrl = blob.url;
        setLastBlobUrl(blobUrl);
      }

      // Step 2: Process the uploaded file
      const response = await fetchWithTimeout("/api/bkmvdata/admin-process", {
        method: "POST",
        timeout: 120_000, // BKMV processing can take >30s for large files (16K+ transactions)
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blobUrl,
          fileName: selectedFile.name,
          fileSize: selectedFile.size,
          franchiseeId: matchedFranchisee.id,
          periodStartDate: filterStartDate || undefined,
          periodEndDate: filterEndDate || undefined,
          forceReplace,
        }),
      });

      // Check response.ok FIRST before parsing JSON
      if (!response.ok) {
        let errorMessage = "שגיאה בעיבוד הקובץ";
        try {
          const data = await response.json();
          if (data.error === "duplicate") {
            // Show duplicate dialog
            setDuplicateDialog({
              open: true,
              existingFile: data.existingFile,
            });
            return;
          }
          errorMessage = data.error || errorMessage;
        } catch {
          errorMessage = `שגיאת שרת: ${response.status}`;
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();

      // Success
      setUploadSuccess({
        fileId: data.file.id,
        fuzzyMatches: data.processing.fuzzyMatches ?? 0,
      });

      // Close duplicate dialog if it was open (forceReplace flow)
      setDuplicateDialog({ open: false });

      // Refresh history
      queryClient.invalidateQueries({ queryKey: ["bkmvdata", "history"] });
    } catch (err) {
      console.error("Error uploading file:", err);
      setError(err instanceof Error ? err.message : "שגיאה בהעלאת הקובץ");
      // Close duplicate dialog so error message is visible
      setDuplicateDialog({ open: false });
    } finally {
      setIsUploading(false);
    }
  }, [selectedFile, parseResult, matchedFranchisee, filterStartDate, filterEndDate, queryClient]);

  // Process uploaded file
  const handleProcessFile = useCallback(async () => {
    if (!selectedFile) return;

    setIsProcessing(true);
    setError(null);
    setFranchiseeError(null);

    try {
      const buffer = await selectedFile.arrayBuffer();
      // Loaded on demand: the Hebrew decoding tables are a third of this page's code
      const { parseBkmvData } = await import("@/lib/bkmvdata/router").catch(
        (err: unknown) => {
          console.error("Failed to load the BKMV parser:", err);
          throw new Error("טעינת רכיב קריאת הקובץ נכשלה. יש לרענן את הדף ולנסות שוב.");
        }
      );
      const result = parseBkmvData(Buffer.from(buffer));
      setParseResult(result);

      // Extract date range from transactions
      const range = getDateRange(result.transactions);
      setDateRange(range);

      // Auto-initialize date filter with file's date range
      if (range.minDate && range.maxDate) {
        setFilterStartDate(formatDateAsLocal(range.minDate));
        setFilterEndDate(formatDateAsLocal(range.maxDate));
      }
      setIsDateFiltered(false);

      // Auto-match franchisee by company ID and load saved classifications
      let savedMap: Map<string, AccountCategory> | undefined;
      let matchedFranchiseeResult: FranchiseeWithBrand | null = null;

      if (result.companyId) {
        try {
          const franchiseeResponse = await fetchWithTimeout(`/api/franchisees?companyId=${encodeURIComponent(result.companyId)}`);
          if (franchiseeResponse.ok) {
            const data = await franchiseeResponse.json();
            if (data.found && data.franchisee) {
              matchedFranchiseeResult = data.franchisee;
              setMatchedFranchisee(data.franchisee);

              // Load saved classifications for this franchisee
              try {
                const classResponse = await fetchWithTimeout(
                  `/api/franchisees/${data.franchisee.id}/account-classifications?format=map`
                );
                if (classResponse.ok) {
                  const classData = await classResponse.json();
                  if (classData.map && Object.keys(classData.map).length > 0) {
                    savedMap = new Map(Object.entries(classData.map)) as Map<string, AccountCategory>;
                    savedClassificationsRef.current = savedMap;
                  }
                }
              } catch {
                // Non-critical - continue without saved classifications
              }
            } else {
              setFranchiseeError(`לא נמצא זכיין עם ח.פ ${result.companyId}`);
            }
          }
        } catch (err) {
          console.error("Error matching franchisee:", err);
          setFranchiseeError("שגיאה בחיפוש זכיין");
        }
      } else {
        setFranchiseeError("מספר חברה (ח.פ) לא נמצא בקובץ");
      }

      // Build all accounts summary, merge revenue data, and classify
      const allAccounts = buildAllAccountsSummary(result);
      mergeRevenueSummaryIntoAllAccounts(allAccounts, result.revenueSummary);
      const classified = classifyAccounts(allAccounts, savedMap);
      mergeRevenueSummaryIntoClassified(classified, result.revenueSummary);
      updateClassifiedAccounts(classified);

      // Default to uncategorized tab if there are uncategorized accounts, otherwise suppliers
      const counts = getCategoryCounts(classified);
      setActiveCategory(counts.uncategorized > 0 ? 'uncategorized' : 'supplier');

      // Filter supplier summary by classification and match
      const supplierFiltered = filterSuppliersByClassification(
        result.supplierSummary,
        classified,
        'supplier'
      );

      const matches = matchBkmvSuppliers(
        supplierFiltered,
        suppliers,
        { minConfidence: 0.6, reviewThreshold: 0.85 },
        blacklistedNames,
        smallSupplierNames
      );
      setMatchingResults(matches);
    } catch (err) {
      console.error("Error processing file:", err);
      setError(err instanceof Error ? err.message : "Failed to process file");
    } finally {
      setIsProcessing(false);
    }
  }, [selectedFile, suppliers, blacklistedNames, smallSupplierNames]);

  // Add alias to supplier
  const handleAddAlias = useCallback(async (supplierId: string, alias: string) => {
    const supplier = suppliers.find(s => s.id === supplierId);
    if (!supplier) return;

    const existingAliases = supplier.bkmvAliases || [];
    const aliasAlreadyExists = existingAliases.includes(alias);

    // Only call the API if the alias is actually new — but ALWAYS re-run matching
    // afterward so the table reflects the current alias state (covers the case where
    // a stale local matchingResults was rendered before the alias was last saved).
    if (!aliasAlreadyExists) {
      await updateSupplierMutation.mutateAsync({
        supplierId,
        bkmvAliases: [...existingAliases, alias],
      });
    }

    // Re-run matching with updated suppliers (use classification-filtered summary like initial load)
    if (parseResult && classifiedAccountsRef.current.size > 0) {
      const effectiveAliases = aliasAlreadyExists
        ? existingAliases
        : [...existingAliases, alias];
      const updatedSuppliers = suppliers.map(s =>
        s.id === supplierId
          ? { ...s, bkmvAliases: effectiveAliases }
          : s
      );

      let summaryToUse = parseResult.supplierSummary;
      if (isDateFiltered && filterStartDate && filterEndDate) {
        const [sY, sM, sD] = filterStartDate.split('-').map(Number);
        const [eY, eM, eD] = filterEndDate.split('-').map(Number);
        summaryToUse = getSupplierSummaryForPeriod(
          parseResult,
          new Date(sY, sM - 1, sD),
          new Date(eY, eM - 1, eD)
        );
      }
      const supplierFiltered = filterSuppliersByClassification(summaryToUse, classifiedAccountsRef.current, 'supplier');

      const matches = matchBkmvSuppliers(
        supplierFiltered,
        updatedSuppliers,
        { minConfidence: 0.6, reviewThreshold: 0.85 },
        blacklistedNames,
        smallSupplierNames
      );
      setMatchingResults(matches);
    }
  }, [suppliers, updateSupplierMutation, parseResult, blacklistedNames, smallSupplierNames, isDateFiltered, filterStartDate, filterEndDate]);

  // Helper to re-run supplier matching with current classification and date filters
  const reRunSupplierMatching = useCallback((
    result: BkmvParseResult,
    classified: Map<string, ClassifiedAccount>,
    currentBlacklist: Set<string>,
    currentSuppliers: Supplier[],
    dateFiltered: boolean,
    startDate?: string,
    endDate?: string,
    currentSmallSuppliers?: Set<string>,
  ) => {
    let summaryToUse = result.supplierSummary;
    if (dateFiltered && startDate && endDate) {
      const [sY, sM, sD] = startDate.split('-').map(Number);
      const [eY, eM, eD] = endDate.split('-').map(Number);
      summaryToUse = getSupplierSummaryForPeriod(
        result,
        new Date(sY, sM - 1, sD),
        new Date(eY, eM - 1, eD)
      );
    }

    const supplierFiltered = filterSuppliersByClassification(summaryToUse, classified, 'supplier');

    return matchBkmvSuppliers(
      supplierFiltered,
      currentSuppliers,
      { minConfidence: 0.6, reviewThreshold: 0.85 },
      currentBlacklist,
      currentSmallSuppliers
    );
  }, []);

  // Handle date filter
  const handleDateFilter = useCallback(() => {
    if (!parseResult || !filterStartDate || !filterEndDate) return;

    // Rebuild classified accounts with date-filtered amounts
    const [sY, sM, sD] = filterStartDate.split("-").map(Number);
    const [eY, eM, eD] = filterEndDate.split("-").map(Number);
    const start = new Date(sY, sM - 1, sD);
    const end = new Date(eY, eM - 1, eD);
    const allAccounts = buildAllAccountsSummary(parseResult, start, end);
    mergeRevenueSummaryIntoAllAccounts(allAccounts, parseResult.revenueSummary);
    const classified = classifyAccounts(allAccounts, savedClassificationsRef.current);
    mergeRevenueSummaryIntoClassified(classified, parseResult.revenueSummary, start, end);
    updateClassifiedAccounts(classified);

    const matches = reRunSupplierMatching(
      parseResult, classified, blacklistedNames, suppliers,
      true, filterStartDate, filterEndDate, smallSupplierNames
    );
    setMatchingResults(matches);
    setIsDateFiltered(true);
  }, [parseResult, filterStartDate, filterEndDate, suppliers, blacklistedNames, reRunSupplierMatching, smallSupplierNames, updateClassifiedAccounts]);

  // Clear date filter
  const handleClearDateFilter = useCallback(() => {
    if (!parseResult) return;

    // Rebuild classified accounts with full (unfiltered) data
    const allAccounts = buildAllAccountsSummary(parseResult);
    mergeRevenueSummaryIntoAllAccounts(allAccounts, parseResult.revenueSummary);
    const classified = classifyAccounts(allAccounts, savedClassificationsRef.current);
    mergeRevenueSummaryIntoClassified(classified, parseResult.revenueSummary);
    updateClassifiedAccounts(classified);

    const matches = reRunSupplierMatching(
      parseResult, classified, blacklistedNames, suppliers, false,
      undefined, undefined, smallSupplierNames
    );
    setMatchingResults(matches);
    setFilterStartDate("");
    setFilterEndDate("");
    setIsDateFiltered(false);
  }, [parseResult, suppliers, blacklistedNames, reRunSupplierMatching, smallSupplierNames, updateClassifiedAccounts]);

  // Re-run matching when blacklist changes
  useEffect(() => {
    if (!parseResult || suppliers.length === 0 || classifiedAccountsRef.current.size === 0) return;

    const matches = reRunSupplierMatching(
      parseResult, classifiedAccountsRef.current, blacklistedNames, suppliers,
      isDateFiltered, filterStartDate, filterEndDate, smallSupplierNames
    );
    setMatchingResults(matches);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blacklistedNames, smallSupplierNames]);

  // Helper: deterministic rebuild of classifiedAccounts from source of truth
  const rebuildClassifiedAccounts = useCallback(() => {
    if (!parseResult) return;
    const start = isDateFiltered && filterStartDate && filterEndDate
      ? (() => { const [y,m,d] = filterStartDate.split('-').map(Number); return new Date(y, m-1, d); })()
      : undefined;
    const end = isDateFiltered && filterStartDate && filterEndDate
      ? (() => { const [y,m,d] = filterEndDate.split('-').map(Number); return new Date(y, m-1, d); })()
      : undefined;
    const allAccounts = buildAllAccountsSummary(parseResult, start, end);
    mergeRevenueSummaryIntoAllAccounts(allAccounts, parseResult.revenueSummary);
    const rebuilt = classifyAccounts(allAccounts, savedClassificationsRef.current);
    mergeRevenueSummaryIntoClassified(rebuilt, parseResult.revenueSummary, start, end);
    updateClassifiedAccounts(rebuilt);
    return rebuilt;
  }, [parseResult, isDateFiltered, filterStartDate, filterEndDate, updateClassifiedAccounts]);

  // Handle quick-classify action (from uncategorized or all tab)
  const handleQuickClassify = useCallback(async (
    accountKey: string,
    category: AccountCategory,
    accountName?: string
  ) => {
    if (!matchedFranchisee) {
      setError("לא ניתן לסווג חשבונות - לא זוהה זכיין. נסה לבחור זכיין ידנית.");
      return;
    }

    // Read from ref to avoid stale closures
    const previousCategory = classifiedAccountsRef.current.get(accountKey)?.category;

    // Synchronously update ref BEFORE async call
    const prevRefMap = savedClassificationsRef.current;
    const nextRefMap = new Map(prevRefMap);
    nextRefMap.set(accountKey, category);
    savedClassificationsRef.current = nextRefMap;

    // Optimistic update for instant visual feedback
    updateClassifiedAccounts(prev => {
      const next = new Map(prev);
      const existing = next.get(accountKey);
      if (existing) {
        next.set(accountKey, { ...existing, category, classificationSource: 'saved' });
      }
      return next;
    });

    // Save to DB
    try {
      await classifyMutation.mutateAsync({
        franchiseeId: matchedFranchisee.id,
        accountKey,
        category,
        accountName,
      });
      // After successful save, full deterministic rebuild ensures correct state
      const rebuilt = rebuildClassifiedAccounts();
      // Re-run supplier matching if supplier category is involved
      if (parseResult && rebuilt && (category === 'supplier' || previousCategory === 'supplier')) {
        const matches = reRunSupplierMatching(
          parseResult, rebuilt, blacklistedNames, suppliers,
          isDateFiltered, filterStartDate, filterEndDate, smallSupplierNames
        );
        setMatchingResults(matches);
      }
    } catch {
      // Rollback ref and optimistic update on error
      savedClassificationsRef.current = prevRefMap;
      updateClassifiedAccounts(prev => {
        const next = new Map(prev);
        const existing = next.get(accountKey);
        if (existing && previousCategory) {
          next.set(accountKey, { ...existing, category: previousCategory, classificationSource: 'saved' });
        }
        return next;
      });
      setError("שגיאה בשמירת הסיווג");
      return;
    }

    // Recalculate stored revenue when revenue category is involved
    if (category === 'revenue' || previousCategory === 'revenue') {
      try {
        await fetchWithTimeout('/api/bkmvdata/recalculate-revenue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ franchiseeId: matchedFranchisee.id }),
        });
      } catch {
        console.error('Revenue recalculation failed — classification was saved');
      }
    }
  }, [matchedFranchisee, classifyMutation, parseResult, blacklistedNames, suppliers, isDateFiltered, filterStartDate, filterEndDate, reRunSupplierMatching, smallSupplierNames, updateClassifiedAccounts, rebuildClassifiedAccounts]);

  // Handle reclassify (reset to uncategorized)
  const handleReclassify = useCallback(async (accountKey: string) => {
    if (!matchedFranchisee || !parseResult) {
      if (!matchedFranchisee) setError("לא ניתן לאפס סיווג - לא זוהה זכיין.");
      return;
    }

    // Read from ref to avoid stale closures
    const previousCategory = classifiedAccountsRef.current.get(accountKey)?.category;
    const accountName = classifiedAccountsRef.current.get(accountKey)?.accountName;

    // Synchronously update ref BEFORE async call
    const prevRefMap = savedClassificationsRef.current;
    const nextRefMap = new Map(prevRefMap);
    nextRefMap.set(accountKey, 'uncategorized');
    savedClassificationsRef.current = nextRefMap;

    // Optimistic update for instant visual feedback
    updateClassifiedAccounts(prev => {
      const next = new Map(prev);
      const existing = next.get(accountKey);
      if (existing) {
        next.set(accountKey, {
          ...existing,
          category: 'uncategorized' as AccountCategory,
          classificationSource: 'saved',
        });
      }
      return next;
    });

    // Save as uncategorized in DB (PUT, not DELETE)
    try {
      await classifyMutation.mutateAsync({
        franchiseeId: matchedFranchisee.id,
        accountKey,
        category: 'uncategorized' as AccountCategory,
        accountName,
      });
      // After successful save, full deterministic rebuild ensures correct state
      const rebuilt = rebuildClassifiedAccounts();
      // Re-run supplier matching if previous category was supplier
      if (rebuilt && previousCategory === 'supplier') {
        const matches = reRunSupplierMatching(
          parseResult, rebuilt, blacklistedNames, suppliers,
          isDateFiltered, filterStartDate, filterEndDate, smallSupplierNames
        );
        setMatchingResults(matches);
      }
    } catch {
      // Rollback ref and optimistic update on error
      savedClassificationsRef.current = prevRefMap;
      updateClassifiedAccounts(prev => {
        const next = new Map(prev);
        const existing = next.get(accountKey);
        if (existing && previousCategory) {
          next.set(accountKey, { ...existing, category: previousCategory, classificationSource: 'saved' });
        }
        return next;
      });
      setError("שגיאה באיפוס הסיווג");
      return;
    }

    // Recalculate stored revenue if previous category was revenue
    if (previousCategory === 'revenue') {
      try {
        await fetchWithTimeout('/api/bkmvdata/recalculate-revenue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ franchiseeId: matchedFranchisee.id }),
        });
      } catch {
        console.error('Revenue recalculation failed — classification was reset');
      }
    }
  }, [matchedFranchisee, parseResult, classifyMutation, blacklistedNames, suppliers, isDateFiltered, filterStartDate, filterEndDate, reRunSupplierMatching, smallSupplierNames, updateClassifiedAccounts, rebuildClassifiedAccounts]);

  // Handle saving selected revenue accounts
  const handleSaveRevenueAccounts = useCallback(async () => {
    if (!matchedFranchisee || selectedRevenueAccounts.size === 0) {
      if (!matchedFranchisee) setError("לא ניתן לשמור קודי הכנסה - לא זוהה זכיין.");
      return;
    }

    const items = Array.from(selectedRevenueAccounts).map(accountKey => {
      const account = classifiedAccountsRef.current.get(accountKey);
      return {
        accountKey,
        category: 'revenue' as AccountCategory,
        accountName: account?.accountName,
      };
    });

    // Synchronously update ref BEFORE async call
    const prevRefMap = savedClassificationsRef.current;
    const nextRefMap = new Map(prevRefMap);
    for (const item of items) {
      nextRefMap.set(item.accountKey, item.category);
    }
    savedClassificationsRef.current = nextRefMap;

    try {
      await bulkClassifyMutation.mutateAsync({
        franchiseeId: matchedFranchisee.id,
        items,
      });

      // Also save as franchisee revenue codes so the processing pipeline can auto-confirm
      try {
        await fetchWithTimeout(`/api/franchisees/${matchedFranchisee.id}/revenue-codes`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            codes: items.map(i => ({
              accountCode: i.accountKey,
              accountName: i.accountName || i.accountKey,
            })),
          }),
        });
      } catch {
        // Non-critical — classification was saved, revenue codes are a bonus
        console.error('Failed to save franchisee revenue codes');
      }

      // Full deterministic rebuild after successful save
      rebuildClassifiedAccounts();

      setSelectedRevenueAccounts(new Set());

      // Recalculate stored revenue with new revenue account selections
      try {
        await fetchWithTimeout('/api/bkmvdata/recalculate-revenue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ franchiseeId: matchedFranchisee.id }),
        });
      } catch {
        console.error('Revenue recalculation failed — revenue codes were saved');
      }
    } catch {
      // Rollback ref on error
      savedClassificationsRef.current = prevRefMap;
      setError("שגיאה בשמירת קודי הכנסה");
    }
  }, [matchedFranchisee, selectedRevenueAccounts, bulkClassifyMutation, rebuildClassifiedAccounts]);

  // Filter and search results
  const filteredResults = useMemo(() => {
    return matchingResults.filter(result => {
      // Hide blacklisted items
      if (result.matchResult.matchType === "blacklisted") return false;

      // Status filter
      if (filterStatus === "matched" && (!result.matchResult.matchedSupplier || result.matchResult.requiresReview)) return false;
      if (filterStatus === "unmatched" && result.matchResult.matchedSupplier) return false;
      if (filterStatus === "review" && (!result.matchResult.matchedSupplier || !result.matchResult.requiresReview)) return false;

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = result.bkmvName.toLowerCase().includes(query);
        const matchesSupplier = result.matchResult.matchedSupplier?.name.toLowerCase().includes(query);
        if (!matchesName && !matchesSupplier) return false;
      }

      return true;
    });
  }, [matchingResults, filterStatus, searchQuery]);

  // Blacklisted results from matching (for the blacklisted tab)
  const blacklistedResults = useMemo(() => {
    return matchingResults.filter(r => r.matchResult.matchType === "blacklisted");
  }, [matchingResults]);

  // Summary stats
  const stats = useMemo(() => ({
    total: matchingResults.length,
    matched: matchingResults.filter(r => r.matchResult.matchedSupplier && !r.matchResult.requiresReview).length,
    review: matchingResults.filter(r => r.matchResult.matchedSupplier && r.matchResult.requiresReview).length,
    unmatched: matchingResults.filter(r => !r.matchResult.matchedSupplier).length,
    totalAmount: matchingResults.reduce((sum, r) => sum + r.amount, 0),
  }), [matchingResults]);

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  // Helper to get status badge variant
  const getStatusBadge = (status: string) => {
    switch (status) {
      case "auto_approved":
        return <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" />אושר אוטומטית</Badge>;
      case "approved":
        return <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" />אושר</Badge>;
      case "needs_review":
        return <Badge variant="warning" className="gap-1"><AlertTriangle className="h-3 w-3" />ממתין לסקירה</Badge>;
      case "processing":
        return <Badge variant="secondary" className="gap-1"><Loader2 className="h-3 w-3 animate-spin" />מעבד</Badge>;
      case "rejected":
        return <Badge variant="destructive" className="gap-1"><XCircle className="h-3 w-3" />נדחה</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6" dir="rtl">
      {/* Duplicate Dialog */}
      <Dialog open={duplicateDialog.open} onOpenChange={(open) => setDuplicateDialog({ ...duplicateDialog, open })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              קובץ קיים לתקופה זו
            </DialogTitle>
            <DialogDescription>
              כבר קיים קובץ BKMVDATA לזכיין ולתקופה שנבחרו.
            </DialogDescription>
          </DialogHeader>
          {duplicateDialog.existingFile && (
            <div className="bg-muted/50 rounded-lg p-4 space-y-2">
              <div><strong>שם קובץ:</strong> {duplicateDialog.existingFile.fileName}</div>
              <div><strong>תאריך העלאה:</strong> {new Date(duplicateDialog.existingFile.createdAt).toLocaleDateString("he-IL")}</div>
              <div><strong>סטטוס:</strong> {getStatusBadge(duplicateDialog.existingFile.processingStatus)}</div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDuplicateDialog({ open: false })} disabled={isUploading}>
              ביטול
            </Button>
            <Button variant="destructive" onClick={() => handleUploadToServer(true)} disabled={isUploading}>
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin ms-2" />
                  מחליף...
                </>
              ) : (
                "החלף קובץ קיים"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold">עיבוד קובץ מבנה אחיד</h1>
          <p className="text-muted-foreground mt-2">
            העלה קובץ BKMVDATA כדי לזהות ספקים ולהשוות מול דוחות ספקים
          </p>
        </div>
        <Link href="/admin/bkmvdata/review">
          <Button variant="outline" className="gap-2">
            <AlertTriangle className="h-4 w-4" />
            תור סקירת קבצים
          </Button>
        </Link>
      </div>

      {/* Tabs for Upload and History */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6" dir="rtl">
        <TabsList className="flex w-full max-w-md gap-1">
          <TabsTrigger value="upload" className="gap-2">
            <Upload className="h-4 w-4" />
            העלאה חדשה
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-2">
            <History className="h-4 w-4" />
            היסטוריה
          </TabsTrigger>
          <TabsTrigger value="explorer" className="gap-2">
            <BarChart3 className="h-4 w-4" />
            סייר נתונים
          </TabsTrigger>
        </TabsList>

        {/* Upload Tab */}
        <TabsContent value="upload" className="space-y-6">

      {/* Upload Section */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5" />
            העלאת קובץ
          </CardTitle>
          <CardDescription>
            בחר קובץ BKMVDATA.txt מהמחשב שלך - המערכת תזהה אוטומטית את הזכיין לפי מספר החברה
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Drag and Drop Zone */}
          <div
            className={`
              relative rounded-lg border-2 border-dashed p-6 transition-colors cursor-pointer
              ${isDragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-muted-foreground/50"}
              ${isProcessing ? "pointer-events-none opacity-50" : ""}
            `}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => {
              if (!isProcessing) {
                fileInputRef.current?.click();
              }
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt"
              onChange={handleFileSelect}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-2 text-center">
              {isProcessing ? (
                <>
                  <Loader2 className="h-10 w-10 text-primary animate-spin" />
                  <p className="text-sm font-medium">מעבד את הקובץ...</p>
                </>
              ) : (
                <>
                  <Upload className={`h-10 w-10 ${isDragging ? "text-primary" : "text-muted-foreground"}`} />
                  <div>
                    <p className="text-sm font-medium">
                      {isDragging ? "שחרר כדי להעלות" : "גרור קובץ לכאן"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      או לחץ לבחירת קובץ
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    קבצים נתמכים: BKMVDATA.txt
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Selected file info and process button */}
          {selectedFile && !isProcessing && (
            <div className="flex items-center justify-between rounded-lg border bg-muted/50 p-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <Button
                onClick={handleProcessFile}
                disabled={isLoadingSuppliers || suppliers.length === 0}
              >
                {isLoadingSuppliers ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin ms-2" />
                    טוען ספקים...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="h-4 w-4 ms-2" />
                    עבד קובץ
                  </>
                )}
              </Button>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          {/* Suppliers loading status */}
          {isLoadingSuppliers && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              טוען רשימת ספקים...
            </div>
          )}

          {suppliersError && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3">
              <p className="text-sm text-destructive">שגיאה בטעינת רשימת הספקים</p>
            </div>
          )}

          {!isLoadingSuppliers && !suppliersError && suppliers.length === 0 && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-50 p-3">
              <p className="text-sm text-amber-700">לא נמצאו ספקים במערכת. יש להוסיף ספקים לפני עיבוד קובץ.</p>
            </div>
          )}

          {!isLoadingSuppliers && suppliers.length > 0 && !selectedFile && (
            <div className="flex items-center gap-2 text-sm text-green-600">
              <CheckCircle2 className="h-4 w-4" />
              {suppliers.length} ספקים נטענו
            </div>
          )}
        </CardContent>
      </Card>

      {/* Parse Results */}
      {parseResult && (
        <>
          {/* File Info & Franchisee Detection */}
          <div className="grid gap-6 md:grid-cols-2 mb-6">
            {/* File Info Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">פרטי קובץ</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-muted-foreground">מספר חברה (ח.פ)</p>
                      <p className="font-medium font-mono">{parseResult.companyId || "לא זוהה"}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">גרסת קובץ</p>
                    <p className="font-medium">{parseResult.fileVersion}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-muted-foreground">טווח תאריכים</p>
                      <p className="font-medium">
                        {formatDateHebrew(dateRange.minDate)} - {formatDateHebrew(dateRange.maxDate)}
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">סה״כ רשומות</p>
                    <p className="font-medium">{parseResult.totalRecords.toLocaleString()}</p>
                  </div>
                </div>

                {isStaleFile && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 p-3">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="text-sm">
                      <p className="font-medium text-amber-800 dark:text-amber-300">
                        ייתכן שזה קובץ מתקופה שגויה
                      </p>
                      <p className="text-amber-700 dark:text-amber-400">
                        הנתונים בקובץ מסתיימים ב-{formatDateHebrew(dateRange.maxDate)} — לפני
                        כ-{fileStaleDays} ימים. בדקי מול הזכיין שהיצוא נעשה לתקופה הנכונה לפני
                        שאת מעלה.
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Franchisee Detection Card */}
            <Card className={matchedFranchisee ? "border-green-500/50" : franchiseeError ? "border-amber-500/50" : ""}>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <User className="h-5 w-5" />
                  זיהוי זכיין
                </CardTitle>
              </CardHeader>
              <CardContent>
                {matchedFranchisee ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      <span className="font-medium text-green-700">זכיין זוהה בהצלחה</span>
                    </div>
                    <div className="bg-green-50 rounded-lg p-3 space-y-1">
                      <p className="font-medium text-lg">{matchedFranchisee.name}</p>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground">
                        <span>קוד: {matchedFranchisee.code}</span>
                        {matchedFranchisee.brand && (
                          <Badge variant="outline">{matchedFranchisee.brand.nameHe}</Badge>
                        )}
                      </div>
                      {matchedFranchisee.companyId && (
                        <p className="text-sm text-muted-foreground font-mono">ח.פ: {matchedFranchisee.companyId}</p>
                      )}
                    </div>
                  </div>
                ) : franchiseeError ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-5 w-5 text-amber-500" />
                      <span className="font-medium text-amber-700">לא ניתן לזהות זכיין</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{franchiseeError}</p>
                    <p className="text-sm text-muted-foreground">
                      יש להוסיף את מספר החברה (ח.פ) בכרטיס הזכיין המתאים
                    </p>
                  </div>
                ) : (
                  <p className="text-muted-foreground">ממתין לעיבוד קובץ...</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Save to Server Section */}
          {matchedFranchisee && parseResult && (
            <Card className={uploadSuccess ? "border-green-500/50 bg-green-50/30" : ""}>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileCheck className="h-5 w-5" />
                  שמירת קובץ בשרת
                </CardTitle>
                <CardDescription>
                  שמור את הקובץ והעיבוד בהיסטוריה לשימוש עתידי
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {uploadSuccess ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      <span className="font-medium text-green-700">קובץ נשמר ואושר!</span>
                    </div>
                    <div className="bg-green-100 rounded-lg p-3 space-y-2">
                      <p className="text-sm text-green-800">
                        העלאה של מנהל מאושרת מיד — אין צורך לאשר שוב בסקירת קבצים.
                      </p>
                      {uploadSuccess.fuzzyMatches > 0 && (
                        <p className="text-sm text-amber-800">
                          {uploadSuccess.fuzzyMatches} שמות התאימו חלקית ולכן לא שויכו לספק.
                          שווה לוודא שאין ביניהם ספק שלנו.
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-2">
                        <a href={withBack(`/admin/bkmvdata/review/${uploadSuccess.fileId}`, "/admin/bkmvdata?tab=history")}>
                          <Button size="sm" variant="outline" className="gap-1">
                            <Eye className="h-3 w-3" />
                            צפה בפרטים
                          </Button>
                        </a>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setUploadSuccess(null);
                            setActiveTab("history");
                          }}
                        >
                          <History className="h-3 w-3 ms-1" />
                          לצפייה בהיסטוריה
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="flex-1 text-sm text-muted-foreground">
                      <p>זכיין: <strong>{matchedFranchisee.name}</strong></p>
                      {filterStartDate && filterEndDate && (
                        <p>תקופה: {new Date(filterStartDate).toLocaleDateString("he-IL")} - {new Date(filterEndDate).toLocaleDateString("he-IL")}</p>
                      )}
                    </div>
                    <Button
                      onClick={() => handleUploadToServer(false)}
                      disabled={isUploading}
                    >
                      {isUploading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin ms-2" />
                          שומר...
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 ms-2" />
                          שמור בשרת
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Date Filter */}
          <Card className={`mb-6 ${isDateFiltered ? "border-blue-500/50 bg-blue-50/30" : ""}`}>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Filter className="h-5 w-5" />
                סינון תקופה
                {isDateFiltered && (
                  <Badge variant="secondary" className="bg-blue-100 text-blue-700">מסונן</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-4">
                <div className="space-y-2">
                  <Label htmlFor="filterStartDate">מתאריך</Label>
                  <Input
                    id="filterStartDate"
                    type="date"
                    value={filterStartDate}
                    onChange={(e) => setFilterStartDate(e.target.value)}
                    className="w-[160px]"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="filterEndDate">עד תאריך</Label>
                  <Input
                    id="filterEndDate"
                    type="date"
                    value={filterEndDate}
                    onChange={(e) => setFilterEndDate(e.target.value)}
                    className="w-[160px]"
                  />
                </div>
                <Button onClick={handleDateFilter} disabled={!filterStartDate || !filterEndDate} variant="default">
                  <Filter className="h-4 w-4 ms-2" />
                  סנן
                </Button>
                {isDateFiltered && (
                  <Button onClick={handleClearDateFilter} variant="outline">
                    <X className="h-4 w-4 ms-2" />
                    נקה
                  </Button>
                )}
                {isDateFiltered && (
                  <div className="text-sm text-blue-700 flex items-center gap-2 me-auto">
                    <Calendar className="h-4 w-4" />
                    מציג נתונים מ-{new Date(filterStartDate).toLocaleDateString('he-IL')} עד {new Date(filterEndDate).toLocaleDateString('he-IL')}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Category Tabs */}
          <div className="mb-6">
            <div className="flex flex-wrap gap-2 mb-4">
              {CATEGORY_TAB_ORDER.map((cat) => {
                const isActive = activeCategory === cat;
                // Compute count per tab
                const count = cat === 'all'
                  ? classifiedAccounts.size
                  : cat === 'blacklisted'
                  ? blacklistedResults.length
                  : categoryCounts[cat];
                // Hide blacklisted tab when empty
                if (cat === 'blacklisted' && count === 0) return null;
                const colorMap: Record<CategoryTab, string> = {
                  all: isActive ? 'bg-cyan-200 text-cyan-900 ring-1 ring-cyan-400' : 'bg-cyan-50 text-cyan-600 hover:bg-cyan-100',
                  uncategorized: isActive ? 'bg-gray-200 text-gray-900 ring-1 ring-gray-400' : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
                  supplier: isActive ? 'bg-blue-200 text-blue-900 ring-1 ring-blue-400' : 'bg-blue-50 text-blue-600 hover:bg-blue-100',
                  revenue: isActive ? 'bg-green-200 text-green-900 ring-1 ring-green-400' : 'bg-green-50 text-green-600 hover:bg-green-100',
                  employee: isActive ? 'bg-purple-200 text-purple-900 ring-1 ring-purple-400' : 'bg-purple-50 text-purple-600 hover:bg-purple-100',
                  expense: isActive ? 'bg-orange-200 text-orange-900 ring-1 ring-orange-400' : 'bg-orange-50 text-orange-600 hover:bg-orange-100',
                  blacklisted: isActive ? 'bg-red-200 text-red-900 ring-1 ring-red-400' : 'bg-red-50 text-red-600 hover:bg-red-100',
                };
                return (
                  <button
                    key={cat}
                    onClick={() => { setActiveCategory(cat); setAccountSearchQuery(""); }}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${colorMap[cat]}`}
                  >
                    {CATEGORY_TAB_LABELS[cat]} ({count})
                  </button>
                );
              })}
            </div>

            {/* ==================== ALL TAB ==================== */}
            {activeCategory === 'all' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg">כל החשבונות</CardTitle>
                      <CardDescription>
                        צפה בכל החשבונות מכל הקטגוריות ושנה סיווג לפי הצורך
                      </CardDescription>
                    </div>
                    <div className="relative">
                      <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="חיפוש חשבון..."
                        value={accountSearchQuery}
                        onChange={(e) => setAccountSearchQuery(e.target.value)}
                        className="ps-9 w-64"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם חשבון</TableHead>
                          <TableHead className="text-right">קוד</TableHead>
                          <TableHead className="text-right">סוג (מקובץ)</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">קטגוריה</TableHead>
                          <TableHead className="text-right">שנה סיווג</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoryAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                              אין חשבונות להצגה
                            </TableCell>
                          </TableRow>
                        ) : (
                          categoryAccounts.map((account) => {
                            const categoryBadgeColors: Record<AccountCategory, string> = {
                              uncategorized: 'bg-gray-100 text-gray-700',
                              supplier: 'bg-blue-100 text-blue-700',
                              revenue: 'bg-green-100 text-green-700',
                              employee: 'bg-purple-100 text-purple-700',
                              expense: 'bg-orange-100 text-orange-700',
                            };
                            return (
                              <TableRow key={account.accountCode}>
                                <TableCell className="font-medium">{account.accountName}</TableCell>
                                <TableCell className="font-mono text-sm">{account.accountCode}</TableCell>
                                <TableCell className="text-sm text-muted-foreground">{account.accountType || '-'}</TableCell>
                                <TableCell className="font-mono">{formatAmount(account.totalAmount)}</TableCell>
                                <TableCell>{account.transactionCount}</TableCell>
                                <TableCell>
                                  <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${categoryBadgeColors[account.category]}`}>
                                    {CATEGORY_LABELS[account.category]}
                                  </span>
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {(CATEGORY_ORDER as AccountCategory[])
                                      .filter((cat) => cat !== account.category && cat !== 'uncategorized')
                                      .map((cat) => (
                                        <button
                                          key={cat}
                                          onClick={() => handleQuickClassify(account.accountCode, cat, account.accountName)}
                                          disabled={!matchedFranchisee || classifyMutation.isPending}
                                          title={!matchedFranchisee ? "נדרש זיהוי זכיין כדי לשמור סיווג" : undefined}
                                          className={`
                                            px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer
                                            ${cat === 'supplier' ? 'bg-blue-50 text-blue-700 hover:bg-blue-200' : ''}
                                            ${cat === 'revenue' ? 'bg-green-50 text-green-700 hover:bg-green-200' : ''}
                                            ${cat === 'employee' ? 'bg-purple-50 text-purple-700 hover:bg-purple-200' : ''}
                                            ${cat === 'expense' ? 'bg-orange-50 text-orange-700 hover:bg-orange-200' : ''}
                                          `}
                                        >
                                          {CATEGORY_LABELS[cat]}
                                        </button>
                                      ))}
                                    <button
                                        onClick={() => handleReclassify(account.accountCode)}
                                        disabled={!matchedFranchisee || classifyMutation.isPending}
                                        className="px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer bg-gray-50 text-gray-600 hover:bg-gray-200"
                                      >
                                        לא רלוונטי
                                      </button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ==================== UNCATEGORIZED TAB ==================== */}
            {activeCategory === 'uncategorized' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg">חשבונות לא מסווגים</CardTitle>
                      <CardDescription>
                        סווג חשבונות לקטגוריה המתאימה
                      </CardDescription>
                    </div>
                    <div className="relative">
                      <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="חיפוש חשבון..."
                        value={accountSearchQuery}
                        onChange={(e) => setAccountSearchQuery(e.target.value)}
                        className="ps-9 w-64"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם חשבון</TableHead>
                          <TableHead className="text-right">קוד</TableHead>
                          <TableHead className="text-right">סוג (מקובץ)</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">סיווג</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoryAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                              אין חשבונות לא מסווגים
                            </TableCell>
                          </TableRow>
                        ) : (
                          categoryAccounts.map((account) => (
                            <TableRow key={account.accountCode}>
                              <TableCell className="font-medium">{account.accountName}</TableCell>
                              <TableCell className="font-mono text-sm">{account.accountCode}</TableCell>
                              <TableCell className="text-sm text-muted-foreground">{account.accountType || '-'}</TableCell>
                              <TableCell className="font-mono">{formatAmount(account.totalAmount)}</TableCell>
                              <TableCell>{account.transactionCount}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap gap-1">
                                  {(['supplier', 'revenue', 'employee', 'expense'] as AccountCategory[]).map((cat) => (
                                    <button
                                      key={cat}
                                      onClick={() => handleQuickClassify(account.accountCode, cat, account.accountName)}
                                      disabled={!matchedFranchisee || classifyMutation.isPending}
                                          title={!matchedFranchisee ? "נדרש זיהוי זכיין כדי לשמור סיווג" : undefined}
                                      className={`
                                        px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer
                                        ${cat === 'supplier' ? 'bg-blue-50 text-blue-700 hover:bg-blue-200' : ''}
                                        ${cat === 'revenue' ? 'bg-green-50 text-green-700 hover:bg-green-200' : ''}
                                        ${cat === 'employee' ? 'bg-purple-50 text-purple-700 hover:bg-purple-200' : ''}
                                        ${cat === 'expense' ? 'bg-orange-50 text-orange-700 hover:bg-orange-200' : ''}
                                      `}
                                    >
                                      {CATEGORY_LABELS[cat]}
                                    </button>
                                  ))}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ==================== SUPPLIER TAB ==================== */}
            {activeCategory === 'supplier' && (
              <>
                {/* Matching Stats */}
                <div className="grid gap-4 md:grid-cols-5 mb-6">
                  <Card
                    className={`cursor-pointer transition-colors ${filterStatus === "all" ? "border-primary ring-1 ring-primary" : "hover:border-muted-foreground/50"}`}
                    onClick={() => setFilterStatus("all")}
                  >
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium">סה״כ ספקים</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">{stats.total}</div>
                      <p className="text-xs text-muted-foreground mt-1">{formatAmount(stats.totalAmount)}</p>
                    </CardContent>
                  </Card>
                  <Card
                    className={`cursor-pointer transition-colors ${filterStatus === "matched" ? "border-green-500 ring-1 ring-green-500" : "hover:border-muted-foreground/50"}`}
                    onClick={() => setFilterStatus("matched")}
                  >
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-500" />
                        תואמים
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-green-600">{stats.matched}</div>
                    </CardContent>
                  </Card>
                  <Card
                    className={`cursor-pointer transition-colors ${filterStatus === "review" ? "border-amber-500 ring-1 ring-amber-500" : "hover:border-muted-foreground/50"}`}
                    onClick={() => setFilterStatus("review")}
                  >
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                        לבדיקה
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-amber-600">{stats.review}</div>
                    </CardContent>
                  </Card>
                  <Card
                    className={`cursor-pointer transition-colors ${filterStatus === "unmatched" ? "border-red-500 ring-1 ring-red-500" : "hover:border-muted-foreground/50"}`}
                    onClick={() => setFilterStatus("unmatched")}
                  >
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <XCircle className="h-4 w-4 text-red-500" />
                        לא תואמים
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-red-600">{stats.unmatched}</div>
                    </CardContent>
                  </Card>
                  <Card className="bg-muted/30">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium">אחוז התאמה</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold">
                        {stats.total > 0 ? Math.round(((stats.matched + stats.review) / stats.total) * 100) : 0}%
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Results Table */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle>ספקים שזוהו בקובץ</CardTitle>
                        <CardDescription>
                          לחץ על &quot;הוסף כשם חלופי&quot; כדי לשמור את ההתאמה לעתיד
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            placeholder="חיפוש ספק..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="ps-9 w-64"
                          />
                        </div>
                        <Button variant="outline" size="sm" onClick={handleProcessFile} disabled={isProcessing}>
                          <RefreshCw className={`h-4 w-4 ms-2 ${isProcessing ? 'animate-spin' : ''}`} />
                          רענן
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-right">שם במבנה אחיד</TableHead>
                            <TableHead className="text-right">סכום</TableHead>
                            <TableHead className="text-right">לפני מע״מ</TableHead>
                            <TableHead className="text-right">עסקאות</TableHead>
                            <TableHead className="text-right">התאמה לספק</TableHead>
                            <TableHead className="text-right">ביטחון</TableHead>
                            <TableHead className="text-right">פעולות</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredResults.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                                {matchingResults.length === 0 ? "לא נמצאו ספקים בקובץ" : "לא נמצאו תוצאות מתאימות לסינון"}
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredResults.map((result, index) => (
                              <TableRow key={index}>
                                <TableCell className="font-medium">{result.bkmvName}</TableCell>
                                <TableCell className="font-mono">{formatAmount(result.amount)}</TableCell>
                                <TableCell className="font-mono text-muted-foreground">{formatAmount(result.amount / 1.18)}</TableCell>
                                <TableCell>{result.transactionCount}</TableCell>
                                <TableCell>
                                  {result.matchResult.matchedSupplier ? (
                                    <div className="flex items-center gap-2">
                                      <span>{result.matchResult.matchedSupplier.name}</span>
                                      <Badge variant="outline" className="text-xs">
                                        {result.matchResult.matchedSupplier.code}
                                      </Badge>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">לא נמצאה התאמה</span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {result.matchResult.matchedSupplier ? (
                                    <Badge
                                      variant={
                                        result.matchResult.confidence >= 0.85
                                          ? "success"
                                          : result.matchResult.confidence >= 0.7
                                          ? "warning"
                                          : "destructive"
                                      }
                                    >
                                      {Math.round(result.matchResult.confidence * 100)}%
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline">-</Badge>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {result.matchResult.matchedSupplier && result.matchResult.matchType.startsWith("fuzzy") && (
                                    <div className="flex flex-wrap items-center gap-2 justify-end">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          handleAddAlias(
                                            result.matchResult.matchedSupplier!.id,
                                            result.bkmvName
                                          )
                                        }
                                        disabled={updateSupplierMutation.isPending}
                                      >
                                        <Plus className="h-4 w-4 ms-1" />
                                        אשר והוסף כינוי
                                      </Button>
                                      <Select onValueChange={(value) => handleAddAlias(value, result.bkmvName)}>
                                        <SelectTrigger className="w-[140px]">
                                          <SelectValue placeholder="בחר אחר" />
                                        </SelectTrigger>
                                        <SelectContent className="max-h-[300px]">
                                          {sortedSuppliers
                                            .filter(s => s.id !== result.matchResult.matchedSupplier?.id)
                                            .map((s) => (
                                              <SelectItem key={s.id} value={s.id}>
                                                {s.name} ({s.code})
                                              </SelectItem>
                                            ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="text-muted-foreground hover:text-destructive"
                                        onClick={() => addToBlacklistMutation.mutate(result.bkmvName)}
                                        disabled={addToBlacklistMutation.isPending}
                                      >
                                        <Ban className="h-4 w-4 ms-1" />
                                        לא רלוונטי
                                      </Button>
                                    </div>
                                  )}
                                  {result.matchResult.matchType.startsWith("exact") && (
                                    <Badge variant="success" className="gap-1">
                                      <CheckCircle2 className="h-3 w-3" />
                                      התאמה מדויקת
                                    </Badge>
                                  )}
                                  {!result.matchResult.matchedSupplier && result.matchResult.alternatives.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-2 justify-end">
                                      <Select onValueChange={(value) => handleAddAlias(value, result.bkmvName)}>
                                        <SelectTrigger className="w-[180px]">
                                          <SelectValue placeholder="בחר ספק ידנית" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {result.matchResult.alternatives.map((alt) => (
                                            <SelectItem key={alt.supplier.id} value={alt.supplier.id}>
                                              {alt.supplier.name} ({Math.round(alt.confidence * 100)}%)
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="text-muted-foreground hover:text-destructive"
                                        onClick={() => addToBlacklistMutation.mutate(result.bkmvName)}
                                        disabled={addToBlacklistMutation.isPending}
                                      >
                                        <Ban className="h-4 w-4 ms-1" />
                                        לא רלוונטי
                                      </Button>
                                    </div>
                                  )}
                                  {!result.matchResult.matchedSupplier && result.matchResult.alternatives.length === 0 && (
                                    <div className="flex flex-wrap items-center gap-2 justify-end">
                                      <Select onValueChange={(value) => handleAddAlias(value, result.bkmvName)}>
                                        <SelectTrigger className="w-[180px]">
                                          <SelectValue placeholder="בחר ספק מהרשימה" />
                                        </SelectTrigger>
                                        <SelectContent className="max-h-[300px]">
                                          {sortedSuppliers.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>
                                              <span className="flex items-center gap-2">
                                                <span>{s.name}</span>
                                                <span className="text-xs text-muted-foreground">({s.code})</span>
                                              </span>
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="text-muted-foreground hover:text-destructive"
                                        onClick={() => addToBlacklistMutation.mutate(result.bkmvName)}
                                        disabled={addToBlacklistMutation.isPending}
                                      >
                                        <Ban className="h-4 w-4 ms-1" />
                                        לא רלוונטי
                                      </Button>
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            {/* ==================== REVENUE TAB ==================== */}
            {activeCategory === 'revenue' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <DollarSign className="h-5 w-5" />
                        חשבונות הכנסות
                      </CardTitle>
                      <CardDescription>
                        בחר חשבונות הכנסות ושמור לזכיין
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="חיפוש חשבון..."
                          value={accountSearchQuery}
                          onChange={(e) => setAccountSearchQuery(e.target.value)}
                          className="ps-9 w-64"
                        />
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם חשבון</TableHead>
                          <TableHead className="text-right">קוד</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">מקור</TableHead>
                          <TableHead className="text-right">פעולות</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoryAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                              אין חשבונות הכנסות
                            </TableCell>
                          </TableRow>
                        ) : (
                          categoryAccounts.map((account) => {
                            const monthlyEntries = Object.entries(account.monthlyBreakdown || {}).sort(([a], [b]) => a.localeCompare(b));
                            return (
                              <TableRow key={account.accountCode}>
                                <TableCell className="font-medium">{account.accountName}</TableCell>
                                <TableCell className="font-mono text-sm">{account.accountCode}</TableCell>
                                <TableCell className="font-mono">{formatAmount(account.totalAmount)}</TableCell>
                                <TableCell>{account.transactionCount}</TableCell>
                                <TableCell>
                                  {account.classificationSource === 'saved' ? (
                                    <Badge variant="success" className="gap-1">
                                      <Check className="h-3 w-3" />
                                      שמור
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline">אוטומטי</Badge>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {(['supplier', 'employee', 'expense'] as AccountCategory[]).map((cat) => (
                                      <button
                                        key={cat}
                                        onClick={() => handleQuickClassify(account.accountCode, cat, account.accountName)}
                                        disabled={!matchedFranchisee || classifyMutation.isPending}
                                          title={!matchedFranchisee ? "נדרש זיהוי זכיין כדי לשמור סיווג" : undefined}
                                        className={`
                                          px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer
                                          ${cat === 'supplier' ? 'bg-blue-50 text-blue-700 hover:bg-blue-200' : ''}
                                          ${cat === 'employee' ? 'bg-purple-50 text-purple-700 hover:bg-purple-200' : ''}
                                          ${cat === 'expense' ? 'bg-orange-50 text-orange-700 hover:bg-orange-200' : ''}
                                        `}
                                      >
                                        {CATEGORY_LABELS[cat]}
                                      </button>
                                    ))}
                                    <button
                                        onClick={() => handleReclassify(account.accountCode)}
                                        disabled={!matchedFranchisee || classifyMutation.isPending}
                                        className="px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer bg-gray-50 text-gray-600 hover:bg-gray-200"
                                      >
                                        לא רלוונטי
                                      </button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ==================== EMPLOYEE TAB ==================== */}
            {activeCategory === 'employee' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">חשבונות עובדים</CardTitle>
                    <div className="relative">
                      <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="חיפוש חשבון..."
                        value={accountSearchQuery}
                        onChange={(e) => setAccountSearchQuery(e.target.value)}
                        className="ps-9 w-64"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם חשבון</TableHead>
                          <TableHead className="text-right">קוד</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">פעולות</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoryAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                              אין חשבונות עובדים
                            </TableCell>
                          </TableRow>
                        ) : (
                          categoryAccounts.map((account) => (
                            <TableRow key={account.accountCode}>
                              <TableCell className="font-medium">{account.accountName}</TableCell>
                              <TableCell className="font-mono text-sm">{account.accountCode}</TableCell>
                              <TableCell className="font-mono">{formatAmount(account.totalAmount)}</TableCell>
                              <TableCell>{account.transactionCount}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-1">
                                  {(['supplier', 'revenue', 'expense'] as AccountCategory[]).map((cat) => (
                                    <button
                                      key={cat}
                                      onClick={() => handleQuickClassify(account.accountCode, cat, account.accountName)}
                                      disabled={!matchedFranchisee || classifyMutation.isPending}
                                          title={!matchedFranchisee ? "נדרש זיהוי זכיין כדי לשמור סיווג" : undefined}
                                      className={`
                                        px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer
                                        ${cat === 'supplier' ? 'bg-blue-50 text-blue-700 hover:bg-blue-200' : ''}
                                        ${cat === 'revenue' ? 'bg-green-50 text-green-700 hover:bg-green-200' : ''}
                                        ${cat === 'expense' ? 'bg-orange-50 text-orange-700 hover:bg-orange-200' : ''}
                                      `}
                                    >
                                      {CATEGORY_LABELS[cat]}
                                    </button>
                                  ))}
                                  <button
                                      onClick={() => handleReclassify(account.accountCode)}
                                      disabled={!matchedFranchisee || classifyMutation.isPending}
                                      className="px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer bg-gray-50 text-gray-600 hover:bg-gray-200"
                                    >
                                      לא רלוונטי
                                    </button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ==================== EXPENSE TAB ==================== */}
            {activeCategory === 'expense' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">חשבונות הוצאות</CardTitle>
                    <div className="relative">
                      <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="חיפוש חשבון..."
                        value={accountSearchQuery}
                        onChange={(e) => setAccountSearchQuery(e.target.value)}
                        className="ps-9 w-64"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם חשבון</TableHead>
                          <TableHead className="text-right">קוד</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">פעולות</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categoryAccounts.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                              אין חשבונות הוצאות
                            </TableCell>
                          </TableRow>
                        ) : (
                          categoryAccounts.map((account) => (
                            <TableRow key={account.accountCode}>
                              <TableCell className="font-medium">{account.accountName}</TableCell>
                              <TableCell className="font-mono text-sm">{account.accountCode}</TableCell>
                              <TableCell className="font-mono">{formatAmount(account.totalAmount)}</TableCell>
                              <TableCell>{account.transactionCount}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-1">
                                  {(['supplier', 'revenue', 'employee'] as AccountCategory[]).map((cat) => (
                                    <button
                                      key={cat}
                                      onClick={() => handleQuickClassify(account.accountCode, cat, account.accountName)}
                                      disabled={!matchedFranchisee || classifyMutation.isPending}
                                          title={!matchedFranchisee ? "נדרש זיהוי זכיין כדי לשמור סיווג" : undefined}
                                      className={`
                                        px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer
                                        ${cat === 'supplier' ? 'bg-blue-50 text-blue-700 hover:bg-blue-200' : ''}
                                        ${cat === 'revenue' ? 'bg-green-50 text-green-700 hover:bg-green-200' : ''}
                                        ${cat === 'employee' ? 'bg-purple-50 text-purple-700 hover:bg-purple-200' : ''}
                                      `}
                                    >
                                      {CATEGORY_LABELS[cat]}
                                    </button>
                                  ))}
                                  <button
                                      onClick={() => handleReclassify(account.accountCode)}
                                      disabled={!matchedFranchisee || classifyMutation.isPending}
                                      className="px-2 py-0.5 text-xs rounded-full font-medium transition-colors cursor-pointer bg-gray-50 text-gray-600 hover:bg-gray-200"
                                    >
                                      לא רלוונטי
                                    </button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ==================== BLACKLISTED TAB ==================== */}
            {activeCategory === 'blacklisted' && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Ban className="h-5 w-5" />
                        שמות לא רלוונטיים
                      </CardTitle>
                      <CardDescription>
                        שמות שסומנו כלא רלוונטיים להתאמות ספקים. לחץ &quot;שחזר&quot; כדי להחזיר להתאמה
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">שם בקובץ</TableHead>
                          <TableHead className="text-right">סכום</TableHead>
                          <TableHead className="text-right">עסקאות</TableHead>
                          <TableHead className="text-right">פעולות</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {blacklistedResults.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                              אין שמות לא רלוונטיים בקובץ הנוכחי
                            </TableCell>
                          </TableRow>
                        ) : (
                          blacklistedResults.map((result, index) => {
                            const normalizedBkmvName = normalizeName(result.bkmvName);
                            const blacklistId = blacklistIdMap.get(normalizedBkmvName);
                            return (
                              <TableRow key={index}>
                                <TableCell className="font-medium">{result.bkmvName}</TableCell>
                                <TableCell className="font-mono">{formatAmount(result.amount)}</TableCell>
                                <TableCell>{result.transactionCount}</TableCell>
                                <TableCell>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      if (blacklistId) removeFromBlacklistMutation.mutate(blacklistId);
                                    }}
                                    disabled={!blacklistId || removeFromBlacklistMutation.isPending}
                                  >
                                    <Undo2 className="h-4 w-4 ms-1" />
                                    שחזר
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-6">
          {/* Filters */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Filter className="h-5 w-5" />
                סינון היסטוריה
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-4">
                <div className="space-y-2">
                  <Label htmlFor="historyFranchisee">זכיין</Label>
                  <Select
                    value={historyFilterFranchisee}
                    onValueChange={setHistoryFilterFranchisee}
                  >
                    <SelectTrigger className="w-[200px]">
                      <SelectValue placeholder="כל הזכיינים" />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      <div className="p-2 sticky top-0 bg-popover z-10 border-b">
                        <Input
                          type="search"
                          placeholder="חיפוש לפי שם זכיין או קוד..."
                          value={historyFranchiseeSearch}
                          onChange={(e) => setHistoryFranchiseeSearch(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="h-8"
                        />
                      </div>
                      <SelectItem value="all">כל הזכיינים</SelectItem>
                      {filteredFranchiseesForHistory.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name} ({f.code})
                        </SelectItem>
                      ))}
                      {filteredFranchiseesForHistory.length === 0 && historyFranchiseeSearch && (
                        <div className="p-2 text-sm text-muted-foreground text-center">
                          לא נמצאו זכיינים
                        </div>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="historyStatus">סטטוס</Label>
                  <Select
                    value={historyFilterStatus}
                    onValueChange={setHistoryFilterStatus}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="כל הסטטוסים" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">כל הסטטוסים</SelectItem>
                      <SelectItem value="auto_approved">אושר אוטומטית</SelectItem>
                      <SelectItem value="needs_review">ממתין לסקירה</SelectItem>
                      <SelectItem value="approved">אושר</SelectItem>
                      <SelectItem value="rejected">נדחה</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 flex-1 min-w-[220px]">
                  <Label htmlFor="historySearch">חיפוש לפי זכיין</Label>
                  <Input
                    id="historySearch"
                    type="search"
                    placeholder="חיפוש לפי שם זכיין או קוד..."
                    value={historySearchQuery}
                    onChange={(e) => setHistorySearchQuery(e.target.value)}
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetchHistory()}
                  disabled={isLoadingHistory}
                >
                  <RefreshCw className={`h-4 w-4 ms-2 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                  רענן
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* History Table */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5" />
                היסטוריית העלאות
              </CardTitle>
              <CardDescription>
                קבצי BKMVDATA שהועלו בעבר
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingHistory ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : filteredHistoryItems.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <FileSpreadsheet className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>{historySearchQuery ? "לא נמצאו קבצים מתאימים לחיפוש" : "לא נמצאו קבצים בהיסטוריה"}</p>
                </div>
              ) : (
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-right">זכיין</TableHead>
                        <TableHead className="text-right">שם קובץ</TableHead>
                        <TableHead className="text-right">תקופה</TableHead>
                        <TableHead className="text-right">סטטוס</TableHead>
                        <TableHead className="text-right">התאמות</TableHead>
                        <TableHead className="text-right">תאריך העלאה</TableHead>
                        <TableHead className="text-right">פעולות</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredHistoryItems.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>
                            {item.franchisee ? (
                              <div>
                                <span className="font-medium">{item.franchisee.name}</span>
                                <span className="text-xs text-muted-foreground me-2">({item.franchisee.code})</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">לא זוהה</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-sm">{item.fileName}</TableCell>
                          <TableCell>
                            {item.periodStartDate && item.periodEndDate ? (
                              <span className="text-sm">
                                {new Date(item.periodStartDate).toLocaleDateString("he-IL")} - {new Date(item.periodEndDate).toLocaleDateString("he-IL")}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell>{getStatusBadge(item.processingStatus)}</TableCell>
                          <TableCell>
                            {item.matchStats ? (
                              <div className="flex items-center gap-2 text-sm">
                                <span className="text-green-600">{item.matchStats.exactMatches}</span>
                                <span className="text-muted-foreground">/</span>
                                <span className="text-amber-600">{item.matchStats.fuzzyMatches}</span>
                                <span className="text-muted-foreground">/</span>
                                <span className="text-red-600">{item.matchStats.unmatched}</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1 text-sm text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {new Date(item.createdAt).toLocaleDateString("he-IL")}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <a href={withBack(`/admin/bkmvdata/review/${item.id}`, "/admin/bkmvdata?tab=history")}>
                                <Button size="sm" variant="outline" className="gap-1">
                                  <Eye className="h-3 w-3" />
                                  צפה
                                </Button>
                              </a>
                              {item.fileUrl && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="gap-1"
                                  onClick={async () => {
                                    try {
                                      const res = await fetchWithTimeout(item.fileUrl);
                                      const blob = await res.blob();
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement("a");
                                      a.href = url;
                                      a.download = item.fileName || "BKMVDATA.txt";
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    } catch {
                                      // Fallback: open in new tab
                                      window.open(item.fileUrl, "_blank");
                                    }
                                  }}
                                >
                                  <Download className="h-3 w-3" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Explorer Tab */}
        <TabsContent value="explorer" className="space-y-6">
          <BkmvDataExplorer />
        </TabsContent>
      </Tabs>
    </div>
  );
}
