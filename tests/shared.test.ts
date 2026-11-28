import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { documentTotals, lineTotals } from "@shared/totals.ts";
import { addDays, addPeriod, daysBetween, formatMoney } from "@shared/format.ts";
import { duePhrase, renderTemplate, DEFAULT_TEMPLATES } from "@shared/email.ts";
import { renderDocumentPdf } from "@shared/pdf.ts";
import type { BusinessProfile, Client, InvoiceDocument } from "@shared/types.ts";

const line = (o: Partial<Parameters<typeof lineTotals>[0]> = {}) => ({ id: "x", description: "Work", quantity: 1, unit_price: 100, ...o });

describe("totals", () => {
  it("handles quantity, discount and tax", () => {
    expect(lineTotals(line({ quantity: 2.5, unit_price: 80, discount_pct: 10, tax_rate: 20 }))).toEqual({
      gross: 200,
      discount: 20,
      net: 180,
      tax: 36,
      total: 216,
    });
  });
  it("sums a document with a tax breakdown", () => {
    const t = documentTotals([line(), line({ unit_price: 50, tax_rate: 20 }), line({ unit_price: 0.1, quantity: 3 })]);
    expect(t.subtotal).toBe(150.3);
    expect(t.tax_total).toBe(10);
    expect(t.total).toBe(160.3);
    expect(t.taxBreakdown).toEqual([{ rate: 20, net: 50, tax: 10 }]);
  });
});

describe("dates", () => {
  it("adds periods and clamps month ends", () => {
    expect(addPeriod("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(addPeriod("2026-11-15", "quarterly")).toBe("2027-02-15");
    expect(addPeriod("2024-02-29", "yearly")).toBe("2025-02-28");
    expect(addPeriod("2026-12-28", "weekly")).toBe("2027-01-04");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-11-28", "2026-12-28")).toBe(30);
  });
});

describe("email templates", () => {
  it("renders placeholders", () => {
    const doc = { number: "2026-007", total: 1200, amount_paid: 200, currency: "GBP", due_date: "2026-12-28", issue_date: "2026-11-28" } as InvoiceDocument;
    const client = { name: "Acme Ltd", contact_name: "Sarah" } as Client;
    const profile = { name: "Ross Mackenzie", bank_details: "Sort code 00-00-00" } as BusinessProfile;
    const out = renderTemplate(DEFAULT_TEMPLATES.reminder.body, { doc, client, profile, daysUntilDue: -3 });
    expect(out).toContain("Hi Sarah");
    expect(out).toContain("invoice 2026-007 for £1,000.00 is 3 days overdue");
    expect(out).toContain("Sort code 00-00-00");
    expect(duePhrase(1)).toBe("is due tomorrow");
    expect(formatMoney(5, "EUR")).toBe("€5.00");
  });
});

describe("pdf", () => {
  it("renders a multi-page invoice", async () => {
    const font = (n: string) => new Uint8Array(readFileSync(`public/fonts/Poppins-${n}.ttf`));
    const doc = {
      id: "d",
      kind: "invoice",
      number: "2026-001",
      status: "partial",
      issue_date: "2026-11-28",
      due_date: "2026-12-28",
      currency: "GBP",
      lines: Array.from({ length: 40 }, (_, i) => line({ id: String(i), description: `Line ${i} – a long description that should wrap onto a second line within the column width`, discount_pct: i % 3 ? 0 : 5 })),
      amount_paid: 100,
      notes: "Thanks for your business!",
      footer: "Ross Mackenzie · rossmackenzie.co.uk",
    } as unknown as InvoiceDocument;
    doc.total = documentTotals(doc.lines).total;
    const bytes = await renderDocumentPdf({
      doc,
      profile: { name: "Ross Mackenzie", accent_color: "#4f46e5", address: "1 High St\nEdinburgh", bank_details: "Sort code 00-00-00" } as BusinessProfile,
      client: { name: "Acme Ltd", email: "a@acme.test" } as Client,
      payments: [{ id: "p", amount: 100, paid_on: "2026-11-29", method: "Bank transfer", deleted: false } as never],
      fonts: { regular: font("Regular"), medium: font("Medium"), semibold: font("SemiBold") },
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const { PDFDocument } = await import("pdf-lib");
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
    if (process.env.WRITE_SAMPLE_PDF) (await import("node:fs")).writeFileSync(process.env.WRITE_SAMPLE_PDF, bytes);
  });
});
