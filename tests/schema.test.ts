import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as data from "@/lib/data";

// Every field the app writes must exist as a column, otherwise sync (upsert) fails.
function columns(table: string) {
  const sql = readFileSync("supabase/schema.sql", "utf8");
  const m = new RegExp(`create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`).exec(sql);
  if (!m) throw new Error(`table ${table} not found`);
  return new Set(
    m[1]
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("--") && !/^(primary|unique|check)/i.test(l))
      .map((l) => l.split(/\s+/)[0]),
  );
}

const cases: [string, () => object][] = [
  ["business_profiles", () => data.newProfile()],
  ["clients", () => data.newClient()],
  ["catalogue_items", () => data.newCatalogueItem()],
  ["tax_rates", () => data.newTaxRate()],
  ["recurring_invoices", () => data.newRecurring()],
  ["documents", () => data.newDocument("invoice")],
  ["payments", () => data.newPayment("x", 1)],
];

describe("local rows match the database schema", () => {
  for (const [table, make] of cases) {
    it(table, () => {
      const cols = columns(table);
      const keys = Object.keys(make());
      expect(keys.filter((k) => !cols.has(k))).toEqual([]);
      expect([...cols].filter((c) => !keys.includes(c))).toEqual([]);
    });
  }
});
