"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import type { RecurringInvoice } from "@shared/types.ts";
import { CURRENCIES } from "@shared/types.ts";
import { formatDate } from "@shared/format.ts";
import { newRecurring, saveRow, softDelete } from "@/lib/data";
import { alive, useClients, useLocal, useProfiles } from "@/lib/hooks";
import { EditRoute } from "@/components/EditRoute";
import { LineItemsEditor, TotalsPanel } from "@/components/LineItemsEditor";
import { Button, Card, CardHeader, Field, Input, Select, Textarea, Toggle, confirmDialog, toast } from "@/components/ui";

function RecurringEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const profiles = useProfiles();
  const clients = useClients();
  const stored = useLocal(async (db) => (id ? ((await db.recurring_invoices.get(id)) ?? null) : null), [id]);
  const created = useLocal(
    async (db) => (id ? alive(await db.documents.toArray()).filter((d) => d.recurring_id === id).sort((a, b) => b.issue_date.localeCompare(a.issue_date)) : []),
    [id],
  );
  const [r, setR] = useState<RecurringInvoice | null>(null);

  useEffect(() => {
    if (r) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time initialisation
    if (id && stored) setR(stored);
    else if (!id && profiles !== undefined) setR(newRecurring(profiles[0] ?? null));
  }, [id, stored, profiles, r]);

  if (id && stored === null) return <p className="py-20 text-center text-sm text-slate-500">Schedule not found.</p>;
  if (!r) return <p className="py-20 text-center text-sm text-slate-400">Loading…</p>;
  const set = (patch: Partial<RecurringInvoice>) => setR({ ...r, ...patch });

  async function save() {
    if (!r) return;
    if (!r.client_id) return toast("Choose a client", "error");
    const saved = await saveRow("recurring_invoices", { ...r, profile_id: r.profile_id ?? profiles?.[0]?.id ?? null });
    toast("Schedule saved");
    if (!id) router.replace(`/recurring/edit/?id=${saved.id}`);
  }

  async function remove() {
    if (!r || !(await confirmDialog("Delete this schedule? Invoices already created are kept.", { confirmLabel: "Delete", danger: true }))) return;
    await softDelete("recurring_invoices", r.id);
    router.push("/recurring/");
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/recurring/" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ArrowLeft size={18} />
          </Link>
          <h1 className="text-xl font-semibold">{id ? r.name || "Recurring invoice" : "New recurring invoice"}</h1>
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

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" hint="For your reference, e.g. 'Monthly retainer'">
                <Input value={r.name} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Client">
                <Select
                  value={r.client_id ?? ""}
                  onChange={(e) => {
                    const c = clients?.find((x) => x.id === e.target.value);
                    set({ client_id: e.target.value || null, ...(c?.currency ? { currency: c.currency } : {}) });
                  }}
                >
                  <option value="">Choose a client…</option>
                  {clients?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Repeat every">
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={1}
                    className="w-20"
                    value={r.interval_count}
                    onChange={(e) => set({ interval_count: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <Select value={r.frequency} onChange={(e) => set({ frequency: e.target.value as RecurringInvoice["frequency"] })}>
                    <option value="weekly">week(s)</option>
                    <option value="monthly">month(s)</option>
                    <option value="quarterly">quarter(s)</option>
                    <option value="yearly">year(s)</option>
                  </Select>
                </div>
              </Field>
              <Field label="Currency">
                <Select value={r.currency} onChange={(e) => set({ currency: e.target.value })}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Next invoice date">
                <Input type="date" value={r.next_issue_date} onChange={(e) => set({ next_issue_date: e.target.value })} />
              </Field>
              <Field label="End date" hint="Optional">
                <Input type="date" value={r.end_date ?? ""} onChange={(e) => set({ end_date: e.target.value || null })} />
              </Field>
              <Field label="Payment terms (days)">
                <Input type="number" min={0} value={r.payment_terms_days} onChange={(e) => set({ payment_terms_days: Number(e.target.value) || 0 })} />
              </Field>
              {profiles && profiles.length > 1 && (
                <Field label="Business">
                  <Select value={r.profile_id ?? ""} onChange={(e) => set({ profile_id: e.target.value })}>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Items" />
            <div className="p-5">
              <LineItemsEditor lines={r.lines} currency={r.currency} onChange={(lines) => set({ lines })} />
              <div className="mt-6 border-t border-slate-100 pt-4">
                <TotalsPanel lines={r.lines} currency={r.currency} />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Notes">
                <Textarea rows={3} value={r.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
              </Field>
              <Field label="Footer">
                <Textarea rows={3} value={r.footer ?? ""} onChange={(e) => set({ footer: e.target.value })} />
              </Field>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <Toggle checked={r.active} onChange={(v) => set({ active: v })} label="Active" description="Pause to stop creating invoices" />
            <Toggle
              checked={r.auto_send}
              onChange={(v) => set({ auto_send: v })}
              label="Email automatically"
              description={r.auto_send ? "Each invoice is emailed to the client as soon as it's created" : "Invoices are saved as drafts for you to review and send"}
            />
            <Toggle checked={r.reminders_enabled} onChange={(v) => set({ reminders_enabled: v })} label="Payment reminders" />
            <p className="text-xs text-slate-400">Invoices are created at 8am UK time (9am during British Summer Time) on the scheduled day.</p>
          </Card>
          {!!created?.length && (
            <Card>
              <CardHeader title="Created invoices" />
              <ul className="divide-y divide-slate-100">
                {created.map((d) => (
                  <li key={d.id}>
                    <Link href={`/invoices/edit/?id=${d.id}`} className="flex justify-between px-4 py-2.5 text-sm hover:bg-slate-50">
                      <span className="font-medium">{d.number}</span>
                      <span className="text-slate-500">{formatDate(d.issue_date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return <EditRoute render={(id) => <RecurringEditor key={id ?? "new"} id={id} />} />;
}
