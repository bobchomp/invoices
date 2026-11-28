"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus } from "lucide-react";
import { formatDate, formatMoney, todayISO } from "@shared/format.ts";
import { alive, useClients, useDefaultProfile, useLocal } from "@/lib/hooks";
import { balanceOf, displayStatus } from "@/lib/status";
import { Button, Card, CardHeader, PageHeader, Select, StatusBadge } from "@/components/ui";

export default function DashboardPage() {
  const router = useRouter();
  const profile = useDefaultProfile();
  const docs = useLocal(async (db) => alive(await db.documents.toArray()));
  const payments = useLocal(async (db) => alive(await db.payments.toArray()));
  const clients = useClients();
  const clientName = useMemo(() => new Map((clients ?? []).map((c) => [c.id, c.name])), [clients]);

  const currencies = useMemo(() => {
    const set = new Set<string>([profile?.default_currency ?? "GBP"]);
    (docs ?? []).forEach((d) => set.add(d.currency));
    return [...set];
  }, [docs, profile]);
  const [picked, setPicked] = useState<string | null>(null);
  const currency = picked ?? profile?.default_currency ?? "GBP";

  const stats = useMemo(() => {
    const today = todayISO();
    const month = today.slice(0, 7);
    const year = today.slice(0, 4);
    const invoices = (docs ?? []).filter((d) => d.kind === "invoice" && d.currency === currency);
    const open = invoices.filter((d) => d.status === "sent" || d.status === "partial");
    const overdue = open.filter((d) => d.due_date && d.due_date < today);
    const docCurrency = new Map((docs ?? []).map((d) => [d.id, d.currency]));
    const pays = (payments ?? []).filter((p) => docCurrency.get(p.document_id) === currency);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

    const months: { key: string; label: string; total: number }[] = [];
    const d = new Date(`${month}-01T00:00:00Z`);
    for (let i = 11; i >= 0; i--) {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
      const key = m.toISOString().slice(0, 7);
      months.push({
        key,
        label: m.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }),
        total: sum(pays.filter((p) => p.paid_on.startsWith(key)).map((p) => Number(p.amount))),
      });
    }

    return {
      outstanding: sum(open.map(balanceOf)),
      openCount: open.length,
      overdue: sum(overdue.map(balanceOf)),
      overdueList: overdue.sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")),
      paidMonth: sum(pays.filter((p) => p.paid_on.startsWith(month)).map((p) => Number(p.amount))),
      paidYear: sum(pays.filter((p) => p.paid_on.startsWith(year)).map((p) => Number(p.amount))),
      drafts: invoices.filter((d) => d.status === "draft").length,
      months,
      recent: [...(docs ?? [])]
        .filter((x) => x.kind === "invoice")
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 6),
      openQuotes: (docs ?? []).filter((x) => x.kind === "quote" && (x.status === "sent" || x.status === "accepted")),
    };
  }, [docs, payments, currency]);

  const max = Math.max(1, ...stats.months.map((m) => m.total));

  const tiles = [
    { label: "Outstanding", value: formatMoney(stats.outstanding, currency), sub: `${stats.openCount} unpaid invoice${stats.openCount === 1 ? "" : "s"}` },
    { label: "Overdue", value: formatMoney(stats.overdue, currency), sub: `${stats.overdueList.length} overdue`, alert: stats.overdue > 0 },
    { label: "Paid this month", value: formatMoney(stats.paidMonth, currency) },
    { label: "Paid this year", value: formatMoney(stats.paidYear, currency) },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        actions={
          <>
            {currencies.length > 1 && (
              <Select className="w-24" value={currency} onChange={(e) => setPicked(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
            <Button onClick={() => router.push("/quotes/edit/")}>New quote</Button>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push("/invoices/edit/")}>
              New invoice
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label} className="p-5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              {t.alert && <AlertCircle size={13} className="text-red-500" />}
              {t.label}
            </div>
            <div className={`mt-2 text-2xl font-semibold tabular-nums ${t.alert ? "text-red-600" : "text-slate-900"}`}>{t.value}</div>
            {t.sub && <div className="mt-1 text-xs text-slate-400">{t.sub}</div>}
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Payments received" description={`Last 12 months · ${currency}`} />
          <div className="flex h-56 items-end gap-2 px-5 pb-4 pt-6">
            {stats.months.map((m) => (
              <div key={m.key} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="relative flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-md bg-indigo-500/80 transition-colors group-hover:bg-indigo-600"
                    style={{ height: `${(m.total / max) * 100}%`, minHeight: m.total ? 4 : 0 }}
                  />
                  <div className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-0.5 text-[10px] text-white group-hover:block">
                    {formatMoney(m.total, currency)}
                  </div>
                </div>
                <span className="text-[10px] text-slate-400">{m.label}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Overdue" />
          {stats.overdueList.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">Nothing overdue 🎉</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.overdueList.slice(0, 6).map((d) => (
                <li key={d.id}>
                  <Link href={`/invoices/edit/?id=${d.id}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                    <div>
                      <div className="font-medium text-slate-800">{d.number}</div>
                      <div className="text-xs text-slate-500">
                        {clientName.get(d.client_id ?? "")} · due {formatDate(d.due_date)}
                      </div>
                    </div>
                    <span className="font-medium tabular-nums text-red-600">{formatMoney(balanceOf(d), d.currency)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Recent invoices" actions={<Link href="/invoices/" className="text-xs font-medium text-indigo-600">View all</Link>} />
          {stats.recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No invoices yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.recent.map((d) => (
                <li key={d.id}>
                  <Link href={`/invoices/edit/?id=${d.id}`} className="flex items-center justify-between gap-4 px-5 py-3 text-sm hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{d.number ?? "Pending"}</div>
                      <div className="truncate text-xs text-slate-500">{clientName.get(d.client_id ?? "") ?? "—"}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={displayStatus(d)} />
                      <span className="w-24 text-right tabular-nums">{formatMoney(d.total, d.currency)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Open quotes" actions={<Link href="/quotes/" className="text-xs font-medium text-indigo-600">View all</Link>} />
          {stats.openQuotes.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No open quotes.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.openQuotes.slice(0, 6).map((d) => (
                <li key={d.id}>
                  <Link href={`/quotes/edit/?id=${d.id}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                    <div>
                      <div className="font-medium text-slate-800">{d.number ?? "Pending"}</div>
                      <div className="text-xs text-slate-500">{clientName.get(d.client_id ?? "")}</div>
                    </div>
                    <StatusBadge status={displayStatus(d)} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
