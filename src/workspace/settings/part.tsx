"use client";

import { ChevronDown } from "lucide-react";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { Glass } from "@/themes/glass";
import { saveSettingsPartAction } from "@/events/editor-actions";
import type { SettingsPart } from "@/events/form";
import { SaveStatus, SavingProvider, useSaving } from "../saving";

// One part of an event's settings (event workspace spec, "Settings"): folded to its title and its
// answer in a line, with how the last change to it was saved beside it. A <details>, so it opens
// before the page's script has loaded.
export function Part({ name, title, answer, open = false, children }: { name: string; title: string; answer: string; open?: boolean; children: ReactNode }) {
  return (
    <SavingProvider>
      <Glass>
        <details data-part={name} open={open} className="group/part">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-3xl px-4 py-3 md:px-5 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span role="heading" aria-level={2} className="block font-semibold">
                {title}
              </span>
              <span data-slot="part-answer" className="block text-sm text-muted-foreground">
                {answer}
              </span>
            </span>
            <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground group-open/part:rotate-180" />
          </summary>
          <div className="flex flex-col gap-5 border-t border-theme-glass-border px-4 pt-4 pb-5 md:px-5">{children}</div>
        </details>
      </Glass>
    </SavingProvider>
  );
}

// What the part's last save was refused for, and the control it is about, if it names one.
type Refusal = { message: string; field?: "capacity" | "questions" | "bring" };

const RefusalContext = createContext<Refusal | undefined>(undefined);

export const useRefusal = () => use(RefusalContext);

// A change is saved this long after the host's last one, so typing a capacity sends it once.
const DEBOUNCE = 600;

// The controls of one part, saved as they are changed, and only those (events/form.ts, partChanges):
// the form says which controls it drew, since an unticked box posts nothing. `stored` is what the
// event has for them. When something else changes it, a kind of event picked above or another host,
// the controls start again from it, unless the host is in the middle of them.
export function PartForm({ eventId, part, stored, children }: { eventId: string; part: SettingsPart; stored: string; children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const waitingRef = useRef(false);
  const known = useRef(stored);
  useEffect(() => {
    if (known.current === stored) return;
    known.current = stored;
    if (!waitingRef.current && !holder.current?.contains(document.activeElement)) setVersion((count) => count + 1);
  }, [stored]);
  return (
    <div ref={holder}>
      <Controls key={version} eventId={eventId} part={part} waitingRef={waitingRef}>
        {children}
      </Controls>
    </div>
  );
}

function Controls({ eventId, part, waitingRef, children }: { eventId: string; part: SettingsPart; waitingRef: { current: boolean }; children: ReactNode }) {
  const { save } = useSaving();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [refusal, setRefusal] = useState<Refusal>();

  const send = (element: HTMLFormElement) => {
    clearTimeout(timer.current);
    waitingRef.current = false;
    const data = new FormData(element);
    const drawn = [...element.elements].filter((each): each is HTMLInputElement => "name" in each && !(each as HTMLInputElement).disabled);
    data.set("drawn", [...new Set(drawn.map(({ name }) => name).filter(Boolean))].join(" "));
    // A question just added, with nothing asked yet, waits until it asks something: sending it
    // would only be refused.
    if (data.has("questions")) {
      const questions = JSON.parse(String(data.get("questions"))) as { prompt?: string }[];
      data.set("questions", JSON.stringify(questions.filter((question) => question.prompt?.trim())));
    }
    void save(async () => {
      const result = await saveSettingsPartAction(eventId, part, data);
      setRefusal(result.saved ? undefined : { message: result.error, field: result.field });
      return result;
    });
  };
  const soon = () => {
    clearTimeout(timer.current);
    waitingRef.current = true;
    timer.current = setTimeout(() => form.current && send(form.current), DEBOUNCE);
  };
  // Leaving the page by a link sends what is waiting: the form still holds it once it is off the page.
  const leave = useRef(send);
  useEffect(() => {
    leave.current = send;
  });
  useEffect(() => {
    const element = form.current;
    return () => {
      if (waitingRef.current && element) leave.current(element);
    };
  }, [waitingRef]);

  return (
    <form
      ref={form}
      onChange={soon}
      onInput={soon}
      // A question added, moved or removed, and a box ticked, are presses. A link or a button that
      // changes nothing sends nothing.
      onClick={(event) => (event.target as Element).closest("button") && soon()}
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-col gap-5"
    >
      <RefusalContext value={refusal}>{children}</RefusalContext>
      <SaveStatus quiet={refusal?.field !== undefined} />
    </form>
  );
}
