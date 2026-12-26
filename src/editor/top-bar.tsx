"use client";

import { Eye, MoreHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { DangerZone } from "@/app/(host)/events/danger-zone";
import { DuplicateButton } from "@/app/(host)/events/duplicate-button";
import { setUpAction, type PublishResult } from "@/events/editor-actions";
import { cn } from "@/lib/utils";
import { eventPage } from "@/workspace/paths";
import { TITLE_ID } from "./editable-title";
import { EditorSheet } from "./sheet";
import { useEditor } from "./status";

// The editor's chrome sits over the invitation, which can be any colour, so it is dark frosted
// glass, as the reply bar is. Focus rings it inside, in its own label's colour.
export const PILL =
  "dark inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-popover/90 px-3.5 text-sm font-medium text-popover-foreground shadow-lg backdrop-blur-xl transition-colors hover:bg-popover focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current";

export type EditorMenu = {
  eventId: string;
  title: string;
  link: string;
  state: "draft" | "published" | "cancelled";
  // A co-host's editor says the event is theirs to co-host, as the 0.4 manage page did.
  coHost: boolean;
  // Whether there are guests to invite still: a published event that is not over.
  inviting: boolean;
  // What this host's role may do (hosts/role.ts): a co-host has no Delete.
  duplicate: boolean;
  deletable: boolean;
  rsvps: number;
};

// The top of the editor (M4 spec, "The editor"): close, back to the event, or to the dashboard from
// a draft, whose front page this is; whether the event is
// a draft or live and how the last save went; Preview, the page as a guest sees it; Publish, or
// Share once it is live; and More.
export function EditorTopBar({ menu }: { menu: EditorMenu }) {
  const t = useTranslations("Editor");
  const { status, saves, error, retry, sheet, openSheet } = useEditor();
  const manage = useTranslations("Events.manage");
  const saving = status === "saving" ? t("saving") : status === "failed" ? t("failed") : t("saved");
  // Cancelling the event from More changes what the bar says, and closes More on it.
  const state = useRef(menu.state);
  useEffect(() => {
    if (state.current === menu.state) return;
    state.current = menu.state;
    openSheet(null);
  }, [menu.state, openSheet]);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
        <Link href={menu.state === "draft" ? "/dashboard" : eventPage(menu.eventId)} aria-label={t("close")} className={cn(PILL, "w-10 justify-center px-0")}>
          <X className="size-4.5" aria-hidden />
        </Link>
        {/* What it says may be long; the bar's buttons on the right are never pushed off a phone. */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <p
            role="status"
            data-slot="save-status"
            data-status={status}
            data-saves={saves}
            className={cn(PILL, "min-w-0 shrink cursor-default gap-1 px-3 text-xs hover:bg-popover/90")}
          >
            <span>{menu.state === "draft" ? t("draft") : menu.state === "cancelled" ? t("cancelled") : t("live")}</span>
            <span aria-hidden>·</span>
            <span className={cn("truncate", status === "failed" && "text-destructive")}>{saving}</span>
          </p>
          {menu.coHost && <span className={cn(PILL, "min-w-0 shrink cursor-default truncate px-3 text-xs hover:bg-popover/90")}>{manage("coHost")}</span>}
          {status === "failed" && (
            <button type="button" onClick={retry} className={cn(PILL, "text-xs")}>
              {t("retry")}
            </button>
          )}
        </div>
        {/* Not prefetched: the guest page counts every request against its rate limit. */}
        <Link href={menu.link} prefetch={false} className={cn(PILL, "max-sm:w-10 max-sm:justify-center max-sm:px-0")} aria-label={t("preview")}>
          <Eye className="size-4" aria-hidden />
          <span className="max-sm:sr-only">{t("preview")}</span>
        </Link>
        {menu.state === "draft" ? (
          <PublishButton eventId={menu.eventId} />
        ) : (
          menu.inviting && (
            <Link href={eventPage(menu.eventId, "invite")} className={cn(PILL, "border-transparent bg-primary text-primary-foreground hover:bg-primary/90")}>
              {t("share")}
            </Link>
          )
        )}
        <button
          type="button"
          onClick={() => openSheet("more")}
          aria-label={t("more")}
          aria-expanded={sheet === "more"}
          className={cn(PILL, "w-10 justify-center px-0")}
        >
          <MoreHorizontal className="size-4.5" aria-hidden />
        </button>
      </header>
      {status === "failed" && error && (
        <p role="alert" className="dark fixed inset-x-3 top-[calc(max(env(safe-area-inset-top),0.75rem)+3rem)] z-40 mx-auto max-w-md rounded-2xl border bg-popover/95 px-4 py-2.5 text-sm text-popover-foreground shadow-lg backdrop-blur-xl">
          {error}
        </p>
      )}
      <MoreSheet menu={menu} />
    </>
  );
}

// Publishing refuses without a title or a date, says which, and puts the focus on it: the title on
// the invitation, or the date sheet. With both, the page that sets the event up opens, which publishes
// it.
function PublishButton({ eventId }: { eventId: string }) {
  const t = useTranslations("Editor");
  const { openSheet, status } = useEditor();
  const [refusal, publish, pending] = useActionState<PublishResult>(() => setUpAction(eventId), undefined);
  const shown = useRef<PublishResult>(undefined);
  // The refusal goes once the host starts putting right what it named: at their next save.
  const [dismissed, setDismissed] = useState<PublishResult>(undefined);

  useEffect(() => {
    if (!refusal || refusal === shown.current) return;
    shown.current = refusal;
    if (refusal.missing === "title") document.getElementById(TITLE_ID)?.focus();
    else openSheet("when");
  }, [refusal, openSheet]);

  useEffect(() => {
    if (status === "saving" && shown.current) setDismissed(shown.current);
  }, [status]);

  return (
    <form action={publish}>
      <button type="submit" disabled={pending} className={cn(PILL, "border-transparent bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60")}>
        {t("publish")}
      </button>
      {refusal && refusal !== dismissed && (
        <p role="alert" className="dark fixed inset-x-3 top-[calc(max(env(safe-area-inset-top),0.75rem)+3rem)] z-40 mx-auto max-w-md rounded-2xl border bg-popover/95 px-4 py-2.5 text-sm text-popover-foreground shadow-lg backdrop-blur-xl">
          {refusal.error}
        </p>
      )}
    </form>
  );
}

// More: the event link, the way to the event's pages, a copy, and what a host cannot take back.
function MoreSheet({ menu }: { menu: EditorMenu }) {
  const t = useTranslations("Editor");
  const manage = useTranslations("Events.manage");
  const tabs = useTranslations("Workspace.tabs");
  const { sheet, openSheet } = useEditor();
  const pages = menu.state === "draft" ? (["people", "settings"] as const) : (["people", "updates", "settings"] as const);
  return (
    <EditorSheet open={sheet === "more"} onOpenChange={(open) => openSheet(open ? "more" : null)} title={t("more")} tall>
      <div className="mb-4 flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{manage("link")}</p>
        <p className="font-mono text-sm break-all">{menu.link}</p>
      </div>
      <nav aria-label={t("more")}>
        <ul className="-mx-2 flex flex-col">
          {menu.state !== "draft" && (
            <li>
              <Link href={eventPage(menu.eventId)} className="block rounded-xl px-3 py-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                {tabs("overview")}
              </Link>
            </li>
          )}
          {pages.map((page) => (
            <li key={page}>
              <Link href={eventPage(menu.eventId, page)} className="block rounded-xl px-3 py-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                {tabs(page)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-5 flex flex-col gap-4 border-t pt-5">
        {menu.duplicate && <DuplicateButton eventId={menu.eventId} label={manage("duplicate")} hint={manage("duplicateHint")} />}
        <DangerZone eventId={menu.eventId} title={menu.title} cancellable={menu.state === "published"} deletable={menu.deletable} rsvps={menu.rsvps} />
      </div>
    </EditorSheet>
  );
}
