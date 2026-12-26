"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";

// The five tabs of an event (event workspace spec, "The frame"), the same on each of its pages, with
// the one being looked at said to a screen reader and filled for the eye. Co-hosts are part of
// Settings; Invite people and setting up are steps of their own, under no tab. On a phone the row
// may scroll sideways, and nothing else on the page does.
export function EventTabs({ label, tabs }: { label: string; tabs: { segment: string | null; href: string; label: string }[] }) {
  const at = useSelectedLayoutSegment();
  const current = at === "hosts" ? "settings" : at;
  return (
    <nav aria-label={label} data-slot="event-tabs" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex w-max gap-0.5 pb-1 sm:gap-1">
        {tabs.map(({ segment, href, label: name }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={segment === current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-full px-2.5 text-sm font-semibold sm:px-4 whitespace-nowrap",
                segment === current ? "bg-primary text-primary-foreground" : "hover:bg-card",
              )}
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
