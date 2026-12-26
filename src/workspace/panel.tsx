import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Glass } from "@/themes/glass";

// One panel of an event's management pages, with its heading: a named part of the page. `aside` is
// what sits at the end of the heading's line, a link to the rest of it as a rule.
export function Panel({ id, heading, aside, className, children }: { id: string; heading: ReactNode; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} data-panel={id} className={cn("min-w-0", className)}>
      <Glass className="flex h-full flex-col gap-3 p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id={`${id}-heading`} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">
            {heading}
          </h2>
          {aside}
        </div>
        {children}
      </Glass>
    </section>
  );
}

// A link set in a line of text on a panel.
export const TEXT_LINK = "text-sm font-medium text-theme-accent-ink underline underline-offset-4 hover:no-underline";
