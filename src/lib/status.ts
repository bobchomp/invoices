import type { InvoiceDocument } from "@shared/types.ts";
import { todayISO } from "@shared/format.ts";

export type DisplayStatus =
  | "draft"
  | "sent"
  | "partial"
  | "paid"
  | "void"
  | "overdue"
  | "accepted"
  | "declined"
  | "converted"
  | "expired";

export function displayStatus(doc: InvoiceDocument): DisplayStatus {
  const today = todayISO();
  if (doc.kind === "invoice") {
    if ((doc.status === "sent" || doc.status === "partial") && doc.due_date && doc.due_date < today) return "overdue";
    return doc.status as DisplayStatus;
  }
  if (doc.status === "sent" && doc.due_date && doc.due_date < today) return "expired";
  return doc.status as DisplayStatus;
}

export const STATUS_STYLES: Record<DisplayStatus, string> = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-50 text-blue-700",
  partial: "bg-amber-50 text-amber-700",
  paid: "bg-emerald-50 text-emerald-700",
  void: "bg-slate-100 text-slate-400 line-through",
  overdue: "bg-red-50 text-red-700",
  accepted: "bg-emerald-50 text-emerald-700",
  declined: "bg-red-50 text-red-700",
  converted: "bg-violet-50 text-violet-700",
  expired: "bg-orange-50 text-orange-700",
};

export const STATUS_LABELS: Record<DisplayStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  partial: "Part paid",
  paid: "Paid",
  void: "Void",
  overdue: "Overdue",
  accepted: "Accepted",
  declined: "Declined",
  converted: "Invoiced",
  expired: "Expired",
};

export const balanceOf = (d: InvoiceDocument) => Math.max(0, (Number(d.total) || 0) - (Number(d.amount_paid) || 0));
