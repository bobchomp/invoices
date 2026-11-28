"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileDown, FileText, Plus, Search } from "lucide-react";
import type { DocumentKind } from "@shared/types.ts";
import { formatDate, formatMoney } from "@shared/format.ts";
import { alive, useClients, useLocal } from "@/lib/hooks";
import { balanceOf, displayStatus, STATUS_LABELS, type DisplayStatus } from "@/lib/status";
import { toCsv } from "@/lib/csv";
import { saveFile } from "@/lib/platform";
import { Button, Card, EmptyState, Input, PageHeader, StatusBadge, cn } from "./ui";

const FILTERS: Record<DocumentKind, { id: string; label: string; match: (s: DisplayStatus) => boolean }[]> = {
  invoice: [
    { id: "all", label: "All", match: () => true },
    { id: "unpaid", label: "Unpaid", match: (s) => s === "sent" || s === "partial" || s === "overdue" },
    { id: "overdue", label: "Overdue", match: (s) => s === "overdue" },
    { id: "draft", label: "Drafts", match: (s) => s === "draft" },
    { id: "paid", label: "Paid", match: (s) => s === "paid" },
    { id: "void", label: "Void", match: (s) => s === "void" },
  ],
  quote: [
    { id: "all", label: "All", match: () => true },
    { id: "open", label: "Open", match: (s) => s === "draft" || s === "sent" },
    { id: "accepted", label: "Accepted", match: (s) => s === "accepted" },
    { id: "converted", label: "Invoiced", match: (s) => s === "converted" },
    { id: "declined", label: "Declined / expired", match: (s) => s === "declined" || s === "expired" },
  ],
};

export function DocumentList({ kind }: { kind: DocumentKind }) {
  const router = useRouter();
  const base = kind === "invoice" ? "/invoices/" : "/quotes/";
  const label = kind === "invoice" ? "Invoices" : "Quotes";
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");

  const docs = useLocal(async (db) => alive(await db.documents.where("kind").equals(kind).toArray()), [kind]);
  const clients = useClients();
  const clientName = useMemo(() => new Map((clients ?? []).map((c) => [c.id, c.name])), [clients]);

  const rows = useMemo(() => {
    const f = FILTERS[kind].find((x) => x.id === filter) ?? FILTERS[kind][0];
    const term = q.trim().toLowerCase();
    return (docs ?? [])
      .map((d) => ({ d, status: displayStatus(d), client: clientName.get(d.client_id ?? "") ?? "—" }))
      .filter((r) => f.match(r.status))
      .filter((r) => !term || `${r.d.number ?? ""} ${r.client}`.toLowerCase().includes(term))
      .sort(
        (a, b) =>
          b.d.issue_date.localeCompare(a.d.issue_date) ||
          (b.d.sequence ?? Infinity) - (a.d.sequence ?? Infinity) ||
          b.d.created_at.localeCompare(a.d.created_at),
      );
  }, [docs, filter, q, kind, clientName]);

  function exportCsv() {
    const header =
      kind === "invoice"
        ? ["Number", "Client", "Issue date", "Due date", "Status", "Currency", "Subtotal", "Discount", "Tax", "Total", "Paid", "Balance"]
        : ["Number", "Client", "Issue date", "Valid until", "Status", "Currency", "Subtotal", "Discount", "Tax", "Total"];
    const data = rows.map(({ d, status, client }) => {
      const common = [d.number ?? "", client, d.issue_date, d.due_date ?? "", STATUS_LABELS[status], d.currency, d.subtotal, d.discount_total, d.tax_total, d.total];
      return kind === "invoice" ? [...common, d.amount_paid, d.status === "void" ? 0 : balanceOf(d)] : common;
    });
    void saveFile(`${label.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...data]), "text/csv");
  }

  return (
    <div>
      <PageHeader
        title={label}
        actions={
          <>
            <Button icon={<FileDown size={16} />} onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push(`${base}edit/`)}>
              New {kind}
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-slate-200">
          {FILTERS[kind].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium",
                filter === f.id ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:text-slate-800",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search number or client" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <Card className="overflow-hidden">
        {docs === undefined ? (
          <div className="py-16 text-center text-sm text-slate-400">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FileText size={36} />}
            title={docs.length ? "Nothing matches" : `No ${label.toLowerCase()} yet`}
            description={docs.length ? "Try a different filter." : `Create your first ${kind} to get started.`}
            action={
              !docs.length && (
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push(`${base}edit/`)}>
                  New {kind}
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Number</th>
                  <th className="px-5 py-3">Client</th>
                  <th className="px-5 py-3">Issued</th>
                  <th className="px-5 py-3">{kind === "invoice" ? "Due" : "Valid until"}</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  {kind === "invoice" && <th className="px-5 py-3 text-right">Balance</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(({ d, status, client }) => (
                  <tr key={d.id} className="cursor-pointer hover:bg-slate-50" onClick={() => router.push(`${base}edit/?id=${d.id}`)}>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      <Link href={`${base}edit/?id=${d.id}`} onClick={(e) => e.stopPropagation()}>
                        {d.number ?? <span className="text-slate-400">Pending</span>}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{client}</td>
                    <td className="px-5 py-3 text-slate-500">{formatDate(d.issue_date)}</td>
                    <td className="px-5 py-3 text-slate-500">{formatDate(d.due_date)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={status} />
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-slate-700">{formatMoney(d.total, d.currency)}</td>
                    {kind === "invoice" && (
                      <td className="px-5 py-3 text-right font-medium tabular-nums text-slate-900">
                        {formatMoney(d.status === "void" ? 0 : balanceOf(d), d.currency)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
