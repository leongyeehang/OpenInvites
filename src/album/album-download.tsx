import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

// The whole album as one file (archive.ts): a plain link, so the browser saves it as it arrives and
// shows how far along it is.
export function AlbumDownload({ eventId, ...props }: { eventId: string } & Pick<ComponentProps<typeof Button>, "size">) {
  const t = useTranslations("Events.album");
  return (
    <Button asChild variant="outline" {...props}>
      <a href={`/api/events/${eventId}/album.zip`} download>
        <Download aria-hidden />
        {t("download")}
      </a>
    </Button>
  );
}
