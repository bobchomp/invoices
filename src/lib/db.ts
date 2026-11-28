import Dexie, { type Table } from "dexie";
import type {
  BusinessProfile,
  CatalogueItem,
  Client,
  EmailLog,
  InvoiceDocument,
  Payment,
  RecurringInvoice,
  TaxRate,
} from "@shared/types.ts";

/** Local-only bookkeeping fields stored alongside every synced row. */
export interface LocalMeta {
  _dirty: 0 | 1; // has local changes not yet pushed
  _rev: number; // bumps on every local edit
}

export type Local<T> = T & LocalMeta;

export interface OutboxItem {
  seq?: number;
  document_id: string;
  payload: Record<string, unknown>;
  created_at: string;
  status: "pending" | "failed";
  error?: string | null;
}

export interface MetaRow {
  key: string;
  value: string;
}

export const SYNCED_TABLES = [
  "business_profiles",
  "clients",
  "catalogue_items",
  "tax_rates",
  "recurring_invoices",
  "documents",
  "payments",
  "email_log",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

/** Push order matters because of foreign keys. email_log is server-written only. */
export const PUSH_TABLES: SyncedTable[] = [
  "business_profiles",
  "clients",
  "catalogue_items",
  "tax_rates",
  "recurring_invoices",
  "documents",
  "payments",
];

export class InvoicesDB extends Dexie {
  business_profiles!: Table<Local<BusinessProfile>, string>;
  clients!: Table<Local<Client>, string>;
  catalogue_items!: Table<Local<CatalogueItem>, string>;
  tax_rates!: Table<Local<TaxRate>, string>;
  recurring_invoices!: Table<Local<RecurringInvoice>, string>;
  documents!: Table<Local<InvoiceDocument>, string>;
  payments!: Table<Local<Payment>, string>;
  email_log!: Table<Local<EmailLog>, string>;
  outbox!: Table<OutboxItem, number>;
  meta!: Table<MetaRow, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      business_profiles: "id, _dirty",
      clients: "id, name, _dirty",
      catalogue_items: "id, name, _dirty",
      tax_rates: "id, _dirty",
      recurring_invoices: "id, _dirty",
      documents: "id, kind, status, client_id, issue_date, _dirty",
      payments: "id, document_id, _dirty",
      email_log: "id, document_id",
      outbox: "++seq, document_id",
      meta: "key",
    });
  }
}

let current: InvoicesDB | null = null;

/** Each signed-in user gets their own local database. */
export function openDb(userId: string) {
  const name = `invoices-${userId}`;
  if (current?.name !== name) {
    current?.close();
    current = new InvoicesDB(name);
  }
  return current;
}

export function getDb() {
  if (!current) throw new Error("Database not open – not signed in");
  return current;
}
