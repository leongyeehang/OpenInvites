# The retention test fails now and then

Status: needs-triage

`e2e/retention.spec.ts`, "the first sweep after a restart marks the old events and deletes nothing", failed in 2 of 20 local runs on 2026-12-27: "This event will be deleted on" did not show within 150 seconds of the restart. The cause is not known. It has not been seen on GitHub in the 0.9.0 to 0.11.0 releases or on `recovery`, and 0.13 does not touch the sweep.

## What is known

- Both failures were in runs of all the special instances together. There were 6 such runs, and the other 4 passed.
- Alone it passed 3 times of 3, and after the specs it depends on 11 of 11.
- The page Playwright saved with each failure was the operator's, with its mark on it. The test reads two sites, so the one that failed was probably the other, without mail (`app-no-mail`). Neither its log nor its database was kept.
- Page loads took about 0.1 seconds in the runs that were timed, all of which passed.

## If it is the app

The sweep skips an event that another transaction holds (`skipLocked`, `src/retention/sweep.ts`), and an error in it is only logged. Either way the event waits for the next sweep, an hour later. Nothing is deleted before it is marked, so the harm would be a late notice. Opening a page takes no such lock.

## Next

When it fails again, keep `app-no-mail`'s log, and `retention_warned_at` and `starts_at` from its `event` table.
