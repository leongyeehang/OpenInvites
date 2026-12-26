"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { applyKindAction } from "@/events/editor-actions";
import { KINDS, type Kind } from "@/workspace/kinds";
import { SaveStatus, SavingProvider, useSaving } from "@/workspace/saving";
import { Choice } from "@/workspace/settings/controls";

// The three kinds of event, one of them picked while the settings match it, and none when they match
// none (workspace/kinds.ts). Picking one saves its settings at once.
export function KindPicker(props: { eventId: string; picked: Kind | null; mail: boolean }) {
  return (
    <SavingProvider>
      <Kinds {...props} />
    </SavingProvider>
  );
}

function Kinds({ eventId, picked, mail }: { eventId: string; picked: Kind | null; mail: boolean }) {
  const t = useTranslations("Workspace.kinds");
  const { save } = useSaving();
  const [shown, show] = useOptimistic(picked);
  const [, start] = useTransition();
  const pick = (kind: Kind) =>
    start(async () => {
      show(kind);
      await save(() => applyKindAction(eventId, kind));
    });
  return (
    <fieldset data-slot="glass" className="min-w-0 rounded-3xl border border-theme-glass-border bg-theme-glass p-4 md:p-5">
      <legend className="sr-only">{t("legend")}</legend>
      <div className="grid gap-2 md:grid-cols-3">
        {KINDS.map((kind) => (
          <Choice key={kind} name="kind" value={kind} label={t(`${kind}.name`)} hint={t(mail ? `${kind}.hint` : `${kind}.hintNoMail`)} checked={shown === kind} onChange={() => pick(kind)} />
        ))}
      </div>
      <SaveStatus className="pt-2 empty:hidden" />
    </fieldset>
  );
}
