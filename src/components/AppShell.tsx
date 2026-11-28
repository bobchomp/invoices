"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  CloudOff,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  Repeat,
  RefreshCw,
  Settings,
  ScrollText,
  Users,
  AlertTriangle,
  Download,
  Check,
} from "lucide-react";
import { useAuth, signOut } from "@/lib/auth";
import { useDefaultProfile, useSyncState } from "@/lib/hooks";
import { syncNow } from "@/lib/sync";
import { checkForUpdate, type UpdateInfo } from "@/lib/platform";
import { Button, cn } from "./ui";

const NAV = [
  { href: "/dashboard/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/invoices/", label: "Invoices", icon: FileText },
  { href: "/quotes/", label: "Quotes", icon: ScrollText },
  { href: "/recurring/", label: "Recurring", icon: Repeat },
  { href: "/clients/", label: "Clients", icon: Users },
  { href: "/items/", label: "Items", icon: Package },
  { href: "/settings/", label: "Settings", icon: Settings },
];

function SyncIndicator() {
  const s = useSyncState();
  const label =
    s.status === "syncing"
      ? "Syncing…"
      : s.status === "offline"
        ? `Offline${s.pending ? ` · ${s.pending} pending` : ""}`
        : s.status === "error"
          ? "Sync error"
          : s.pending
            ? `${s.pending} pending`
            : "All changes saved";
  const Icon =
    s.status === "syncing" ? Loader2 : s.status === "offline" ? CloudOff : s.status === "error" ? AlertTriangle : s.pending ? RefreshCw : Check;
  return (
    <button
      onClick={() => void syncNow()}
      title={s.error ?? (s.lastSyncedAt ? `Last synced ${new Date(s.lastSyncedAt).toLocaleTimeString()}` : "Sync now")}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs",
        s.status === "error" ? "text-red-600 hover:bg-red-50" : s.status === "offline" ? "text-amber-700 hover:bg-amber-50" : "text-slate-500 hover:bg-slate-100",
      )}
    >
      <Icon size={14} className={s.status === "syncing" ? "animate-spin" : ""} />
      <span className="truncate">{label}</span>
    </button>
  );
}

function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => {
    const run = () => checkForUpdate().then(setUpdate).catch(() => undefined);
    run();
    const t = setInterval(run, 6 * 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  if (!update) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-600 px-4 py-2 text-sm text-white">
      <span>Version {update.version} is available.</span>
      <Button
        size="sm"
        variant="secondary"
        disabled={progress !== null}
        icon={<Download size={14} />}
        onClick={() => {
          setProgress(0);
          update.install(setProgress).catch(() => setProgress(null));
        }}
      >
        {progress === null ? "Update & restart" : `Downloading ${progress}%`}
      </Button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const profile = useDefaultProfile();

  useEffect(() => {
    if (!loading && !session) router.replace("/login/");
  }, [loading, session, router]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <FileText size={16} />
        </div>
        <span className="text-sm font-semibold text-slate-900">{profile?.name || "Invoices"}</span>
      </div>
      <div className="flex-1 space-y-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon size={17} />
              {label}
            </Link>
          );
        })}
      </div>
      <div className="space-y-1 border-t border-slate-200 p-3">
        <SyncIndicator />
        <div className="truncate px-3 text-xs text-slate-400">{session.user.email}</div>
        <button
          onClick={() => void signOut()}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-100"
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <UpdateBanner />
      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-slate-200 bg-white lg:block">{nav}</aside>
        {open && (
          <div className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)}>
            <aside className="h-full w-64 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
              {nav}
            </aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
            <button onClick={() => setOpen(true)} className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100">
              <Menu size={20} />
            </button>
            <span className="text-sm font-semibold">{profile?.name || "Invoices"}</span>
          </header>
          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {profile === null && !pathname.startsWith("/settings") && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
                <span>Add your business details so they appear on your invoices.</span>
                <Link href="/settings/profile/" className="font-medium underline">
                  Set up business profile
                </Link>
              </div>
            )}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
