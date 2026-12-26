import { notFound } from "next/navigation";
import { preload } from "react-dom";
import { requireHost } from "@/auth/session";
import { hostNeedsVerification } from "@/auth/verification";
import { findHostEvent } from "@/events/repository";
import { featureOn, siteFeatures } from "@/features";
import { eventLook } from "@/instance/site-look";
import { TITLE_FONT_FILES } from "@/themes/title-fonts";
import { findEventUpload } from "@/uploads/repository";
import { themeUpload } from "@/uploads/uploads";
import { WorkspaceFrame } from "@/workspace/frame";
import { HostHeader } from "../../host-header";
import { VerificationBanner } from "../../verification-banner";

// An event's management pages in the frame they share (workspace/frame.tsx), on the event's own
// Theme: its poster across the top and its colour under everything else. `findHostEvent` is the one
// gate, as on each page, so a co-host sees the event's look too and anyone else meets the not-found
// page. The title's face is asked for from the head, as the event page does (themed-page.tsx). A host
// who changes the poster in the editor, which is another tree, finds this drawn afresh on the way
// back.
export default async function EventPagesLayout({ children, params }: LayoutProps<"/events/[id]">) {
  const [host, { id }, switches] = await Promise.all([requireHost(), params, siteFeatures()]);
  const event = await findHostEvent(host.id, id);
  if (!event) notFound();
  const upload = event.theme.poster.kind === "upload" ? await findEventUpload(event.id) : undefined;
  preload(TITLE_FONT_FILES[event.theme.font], { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <WorkspaceFrame
      event={event}
      look={eventLook(event.theme, upload ? themeUpload(upload) : null)}
      album={featureOn(switches, "album")}
      header={
        <>
          <HostHeader host={host} />
          {hostNeedsVerification(host) && <VerificationBanner email={host.email} />}
        </>
      }
    >
      {children}
    </WorkspaceFrame>
  );
}
