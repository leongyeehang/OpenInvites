"use client";

import { useTranslations } from "next-intl";
import { useId, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { arrangeAction } from "@/events/editor-actions";
import { SaveStatus, useSaving } from "@/workspace/saving";
import { ALBUM_REMINDER_CHOICES, type AlbumTotals } from "./album";
import { AlbumDownload } from "./album-download";
import { EmptyAlbumDialog } from "./empty-album-dialog";
import { setAlbumReminderAction } from "./host-actions";

// When to be reminded about the album (M7 ticket 09), and, while it holds anything, Download the
// album (ADR-0010) and Empty the album, confirmed. The page keys this on the days, so a choice made
// elsewhere (Keep it) shows here too.
export function AlbumKeeping({ eventId, album, reminderDays }: { eventId: string; album: AlbumTotals; reminderDays: number | null }) {
  const t = useTranslations("Events.album");
  const { save } = useSaving();
  const id = useId();
  const choose = (value: string) => {
    const days = value === "never" ? null : Number(value);
    void save(async () => {
      await setAlbumReminderAction(eventId, days);
      return { saved: true };
    });
  };
  return (
    <div className="flex flex-col gap-4 border-t border-theme-glass-border pt-4">
      {album.photos + album.videos > 0 && (
        <div className="flex flex-col items-start gap-2">
          <div className="flex flex-wrap gap-2">
            <AlbumDownload eventId={eventId} />
            <EmptyAlbumDialog eventId={eventId} album={album} />
          </div>
          <FieldDescription>{t("downloadHint")}</FieldDescription>
        </div>
      )}
      <Field>
        <FieldLabel htmlFor={`${id}-remind`}>{t("remind")}</FieldLabel>
        <NativeSelect id={`${id}-remind`} defaultValue={reminderDays === null ? "never" : String(reminderDays)} aria-describedby={`${id}-remind-hint`} onChange={(event) => choose(event.target.value)}>
          {ALBUM_REMINDER_CHOICES.map((days) => (
            <NativeSelectOption key={days} value={String(days)}>
              {t("days", { count: days })}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value="never">{t("never")}</NativeSelectOption>
        </NativeSelect>
        <FieldDescription id={`${id}-remind-hint`}>{t("remindHint")}</FieldDescription>
      </Field>
      <SaveStatus />
    </div>
  );
}

// The album switched on again, which is a section of the invitation, as Arrange does it.
export function SwitchAlbumOn({ eventId }: { eventId: string }) {
  const t = useTranslations("Workspace.album");
  const { save } = useSaving();
  const [switching, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        disabled={switching}
        onClick={() =>
          start(async () => {
            await save(() => arrangeAction(eventId, { type: "toggle", key: "album", on: true }));
          })
        }
      >
        {t("switchOn")}
      </Button>
      <SaveStatus />
    </div>
  );
}
