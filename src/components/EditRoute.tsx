"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";

/** Static export can't have dynamic segments, so editors use ?id=… instead. */
function WithId({ render }: { render: (id: string | null) => ReactNode }) {
  const id = useSearchParams().get("id");
  return <>{render(id)}</>;
}

export function EditRoute({ render }: { render: (id: string | null) => ReactNode }) {
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-slate-400">Loading…</div>}>
      <WithId render={render} />
    </Suspense>
  );
}
