// The addresses of an event's management pages, in one place (event workspace spec, "The pages").
// The bare address is the Overview; the editor, the invitation being made, is at `edit`.
export type EventPage = "edit" | "people" | "updates" | "album" | "settings" | "invite" | "publish" | "hosts" | "wall";

export function eventPage(id: string, page?: EventPage): string {
  return page ? `/events/${id}/${page}` : `/events/${id}`;
}
