import { revalidatePath } from "next/cache";

// Every management page of an event drawn again, after a change any of them may show: they share a
// layout, which names the event, and most changes are read on more than one of them.
export function redrawEvent(id: string): void {
  revalidatePath(`/events/${id}`, "layout");
}
