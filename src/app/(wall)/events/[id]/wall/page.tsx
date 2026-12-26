import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { hasWall, WallPage } from "@/album/wall-page";
import { requireHost } from "@/auth/session";
import { findHostEvent } from "@/events/repository";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Wall");
  return { title: t("title"), robots: { index: false, follow: false } };
}

// The photo wall, for a host to open on the screen at the party: outside the host area's frame, as
// it is the whole screen.
export default async function EventWallPage({ params }: PageProps<"/events/[id]/wall">) {
  const [host, { id }] = await Promise.all([requireHost(), params]);
  const event = await findHostEvent(host.id, id);
  if (!event || !(await hasWall(event))) notFound();
  return <WallPage event={event} />;
}
