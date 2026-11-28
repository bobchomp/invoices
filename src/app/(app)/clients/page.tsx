"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, Users } from "lucide-react";
import { formatMoney } from "@shared/format.ts";
import { alive, useClients, useLocal } from "@/lib/hooks";
import { balanceOf } from "@/lib/status";
import { Button, Card, EmptyState, Input, PageHeader } from "@/components/ui";

export default function ClientsPage() {
  const router = useRouter();
  const clients = useClients();
  const docs = useLocal(async (db) => alive(await db.documents.where("kind").equals("invoice").toArray()));
  const [q, setQ] = useState("");

  const outstanding = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const d of docs ?? []) {
      if (d.status !== "sent" && d.status !== "partial") continue;
      const byCur = m.get(d.client_id ?? "") ?? new Map<string, number>();
      byCur.set(d.currency, (byCur.get(d.currency) ?? 0) + balanceOf(d));
      m.set(d.client_id ?? "", byCur);
    }
    return m;
  }, [docs]);

  const rows = (clients ?? []).filter((c) =>
    `${c.name} ${c.contact_name ?? ""} ${c.email ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()),
  );

  return (
    <div>
      <PageHeader
        title="Clients"
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push("/clients/edit/")}>
            New client
          </Button>
        }
      />
      <div className="relative mb-4 w-full sm:w-64">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input placeholder="Search clients" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card className="overflow-hidden">
        {clients === undefined ? (
          <div className="py-16 text-center text-sm text-slate-400">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Users size={36} />}
            title={clients.length ? "No matches" : "No clients yet"}
            action={
              !clients.length && (
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => router.push("/clients/edit/")}>
                  Add a client
                </Button>
              )
            }
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="hidden px-5 py-3 sm:table-cell">Email</th>
                <th className="px-5 py-3 text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((c) => {
                const o = outstanding.get(c.id);
                return (
                  <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => router.push(`/clients/edit/?id=${c.id}`)}>
                    <td className="px-5 py-3">
                      <Link href={`/clients/edit/?id=${c.id}`} className="font-medium text-slate-900" onClick={(e) => e.stopPropagation()}>
                        {c.name || "Untitled"}
                      </Link>
                      {c.contact_name && <div className="text-xs text-slate-500">{c.contact_name}</div>}
                    </td>
                    <td className="hidden px-5 py-3 text-slate-600 sm:table-cell">{c.email}</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {o ? [...o.entries()].map(([cur, v]) => formatMoney(v, cur)).join(" · ") : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
