import { getTranslations } from "next-intl/server";
import { planChangeMail, planChangeValues } from "@/events/plan-change-mail";
import { PlanChangeNotice } from "@/events/plan-change-notice";
import type { Event } from "@/events/repository";
import { eventUrl } from "@/events/slug";
import { untoldGuests } from "@/events/tell-guests";
import { ClientMessages } from "@/locale/client-messages";
import { translatorFor } from "@/locale/messages";

// A new time or place the guests have not been told of (events/told-plan.ts), with the words for it,
// which a host can also copy into a chat: on the Overview and Updates, and in the editor, where a host
// has just changed it. Nothing when nobody is behind.
export async function planChangeOf(event: Event) {
  const untold = await untoldGuests(event);
  const change = untold && planChangeValues(event, untold.known, event.locale, eventUrl(event));
  return untold && change && { untold, changed: change.changed, message: planChangeMail(change, await translatorFor(event.locale)).body };
}

export type PlanChangeFacts = NonNullable<Awaited<ReturnType<typeof planChangeOf>>>;

export async function PlanChange({ eventId, change }: { eventId: string; change: PlanChangeFacts }) {
  const t = await getTranslations("Workspace.overview");
  return (
    <ClientMessages namespaces={["Events.planChange"]}>
      <section aria-label={t("planChanged")}>
        <PlanChangeNotice eventId={eventId} {...change} />
      </section>
    </ClientMessages>
  );
}
