"use client";

import { useTranslations } from "next-intl";
import { useActionState, useTransition } from "react";
import { FormOutcome } from "@/components/form-outcome";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form-state";
import type { FailedMail } from "./failed";
import { dismissFailedMailAction, retryFailedMailAction } from "./failed-actions";

// The most addresses named for each email; the rest are counted by the number the notice starts with.
const NAMED = 5;

export function FailedMailText({ eventId, count, mails }: { eventId: string; count: number; mails: FailedMail[] }) {
  const t = useTranslations("FailedMail");
  const [state, retry, retrying] = useActionState<FormState>(() => retryFailedMailAction(eventId), undefined);
  const [dismissing, startDismissing] = useTransition();
  return (
    <form action={retry} role="note" className="flex flex-col gap-3 text-sm">
      <p>{t("text", { count })}</p>
      <ul className="flex flex-col gap-1">
        {mails.map(({ subject, addresses }) => (
          <li key={subject} className="break-words">
            {t("item", { subject, addresses: addresses.slice(0, NAMED).join(", ") + (addresses.length > NAMED ? "…" : "") })}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={retrying || dismissing}>
          {t("retry")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={retrying || dismissing} onClick={() => startDismissing(() => dismissFailedMailAction(eventId))}>
          {t("dismiss")}
        </Button>
      </div>
      <FormOutcome state={state} />
    </form>
  );
}
