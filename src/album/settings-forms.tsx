"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { EventSettings } from "@/events/form";
import { VIDEO_MB, VIDEO_MINUTES } from "@/instance/limits";
import { storedOf, Tick } from "@/workspace/settings/controls";
import { PartForm } from "@/workspace/settings/part";
import { ALBUM_ORDERS } from "./details";
import { EVENT_SIZES } from "./video";
import { ALBUM_VISIBILITIES } from "./visibility";

// The album's settings on its tab (event workspace spec, "Album and Updates"), each saved as it is
// made with only its own form's fields (events/form.ts, partChanges).

// Who sees the album and whether photos wait for a host.
export function AlbumForm({ eventId, settings }: { eventId: string; settings: EventSettings }) {
  const t = useTranslations("Events.form");
  const id = useId();
  return (
    <PartForm eventId={eventId} part="album" stored={storedOf(settings, ["albumVisibility", "albumApprovalRequired"])}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-album`}>{t("album.visibility")}</FieldLabel>
          <NativeSelect id={`${id}-album`} name="albumVisibility" defaultValue={settings.albumVisibility} aria-describedby={`${id}-album-hint`}>
            {ALBUM_VISIBILITIES.map((visibility) => (
              <NativeSelectOption key={visibility} value={visibility}>
                {t(`album.${visibility}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription id={`${id}-album-hint`}>{t("album.visibilityHint")}</FieldDescription>
        </Field>
        <Tick name="albumApprovalRequired" label={t("album.approval")} hint={t("album.approvalHint")} defaultChecked={settings.albumApprovalRequired} />
      </FieldGroup>
    </PartForm>
  );
}

type SiteVideo = { maxMinutes: number; maxMb: number; available: boolean };

// Videos, where the site takes them (M7 ticket 05), and the details kept of each item with the
// album's order (M8 ticket 07).
export function AlbumDetailsForm({ eventId, settings, videos, siteVideo }: { eventId: string; settings: EventSettings; videos: boolean; siteVideo: SiteVideo }) {
  const t = useTranslations("Events.form");
  const id = useId();
  const cap = (name: "albumMaxVideoMinutes" | "albumMaxVideoMb", label: string, { min, max }: { min: number; max: number }, site: number, hint?: string) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        defaultValue={settings[name] ?? ""}
        placeholder={String(site)}
        aria-describedby={`${id}-video-caps-hint`}
        className="max-w-40"
      />
      {hint && <FieldDescription id={`${id}-video-caps-hint`}>{hint}</FieldDescription>}
    </Field>
  );
  const fields: (keyof EventSettings)[] = ["albumVideosAllowed", "albumMaxVideoMinutes", "albumMaxVideoMb", "albumCopySizes", "albumKeepTakenAt", "albumKeepCamera", "albumOrder"];
  return (
    <PartForm eventId={eventId} part="album" stored={storedOf(settings, fields)}>
      <FieldGroup>
        {videos && (
          <>
            <Tick name="albumVideosAllowed" label={t("album.videos")} hint={siteVideo.available ? t("album.videosHint") : t("album.videosUnavailable")} defaultChecked={settings.albumVideosAllowed} />
            {cap("albumMaxVideoMinutes", t("album.maxVideoMinutes"), VIDEO_MINUTES, siteVideo.maxMinutes)}
            {cap("albumMaxVideoMb", t("album.maxVideoMb"), VIDEO_MB, siteVideo.maxMb, t("album.videoCapsHint", { minutes: siteVideo.maxMinutes, mb: siteVideo.maxMb }))}
            {/* The sizes a video gets (M8 ticket 02): any of the two, or neither. */}
            <FieldSet className="gap-3" aria-describedby={`${id}-video-sizes-hint`}>
              <FieldLegend variant="label">{t("album.sizes")}</FieldLegend>
              {EVENT_SIZES.map((size) => (
                <Tick key={size} name="albumCopySizes" value={size} label={t(size === "1080p" ? "album.size1080" : "album.size720")} defaultChecked={settings.albumCopySizes.includes(size)} />
              ))}
              <FieldDescription id={`${id}-video-sizes-hint`}>{t("album.sizesHint")}</FieldDescription>
            </FieldSet>
          </>
        )}
        <Tick name="albumKeepTakenAt" label={t("album.keepTakenAt")} hint={t("album.keepTakenAtHint")} defaultChecked={settings.albumKeepTakenAt} />
        <Tick name="albumKeepCamera" label={t("album.keepCamera")} hint={t("album.keepCameraHint")} defaultChecked={settings.albumKeepCamera} />
        <Field>
          <FieldLabel htmlFor={`${id}-album-order`}>{t("album.order")}</FieldLabel>
          <NativeSelect id={`${id}-album-order`} name="albumOrder" defaultValue={settings.albumOrder} aria-describedby={`${id}-album-order-hint`}>
            {ALBUM_ORDERS.map((order) => (
              <NativeSelectOption key={order} value={order}>
                {t(order === "added" ? "album.orderAdded" : "album.orderTaken")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription id={`${id}-album-order-hint`}>{t("album.orderHint")}</FieldDescription>
        </Field>
      </FieldGroup>
    </PartForm>
  );
}
