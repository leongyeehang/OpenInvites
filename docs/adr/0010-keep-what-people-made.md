# The site keeps what people made until someone deletes it

An invitation is over when the party is; the album is why anyone comes back. Yet until 0.8 a new instance deleted every event a year after it ended, its photos with it, and kept a photo only as a copy of up to 2048 pixels, which its Download gave as if it were the photo. Both are the wrong way round for a site people run for their own families: the default lost what could not be made again, to save room that is cheap.

From 0.9:

1. **A new instance keeps events for ever.** Its operator may still set a period. An instance already in use keeps the period it has: its operator may have told people of it, and the upgrade changes no one's rule for them.
2. **A photo keeps its full size**, beside the copies the page shows. A JPEG keeps the very pixels it came with, never encoded again, in a file rebuilt from a list of what may stay: the picture's own data, its colour profile and which way up it is (`src/album/jpeg.ts`). Any other format is encoded once at high quality, and kept only while that takes no more than about twice the room its upload counts for, so that the limits still bound the disk. Location, device and every other detail go, as before; a list of what stays also drops the kinds of metadata nobody has thought of.
3. **What is kept can be taken away.** The hosts download the whole album as one ZIP, and the guest list as a spreadsheet. It is the other half of keeping: a host who can leave with everything does not have to trust the site with the only copy.

## Consequences

- A photo takes about its upload's size plus a few hundred kilobytes for the copies. The limits count what was uploaded, as they always have, so no limit changes its meaning, but a disk fills several times faster per photo than it did; the operator docs say so, and the Storage card shows the disk.
- Photos added before 0.9 stay at up to 2048 pixels. What was not kept cannot be brought back.
- The ZIP is made as it is sent, not compressed (photos and videos already are) and not kept, so it takes no disk; a download that breaks starts again.
- Hosted or not, the app is one: nothing here needs a hosted service, and nothing reports to one (ADR-0005).
