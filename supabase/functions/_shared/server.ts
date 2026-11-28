// Server-only helpers for the edge functions (Deno).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { BusinessProfile, Client, InvoiceDocument, Payment } from "./types.ts";
import { renderDocumentPdf, pdfFileName, type PdfFonts } from "./pdf.ts";
import { renderTemplate, templateFor, textToHtml, type EmailType } from "./email.ts";
import { daysBetween, todayISO } from "./format.ts";

declare const Deno: { env: { get(name: string): string | undefined } };

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function env(name: string, fallback?: string) {
  const v = Deno.env.get(name) ?? fallback;
  if (v === undefined) throw new Error(`Missing environment variable ${name}`);
  return v;
}

/** Server key: legacy service_role key, or the new-style secret key (SUPABASE_SECRET_KEYS JSON). */
function serverKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key;
  } catch {
    /* fall through */
  }
  throw new Error("No Supabase server key available (SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEYS)");
}

export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const FONT_BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins";
let fontCache: Promise<PdfFonts> | null = null;
export function loadFonts(): Promise<PdfFonts> {
  if (!fontCache) {
    const get = async (name: string) => {
      const res = await fetch(`${FONT_BASE}/${name}`);
      if (!res.ok) throw new Error(`Could not load font ${name}`);
      return new Uint8Array(await res.arrayBuffer());
    };
    fontCache = Promise.all([get("Poppins-Regular.ttf"), get("Poppins-Medium.ttf"), get("Poppins-SemiBold.ttf")])
      .then(([regular, medium, semibold]) => ({ regular, medium, semibold }))
      .catch((e) => {
        fontCache = null;
        throw e;
      });
  }
  return fontCache;
}

function toBase64(bytes: Uint8Array) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function splitEmails(s?: string | null) {
  return (s ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter((e) => /.+@.+\..+/.test(e));
}

export interface SendOptions {
  documentId: string;
  userId: string;
  type: EmailType;
  reminderOffset?: number | null;
  attachPdf?: boolean;
  /** Override recipients / message from the app's send dialog. */
  to?: string[];
  cc?: string[];
  subject?: string;
  message?: string;
}

/** Load a document, render its PDF, email it with Resend and record the result. */
export async function sendDocumentEmail(admin: SupabaseClient, opts: SendOptions) {
  const { data: doc, error: docErr } = await admin
    .from("documents")
    .select("*")
    .eq("id", opts.documentId)
    .eq("user_id", opts.userId)
    .eq("deleted", false)
    .maybeSingle<InvoiceDocument>();
  if (docErr) throw docErr;
  if (!doc) throw new Error("Document not found. Make sure it has synced.");
  if (!doc.number) throw new Error("Document has no number yet.");

  const [{ data: client }, { data: profile }, { data: payments }] = await Promise.all([
    admin.from("clients").select("*").eq("id", doc.client_id).maybeSingle<Client>(),
    doc.profile_id
      ? admin.from("business_profiles").select("*").eq("id", doc.profile_id).maybeSingle<BusinessProfile>()
      : admin
          .from("business_profiles")
          .select("*")
          .eq("user_id", opts.userId)
          .eq("deleted", false)
          .order("is_default", { ascending: false })
          .limit(1)
          .maybeSingle<BusinessProfile>(),
    admin.from("payments").select("*").eq("document_id", doc.id).eq("deleted", false),
  ]);
  if (!client) throw new Error("This document has no client.");
  if (!profile) throw new Error("Set up your business profile first.");

  const to = opts.to?.length ? opts.to : splitEmails(client.email);
  const cc = opts.cc ?? splitEmails(client.cc_emails);
  if (!to.length) throw new Error(`${client.name} has no email address.`);

  const today = todayISO();
  const daysUntilDue = doc.due_date ? daysBetween(today, doc.due_date) : 0;
  const tpl = templateFor(opts.type, profile);
  const ctx = { doc, client, profile, daysUntilDue };
  const subject = opts.subject?.trim() || renderTemplate(tpl.subject, ctx);
  const text = opts.message?.trim() || renderTemplate(tpl.body, ctx);

  const attachPdf = opts.attachPdf ?? (opts.type === "reminder" ? profile.reminder_attach_pdf : true);
  const attachments = [];
  if (attachPdf) {
    const pdf = await renderDocumentPdf({
      doc,
      profile,
      client,
      payments: (payments ?? []) as Payment[],
      fonts: await loadFonts(),
    });
    attachments.push({ filename: pdfFileName(doc), content: toBase64(pdf) });
  }

  const fromAddress = profile.email_from_address || env("EMAIL_FROM_ADDRESS", "invoices@rossmackenzie.co.uk");
  const fromName = (profile.email_from_name || profile.name || "").replace(/[<>"]/g, "");
  const replyTo = profile.email_reply_to || Deno.env.get("EMAIL_REPLY_TO") || profile.email || undefined;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromName ? `${fromName} <${fromAddress}>` : fromAddress,
      to,
      cc: cc.length ? cc : undefined,
      reply_to: replyTo,
      subject,
      text,
      html: textToHtml(text, profile.accent_color),
      attachments: attachments.length ? attachments : undefined,
    }),
  });
  const result = await res.json().catch(() => ({}));
  const ok = res.ok && result?.id;

  await admin.from("email_log").insert({
    user_id: opts.userId,
    document_id: doc.id,
    type: opts.type,
    reminder_offset: opts.reminderOffset ?? null,
    to_email: [...to, ...cc].join(", "),
    subject,
    status: ok ? "sent" : "failed",
    provider_id: result?.id ?? null,
    error: ok ? null : (result?.message ?? `Resend error ${res.status}`),
  });

  if (!ok) throw new Error(result?.message ?? `Resend error ${res.status}`);

  if (opts.type !== "reminder" && doc.status === "draft") {
    await admin
      .from("documents")
      .update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", doc.id);
  } else if (!doc.sent_at) {
    await admin
      .from("documents")
      .update({ sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", doc.id);
  }

  return { id: result.id as string, to, subject };
}
