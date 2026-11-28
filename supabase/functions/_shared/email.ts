import type { BusinessProfile, Client, InvoiceDocument } from "./types.ts";
import { formatDate, formatMoney } from "./format.ts";

export type EmailType = "invoice" | "quote" | "reminder";

export const DEFAULT_TEMPLATES: Record<EmailType, { subject: string; body: string }> = {
  invoice: {
    subject: "Invoice {number} from {business_name}",
    body: `Hi {client_name},

Please find attached invoice {number} for {total}, due on {due_date}.

{bank_details}

Thanks,
{business_name}`,
  },
  quote: {
    subject: "Quote {number} from {business_name}",
    body: `Hi {client_name},

Please find attached quote {number} for {total}. This quote is valid until {due_date}.

Just reply to this email if you'd like to go ahead or have any questions.

Thanks,
{business_name}`,
  },
  reminder: {
    subject: "Reminder: invoice {number} {due_phrase}",
    body: `Hi {client_name},

This is a friendly reminder that invoice {number} for {balance} {due_phrase}.

{bank_details}

If you've already paid, please ignore this message – thank you!

Thanks,
{business_name}`,
  },
};

export const PLACEHOLDERS = [
  "{number}",
  "{client_name}",
  "{business_name}",
  "{total}",
  "{balance}",
  "{issue_date}",
  "{due_date}",
  "{due_phrase}",
  "{bank_details}",
];

export function duePhrase(daysUntilDue: number) {
  if (daysUntilDue > 1) return `is due in ${daysUntilDue} days`;
  if (daysUntilDue === 1) return "is due tomorrow";
  if (daysUntilDue === 0) return "is due today";
  const overdue = -daysUntilDue;
  return `is ${overdue} day${overdue === 1 ? "" : "s"} overdue`;
}

export function templateFor(type: EmailType, profile: BusinessProfile) {
  const custom = {
    invoice: [profile.invoice_email_subject, profile.invoice_email_body],
    quote: [profile.quote_email_subject, profile.quote_email_body],
    reminder: [profile.reminder_email_subject, profile.reminder_email_body],
  }[type];
  return {
    subject: custom[0]?.trim() || DEFAULT_TEMPLATES[type].subject,
    body: custom[1]?.trim() || DEFAULT_TEMPLATES[type].body,
  };
}

export function renderTemplate(
  template: string,
  ctx: { doc: InvoiceDocument; client: Client; profile: BusinessProfile; daysUntilDue?: number },
) {
  const { doc, client, profile } = ctx;
  const balance = Math.max(0, (Number(doc.total) || 0) - (Number(doc.amount_paid) || 0));
  const values: Record<string, string> = {
    number: doc.number ?? "",
    client_name: client.contact_name?.trim().split(/\s+/)[0] || client.name || "",
    business_name: profile.name || "",
    total: formatMoney(doc.total, doc.currency),
    balance: formatMoney(balance, doc.currency),
    issue_date: formatDate(doc.issue_date),
    due_date: formatDate(doc.due_date),
    due_phrase: duePhrase(ctx.daysUntilDue ?? 0),
    bank_details: profile.bank_details ? `Payment details:\n${profile.bank_details}` : "",
  };
  return template
    .replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function textToHtml(text: string, accent = "#4f46e5") {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f7f9">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;border-top:4px solid ${escapeHtml(accent)};font-family:Poppins,Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#1f2937">
${paragraphs}
</div></body></html>`;
}
