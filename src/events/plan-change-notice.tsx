"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { FormOutcome } from "@/components/form-outcome";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";
import { guestsKnowAction, tellGuestsAction } from "./tell-actions";
import type { Untold } from "./tell-guests";

// A new time or place the guests have not been told of (told-plan.ts), among the editor's notices
// until a host answers it: email those who can be, copy the same words for a chat with the others,
// or say they know. Nothing is ever sent without the press.
export function PlanChangeNotice({ eventId, changed, untold, message, className }: { eventId: string; changed: string; untold: Untold; message: string; className?: string }) {
  const t = useTranslations("Events.planChange");
  const [state, tell, telling] = useActionState<FormState>(() => tellGuestsAction(eventId), undefined);
  const [answering, startAnswering] = useTransition();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <form action={tell} data-slot="plan-change" className={cn("flex flex-col gap-2 text-sm", className)}>
      <p>{t("text", { changed })}</p>
      {untold.unreachable > 0 && <p>{t("unreachable", { count: untold.unreachable })}</p>}
      <div className="flex flex-wrap gap-2">
        {untold.mailable > 0 && (
          <Button type="submit" size="sm" disabled={telling || answering}>
            {t("email", { count: untold.mailable })}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={copy} aria-live="polite">
          {copied ? <Check /> : <Copy />}
          {copied ? t("copied") : t("copy")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={telling || answering} onClick={() => startAnswering(() => guestsKnowAction(eventId))}>
          {t("dismiss")}
        </Button>
      </div>
      <FormOutcome state={state} />
    </form>
  );
}
