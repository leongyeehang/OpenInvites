import { getTranslations } from "next-intl/server";
import { bringText } from "@/bring";
import type { HostEvent } from "@/events/repository";
import { featureOn, siteFeatures } from "@/features";
import { instanceLimits } from "@/instance/repository";
import { ClientMessages } from "@/locale/client-messages";
import { isMailConfigured } from "@/mail/config";
import { countAnswersByQuestion, listQuestions } from "@/questions/repository";
import { mailReachesGuests, meansForGuests, partAnswer, type AnsweredPart, type SummaryFacts } from "../summary";
import { AskForm, EmailsForm, SeeForm, WhoForm } from "./forms";
import { Part } from "./part";

// What the settings parts and their plain-language summary are drawn from, read once for both.
export async function loadSettings(event: HostEvent) {
  const [questions, answerCounts, bring, limits, switches] = await Promise.all([listQuestions(event.id), countAnswersByQuestion(event.id), bringText(event.id), instanceLimits(), siteFeatures()]);
  const facts: SummaryFacts = {
    ...event,
    questions: questions.length,
    bring: bring.split("\n").filter((line) => line.trim()).length,
    mail: isMailConfigured(),
    album: featureOn(switches, "album"),
  };
  return { questions, answerCounts, bring, limits, facts };
}

export type LoadedSettings = Awaited<ReturnType<typeof loadSettings>>;

// The four parts of an event's settings, on the Settings page and where a draft is published. `open`
// is the part an address asked for.
export async function SettingsParts({ event, loaded, open }: { event: HostEvent; loaded: LoadedSettings; open?: string }) {
  const t = await getTranslations("Workspace");
  const { questions, answerCounts, bring, limits, facts } = loaded;
  const answer = (part: AnsweredPart) => partAnswer(part, facts)
      .map(({ key, count = 0 }) => t(`answers.${key}`, { count }))
      .join(" · ");
  const part = (name: AnsweredPart) => ({ name, title: t(`settings.${name}`), answer: answer(name), open: open === name });
  return (
    <ClientMessages namespaces={["Events.form", "Editor", "Workspace.settings"]}>
      <div className="flex flex-col gap-3">
        <Part {...part("who")}>
          <WhoForm eventId={event.id} settings={event} maxReplies={limits.maxRsvpsPerEvent} />
        </Part>
        <Part {...part("ask")}>
          <AskForm eventId={event.id} settings={event} mail={facts.mail} questions={questions} answerCounts={answerCounts} bring={bring} />
        </Part>
        <Part {...part("see")}>
          <SeeForm eventId={event.id} guestList={event.guestListVisibility} comments={event.commentsEnabled} />
        </Part>
        <Part {...part("emails")}>
          <EmailsForm eventId={event.id} settings={event} mail={facts.mail} reached={mailReachesGuests(facts)} comments={event.commentsEnabled} album={facts.album} />
        </Part>
      </div>
    </ClientMessages>
  );
}

// "What this means for guests": the settings as they stand, in whole sentences.
export async function MeansForGuests({ facts }: { facts: SummaryFacts }) {
  const t = await getTranslations("Workspace.summary");
  return (
    <ul data-slot="means" className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
      {meansForGuests(facts).map(({ key, count = 0 }) => (
        <li key={key}>{t(key, { count })}</li>
      ))}
    </ul>
  );
}
