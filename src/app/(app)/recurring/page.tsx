"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Plus, Repeat } from "lucide-react";
import { documentTotals } from "@shared/totals.ts";
import { formatDate, formatMoney } from "@shared/format.ts";
import { alive, useClients, useLocal } from "@/lib/hooks";
import { Button, Card, EmptyState, PageHeader, cn } from "@/components/ui";

const FREQ_LABEL = { weekly: "week", monthly: "month", quarterly: "quarter", yearly: "year" } as const;

export default function RecurringPage() {
  const router = useRouter();
  const rows = useLocal(async (db) => alive(await db.recurring_invoices.toArray()).sort((a, b) => a.next_issue_date.localeCompare(b.next_issue_date)));
  const clients = useClients();
  const clientName = useMemo(() => new Map((clients ?? []).map((c) => [c.id, c.name])), [clients]);

  return (
    <div>
      <PageHeader
        title="Recurring invoices"
        description="Invoices created automatically on a schedule – either emailed straight away or saved as drafts for you to check."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push("/recurring/edit/")}>
            New schedule
          </Button>
        }
      />
      <Card className="overflow-hidden">
        {!rows?.length ? (
          <EmptyState icon={<Repeat size={36} />} title="No recurring invoices" description="Set up retainers or subscriptions to bill automatically." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">Every</th>
                <th className="px-5 py-3">Next</th>
                <th className="px-5 py-3">Mode</th>
                <th className="px-5 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={cn("cursor-pointer hover:bg-slate-50", !r.active && "opacity-50")} onClick={() => router.push(`/recurring/edit/?id=${r.id}`)}>
                  <td className="px-5 py-3 font-medium">
                    <Link href={`/recurring/edit/?id=${r.id}`} onClick={(e) => e.stopPropagation()}>
                      {r.name || "Untitled"}
                    </Link>
                    {!r.active && <span className="ml-2 text-xs text-slate-400">(paused)</span>}
                  </td>
                  <td className="px-5 py-3 text-slate-600">{clientName.get(r.client_id ?? "") ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-600">
                    {r.interval_count > 1 ? `${r.interval_count} ${FREQ_LABEL[r.frequency]}s` : FREQ_LABEL[r.frequency]}
                  </td>
                  <td className="px-5 py-3 text-slate-600">{r.active ? formatDate(r.next_issue_date) : "—"}</td>
                  <td className="px-5 py-3 text-slate-600">{r.auto_send ? "Auto-send" : "Draft"}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatMoney(documentTotals(r.lines).total, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
