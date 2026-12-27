# The invitation on its day

Written 2026-12-26 for 0.13. The maintainer asked for building to go on; the [handoff](../../docs/agents/product-handoff.md) had this down as "the event page adapts over time". Everything here is **decided here**, and the maintainer may overrule it.

**Status: built on 2026-12-27. Its release waits for the maintainer.**

## Why

An invitation read the same a month before the party, on the way to it, and a year after. A guest standing outside scrolled past the poster for the address. A week later the page still offered to add the event to a calendar. An event with no end said "This has ended" the minute it began.

## What it does

One notice at the top of the page, where a cancelled event says so, in every layout:

| When | It says | It leads to |
| --- | --- | --- |
| Before the event's day | Nothing: the invitation as it was | |
| On the day, before the start | It's today, the time and the place | The map, the schedule |
| From the start | Happening now, the time and the place | The map, the schedule, the album |
| Once it is over | This has ended | The album |

- **The day is the event's,** in its own time zone. The page is drawn by the server's clock and follows the device's, so one left open turns by itself.
- **An event with no end** is taken to go on until the day is out, and for six hours at least. This is only what the page says: retention, reminders and the dashboard keep their own rule (`eventEnd`).
- **Add to calendar goes** once the event is over.

## Rules

- **The host's arrangement is never changed.** Nothing is reordered or opened by itself; a link to a section the host collapsed opens it when pressed.
- **It says nothing a guest could not already read on the page,** and only on a page they may open.
- No setting, no database change.

## Not in it

- Closing replies once an event is over: a reply is how a guest who was there gets into the album.
- "On my way" or check-in: nobody has asked, and a real party should say first.
