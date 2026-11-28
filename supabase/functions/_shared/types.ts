// Shared between the Next.js app and the Supabase Edge Functions.
// Keep this file free of imports so it runs in both Node/browser and Deno.

export type DocumentKind = "invoice" | "quote";

export type InvoiceStatus = "draft" | "sent" | "partial" | "paid" | "void";
export type QuoteStatus = "draft" | "sent" | "accepted" | "declined" | "converted";
export type DocumentStatus = InvoiceStatus | QuoteStatus;

export interface SyncedRow {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  server_updated_at?: string | null;
  deleted: boolean;
}

export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unit?: string | null;
  unit_price: number;
  discount_pct?: number | null;
  tax_rate?: number | null;
}

export interface BusinessProfile extends SyncedRow {
  is_default: boolean;
  name: string;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  company_number?: string | null;
  tax_number?: string | null;
  logo?: string | null;
  accent_color: string;
  bank_details?: string | null;
  default_currency: string;
  default_payment_terms_days: number;
  default_notes?: string | null;
  default_footer?: string | null;
  email_from_name?: string | null;
  email_from_address?: string | null;
  email_reply_to?: string | null;
  invoice_email_subject?: string | null;
  invoice_email_body?: string | null;
  quote_email_subject?: string | null;
  quote_email_body?: string | null;
  reminder_email_subject?: string | null;
  reminder_email_body?: string | null;
  reminders_enabled: boolean;
  reminder_offsets: number[];
  reminder_attach_pdf: boolean;
}

export interface Client extends SyncedRow {
  name: string;
  contact_name?: string | null;
  email?: string | null;
  cc_emails?: string | null;
  phone?: string | null;
  address?: string | null;
  tax_number?: string | null;
  currency?: string | null;
  payment_terms_days?: number | null;
  notes?: string | null;
}

export interface CatalogueItem extends SyncedRow {
  name: string;
  description?: string | null;
  unit?: string | null;
  unit_price: number;
  tax_rate: number;
}

export interface TaxRate extends SyncedRow {
  name: string;
  rate: number;
}

export type Frequency = "weekly" | "monthly" | "quarterly" | "yearly";

export interface RecurringInvoice extends SyncedRow {
  name: string;
  profile_id?: string | null;
  client_id?: string | null;
  active: boolean;
  frequency: Frequency;
  interval_count: number;
  next_issue_date: string;
  end_date?: string | null;
  auto_send: boolean;
  currency: string;
  lines: LineItem[];
  notes?: string | null;
  footer?: string | null;
  payment_terms_days: number;
  reminders_enabled: boolean;
  last_run_date?: string | null;
}

export interface InvoiceDocument extends SyncedRow {
  kind: DocumentKind;
  number?: string | null;
  year?: number | null;
  sequence?: number | null;
  status: DocumentStatus;
  profile_id?: string | null;
  client_id?: string | null;
  issue_date: string;
  due_date?: string | null;
  currency: string;
  lines: LineItem[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total: number;
  amount_paid: number;
  notes?: string | null;
  footer?: string | null;
  payment_terms_days?: number | null;
  reminders_enabled: boolean;
  sent_at?: string | null;
  paid_at?: string | null;
  quote_id?: string | null;
  invoice_id?: string | null;
  recurring_id?: string | null;
}

export interface Payment extends SyncedRow {
  document_id: string;
  amount: number;
  paid_on: string;
  method?: string | null;
  reference?: string | null;
  note?: string | null;
}

export interface EmailLog extends SyncedRow {
  document_id?: string | null;
  type: "invoice" | "quote" | "reminder";
  reminder_offset?: number | null;
  to_email?: string | null;
  subject?: string | null;
  status: "sent" | "failed";
  provider_id?: string | null;
  error?: string | null;
}

export const CURRENCIES = ["GBP", "EUR", "USD", "CAD", "AUD", "NZD", "CHF", "JPY", "SEK", "NOK", "DKK"] as const;
