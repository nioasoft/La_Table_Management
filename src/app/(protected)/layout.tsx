"use client";

import { Component, useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import {
  Sidebar,
  MobileSidebarToggle,
  SidebarProvider,
  useSidebar,
} from "@/components/sidebar";
import { QueryProvider } from "@/lib/query-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ViewerShell } from "@/components/pnl/viewer-shell";
import type { UserRole, UserStatus } from "@/db/schema";
import { cn } from "@/lib/utils";

/** The only page of a view-only user. */
const VIEWER_PATH = "/pnl";

/** Wait between attempts to read the session after a failed one. */
const SESSION_RETRY_MS = 5000;

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("ErrorBoundary caught:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center" dir="rtl">
          <h2 className="text-xl font-semibold">אירעה שגיאה</h2>
          <p className="text-muted-foreground">משהו השתבש. נסו לרענן את הדף.</p>
          <button
            onClick={() => {
              this.setState({ hasError: false });
              window.location.reload();
            }}
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90"
          >
            רענן דף
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

function ProtectedLayoutContent({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const { data: session, isPending, error, refetch } = authClient.useSession();
  const isSigningOut = useRef(false);
  const { isCollapsed } = useSidebar();

  // Close mobile sidebar on navigation
  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [pathname]);

  const userStatus = session
    ? (session.user as { status?: UserStatus })?.status
    : undefined;
  const userRole = session
    ? (session.user as { role?: UserRole })?.role
    : undefined;
  const userName = session?.user?.name;
  const userEmail = session?.user?.email;

  // A view-only user has one page, and staff have their own P&L screen. The APIs refuse them on
  // their own; this only keeps each one on the screen that works for them.
  const isViewer = userRole === "franchisee_owner";
  const isWrongScreen = session != null && isViewer !== (pathname === VIEWER_PATH);

  // The server didn't answer (rate limit, network, 5xx), which says nothing about whether the user
  // is signed in. Only an answer of "no session" or a 401 does.
  const isSessionUnknown = !isPending && !session && error != null && error.status !== 401;

  useEffect(() => {
    if (!isSessionUnknown) return;
    const timer = setTimeout(() => void refetch(), SESSION_RETRY_MS);
    return () => clearTimeout(timer);
  }, [isSessionUnknown, refetch]);

  // Handle redirects for unauthenticated/invalid users
  useEffect(() => {
    if (isPending || isSessionUnknown) return;

    // No valid session, or suspended. proxy.ts only checks that the session
    // cookie EXISTS and bounces /sign-in back to /dashboard, so a dead cookie
    // (expired/deleted session) or a suspended user's cookie would ping-pong
    // forever on a spinner. Sign out first: it clears the cookie server-side.
    // Once only: signing out re-reads the session, which runs this effect again.
    if (!session || userStatus === "suspended") {
      if (isSigningOut.current) return;
      isSigningOut.current = true;
      authClient.signOut().finally(() => router.push("/sign-in"));
      return;
    }

    // Check if user is pending
    if (userStatus === "pending") {
      router.push("/pending-approval");
      return;
    }

    if (isWrongScreen) router.replace(isViewer ? VIEWER_PATH : "/admin/pnl");
  }, [session, isPending, isSessionUnknown, router, userStatus, isViewer, isWrongScreen]);

  // Loading state - show while pending or if redirect conditions are met
  const shouldRedirect =
    !isPending &&
    (!session || userStatus === "pending" || userStatus === "suspended" || isWrongScreen);

  if (isPending || shouldRedirect) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        {isSessionUnknown && (
          <p role="status" className="text-muted-foreground" dir="rtl">
            החיבור לשרת נכשל. מנסים שוב...
          </p>
        )}
      </div>
    );
  }

  if (isViewer) {
    return (
      <ViewerShell userName={userName} onSignOut={() => authClient.signOut().finally(() => router.push("/sign-in"))}>
        <ErrorBoundary>{children}</ErrorBoundary>
      </ViewerShell>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop Sidebar — hidden on mobile via aside's own hidden lg:flex */}
      <Sidebar
        userRole={userRole}
        userName={userName}
        userEmail={userEmail}
      />

      {/* Mobile Sidebar Overlay */}
      {isMobileSidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
          <div className="lg:hidden">
            <Sidebar
              userRole={userRole}
              userName={userName}
              userEmail={userEmail}
              mobile
            />
          </div>
        </>
      )}

      {/* Mobile Toggle Button */}
      <MobileSidebarToggle onClick={() => setIsMobileSidebarOpen(true)} />

      {/* Main Content */}
      <main
        className={cn(
          "transition-[margin] duration-250 ease-[cubic-bezier(0.4,0,0.2,1)] overflow-x-hidden",
          isCollapsed ? "lg:ms-16" : "lg:ms-64"
        )}
      >
        <ErrorBoundary>{children}</ErrorBoundary>
      </main>
    </div>
  );
}

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <QueryProvider>
      <TooltipProvider>
        <SidebarProvider>
          <ProtectedLayoutContent>{children}</ProtectedLayoutContent>
        </SidebarProvider>
      </TooltipProvider>
    </QueryProvider>
  );
}
