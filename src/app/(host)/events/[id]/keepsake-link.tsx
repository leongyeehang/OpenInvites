import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import type { HostEvent } from "@/events/repository";

// The day kept as a page that opens on any computer, for any event but a draft, whether or not the
// site has the Album on. It says when an album some guests are not shown is in it all the same.
export async function KeepsakeLink({ event, album }: { event: HostEvent; album: boolean }) {
  const t = await getTranslations("Events.manage");
  const hidden = album && event.albumEnabled && event.albumVisibility !== "replied";
  return (
    <div className="flex flex-col items-start gap-2">
      <Button asChild variant="outline">
        <a href={`/api/events/${event.id}/keepsake.zip`} download>
          <Download aria-hidden />
          {t("keepsake")}
        </a>
      </Button>
      <p className="text-sm text-muted-foreground">
        {t("keepsakeHint")}
        {hidden && ` ${t("keepsakeHidden")}`}
      </p>
    </div>
  );
}
