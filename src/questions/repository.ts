import { and, asc, eq, notInArray, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { answer, question, rsvp } from "@/db/schema";
import type { Answer, AnswerFields } from "./answers";
import type { Question, QuestionInput } from "./question";

// An event's questions, in the order the host arranged them.
export async function listQuestions(eventId: string, db: Db = getDb()): Promise<Question[]> {
  return db
    .select({
      id: question.id,
      type: question.type,
      prompt: question.prompt,
      options: question.options,
      required: question.required,
    })
    .from(question)
    .where(eq(question.eventId, eventId))
    .orderBy(asc(question.position));
}

// How many answers each question already holds, so the editor can say what removing one costs.
export async function countAnswersByQuestion(eventId: string): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ questionId: answer.questionId, answers: sql<number>`count(*)::int` })
    .from(answer)
    .innerJoin(question, eq(question.id, answer.questionId))
    .where(eq(question.eventId, eventId))
    .groupBy(answer.questionId);
  return Object.fromEntries(rows.map((row) => [row.questionId, row.answers]));
}

// Saves the host's list whole: a question they dropped is removed, taking its answers with it;
// one they kept is updated where it now sits; a new one is added. The editor saves them in the
// transaction that saves the settings beside them.
export async function saveQuestions(eventId: string, questions: QuestionInput[], db: Db = getDb()): Promise<void> {
  const kept = questions.map((each) => each.id).filter((id): id is string => id !== undefined);
  await db.transaction(async (tx) => {
    await tx
      .delete(question)
      .where(kept.length === 0 ? eq(question.eventId, eventId) : and(eq(question.eventId, eventId), notInArray(question.id, kept)));
    for (const { id, ...values } of questions) {
      if (id) await tx.update(question).set(values).where(and(eq(question.id, id), eq(question.eventId, eventId)));
      else await tx.insert(question).values({ eventId, ...values });
    }
  });
}

// A guest's answers, replaced whole every time they answer, the way their RSVP is, in the
// transaction that writes it (rsvps/repository.ts, saveRsvp), which holds the event's lock: a host
// saving their questions takes the same lock, so one removed since the guest's form was drawn is
// already gone here, and its answer is left out rather than refusing the reply.
export async function saveAnswers(eventId: string, rsvpId: string, answers: Answer[], tx: Db): Promise<void> {
  await tx.delete(answer).where(eq(answer.rsvpId, rsvpId));
  if (answers.length === 0) return;
  const asked = new Set((await tx.select({ id: question.id }).from(question).where(eq(question.eventId, eventId))).map(({ id }) => id));
  const kept = answers.filter((each) => asked.has(each.questionId));
  if (kept.length > 0) await tx.insert(answer).values(kept.map((each) => ({ rsvpId, ...each })));
}

// What one guest answered, for prefilling their form when they come back to change it.
export async function findAnswers(rsvpId: string): Promise<AnswerFields> {
  const rows = await getDb()
    .select({ questionId: answer.questionId, values: answer.values })
    .from(answer)
    .where(eq(answer.rsvpId, rsvpId));
  return Object.fromEntries(rows.map((row) => [row.questionId, row.values]));
}

export type GuestAnswer = { questionId: string; prompt: string; values: string[] };

// Every guest's answers for one event, for the host's guest list and nowhere else. Ordered by
// the question's position, so each guest's answers read in the order the host asked them.
export async function listAnswersByGuest(eventId: string): Promise<Record<string, GuestAnswer[]>> {
  const rows = await getDb()
    .select({ rsvpId: answer.rsvpId, questionId: answer.questionId, prompt: question.prompt, values: answer.values })
    .from(answer)
    .innerJoin(question, eq(question.id, answer.questionId))
    .innerJoin(rsvp, eq(rsvp.id, answer.rsvpId))
    .where(eq(rsvp.eventId, eventId))
    .orderBy(asc(question.position));

  const byGuest: Record<string, GuestAnswer[]> = {};
  for (const { rsvpId, ...given } of rows) (byGuest[rsvpId] ??= []).push(given);
  return byGuest;
}
