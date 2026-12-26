"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { DeleteDialogContent } from "@/components/delete-dialog-content";
import { FormOutcome } from "@/components/form-outcome";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { FormState } from "@/lib/form-state";
import { approveGuestAction, declineGuestAction, editGuestAction, moveToGoingAction, removeGuestAction } from "@/rsvps/actions";
import { chosenStatus, RSVP_STATUSES } from "@/rsvps/form";
import type { HostGuest } from "@/rsvps/repository";

// The heading of an open person's panel (people/page.tsx), where the focus goes when they are opened,
// and once a button that acted on them is gone; and the page's own, once they are.
export const PERSON_HEADING = "person-heading";
export const PEOPLE_HEADING = "people-heading";

// What the host can do with one guest's reply, in their panel: give their word on it or let them past
// the waitlist, change it on their behalf, and take it off the event.
export function GuestActions({ eventId, guest, savedAt, plusOnesAllowed }: { eventId: string; guest: HostGuest; savedAt: string; plusOnesAllowed: number }) {
  const t = useTranslations("Guests");
  const [open, setOpen] = useState(false);
  const [state, save, saving] = useActionState(editGuestAction.bind(null, eventId, guest.id), undefined);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {guest.status === "waitlisted" && guest.approval === "approved" && <MoveToGoing eventId={eventId} guestId={guest.id} />}
        {guest.approval !== "approved" && <Decide eventId={eventId} guestId={guest.id} declinable={guest.approval === "pending"} />}
        <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("close") : t("edit")}
        </Button>
        <RemoveGuest eventId={eventId} guest={guest} />
      </div>

      {open && (
        // Rebuilt whenever the stored answer changes: React empties a form once its action has
        // run, so fields that outlived a save would post stale values on the next one.
        <EditGuest key={savedAt} guest={guest} plusOnesAllowed={plusOnesAllowed} action={save} state={state} saving={saving} />
      )}
    </div>
  );
}

function EditGuest({
  guest,
  plusOnesAllowed,
  action,
  state,
  saving,
}: {
  guest: HostGuest;
  plusOnesAllowed: number;
  action: (formData: FormData) => void;
  state: FormState;
  saving: boolean;
}) {
  const t = useTranslations("Guests");
  const [plusOnes, setPlusOnes] = useState(guest.plusOnes);

  return (
    <form action={action} className="mt-4 border-t pt-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`name-${guest.id}`}>{t("nameLabel")}</FieldLabel>
          <Input id={`name-${guest.id}`} name="name" defaultValue={guest.name} required />
        </Field>
        <Field>
          <FieldLabel htmlFor={`status-${guest.id}`}>{t("status")}</FieldLabel>
          {/* The three a guest chooses from; a guest on the waitlist asked for Going, and saving
              it keeps them waiting (rsvps/admission.ts, hostStatus). */}
          <NativeSelect id={`status-${guest.id}`} name="status" defaultValue={chosenStatus(guest.status)}>
            {RSVP_STATUSES.map((status) => (
              <NativeSelectOption key={status} value={status}>
                {t(`group.${status}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor={`plus-ones-${guest.id}`}>{t("plusOnesLabel")}</FieldLabel>
          <NativeSelect
            id={`plus-ones-${guest.id}`}
            name="plusOnes"
            value={String(plusOnes)}
            onChange={(picked) => setPlusOnes(Number(picked.target.value))}
          >
            {Array.from({ length: plusOnesAllowed + 1 }, (_, allowed) => (
              <NativeSelectOption key={allowed} value={String(allowed)}>
                {allowed}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {Array.from({ length: plusOnes }, (_, index) => (
          <Field key={index}>
            <FieldLabel htmlFor={`plus-one-${guest.id}-${index}`}>{t("guestName", { number: index + 1 })}</FieldLabel>
            <Input id={`plus-one-${guest.id}-${index}`} name="plusOneNames" defaultValue={guest.plusOneNames[index] ?? ""} />
          </Field>
        ))}
        {/* Both, whatever the guests are asked: the host may know them from elsewhere, and a field
            left out of the form would blank what is stored. Not the email of a guest who stopped
            email about the event, which only they can give again (the action ignores one posted).
            Not type="email": an address the browser doubts but the guest gave would block every
            save; the action checks it. */}
        {!guest.mailStoppedAt && (
          <Field>
            <FieldLabel htmlFor={`email-${guest.id}`}>{t("emailLabel")}</FieldLabel>
            <Input id={`email-${guest.id}`} name="email" inputMode="email" autoComplete="off" defaultValue={guest.email ?? ""} />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={`phone-${guest.id}`}>{t("phoneLabel")}</FieldLabel>
          <Input id={`phone-${guest.id}`} name="phone" type="tel" autoComplete="off" defaultValue={guest.phone ?? ""} />
        </Field>
        <FormOutcome state={state} />
        <Button type="submit" disabled={saving} className="self-start">
          {t("save")}
        </Button>
      </FieldGroup>
    </form>
  );
}

// Going at once, whatever the capacity (spec, story 145). This button goes with it, so the focus goes
// to the panel's heading.
function MoveToGoing({ eventId, guestId }: { eventId: string; guestId: string }) {
  const t = useTranslations("Guests");
  const [moving, startMoving] = useTransition();
  return (
    <Button
      disabled={moving}
      onClick={() =>
        startMoving(async () => {
          await moveToGoingAction(eventId, guestId);
          document.getElementById(PERSON_HEADING)?.focus();
        })
      }
    >
      {t("moveToGoing")}
    </Button>
  );
}

// The host's word on a reply they have not approved (spec, "Approval"): Approve, and Decline while
// it waits for them. Either takes these buttons with it, so the focus goes to the panel's heading, as
// after Move to Going.
function Decide({ eventId, guestId, declinable }: { eventId: string; guestId: string; declinable: boolean }) {
  const t = useTranslations("Guests");
  const [deciding, startDeciding] = useTransition();
  const decide = (action: (eventId: string, rsvpId: string) => Promise<void>) =>
    startDeciding(async () => {
      await action(eventId, guestId);
      document.getElementById(PERSON_HEADING)?.focus();
    });
  return (
    <>
      <Button disabled={deciding} onClick={() => decide(approveGuestAction)}>
        {t("approve")}
      </Button>
      {declinable && (
        <Button variant="outline" disabled={deciding} onClick={() => decide(declineGuestAction)}>
          {t("decline")}
        </Button>
      )}
    </>
  );
}

// Removing a guest cannot be undone and takes their edit link with it, so it is confirmed, the
// way deleting an account is. Once the guest is gone, with their panel, the focus goes to the page's
// heading (page.tsx).
function RemoveGuest({ eventId, guest }: { eventId: string; guest: HostGuest }) {
  const t = useTranslations("Guests");
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive">
          {t("remove")}
        </Button>
      </AlertDialogTrigger>
      <DeleteDialogContent focusAfter={PEOPLE_HEADING}>
        <form action={removeGuestAction.bind(null, eventId, guest.id)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeTitle", { name: guest.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("removeText")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-4">
            <AlertDialogCancel type="button">{t("cancel")}</AlertDialogCancel>
            <Button type="submit" variant="destructive">
              {t("confirmRemove")}
            </Button>
          </AlertDialogFooter>
        </form>
      </DeleteDialogContent>
    </AlertDialog>
  );
}
