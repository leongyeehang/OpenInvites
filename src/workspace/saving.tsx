"use client";

import { useTranslations } from "next-intl";
import { createContext, use, useCallback, useRef, useState, type ReactNode } from "react";
import type { SaveResult } from "@/events/editor-actions";
import { cn } from "@/lib/utils";

// How changes saved as they are made say how they went: the editor's one status in its top bar
// (editor/status.tsx), and one for each part of Settings and of the Album tab, beside what was
// changed (event workspace spec, "Saving").

export type Saving = {
  status: "idle" | "saving" | "saved" | "failed";
  // How many saves have come back saved, which the page carries for the browser tests.
  saves: number;
  error?: string;
  save: (task: () => Promise<SaveResult>) => Promise<boolean>;
  retry: () => void;
};

// Saves answer in the order they were sent; only the latest one's outcome is shown, and each still
// answers whether it was saved to whoever sent it.
export function useSaves(): Saving {
  const [status, setStatus] = useState<Saving["status"]>("idle");
  const [error, setError] = useState<string>();
  const [saves, setSaves] = useState(0);
  const last = useRef<() => Promise<SaveResult>>(undefined);
  const sent = useRef(0);

  const save = useCallback(async (task: () => Promise<SaveResult>) => {
    last.current = task;
    const mine = ++sent.current;
    setStatus("saving");
    let result: SaveResult;
    try {
      result = await task();
    } catch {
      result = { saved: false, error: "" };
    }
    if (mine !== sent.current) return result.saved;
    setStatus(result.saved ? "saved" : "failed");
    setError(result.saved ? undefined : result.error);
    if (result.saved) setSaves((count) => count + 1);
    return result.saved;
  }, []);

  const retry = useCallback(() => {
    if (last.current) void save(last.current);
  }, [save]);

  return { status, saves, error, save, retry };
}

const SavingContext = createContext<Saving | null>(null);

export function useSaving(): Saving {
  const saving = use(SavingContext);
  if (!saving) throw new Error("useSaving outside a SavingProvider");
  return saving;
}

export function SavingProvider({ children }: { children: ReactNode }) {
  return <SavingContext value={useSaves()}>{children}</SavingContext>;
}

// "Saved", or what went wrong with Try again, for the provider it is in. `quiet` leaves the reason
// out where a field beside it already says it.
export function SaveStatus({ quiet = false, className }: { quiet?: boolean; className?: string }) {
  const t = useTranslations("Editor");
  const { status, saves, error, retry } = useSaving();
  const failed = status === "failed";
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-sm", className)}>
      <p role="status" data-slot="save-status" data-status={status} data-saves={saves} className={failed ? "text-destructive" : "text-muted-foreground"}>
        {status === "idle" ? null : failed ? (!quiet && error) || t("failed") : t(status)}
      </p>
      {failed && (
        <button type="button" onClick={retry} className="font-medium underline underline-offset-4 hover:no-underline">
          {t("retry")}
        </button>
      )}
    </div>
  );
}
