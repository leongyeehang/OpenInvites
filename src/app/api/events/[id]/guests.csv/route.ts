import { getTranslations } from "next-intl/server";
import { getSession } from "@/auth/session";
import { findHostEvent } from "@/events/repository";
import { toWallTime } from "@/events/time";
import { can } from "@/hosts/role";
import { inviteState } from "@/invites/invite";
import { listInvites } from "@/invites/repository";
import { attachment } from "@/lib/attachment";
import { listAnswersByGuest, listQuestions } from "@/questions/repository";
import { groupByStatus } from "@/rsvps/counts";
import { csv } from "@/rsvps/guest-list-csv";
import { listGuestList } from "@/rsvps/repository";

// The guest list as the host reads it on its page, in the same groups and order, a row for each
// reply and then for each guest invited who has not replied, with a column for every question.
export async function GET(_request: Request, context: RouteContext<"/api/events/[id]/guests.csv">) {
  const [{ id }, session, t] = await Promise.all([context.params, getSession(), getTranslations("Guests")]);
  const event = session && (await findHostEvent(session.user.id, id));
  if (!event || !can(event.role, "guests")) return new Response(null, { status: 404 });
  const [guests, answers, questions, invites] = await Promise.all([listGuestList(event.id), listAnswersByGuest(event.id), listQuestions(event.id), listInvites(event.id)]);
  const when = (moment: Date) => toWallTime(moment, event.timeZone).replace("T", " ");
  const rows = groupByStatus(guests).flatMap(({ group, rsvps }) =>
    rsvps.map((guest) => {
      const given = new Map((answers[guest.id] ?? []).map((answer) => [answer.questionId, answer.values.join(", ")]));
      return [
        guest.name,
        t(`group.${group}`),
        guest.plusOnes,
        guest.plusOneNames.join(", "),
        guest.email ?? "",
        guest.phone ?? "",
        when(guest.repliedAt),
        ...questions.map((question) => given.get(question.id) ?? ""),
      ];
    }),
  );
  const waiting = invites.filter((invite) => inviteState(invite) !== "replied").map((invite) => [invite.name, t("group.invited"), 0, "", invite.email ?? "", "", "", ...questions.map(() => "")]);
  const head = [t("nameLabel"), t("status"), t("plusOnesLabel"), t("export.plusOneNames"), t("emailLabel"), t("phoneLabel"), t("export.replied"), ...questions.map(({ prompt }) => prompt)];
  return new Response(csv([head, ...rows, ...waiting]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": attachment(`${event.title}.csv`), "Cache-Control": "no-store" },
  });
}
