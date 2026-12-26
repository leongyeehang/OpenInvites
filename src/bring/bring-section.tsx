import { findRsvpById } from "@/rsvps/repository";
import type { SectionDrawing } from "@/sections";
import type { SectionPage } from "@/themes/sections/drawings";
import { bringAction } from "./actions";
import { BringList, type ShownThing } from "./bring-list";
import { brings } from "./list";
import { takesBring } from "./open";
import { listBring } from "./repository";

type BringData = { things: ShownThing[]; mode: "take" | "reply" | "read"; slug: string };

// The bring list as a section (0.10): there once the host has asked for something. Everyone sees what
// is asked for and how much of it is still needed. Who brings what is for the hosts, and for guests
// where they may see who is coming; a guest always sees their own.
export const bringDrawing: SectionDrawing<BringData, SectionPage> = {
  load: async ({ event, now, isHost, commentViewer, guestList }) => {
    const rows = await listBring(event.id);
    if (rows.length === 0) return undefined;
    const me = commentViewer.kind === "guest" ? commentViewer.rsvpId : undefined;
    const reply = me ? await findRsvpById(event.id, me) : undefined;
    const named = isHost || guestList?.view === "open";
    const things = rows.map(({ id, name, wanted, takers }) => ({
      id,
      name,
      wanted,
      taken: takers.reduce((sum, { count }) => sum + count, 0),
      mine: takers.find(({ rsvpId }) => rsvpId === me)?.count ?? 0,
      others: named ? takers.filter(({ rsvpId }) => rsvpId !== me).map(({ name: who, count }) => ({ name: who, count })) : [],
    }));
    const open = takesBring(event, now) && !isHost;
    return { things, slug: event.slug, mode: open && reply && brings(reply) ? "take" : open && !reply ? "reply" : "read" };
  },
  shown: ({ things }) => ({ count: things.reduce((sum, { wanted, taken }) => sum + Math.max(0, wanted - taken), 0) }),
  body: ({ things, mode, slug }) => <BringList things={things} mode={mode} change={bringAction.bind(null, slug)} />,
};
