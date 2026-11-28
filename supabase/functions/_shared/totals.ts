import type { LineItem } from "./types.ts";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineTotals {
  gross: number; // qty * price
  discount: number;
  net: number; // after discount, before tax
  tax: number;
  total: number;
}

export function lineTotals(line: LineItem): LineTotals {
  const qty = Number(line.quantity) || 0;
  const price = Number(line.unit_price) || 0;
  const gross = round2(qty * price);
  const discount = round2(gross * ((Number(line.discount_pct) || 0) / 100));
  const net = round2(gross - discount);
  const tax = round2(net * ((Number(line.tax_rate) || 0) / 100));
  return { gross, discount, net, tax, total: round2(net + tax) };
}

export interface DocumentTotals {
  subtotal: number; // sum of gross
  discount_total: number;
  tax_total: number;
  total: number;
  taxBreakdown: { rate: number; net: number; tax: number }[];
}

export function documentTotals(lines: LineItem[]): DocumentTotals {
  let subtotal = 0;
  let discount = 0;
  let tax = 0;
  const byRate = new Map<number, { net: number; tax: number }>();
  for (const line of lines) {
    const t = lineTotals(line);
    subtotal += t.gross;
    discount += t.discount;
    tax += t.tax;
    const rate = Number(line.tax_rate) || 0;
    if (rate > 0) {
      const entry = byRate.get(rate) ?? { net: 0, tax: 0 };
      entry.net = round2(entry.net + t.net);
      entry.tax = round2(entry.tax + t.tax);
      byRate.set(rate, entry);
    }
  }
  subtotal = round2(subtotal);
  discount = round2(discount);
  tax = round2(tax);
  return {
    subtotal,
    discount_total: discount,
    tax_total: tax,
    total: round2(subtotal - discount + tax),
    taxBreakdown: [...byRate.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([rate, v]) => ({ rate, ...v })),
  };
}

export function hasDiscounts(lines: LineItem[]) {
  return lines.some((l) => (Number(l.discount_pct) || 0) > 0);
}

export function hasTax(lines: LineItem[]) {
  return lines.some((l) => (Number(l.tax_rate) || 0) > 0);
}
