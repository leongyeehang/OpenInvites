import type { Db } from "@/db/client";
import type { Event } from "@/events/repository";
import { eventUrl } from "@/events/slug";
import { isMailConfigured } from "@/mail/config";
import { guestMails } from "@/mail/guest-mail";
import { queueMail } from "@/mail/outbox";
import { cancellationAudience } from "./cancellation";
import { listMailableRsvps } from "./repository";

// Queues the email to the guests who are told when the host cancels the event (cancellation.ts),
// each in the language they replied in, when the instance has mail (spec, "Cancellation notice"). It
// runs in the transaction that cancels the event (events/repository.ts, cancelEvent), so the two
// happen together or not at all.
export async function queueCancellationMail(event: Pick<Event, "id" | "title" | "slug" | "customSlug">, tx: Db): Promise<void> {
  if (!isMailConfigured()) return;
  const values = { title: event.title, url: eventUrl(event) };
  const guests = cancellationAudience(await listMailableRsvps(event.id, tx));
  await queueMail(await guestMails(event, guests, (_, t) => ({ subject: t("Mail.cancelled.subject", values), body: t("Mail.cancelled.body", values) }), "cancellation"), tx);
}
