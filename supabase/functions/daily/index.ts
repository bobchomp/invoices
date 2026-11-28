// Runs once a day (scheduled by pg_cron – see supabase/cron.sql).
//  1. Creates invoices from active recurring schedules (and emails them if auto-send is on).
//  2. Sends payment reminders for unpaid invoices.
// Protected by the CRON_SECRET header.
import { adminClient, corsHeaders, env, json, sendDocumentEmail } from "../_shared/server.ts";
import type { BusinessProfile, InvoiceDocument, RecurringInvoice } from "../_shared/types.ts";
import { addDays, addPeriod, daysBetween, todayISO } from "../_shared/format.ts";
import { documentTotals } from "../_shared/totals.ts";

// Only send a reminder if its scheduled day was at most this many days ago
// (so a missed run catches up, but old invoices don't get a burst of reminders).
const REMINDER_GRACE_DAYS = 2;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return json({ error: "Forbidden" }, 403);

  const admin = adminClient();
  const today = todayISO();
  const log: string[] = [];

  // ---------------- 1. Recurring invoices ----------------
  const { data: schedules, error: recErr } = await admin
    .from("recurring_invoices")
    .select("*")
    .eq("active", true)
    .eq("deleted", false)
    .lte("next_issue_date", today);
  if (recErr) log.push(`recurring query failed: ${recErr.message}`);

  for (const r of (schedules ?? []) as RecurringInvoice[]) {
    try {
      const issueDate = r.next_issue_date;
      // Create at most one invoice per run per schedule; skip ahead past any missed periods.
      if (r.end_date && issueDate > r.end_date) {
        await admin.from("recurring_invoices").update({ active: false, updated_at: new Date().toISOString() }).eq("id", r.id);
        continue;
      }
      const totals = documentTotals(r.lines ?? []);
      const { data: created, error: insErr } = await admin
        .from("documents")
        .insert({
          user_id: r.user_id,
          kind: "invoice",
          status: "draft",
          profile_id: r.profile_id,
          client_id: r.client_id,
          issue_date: today,
          due_date: addDays(today, r.payment_terms_days ?? 30),
          payment_terms_days: r.payment_terms_days,
          currency: r.currency,
          lines: r.lines,
          subtotal: totals.subtotal,
          discount_total: totals.discount_total,
          tax_total: totals.tax_total,
          total: totals.total,
          notes: r.notes,
          footer: r.footer,
          reminders_enabled: r.reminders_enabled,
          recurring_id: r.id,
        })
        .select("id, number")
        .single();
      if (insErr) throw insErr;

      let next = issueDate;
      while (next <= today) next = addPeriod(next, r.frequency, r.interval_count || 1);
      const finished = r.end_date ? next > r.end_date : false;
      await admin
        .from("recurring_invoices")
        .update({
          next_issue_date: next,
          last_run_date: today,
          active: !finished,
          updated_at: new Date().toISOString(),
        })
        .eq("id", r.id);
      log.push(`recurring ${r.id}: created ${created.number}`);

      if (r.auto_send) {
        try {
          await sendDocumentEmail(admin, { documentId: created.id, userId: r.user_id, type: "invoice" });
          log.push(`recurring ${r.id}: sent ${created.number}`);
        } catch (e) {
          log.push(`recurring ${r.id}: send failed: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      log.push(`recurring ${r.id} failed: ${(e as Error).message}`);
    }
  }

  // ---------------- 2. Reminders ----------------
  const { data: invoices, error: invErr } = await admin
    .from("documents")
    .select("*")
    .eq("kind", "invoice")
    .eq("deleted", false)
    .eq("reminders_enabled", true)
    .in("status", ["sent", "partial"])
    .not("due_date", "is", null);
  if (invErr) log.push(`reminder query failed: ${invErr.message}`);

  const profileCache = new Map<string, BusinessProfile | null>();
  const getProfile = async (doc: InvoiceDocument) => {
    const key = doc.profile_id ?? `default:${doc.user_id}`;
    if (!profileCache.has(key)) {
      const q = doc.profile_id
        ? admin.from("business_profiles").select("*").eq("id", doc.profile_id)
        : admin.from("business_profiles").select("*").eq("user_id", doc.user_id).eq("deleted", false).order("is_default", { ascending: false }).limit(1);
      const { data } = await q.maybeSingle<BusinessProfile>();
      profileCache.set(key, data ?? null);
    }
    return profileCache.get(key)!;
  };

  for (const doc of (invoices ?? []) as InvoiceDocument[]) {
    try {
      if ((Number(doc.total) || 0) - (Number(doc.amount_paid) || 0) <= 0) continue;
      const profile = await getProfile(doc);
      if (!profile?.reminders_enabled) continue;

      const offsets = [...(profile.reminder_offsets ?? [])].sort((a, b) => b - a);
      // Pick the latest reminder whose day has arrived (within the grace window).
      const due = offsets.find((o) => {
        const sendOn = addDays(doc.due_date!, o);
        const late = daysBetween(sendOn, today);
        return late >= 0 && late <= REMINDER_GRACE_DAYS;
      });
      if (due === undefined) continue;
      // Don't remind before the invoice was actually sent.
      if (doc.sent_at && doc.sent_at.slice(0, 10) > addDays(doc.due_date!, due)) continue;

      const { count } = await admin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .eq("document_id", doc.id)
        .eq("type", "reminder")
        .eq("reminder_offset", due)
        .eq("status", "sent");
      if ((count ?? 0) > 0) continue;

      await sendDocumentEmail(admin, {
        documentId: doc.id,
        userId: doc.user_id,
        type: "reminder",
        reminderOffset: due,
      });
      log.push(`reminder ${doc.number} (${due >= 0 ? "+" : ""}${due}d) sent`);
    } catch (e) {
      log.push(`reminder ${doc.number} failed: ${(e as Error).message}`);
    }
  }

  return json({ ok: true, today, log });
});
