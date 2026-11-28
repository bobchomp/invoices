"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { checkForUpdate, type UpdateInfo } from "@/lib/platform";
import { Button } from "./ui";

/** Desktop only. Rendered in the root layout so updates work even when signed out. */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => {
    const run = () => checkForUpdate().then(setUpdate).catch(() => undefined);
    run();
    const t = setInterval(run, 6 * 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  if (!update) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-600 px-4 py-2 text-sm text-white">
      <span>Version {update.version} is available.</span>
      <Button
        size="sm"
        variant="secondary"
        disabled={progress !== null}
        icon={<Download size={14} />}
        onClick={() => {
          setProgress(0);
          update.install(setProgress).catch(() => setProgress(null));
        }}
      >
        {progress === null ? "Update & restart" : `Downloading ${progress}%`}
      </Button>
    </div>
  );
}
