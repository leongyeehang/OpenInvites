import { partitionByEnd, type EventTime, type MaybeDated } from "../events/time";
import type { GuestAnswer } from "../questions/repository";
import { offeredBy } from "../questions/answers";
import type { Question } from "../questions/question";

// The Overview's rules (event workspace spec, "Overview"): what is on it, in what order, and what
// guests who are coming answered. The page draws what these return.

export function isOver(event: MaybeDated<EventTime>, now: Date): boolean {
  return partitionByEnd([event], now).past.length > 0;
}

export const PANELS = ["empty", "waiting", "album", "headcount", "latest", "plan", "answers", "keep"] as const;

export type Panel = (typeof PANELS)[number];

// Which panels there are, in a phone's order. With no reply yet, one panel says so in place of the
// headcount and the latest replies. Once the event is over, what is left of it comes first: the
// album, who said they were going, the keepsake and a copy to start from.
export function overviewPanels({ over, replies, waiting, album, answers }: { over: boolean; replies: number; waiting: number; album: boolean; answers: number }): Panel[] {
  const nobody = replies === 0 && !over;
  return [
    ...(over && album ? (["album"] as const) : []),
    ...(nobody ? (["empty"] as const) : (["headcount"] as const)),
    ...(over ? (["keep"] as const) : []),
    ...(waiting > 0 ? (["waiting"] as const) : []),
    ...(nobody || replies === 0 ? [] : (["latest"] as const)),
    "plan",
    ...(answers > 0 ? (["answers"] as const) : []),
  ];
}

// What the guests who are coming said to one question: how many gave each choice, those nobody gave
// included, or the last few written answers, each with whose it is.
export type AnswerSummary = { id: string; prompt: string; answered: number } & (
  | { kind: "counted"; yesNo: boolean; options: { option: string; count: number }[] }
  | { kind: "written"; latest: { guestId: string; name: string; text: string }[] }
);

const LATEST_WRITTEN = 3;

// `coming` is the guests whose answers count, latest reply first. A question none of them answered is
// left out: there is nothing to read.
export function answerSummaries(questions: Question[], answers: Record<string, GuestAnswer[]>, coming: { id: string; name: string }[]): AnswerSummary[] {
  return questions.flatMap((question): AnswerSummary[] => {
    const given = coming.flatMap(({ id, name }) => {
      const values = answers[id]?.find((each) => each.questionId === question.id)?.values ?? [];
      return values.length > 0 ? [{ guestId: id, name, values }] : [];
    });
    if (given.length === 0) return [];
    const common = { id: question.id, prompt: question.prompt, answered: given.length };
    const offered = offeredBy(question);
    if (!offered) return [{ ...common, kind: "written", latest: given.slice(0, LATEST_WRITTEN).map(({ values, ...guest }) => ({ ...guest, text: values.join(" ") })) }];
    // An option the host has taken away since is still what a guest answered.
    const options = [...new Set([...offered, ...given.flatMap(({ values }) => values)])];
    return [
      { ...common, kind: "counted", yesNo: question.type === "yesNo", options: options.map((option) => ({ option, count: given.filter(({ values }) => values.includes(option)).length })) },
    ];
  });
}
