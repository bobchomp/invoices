"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Bell,
  Check,
  Copy,
  Download,
  Eye,
  FileCheck,
  PoundSterling,
  Send,
  Trash2,
  X,
  CircleCheck,
  Mail,
} from "lucide-react";
import type { DocumentKind, InvoiceDocument, LineItem } from "@shared/types.ts";
import { CURRENCIES } from "@shared/types.ts";
import { addDays, daysBetween, formatDate, formatMoney } from "@shared/format.ts";
import {
  convertQuoteToInvoice,
  deletePayment,
  duplicateDocument,
  markFullyPaid,
  newDocument,
  saveDocument,
  saveRow,
  softDelete,
  withTotals,
} from "@/lib/data";
import { alive, useClients, useLocal, useProfiles } from "@/lib/hooks";
import { downloadPdf } from "@/lib/pdf";
import { balanceOf, displayStatus } from "@/lib/status";
import { LineItemsEditor, TotalsPanel } from "./LineItemsEditor";
import { PaymentDialog, PdfPreview, QuickClientDialog, SendDialog } from "./DocumentDialogs";
import { Button, Card, CardHeader, Field, Input, Select, StatusBadge, Textarea, Toggle, confirmDialog, toast } from "./ui";

const SERVER_FIELDS = ["number", "year", "sequence", "status", "amount_paid", "sent_at", "paid_at", "invoice_id"] as const;

export function DocumentEditor({ kind, id }: { kind: DocumentKind; id: string | null }) {
  const router = useRouter();
  const base = kind === "invoice" ? "/invoices/" : "/quotes/";
  const label = kind === "invoice" ? "Invoice" : "Quote";

  const profiles = useProfiles();
  const clients = useClients();
  const stored = useLocal(async (db) => (id ? ((await db.documents.get(id)) ?? null) : null), [id]);
  const payments = useLocal(
    async (db) => (id ? alive(await db.payments.where("document_id").equals(id).toArray()).sort((a, b) => a.paid_on.localeCompare(b.paid_on)) : []),
    [id],
  );
  const emails = useLocal(
    async (db) =>
      id ? (await db.email_log.where("document_id").equals(id).toArray()).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [],
    [id],
  );

  const [draft, setDraft] = useState<InvoiceDocument | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dialog, setDialog] = useState<null | "send" | "reminder" | "payment" | "preview" | "client">(null);
  const initialised = useRef(false);

  // Initialise the draft (new document, or the stored one)
  useEffect(() => {
    if (initialised.current) return;
    if (id) {
      if (stored === undefined) return;
      if (stored) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time initialisation from the local DB
        setDraft(stored);
        initialised.current = true;
      }
    } else if (profiles !== undefined) {
      setDraft(newDocument(kind, profiles[0] ?? null));
      initialised.current = true;
    }
  }, [id, stored, profiles, kind]);

  // Keep server-assigned fields (number, status, payments…) fresh while editing
  useEffect(() => {
    if (!stored || !initialised.current) return;
    if (!dirty) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror external updates (sync) into the editor
      setDraft(stored);
    } else {
      setDraft((d) => {
        if (!d) return d;
        const patch: Partial<InvoiceDocument> = {};
        for (const f of SERVER_FIELDS) (patch as Record<string, unknown>)[f] = stored[f];
        return { ...d, ...patch };
      });
    }
  }, [stored, dirty]);

  const profile = useMemo(
    () => profiles?.find((p) => p.id === draft?.profile_id) ?? profiles?.[0] ?? null,
    [profiles, draft?.profile_id],
  );
  const client = useMemo(() => clients?.find((c) => c.id === draft?.client_id) ?? null, [clients, draft?.client_id]);

  if (id && stored === null) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        {label} not found. <Link href={base} className="text-indigo-600">Back to list</Link>
      </div>
    );
  }
  if (!draft) return <div className="py-20 text-center text-sm text-slate-400">Loading…</div>;

  const set = (patch: Partial<InvoiceDocument>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  };

  const isNew = !id;
  const locked = draft.status === "void" || draft.status === "converted";
  const status = displayStatus(draft);
  const balance = balanceOf(withTotals(draft));

  async function save(silent = false) {
    if (!draft) return null;
    if (!draft.client_id) {
      toast("Choose a client", "error");
      return null;
    }
    const saved = await saveDocument({ ...draft, profile_id: draft.profile_id ?? profile?.id ?? null });
    setDirty(false);
    if (!silent) toast(`${label} saved`);
    if (isNew) router.replace(`${base}edit/?id=${saved.id}`);
    return saved;
  }

  /** Save pending edits before an action that relies on the stored version. */
  async function ensureSaved() {
    if (dirty || isNew) return save(true);
    return draft;
  }

  const setStatus = async (s: InvoiceDocument["status"], extra: Partial<InvoiceDocument> = {}) => {
    const saved = await ensureSaved();
    if (!saved) return;
    await saveRow("documents", { ...saved, status: s, ...extra });
  };

  const actions = {
    send: async () => (await ensureSaved()) && setDialog("send"),
    reminder: async () => (await ensureSaved()) && setDialog("reminder"),
    payment: async () => (await ensureSaved()) && setDialog("payment"),
    preview: () => setDialog("preview"),
    download: async () => {
      if (!profile) return toast("Set up your business profile first", "error");
      try {
        await downloadPdf({ doc: withTotals(draft), profile, client, payments: payments ?? [] });
      } catch (e) {
        toast((e as Error).message, "error");
      }
    },
    markSent: () => setStatus("sent", { sent_at: draft.sent_at ?? new Date().toISOString() }),
    markPaid: async () => {
      const saved = await ensureSaved();
      if (saved) await markFullyPaid(withTotals(saved));
      toast("Marked as paid");
    },
    void: async () => {
      if (await confirmDialog(`Void ${label.toLowerCase()} ${draft.number ?? ""}? It will be kept for your records but no longer count as outstanding.`, { confirmLabel: "Void", danger: true }))
        await setStatus("void");
    },
    unvoid: () => setStatus(draft.amount_paid > 0 ? "partial" : draft.sent_at ? "sent" : "draft"),
    duplicate: async () => {
      const copy = await duplicateDocument(draft, profile);
      toast(`Duplicated – new ${label.toLowerCase()} created`);
      router.push(`${base}edit/?id=${copy.id}`);
    },
    remove: async () => {
      if (!(await confirmDialog(`Delete this ${label.toLowerCase()} permanently?`, { confirmLabel: "Delete", danger: true }))) return;
      if (!isNew) await softDelete("documents", draft.id);
      router.push(base);
    },
    accept: () => setStatus("accepted"),
    decline: () => setStatus("declined"),
    convert: async () => {
      const saved = await ensureSaved();
      if (!saved) return;
      const inv = await convertQuoteToInvoice(saved, profile);
      toast("Invoice created from quote");
      router.push(`/invoices/edit/?id=${inv.id}`);
    },
  };

  const pdfParts = profile ? { doc: withTotals(draft), profile, client, payments: payments ?? [] } : null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={base} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 className="flex items-center gap-3 text-xl font-semibold text-slate-900">
              {isNew ? `New ${label.toLowerCase()}` : `${label} ${draft.number ?? ""}`}
              {!isNew && <StatusBadge status={status} />}
            </h1>
            {!isNew && !draft.number && <p className="text-xs text-slate-400">Number will be assigned when this syncs</p>}
            {draft.quote_id && (
              <p className="text-xs text-slate-500">
                Created from{" "}
                <Link href={`/quotes/edit/?id=${draft.quote_id}`} className="text-indigo-600">
                  a quote
                </Link>
              </p>
            )}
            {draft.invoice_id && (
              <p className="text-xs text-slate-500">
                Converted to{" "}
                <Link href={`/invoices/edit/?id=${draft.invoice_id}`} className="text-indigo-600">
                  an invoice
                </Link>
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={<Eye size={16} />} onClick={actions.preview} disabled={!profile}>
            Preview
          </Button>
          <Button icon={<Download size={16} />} onClick={actions.download}>
            PDF
          </Button>
          <Button variant="primary" icon={<Check size={16} />} onClick={() => save()} disabled={!dirty && !isNew}>
            {dirty || isNew ? "Save" : "Saved"}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Client" className="sm:col-span-2">
                <div className="flex gap-2">
                  <Select
                    value={draft.client_id ?? ""}
                    disabled={locked}
                    onChange={(e) => {
                      const c = clients?.find((x) => x.id === e.target.value);
                      const patch: Partial<InvoiceDocument> = { client_id: e.target.value || null };
                      if (c?.currency) patch.currency = c.currency;
                      if (c?.payment_terms_days != null && kind === "invoice") {
                        patch.payment_terms_days = c.payment_terms_days;
                        patch.due_date = addDays(draft.issue_date, c.payment_terms_days);
                      }
                      set(patch);
                    }}
                  >
                    <option value="">Choose a client…</option>
                    {clients?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Button onClick={() => setDialog("client")} disabled={locked}>
                    New
                  </Button>
                </div>
              </Field>
              <Field label="Currency">
                <Select value={draft.currency} disabled={locked} onChange={(e) => set({ currency: e.target.value })}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              {profiles && profiles.length > 1 ? (
                <Field label="Business">
                  <Select value={draft.profile_id ?? ""} disabled={locked} onChange={(e) => set({ profile_id: e.target.value })}>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name || "Untitled"}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <div className="hidden lg:block" />
              )}
              <Field label="Issue date">
                <Input
                  type="date"
                  value={draft.issue_date}
                  disabled={locked}
                  onChange={(e) => {
                    const issue = e.target.value;
                    const patch: Partial<InvoiceDocument> = { issue_date: issue };
                    if (kind === "invoice" && draft.payment_terms_days != null && issue) patch.due_date = addDays(issue, draft.payment_terms_days);
                    set(patch);
                  }}
                />
              </Field>
              {kind === "invoice" && (
                <Field label="Payment terms">
                  <Select
                    value={String(draft.payment_terms_days ?? "")}
                    disabled={locked}
                    onChange={(e) => {
                      const days = e.target.value === "" ? null : Number(e.target.value);
                      set({ payment_terms_days: days, ...(days !== null ? { due_date: addDays(draft.issue_date, days) } : {}) });
                    }}
                  >
                    <option value="0">Due on receipt</option>
                    <option value="7">Net 7</option>
                    <option value="14">Net 14</option>
                    <option value="30">Net 30</option>
                    <option value="60">Net 60</option>
                    <option value="">Custom date</option>
                    {draft.payment_terms_days != null && ![0, 7, 14, 30, 60].includes(draft.payment_terms_days) && (
                      <option value={draft.payment_terms_days}>Net {draft.payment_terms_days}</option>
                    )}
                  </Select>
                </Field>
              )}
              <Field label={kind === "invoice" ? "Due date" : "Valid until"}>
                <Input
                  type="date"
                  value={draft.due_date ?? ""}
                  disabled={locked}
                  onChange={(e) => {
                    const due = e.target.value || null;
                    set({
                      due_date: due,
                      payment_terms_days: due && kind === "invoice" ? daysBetween(draft.issue_date, due) : draft.payment_terms_days,
                    });
                  }}
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Items" />
            <div className="p-5">
              <LineItemsEditor lines={draft.lines} currency={draft.currency} onChange={(lines: LineItem[]) => set({ lines })} />
              <div className="mt-6 border-t border-slate-100 pt-4">
                <TotalsPanel lines={draft.lines} currency={draft.currency} paid={kind === "invoice" ? draft.amount_paid : 0} />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Notes" hint="Shown on the PDF">
                <Textarea rows={4} value={draft.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
              </Field>
              <Field label="Footer" hint="Small print at the bottom of each page">
                <Textarea rows={4} value={draft.footer ?? ""} onChange={(e) => set({ footer: e.target.value })} />
              </Field>
            </div>
          </Card>
        </div>

        {/* ---------------- Sidebar ---------------- */}
        <div className="space-y-4">
          <Card className="p-4">
            <div className="text-xs text-slate-500">{kind === "invoice" ? "Balance due" : "Total"}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
              {formatMoney(kind === "invoice" ? (draft.status === "void" ? 0 : balance) : withTotals(draft).total, draft.currency)}
            </div>
            {draft.due_date && (
              <div className="mt-1 text-xs text-slate-500">
                {kind === "invoice" ? "Due" : "Valid until"} {formatDate(draft.due_date)}
              </div>
            )}

            {!isNew && (
              <div className="mt-4 space-y-2">
                {kind === "invoice" ? (
                  <>
                    {draft.status !== "void" && draft.status !== "paid" && (
                      <Button variant="primary" className="w-full" icon={<Send size={16} />} onClick={actions.send}>
                        {draft.status === "draft" ? "Email invoice" : "Email again"}
                      </Button>
                    )}
                    {(draft.status === "sent" || draft.status === "partial") && (
                      <>
                        <Button className="w-full" icon={<PoundSterling size={16} />} onClick={actions.payment}>
                          Record payment
                        </Button>
                        <Button className="w-full" icon={<CircleCheck size={16} />} onClick={actions.markPaid}>
                          Mark as paid
                        </Button>
                        <Button className="w-full" icon={<Bell size={16} />} onClick={actions.reminder}>
                          Send reminder now
                        </Button>
                      </>
                    )}
                    {draft.status === "draft" && (
                      <Button className="w-full" icon={<Mail size={16} />} onClick={actions.markSent}>
                        Mark as sent (no email)
                      </Button>
                    )}
                    {draft.status === "paid" && (
                      <Button className="w-full" icon={<Send size={16} />} onClick={actions.send}>
                        Email receipt copy
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {(draft.status === "draft" || draft.status === "sent") && (
                      <Button variant="primary" className="w-full" icon={<Send size={16} />} onClick={actions.send}>
                        {draft.status === "draft" ? "Email quote" : "Email again"}
                      </Button>
                    )}
                    {draft.status === "draft" && (
                      <Button className="w-full" icon={<Mail size={16} />} onClick={actions.markSent}>
                        Mark as sent (no email)
                      </Button>
                    )}
                    {(draft.status === "sent" || draft.status === "draft") && (
                      <div className="grid grid-cols-2 gap-2">
                        <Button icon={<Check size={16} />} onClick={actions.accept}>
                          Accepted
                        </Button>
                        <Button icon={<X size={16} />} onClick={actions.decline}>
                          Declined
                        </Button>
                      </div>
                    )}
                    {draft.status !== "converted" && draft.status !== "declined" && (
                      <Button className="w-full" icon={<FileCheck size={16} />} onClick={actions.convert}>
                        Convert to invoice
                      </Button>
                    )}
                    {(draft.status === "accepted" || draft.status === "declined") && (
                      <Button variant="ghost" size="sm" className="w-full" onClick={() => setStatus("sent")}>
                        Reset to sent
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </Card>

          {kind === "invoice" && (
            <Card className="p-4">
              <Toggle
                checked={draft.reminders_enabled}
                onChange={(v) => set({ reminders_enabled: v })}
                label="Automatic reminders"
                description={
                  profile?.reminders_enabled === false
                    ? "Reminders are switched off in Settings"
                    : "Emails your client before and after the due date"
                }
              />
            </Card>
          )}

          {kind === "invoice" && !!payments?.length && (
            <Card>
              <CardHeader title="Payments" />
              <ul className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <div>
                      <div className="font-medium tabular-nums">{formatMoney(p.amount, draft.currency)}</div>
                      <div className="text-xs text-slate-500">
                        {formatDate(p.paid_on)} · {p.method}
                        {p.reference ? ` · ${p.reference}` : ""}
                      </div>
                    </div>
                    <button
                      className="rounded p-1 text-slate-400 hover:text-red-600"
                      title="Remove payment"
                      onClick={async () => {
                        if (await confirmDialog("Remove this payment?", { confirmLabel: "Remove", danger: true })) await deletePayment(p);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {!!emails?.length && (
            <Card>
              <CardHeader title="Email history" />
              <ul className="divide-y divide-slate-100">
                {emails.map((e) => (
                  <li key={e.id} className="px-4 py-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium capitalize text-slate-700">{e.type}</span>
                      <span className={e.status === "sent" ? "text-emerald-600" : "text-red-600"}>{e.status}</span>
                    </div>
                    <div className="text-slate-500">{new Date(e.created_at).toLocaleString("en-GB")}</div>
                    <div className="truncate text-slate-400">{e.to_email}</div>
                    {e.error && <div className="text-red-600">{e.error}</div>}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {!isNew && (
            <Card className="space-y-1 p-2">
              <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Copy size={14} />} onClick={actions.duplicate}>
                Duplicate
              </Button>
              {kind === "invoice" &&
                (draft.status === "void" ? (
                  <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Ban size={14} />} onClick={actions.unvoid}>
                    Restore (un-void)
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Ban size={14} />} onClick={actions.void}>
                    Void invoice
                  </Button>
                ))}
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-red-600 hover:bg-red-50"
                icon={<Trash2 size={14} />}
                onClick={actions.remove}
              >
                Delete
              </Button>
            </Card>
          )}
        </div>
      </div>

      <SendDialog
        open={dialog === "send" || dialog === "reminder"}
        onClose={() => setDialog(null)}
        doc={stored ?? draft}
        client={client}
        profile={profile}
        type={dialog === "reminder" ? "reminder" : kind}
      />
      <PaymentDialog open={dialog === "payment"} onClose={() => setDialog(null)} doc={withTotals(stored ?? draft)} />
      <PdfPreview open={dialog === "preview"} onClose={() => setDialog(null)} parts={pdfParts} />
      <QuickClientDialog open={dialog === "client"} onClose={() => setDialog(null)} onCreated={(c) => set({ client_id: c.id })} />
    </div>
  );
}
