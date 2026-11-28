"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import type { Client } from "@shared/types.ts";
import { CURRENCIES } from "@shared/types.ts";
import { formatDate, formatMoney } from "@shared/format.ts";
import { newClient, saveRow, softDelete } from "@/lib/data";
import { alive, useLocal } from "@/lib/hooks";
import { displayStatus } from "@/lib/status";
import { EditRoute } from "@/components/EditRoute";
import { Button, Card, CardHeader, Field, Input, Select, StatusBadge, Textarea, confirmDialog, toast } from "@/components/ui";

function ClientEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const stored = useLocal(async (db) => (id ? ((await db.clients.get(id)) ?? null) : null), [id]);
  const docs = useLocal(
    async (db) => (id ? alive(await db.documents.where("client_id").equals(id).toArray()).sort((a, b) => b.issue_date.localeCompare(a.issue_date)) : []),
    [id],
  );
  const [c, setC] = useState<Client | null>(id ? null : newClient());

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once from local DB
    if (stored && !c) setC(stored);
  }, [stored, c]);

  if (id && stored === null) return <p className="py-20 text-center text-sm text-slate-500">Client not found.</p>;
  if (!c) return <p className="py-20 text-center text-sm text-slate-400">Loading…</p>;

  const set = (patch: Partial<Client>) => setC({ ...c, ...patch });

  async function save() {
    if (!c?.name.trim()) return toast("Enter a name", "error");
    const saved = await saveRow("clients", c);
    toast("Client saved");
    if (!id) router.replace(`/clients/edit/?id=${saved.id}`);
  }

  async function remove() {
    if (!c || !(await confirmDialog(`Delete ${c.name}? Their invoices are kept.`, { confirmLabel: "Delete", danger: true }))) return;
    await softDelete("clients", c.id);
    router.push("/clients/");
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/clients/" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ArrowLeft size={18} />
          </Link>
          <h1 className="text-xl font-semibold">{id ? c.name || "Client" : "New client"}</h1>
        </div>
        <div className="flex gap-2">
          {id && (
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={remove}>
              Delete
            </Button>
          )}
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name / company" className="sm:col-span-2">
              <Input value={c.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Contact name" hint='Used in emails, e.g. "Hi Sarah"'>
              <Input value={c.contact_name ?? ""} onChange={(e) => set({ contact_name: e.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={c.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={c.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
            </Field>
            <Field label="CC emails" hint="Comma separated">
              <Input value={c.cc_emails ?? ""} onChange={(e) => set({ cc_emails: e.target.value })} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Textarea rows={4} value={c.address ?? ""} onChange={(e) => set({ address: e.target.value })} />
            </Field>
            <Field label="VAT / tax number">
              <Input value={c.tax_number ?? ""} onChange={(e) => set({ tax_number: e.target.value })} />
            </Field>
            <Field label="Default currency">
              <Select value={c.currency ?? ""} onChange={(e) => set({ currency: e.target.value || null })}>
                <option value="">Business default</option>
                {CURRENCIES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Payment terms (days)" hint="Leave blank to use your default">
              <Input
                type="number"
                value={c.payment_terms_days ?? ""}
                onChange={(e) => set({ payment_terms_days: e.target.value === "" ? null : Number(e.target.value) })}
              />
            </Field>
            <Field label="Private notes" className="sm:col-span-2">
              <Textarea value={c.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
            </Field>
          </div>
        </Card>

        {id && (
          <Card className="self-start">
            <CardHeader
              title="Invoices & quotes"
              actions={
                <Button size="sm" icon={<Plus size={14} />} onClick={() => router.push("/invoices/edit/")}>
                  Invoice
                </Button>
              }
            />
            {!docs?.length ? (
              <p className="px-5 py-8 text-center text-sm text-slate-400">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {docs.map((d) => (
                  <li key={d.id}>
                    <Link
                      href={`/${d.kind === "invoice" ? "invoices" : "quotes"}/edit/?id=${d.id}`}
                      className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50"
                    >
                      <div>
                        <div className="font-medium">{d.number ?? "Pending"}</div>
                        <div className="text-xs text-slate-500">{formatDate(d.issue_date)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={displayStatus(d)} />
                        <span className="tabular-nums">{formatMoney(d.total, d.currency)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

export default function Page() {
  return <EditRoute render={(id) => <ClientEditor key={id ?? "new"} id={id} />} />;
}
