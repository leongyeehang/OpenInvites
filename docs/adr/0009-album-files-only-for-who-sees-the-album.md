# An album's files open only for those the album shows them to

Until 0.8 every uploaded file was served to whoever had its address, and cached by anyone on the way for a year. For a poster that is right: the event page shows it, and so does the link's preview card. For a photo of somebody's children at a party it was a gap between what the album's settings say and what the site does. A host could limit the album to Going, remove a guest, or delete a photo, and an address copied from the page before still opened the picture for whoever held it.

So from 0.9 an item's files are asked for as the page is: the uploads route finds the item, its event and the visitor's session or RSVP cookie, applies the album's own rules (`src/album/serve.ts`, which calls the functions the page calls), and answers 404 to everyone else. Posters are served as before.

## Consequences

- An album file is sent `private, max-age=3600` with an ETag, so no CDN or proxy keeps it, and a device that has seen a photo may show it for up to an hour after losing access to it. Anyone who may see a photo may save it; this decides who the site hands it to, not what they do next.
- Every request for an album file reads the database, a video's every range included. Posters do not.
- Casting a video from the page to a television (AirPlay, Chromecast) has the television fetch the address itself, with no cookie, so it gets nothing. Mirroring the screen works, and the photo wall is made for this. Signed addresses that expire would let casting work, and would again be addresses anyone can open, for as long as they last; they can be added if a host asks.
- With S3 the files still come through the app, never from the bucket's own addresses, and the bucket need not be public.
