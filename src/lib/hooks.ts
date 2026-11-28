"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useSyncExternalStore } from "react";
import { getDb } from "./db";
import { syncStore } from "./sync";
import { useAuth } from "./auth";

/** Live query against the signed-in user's local DB. Returns undefined while loading. */
export function useLocal<T>(query: (db: ReturnType<typeof getDb>) => Promise<T> | T, deps: unknown[] = []) {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useLiveQuery(async () => (uid ? query(getDb()) : undefined), [uid, ...deps]);
}

export const alive = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);

export function useProfiles() {
  return useLocal(async (db) =>
    alive(await db.business_profiles.toArray()).sort(
      (a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name),
    ),
  );
}

export function useDefaultProfile() {
  const profiles = useProfiles();
  return profiles === undefined ? undefined : (profiles[0] ?? null);
}

export function useClients() {
  return useLocal(async (db) => alive(await db.clients.toArray()).sort((a, b) => a.name.localeCompare(b.name)));
}

export function useSyncState() {
  return useSyncExternalStore(syncStore.subscribe, syncStore.get, syncStore.get);
}
