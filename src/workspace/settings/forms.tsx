"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { QuestionsEditor } from "@/app/(host)/events/questions-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { arrangeAction, askForEmailAction } from "@/events/editor-actions";
import { CAPACITY_MAX, CAPACITY_MIN, MAX_PLUS_ONES, type EventSettings } from "@/events/form";
import type { QuestionDraft } from "@/questions/question";
import { CONTACT_FIELDS, type ContactField } from "@/rsvps/form";
import type { GuestListVisibility } from "@/rsvps/visibility";
import { SaveStatus, useSaving } from "../saving";
import { Choice, storedOf, Tick } from "./controls";
import { PartForm, useRefusal } from "./part";

// The controls of each part of an event's settings (event workspace spec, "Settings"),
// each with the rules and the words it has always had. A control is drawn only while it matters, and
// one that is not drawn keeps what the event has (events/form.ts, partChanges).

export function WhoForm({ eventId, settings, maxReplies }: { eventId: string; settings: EventSettings; maxReplies: number }) {
  return (
    <PartForm eventId={eventId} part="who" stored={storedOf(settings, ["inviteOnly", "capacity", "plusOnesAllowed", "requirePlusOneNames", "approvalRequired"])}>
      <WhoFields settings={settings} maxReplies={maxReplies} />
    </PartForm>
  );
}

function WhoFields({ settings, maxReplies }: { settings: EventSettings; maxReplies: number }) {
  const t = useTranslations("Events.form");
  const words = useTranslations("Workspace.settings");
  const refusal = useRefusal();
  const refused = refusal?.field === "capacity";
  const [plusOnes, setPlusOnes] = useState(settings.plusOnesAllowed);
  const id = useId();
  return (
    <FieldGroup>
      <FieldSet className="gap-2">
        <FieldLegend variant="label">{words("whoOpens")}</FieldLegend>
        <Choice name="inviteOnly" value="no" label={words("anyone")} hint={words("anyoneHint")} defaultChecked={!settings.inviteOnly} />
        <Choice name="inviteOnly" value="yes" label={words("invited")} hint={t("guests.inviteOnlyHint")} defaultChecked={settings.inviteOnly} />
      </FieldSet>
      <Field>
        <FieldLabel htmlFor={`${id}-capacity`}>{t("guests.capacity")}</FieldLabel>
        <Input
          id={`${id}-capacity`}
          name="capacity"
          type="number"
          inputMode="numeric"
          min={CAPACITY_MIN}
          max={CAPACITY_MAX}
          step={1}
          defaultValue={settings.capacity ?? ""}
          aria-describedby={refused ? `${id}-capacity-error ${id}-capacity-hint` : `${id}-capacity-hint`}
          aria-invalid={refused || undefined}
          className="max-w-40"
        />
        {refused && (
          <p id={`${id}-capacity-error`} role="alert" className="text-sm text-destructive">
            {refusal.message}
          </p>
        )}
        <FieldDescription id={`${id}-capacity-hint`}>{t("guests.capacityHint", { max: maxReplies })}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-plus-ones`}>{t("plusOnesAllowed")}</FieldLabel>
        <NativeSelect id={`${id}-plus-ones`} name="plusOnesAllowed" defaultValue={String(settings.plusOnesAllowed)} onChange={(picked) => setPlusOnes(Number(picked.target.value))}>
          {Array.from({ length: MAX_PLUS_ONES + 1 }, (_, allowed) => (
            <NativeSelectOption key={allowed} value={String(allowed)}>
              {allowed === 0 ? t("plusOnesNone") : allowed}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldDescription>{t("plusOnesAllowedHint")}</FieldDescription>
      </Field>
      {plusOnes > 0 && <Tick name="requirePlusOneNames" label={t("requirePlusOneNames")} defaultChecked={settings.requirePlusOneNames} />}
      <Tick name="approvalRequired" label={t("guests.approval")} hint={t("guests.approvalHint")} defaultChecked={settings.approvalRequired} />
    </FieldGroup>
  );
}

type AskProps = { settings: EventSettings; mail: boolean; questions: QuestionDraft[]; answerCounts: Record<string, number>; bring: string };

export function AskForm({ eventId, ...asked }: { eventId: string } & AskProps) {
  return (
    <PartForm eventId={eventId} part="ask" stored={storedOf(asked.settings, ["emailField", "verifyEmail", "phoneField"], [asked.questions, asked.bring])}>
      <AskFields {...asked} />
    </PartForm>
  );
}

function AskFields({ settings, mail, questions, answerCounts, bring }: AskProps) {
  const t = useTranslations("Events.form");
  const refusal = useRefusal();
  const [email, setEmail] = useState<ContactField>(settings.emailField);
  const id = useId();
  const contact = (name: "emailField" | "phoneField", label: string, onPick?: (field: ContactField) => void) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <NativeSelect id={`${id}-${name}`} name={name} defaultValue={settings[name]} onChange={(picked) => onPick?.(picked.target.value as ContactField)}>
        {CONTACT_FIELDS.map((field) => (
          <NativeSelectOption key={field} value={field}>
            {t(`contact.${field}`)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
  return (
    <FieldGroup>
      {contact("emailField", t("contact.email"), setEmail)}
      {mail && email !== "none" && <Tick name="verifyEmail" label={t("contact.verifyEmail")} hint={t("contact.verifyEmailHint")} defaultChecked={settings.verifyEmail} />}
      {contact("phoneField", t("contact.phone"))}
      <div className="space-y-3">
        <QuestionsEditor questions={questions} answerCounts={answerCounts} />
        {refusal?.field === "questions" && (
          <p role="alert" className="text-sm text-destructive">
            {refusal.message}
          </p>
        )}
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-bring`}>{t("bring.title")}</FieldLabel>
        <Textarea
          id={`${id}-bring`}
          name="bring"
          rows={4}
          defaultValue={bring}
          placeholder={t("bring.placeholder")}
          aria-describedby={refusal?.field === "bring" ? `${id}-bring-error ${id}-bring-hint` : `${id}-bring-hint`}
          aria-invalid={refusal?.field === "bring" || undefined}
        />
        {refusal?.field === "bring" && (
          <p id={`${id}-bring-error`} role="alert" className="text-sm text-destructive">
            {refusal.message}
          </p>
        )}
        <FieldDescription id={`${id}-bring-hint`}>{t("bring.hint")}</FieldDescription>
      </Field>
    </FieldGroup>
  );
}

const LISTS: { value: GuestListVisibility; label: "listAlways" | "listAfterReply" | "listHidden" }[] = [
  { value: "always", label: "listAlways" },
  { value: "afterReply", label: "listAfterReply" },
  { value: "hidden", label: "listHidden" },
];

// Who sees the guest list and whether there are comments, which Arrange switches too, as sections of
// the invitation: both save through the one action (events/editor-actions.ts, arrangeAction). The
// list's change says what this page has the event down as having, and is refused if it no longer has
// that. A second choice made while the first is on its way waits for it, and starts from it.
export function SeeForm({ eventId, guestList, comments }: { eventId: string; guestList: GuestListVisibility; comments: boolean }) {
  const t = useTranslations("Workspace.settings");
  const { save } = useSaving();
  const [list, setList] = useOptimistic(guestList);
  const [shown, setShown] = useOptimistic(comments);
  const [, start] = useTransition();
  const id = useId();
  const stored = useRef(guestList);
  useEffect(() => {
    stored.current = guestList;
  }, [guestList]);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const showTo = (to: GuestListVisibility) =>
    start(async () => {
      setList(to);
      const before = last.current;
      const saved = save(async () => {
        await before;
        const result = await arrangeAction(eventId, { type: "guestList", from: stored.current, to });
        if (result.saved) stored.current = to;
        return result;
      });
      last.current = saved;
      await saved;
    });
  const comment = (on: boolean) =>
    start(async () => {
      setShown(on);
      await save(() => arrangeAction(eventId, { type: "toggle", key: "comments", on }));
    });
  return (
    <div className="flex flex-col gap-5">
      <FieldSet className="gap-2">
        <FieldLegend variant="label">{t("guestList")}</FieldLegend>
        {LISTS.map(({ value, label }) => (
          <Choice key={value} name={`${id}-list`} value={value} label={t(label)} checked={list === value} onChange={() => showTo(value)} />
        ))}
      </FieldSet>
      <Field orientation="horizontal">
        <Checkbox
          id={`${id}-comments`}
          checked={shown}
          onCheckedChange={(on) => comment(on === true)}
          aria-describedby={`${id}-comments-hint`}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${id}-comments`}>{t("comments")}</FieldLabel>
          <FieldDescription id={`${id}-comments-hint`}>{t("commentsHint")}</FieldDescription>
        </FieldContent>
      </Field>
      <SaveStatus />
    </div>
  );
}

// The emails the site sends by itself. `reached` is whether a guest can get any: with none asked for
// their email, the part says so and offers to ask.
export function EmailsForm({ eventId, settings, mail, reached, comments, album }: { eventId: string; settings: EventSettings; mail: boolean; reached: boolean; comments: boolean; album: boolean }) {
  const t = useTranslations("Events.form");
  const words = useTranslations("Workspace.settings");
  const toGuests = settings.remindersEnabled || (album && settings.followUpEnabled);
  return (
    <>
      {!mail ? <p className="text-sm">{words("noMail")}</p> : !reached && toGuests && <AskForEmail eventId={eventId} />}
      <PartForm eventId={eventId} part="emails" stored={storedOf(settings, ["remindersEnabled", "followUpEnabled", "notifyOnRsvp", "notifyOnComment", "notifyOnPhoto"], [comments, album])}>
        <FieldGroup>
          <FieldSet className="gap-3">
            <FieldLegend variant="label">{words("toGuests")}</FieldLegend>
            <Tick name="remindersEnabled" label={t("remindersEnabled")} defaultChecked={settings.remindersEnabled} />
            {album && <Tick name="followUpEnabled" label={t("followUpEnabled")} defaultChecked={settings.followUpEnabled} />}
          </FieldSet>
          <FieldSet className="gap-3">
            <FieldLegend variant="label">{words("toHosts")}</FieldLegend>
            <Tick name="notifyOnRsvp" label={t("notifyOnRsvp")} defaultChecked={settings.notifyOnRsvp} />
            {comments && <Tick name="notifyOnComment" label={t("notifyOnComment")} defaultChecked={settings.notifyOnComment} />}
            {album && <Tick name="notifyOnPhoto" label={t("album.notify")} defaultChecked={settings.notifyOnPhoto} />}
          </FieldSet>
        </FieldGroup>
      </PartForm>
    </>
  );
}

function AskForEmail({ eventId }: { eventId: string }) {
  const t = useTranslations("Workspace.settings");
  const { save } = useSaving();
  const [asking, start] = useTransition();
  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl bg-attention-soft px-4 py-3 text-sm">
      <p>{t("reachNobody")}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={asking}
        onClick={() =>
          start(async () => {
            await save(() => askForEmailAction(eventId));
          })
        }
      >
        {t("askForEmail")}
      </Button>
    </div>
  );
}
