"use client";

import { Check, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import type { BringRefusal } from "./actions";

export type ShownThing = { id: string; name: string; wanted: number; taken: number; mine: number; others: { name: string; count: number }[] };

const PRESS =
  "inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3.5 text-sm font-medium disabled:cursor-default disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-theme-text";

// What guests are asked to bring: each thing, how much of it is taken and by whom, and for a guest who
// is coming a button that takes one, or one fewer of what they took. The page comes back drawn with
// what was saved, so a thing someone else took meanwhile shows as taken.
export function BringList({ things, mode, change }: { things: ShownThing[]; mode: "take" | "reply" | "read"; change: (id: string, by: 1 | -1) => Promise<{ error?: BringRefusal }> }) {
  const t = useTranslations("EventPage.bring");
  const [pending, start] = useTransition();
  const [refused, setRefused] = useState<{ id: string; why: BringRefusal }>();
  const press = (id: string, by: 1 | -1) =>
    start(async () => {
      setRefused(undefined);
      const { error } = await change(id, by);
      if (error) setRefused({ id, why: error });
    });
  return (
    <div className="flex flex-col gap-3">
      {mode === "reply" && <p className="text-sm text-theme-text-muted">{t("reply")}</p>}
      <ul className="flex flex-col divide-y divide-theme-glass-border">
        {things.map(({ id, name, wanted, taken, mine, others }) => {
          const full = taken >= wanted;
          const who = [...(mine > 0 ? [mine > 1 ? t("youMany", { count: mine }) : t("you")] : []), ...others.map((other) => (other.count > 1 ? t("many", { name: other.name, count: other.count }) : other.name))];
          return (
            <li key={id} data-slot="bring-thing" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-medium break-words">{name}</p>
                <p className="text-sm break-words text-theme-text-muted">
                  {full ? t("covered") : t("needed", { count: wanted - taken })}
                  {who.length > 0 && ` · ${who.join(", ")}`}
                </p>
              </div>
              {mode === "take" && (
                <div className="flex gap-2">
                  {mine > 0 && (
                    <button type="button" disabled={pending} onClick={() => press(id, -1)} className={cn(PRESS, "border-theme-accent bg-theme-accent/20")}>
                      {wanted > 1 ? <Minus className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
                      {wanted > 1 ? t("fewer") : t("undo")}
                      <span className="sr-only"> {name}</span>
                    </button>
                  )}
                  {!full && (
                    <button type="button" disabled={pending} onClick={() => press(id, 1)} className={cn(PRESS, "border-theme-glass-border bg-theme-glass-strong hover:bg-theme-glass")}>
                      <Plus className="size-4" aria-hidden />
                      {mine > 0 ? t("more") : t("take")}
                      <span className="sr-only"> {name}</span>
                    </button>
                  )}
                </div>
              )}
              {refused?.id === id && (
                <p role="alert" className="basis-full text-sm font-medium">
                  {t(`refused.${refused.why}`)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
