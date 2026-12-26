"use client";

import { ImageIcon, Palette, Rows3, SlidersHorizontal, Sparkles, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { eventPage } from "@/workspace/paths";
import { useEditor } from "./status";

// The editor's toolbar (M4 spec, "The toolbar"), fixed to the foot of the screen: Poster, Title,
// Theme, Effect and Arrange (M8 ticket 25), each a design sheet over a live copy of the invitation.
// Each button says whether its sheet is open, and has the focus back when it closes. Settings, which
// change nothing on the invitation, are a page of the event's own (event workspace spec).
const TOOLS = [
  { sheet: "poster", icon: ImageIcon },
  { sheet: "title", icon: Type },
  { sheet: "theme", icon: Palette },
  { sheet: "effect", icon: Sparkles },
  { sheet: "arrange", icon: Rows3 },
] as const;

const TOOL =
  "flex cursor-pointer flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-medium hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

export function EditorToolbar({ eventId, sheets }: { eventId: string; sheets: ReactNode }) {
  const t = useTranslations("Editor");
  const design = useTranslations("Design");
  const { sheet, openSheet } = useEditor();
  return (
    <>
      <nav
        // Where a sheet whose opener has gone gives the focus back (sheet.tsx).
        data-slot="editor-toolbar"
        aria-label={t("toolbar")}
        className="dark fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-40 mx-auto grid max-w-[26rem] grid-cols-6 gap-1 rounded-[1.6rem] border bg-popover/90 p-1.5 text-popover-foreground shadow-xl backdrop-blur-xl transition-transform duration-300 ease-out motion-reduce:transition-none editor-sheet-open:lg:translate-x-[min(0px,calc(50vw-40rem))]"
      >
        {TOOLS.map(({ sheet: name, icon: Icon }) => (
          <button key={name} type="button" onClick={() => openSheet(name)} aria-expanded={sheet === name} className={cn(TOOL, sheet === name && "bg-accent")}>
            <Icon className="size-5" aria-hidden />
            {design(`sheets.${name}`)}
          </button>
        ))}
        <Link href={eventPage(eventId, "settings")} className={TOOL}>
          <SlidersHorizontal className="size-5" aria-hidden />
          {t("settings")}
        </Link>
      </nav>
      {sheets}
    </>
  );
}
