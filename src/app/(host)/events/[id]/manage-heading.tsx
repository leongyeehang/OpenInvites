import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The heading of an event's management page. The event's own title, in its title face, is in the
// frame above (workspace/frame.tsx), so a page's name keeps the interface's face. One with an `id` is
// where the focus goes once the button that had it is gone with its row, so it can be focused by
// script and draws no ring.
export function ManageHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h1 id={id} tabIndex={id ? -1 : undefined} className={cn("text-2xl font-bold tracking-tight", id && "outline-none")}>
      {children}
    </h1>
  );
}

// What an event's management page and the reports page open with: the way back, where the tabs do not
// give one, the heading, and the line or lines under it. On the veil, which is nothing at all on an
// event's pages, whose ground text reads on.
export function ManageIntro({ back, label, heading, children }: { back?: string; label?: string; heading: ReactNode; children?: ReactNode }) {
  return (
    <div data-slot="veil" className="flex w-fit max-w-full flex-col gap-1 rounded-2xl bg-theme-veil px-3 py-1">
      {back && (
        <Link href={back} className="w-fit text-sm text-muted-foreground hover:underline">
          {label}
        </Link>
      )}
      {heading}
      {children}
    </div>
  );
}
