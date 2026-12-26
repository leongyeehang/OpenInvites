// What the photo wall shows next (wall.tsx). A photo added since the wall was opened and not shown yet
// comes first, the oldest of them, so a guest who has just added one sees it within a turn; otherwise the one after
// the photo on now, round and round. Nothing while the album holds nothing.
export function nextOnWall(ids: readonly string[], seen: ReadonlySet<string>, now: string | undefined): string | undefined {
  const fresh = ids.find((id) => !seen.has(id));
  if (fresh !== undefined) return fresh;
  return ids[(now === undefined ? 0 : ids.indexOf(now) + 1) % ids.length];
}
