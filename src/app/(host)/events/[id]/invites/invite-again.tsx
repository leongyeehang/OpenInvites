"use client";

import { useTranslations } from "next-intl";
import Form from "next/form";
import { useActionState, useState } from "react";
import { FormOutcome } from "@/components/form-outcome";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { inviteAgainAction } from "@/invites/actions";
import { likelyAgain, type PastGuest } from "@/invites/again";

// Guests of an earlier event, to invite to this one. The host picks the event, whose name goes in
// the page's address, then whom: those who came are ticked to begin with.
export function InviteAgain({ eventId, events, from, guests }: { eventId: string; events: { id: string; label: string }[]; from?: string; guests: PastGuest[] }) {
  const t = useTranslations("Invites.again");
  return (
    <div className="flex flex-col gap-4">
      <Form action={`/events/${eventId}/invites`} scroll={false}>
        <Field>
          <FieldLabel htmlFor="invite-again-from">{t("title")}</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <NativeSelect key={from} id="invite-again-from" name="from" defaultValue={from ?? events[0].id} aria-describedby="invite-again-hint" className="max-w-full min-w-0">
              {events.map(({ id, label }) => (
                <NativeSelectOption key={id} value={id}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline">
              {t("show")}
            </Button>
          </div>
          <FieldDescription id="invite-again-hint">{t("hint")}</FieldDescription>
        </Field>
      </Form>
      {from && <PastGuests key={from} eventId={eventId} from={from} guests={guests} />}
    </div>
  );
}

function PastGuests({ eventId, from, guests }: { eventId: string; from: string; guests: PastGuest[] }) {
  const t = useTranslations("Invites");
  const [ticked, setTicked] = useState(() => new Set(guests.filter(likelyAgain).map(({ id }) => id)));
  const [state, make, making] = useActionState(inviteAgainAction.bind(null, eventId, from), undefined);
  const chosen = guests.filter(({ id }) => ticked.has(id));
  const everyone = chosen.length === guests.length;
  const tick = (id: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(id);
    else next.delete(id);
    setTicked(next);
  };
  return (
    <form action={make} className="flex flex-col gap-3">
      {guests.length === 0 ? (
        !state?.success && <p className="text-sm text-muted-foreground">{t("again.nobody")}</p>
      ) : (
        <>
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setTicked(new Set(everyone ? [] : guests.map(({ id }) => id)))}>
            {t(everyone ? "again.none" : "again.all")}
          </Button>
          <ul aria-label={t("again.guests")} className="flex max-h-80 flex-col divide-y divide-theme-glass-border overflow-y-auto">
            {guests.map((guest) => (
              <li key={guest.id} className="flex items-start gap-3 py-2">
                <Checkbox id={`again-${guest.id}`} name="person" value={guest.id} checked={ticked.has(guest.id)} onCheckedChange={(on) => tick(guest.id, on === true)} className="mt-0.5" />
                <label htmlFor={`again-${guest.id}`} className="min-w-0 flex-1 text-sm">
                  <span className="font-medium break-words">{guest.name}</span>
                  <span className="block break-words text-muted-foreground">
                    {[guest.said ? t(`status.${guest.said}`) : t("again.noReply"), guest.stopped ? t("again.stopped") : (guest.email ?? guest.phone)].filter(Boolean).join(" · ")}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <FormOutcome state={state} />
      {guests.length > 0 && (
        <Button type="submit" variant="outline" disabled={making || chosen.length === 0} className="self-start">
          {t("again.make", { count: chosen.length })}
        </Button>
      )}
    </form>
  );
}
