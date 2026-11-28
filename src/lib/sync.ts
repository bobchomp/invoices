// Offline-first sync between the local IndexedDB (Dexie) and Supabase.
//
// * Every local write marks the row dirty (_dirty = 1) and bumps _rev.
// * push(): upserts dirty rows. The server keeps whichever version has the
//   newest updated_at (last write wins – see sync_touch() in schema.sql).
// * pull(): fetches rows whose server_updated_at is newer than our cursor.
// * The outbox holds "send this invoice" requests made while offline.
import { getDb, PUSH_TABLES, SYNCED_TABLES, type SyncedTable } from "./db";
import { supabase } from "./supabase";

export type SyncStatus = "idle" | "syncing" | "offline" | "error";

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  pending: number;
  error: string | null;
}

let state: SyncState = { status: "idle", lastSyncedAt: null, pending: 0, error: null };
const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const syncStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,
};

const PULL_OVERLAP_MS = 60_000; // re-read a minute of history to be safe with clock/commit ordering
const PAGE = 1000;

function stripLocal(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith("_") || k === "server_updated_at") continue;
    out[k] = v;
  }
  return out;
}

export async function countPending() {
  const db = getDb();
  let n = 0;
  for (const t of PUSH_TABLES) n += await db.table(t).where("_dirty").equals(1).count();
  n += await db.outbox.count();
  return n;
}

async function push() {
  const db = getDb();
  for (const t of PUSH_TABLES) {
    const rows = await db.table(t).where("_dirty").equals(1).toArray();
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const { error } = await supabase.from(t).upsert(chunk.map(stripLocal), { onConflict: "id" });
      if (error) throw new Error(`${t}: ${error.message}`);
      await db.transaction("rw", db.table(t), async () => {
        for (const r of chunk) {
          const local = await db.table(t).get(r.id);
          if (local && local._rev === r._rev) await db.table(t).update(r.id, { _dirty: 0 });
        }
      });
    }
  }
}

async function pullTable(t: SyncedTable) {
  const db = getDb();
  const key = `cursor:${t}`;
  const cursorRow = await db.meta.get(key);
  let cursor = cursorRow?.value ?? "1970-01-01T00:00:00Z";
  let since = new Date(new Date(cursor).getTime() - PULL_OVERLAP_MS).toISOString();

  for (;;) {
    const { data, error } = await supabase
      .from(t)
      .select("*")
      .gt("server_updated_at", since)
      .order("server_updated_at", { ascending: true })
      .limit(PAGE);
    if (error) throw new Error(`${t}: ${error.message}`);
    if (!data?.length) break;

    await db.transaction("rw", db.table(t), async () => {
      for (const remote of data) {
        const local = await db.table(t).get(remote.id);
        if (local?._dirty) continue; // our pending edit will be pushed next time
        await db.table(t).put({ ...remote, _dirty: 0, _rev: local?._rev ?? 0 });
      }
    });
    const last = data[data.length - 1].server_updated_at as string;
    if (last > cursor) cursor = last;
    if (data.length < PAGE) break;
    since = last;
  }
  await db.meta.put({ key, value: cursor });
}

async function pull() {
  for (const t of SYNCED_TABLES) await pullTable(t);
}

// ---------------- Outbox (emails requested while offline) ----------------

export async function invokeSend(payload: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("send-document", { body: payload });
  if (error) {
    // FunctionsHttpError carries the JSON body from our function
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const body = ctx ? await ctx.json() : null;
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    const isNetwork = /fetch|network|Failed to send/i.test(error.name + error.message) && !navigator.onLine;
    throw Object.assign(new Error(message), { isNetwork });
  }
  return data as { ok: true; id: string; to: string[]; subject: string };
}

async function processOutbox() {
  const db = getDb();
  const items = await db.outbox.where("seq").above(0).toArray();
  for (const item of items) {
    if (item.status === "failed") continue;
    try {
      await invokeSend(item.payload);
      await db.outbox.delete(item.seq!);
    } catch (e) {
      const err = e as Error & { isNetwork?: boolean };
      if (err.isNetwork) return;
      await db.outbox.update(item.seq!, { status: "failed", error: err.message });
    }
  }
  if (items.length) await pull();
}

// ---------------- Orchestration ----------------

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setState({ status: "offline", pending: await countPending() });
        break;
      }
      const { data } = await supabase.auth.getSession();
      if (!data.session) break;
      setState({ status: "syncing", error: null });
      try {
        await push();
        await pull();
        await processOutbox();
        setState({ status: "idle", lastSyncedAt: new Date().toISOString(), error: null, pending: await countPending() });
      } catch (e) {
        const msg = (e as Error).message;
        const offline = !navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(msg);
        setState({ status: offline ? "offline" : "error", error: offline ? null : msg, pending: await countPending() });
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

let debounce: ReturnType<typeof setTimeout> | null = null;
export function scheduleSync(delay = 1500) {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => {
    debounce = null;
    void syncNow();
  }, delay);
  void countPending().then((pending) => setState({ pending }));
}

export function startSyncLoop() {
  const onOnline = () => void syncNow();
  const onFocus = () => void syncNow();
  window.addEventListener("online", onOnline);
  window.addEventListener("focus", onFocus);
  const timer = setInterval(() => void syncNow(), 60_000);
  void syncNow();
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("focus", onFocus);
    clearInterval(timer);
  };
}
