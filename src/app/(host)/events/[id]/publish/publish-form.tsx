"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { publishAction, type PublishResult } from "@/events/editor-actions";
import { eventPage } from "@/workspace/paths";

// Publish. The editor lets nobody here without a title and a date, but either may have been taken
// away since, in another tab: what is missing is said, with the way back to it.
export function PublishForm({ eventId }: { eventId: string }) {
  const t = useTranslations("Workspace.publish");
  const [refusal, publish, publishing] = useActionState<PublishResult>(() => publishAction(eventId), undefined);
  return (
    <form action={publish} className="flex flex-col gap-2">
      {refusal && (
        <p role="alert" className="text-sm text-destructive">
          {refusal.error}{" "}
          <Link href={eventPage(eventId, "edit")} className="underline underline-offset-4">
            {t("back")}
          </Link>
        </p>
      )}
      <Button type="submit" disabled={publishing} className="h-11 rounded-full text-base font-semibold">
        {t("publish")}
      </Button>
    </form>
  );
}
