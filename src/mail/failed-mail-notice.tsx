import { ClientMessages } from "@/locale/client-messages";
import { Glass } from "@/themes/glass";
import { failedMailOf } from "./failed";
import { FailedMailText } from "./failed-mail-text";

// The mail to this event's guests that could not be sent (failed.ts), on the pages a host sends mail
// from or reads replies on; nothing when all of it went.
export async function FailedMailNotice({ eventId }: { eventId: string }) {
  const { count, mails } = await failedMailOf(eventId);
  if (count === 0) return null;
  return (
    <ClientMessages namespaces={["FailedMail"]}>
      <Glass className="p-4 md:p-5">
        <FailedMailText eventId={eventId} count={count} mails={mails} />
      </Glass>
    </ClientMessages>
  );
}
