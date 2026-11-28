import type {
  BusinessProfile,
  CatalogueItem,
  Client,
  DocumentKind,
  InvoiceDocument,
  LineItem,
  Payment,
  RecurringInvoice,
  TaxRate,
} from "@shared/types.ts";
import { documentTotals, round2 } from "@shared/totals.ts";
import { addDays, todayISO } from "@shared/format.ts";
import { getDb, type Local, type SyncedTable } from "./db";
import { scheduleSync, invokeSend } from "./sync";

let currentUserId = "";
export function setCurrentUser(id: string) {
  currentUserId = id;
}

export const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function base() {
  const t = now();
  return { id: uuid(), user_id: currentUserId, created_at: t, updated_at: t, server_updated_at: null, deleted: false };
}

export function newLine(partial: Partial<LineItem> = {}): LineItem {
  return { id: uuid(), description: "", quantity: 1, unit: "", unit_price: 0, discount_pct: 0, tax_rate: 0, ...partial };
}

export function newProfile(isDefault = false): BusinessProfile {
  return {
    ...base(),
    is_default: isDefault,
    name: "",
    email: "",
    phone: "",
    website: "",
    address: "",
    company_number: "",
    tax_number: "",
    logo: null,
    accent_color: "#4f46e5",
    bank_details: "",
    default_currency: "GBP",
    default_payment_terms_days: 30,
    default_notes: "",
    default_footer: "",
    email_from_name: "",
    email_from_address: "invoices@rossmackenzie.co.uk",
    email_reply_to: "ross@rossmackenzie.co.uk",
    invoice_email_subject: "",
    invoice_email_body: "",
    quote_email_subject: "",
    quote_email_body: "",
    reminder_email_subject: "",
    reminder_email_body: "",
    reminders_enabled: true,
    reminder_offsets: [-3, 0, 7, 14],
    reminder_attach_pdf: true,
  };
}

export function newClient(): Client {
  return {
    ...base(),
    name: "",
    contact_name: "",
    email: "",
    cc_emails: "",
    phone: "",
    address: "",
    tax_number: "",
    currency: null,
    payment_terms_days: null,
    notes: "",
  };
}

export function newCatalogueItem(): CatalogueItem {
  return { ...base(), name: "", description: "", unit: "", unit_price: 0, tax_rate: 0 };
}

export function newTaxRate(): TaxRate {
  return { ...base(), name: "", rate: 0 };
}

export function newDocument(kind: DocumentKind, profile?: BusinessProfile | null): InvoiceDocument {
  const terms = profile?.default_payment_terms_days ?? 30;
  const today = todayISO();
  return {
    ...base(),
    kind,
    number: null,
    year: null,
    sequence: null,
    status: "draft",
    profile_id: profile?.id ?? null,
    client_id: null,
    issue_date: today,
    due_date: addDays(today, kind === "quote" ? 30 : terms),
    currency: profile?.default_currency ?? "GBP",
    lines: [newLine()],
    subtotal: 0,
    discount_total: 0,
    tax_total: 0,
    total: 0,
    amount_paid: 0,
    notes: profile?.default_notes ?? "",
    footer: profile?.default_footer ?? "",
    payment_terms_days: terms,
    reminders_enabled: true,
    sent_at: null,
    paid_at: null,
    quote_id: null,
    invoice_id: null,
    recurring_id: null,
  };
}

export function newRecurring(profile?: BusinessProfile | null): RecurringInvoice {
  return {
    ...base(),
    name: "",
    profile_id: profile?.id ?? null,
    client_id: null,
    active: true,
    frequency: "monthly",
    interval_count: 1,
    next_issue_date: todayISO(),
    end_date: null,
    auto_send: false,
    currency: profile?.default_currency ?? "GBP",
    lines: [newLine()],
    notes: profile?.default_notes ?? "",
    footer: profile?.default_footer ?? "",
    payment_terms_days: profile?.default_payment_terms_days ?? 30,
    reminders_enabled: true,
    last_run_date: null,
  };
}

export function newPayment(documentId: string, amount: number): Payment {
  return { ...base(), document_id: documentId, amount, paid_on: todayISO(), method: "Bank transfer", reference: "", note: "" };
}

/** Save any synced row locally and queue it for sync. */
export async function saveRow<T extends { id: string }>(table: SyncedTable, row: T) {
  const db = getDb();
  const existing = (await db.table(table).get(row.id)) as Local<T> | undefined;
  const clean = Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith("_")));
  const next = {
    ...clean,
    user_id: (clean as { user_id?: string }).user_id || currentUserId,
    updated_at: now(),
    _dirty: 1 as const,
    _rev: (existing?._rev ?? 0) + 1,
  };
  await db.table(table).put(next);
  scheduleSync();
  return next as unknown as Local<T>;
}

export async function softDelete(table: SyncedTable, id: string) {
  const db = getDb();
  const row = await db.table(table).get(id);
  if (!row) return;
  await saveRow(table, { ...row, deleted: true });
}

export function withTotals<T extends { lines: LineItem[] }>(doc: T): T {
  const t = documentTotals(doc.lines);
  return { ...doc, subtotal: t.subtotal, discount_total: t.discount_total, tax_total: t.tax_total, total: t.total };
}

export async function saveDocument(doc: InvoiceDocument) {
  const withT = withTotals(doc);
  return saveRow("documents", recomputeStatus(withT, withT.amount_paid));
}

function recomputeStatus(doc: InvoiceDocument, paid: number): InvoiceDocument {
  if (doc.kind !== "invoice" || doc.status === "void" || doc.status === "draft") return { ...doc, amount_paid: paid };
  const total = Number(doc.total) || 0;
  if (paid >= total && total > 0) return { ...doc, amount_paid: paid, status: "paid", paid_at: doc.paid_at ?? now() };
  if (paid > 0) return { ...doc, amount_paid: paid, status: "partial", paid_at: null };
  return { ...doc, amount_paid: paid, status: "sent", paid_at: null };
}

/** Re-total payments for a document and update its status. */
export async function refreshPayments(documentId: string) {
  const db = getDb();
  const doc = await db.documents.get(documentId);
  if (!doc) return;
  const payments = await db.payments.where("document_id").equals(documentId).toArray();
  const paid = round2(payments.filter((p) => !p.deleted).reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const base = doc.status === "draft" ? { ...doc, status: "sent" as const } : doc;
  await saveRow("documents", recomputeStatus(base, paid));
}

export async function addPayment(p: Payment) {
  await saveRow("payments", p);
  await refreshPayments(p.document_id);
}

export async function deletePayment(p: Payment) {
  await softDelete("payments", p.id);
  await refreshPayments(p.document_id);
}

export async function markFullyPaid(doc: InvoiceDocument) {
  const balance = round2((Number(doc.total) || 0) - (Number(doc.amount_paid) || 0));
  if (balance <= 0) return;
  await addPayment(newPayment(doc.id, balance));
}

export async function convertQuoteToInvoice(quote: InvoiceDocument, profile?: BusinessProfile | null) {
  const invoice: InvoiceDocument = {
    ...newDocument("invoice", profile),
    profile_id: quote.profile_id,
    client_id: quote.client_id,
    currency: quote.currency,
    lines: quote.lines.map((l) => ({ ...l, id: uuid() })),
    notes: quote.notes,
    footer: quote.footer,
    quote_id: quote.id,
  };
  const saved = await saveDocument(invoice);
  await saveRow("documents", { ...quote, status: "converted", invoice_id: saved.id });
  return saved;
}

export async function duplicateDocument(doc: InvoiceDocument, profile?: BusinessProfile | null) {
  const copy: InvoiceDocument = {
    ...newDocument(doc.kind, profile),
    profile_id: doc.profile_id,
    client_id: doc.client_id,
    currency: doc.currency,
    lines: doc.lines.map((l) => ({ ...l, id: uuid() })),
    notes: doc.notes,
    footer: doc.footer,
    payment_terms_days: doc.payment_terms_days,
    reminders_enabled: doc.reminders_enabled,
  };
  return saveDocument(copy);
}

export interface SendRequest {
  document_id: string;
  type?: "invoice" | "quote" | "reminder";
  to?: string[];
  cc?: string[];
  subject?: string;
  message?: string;
  attach_pdf?: boolean;
}

/**
 * Send now if online (after syncing so the server has the latest version),
 * otherwise queue it in the outbox to be sent automatically when back online.
 */
export async function sendDocument(req: SendRequest): Promise<"sent" | "queued"> {
  const db = getDb();
  const { syncNow } = await import("./sync");
  if (navigator.onLine) {
    await syncNow();
    const doc = await db.documents.get(req.document_id);
    if (doc && !doc._dirty && doc.number) {
      try {
        await invokeSend(req as unknown as Record<string, unknown>);
        await syncNow();
        return "sent";
      } catch (e) {
        if (!(e as { isNetwork?: boolean }).isNetwork) throw e;
      }
    }
  }
  await db.outbox.add({
    document_id: req.document_id,
    payload: req as unknown as Record<string, unknown>,
    created_at: now(),
    status: "pending",
  });
  scheduleSync(0);
  return "queued";
}
