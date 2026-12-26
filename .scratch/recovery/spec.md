# Recovery an operator can prove

Written 2026-12-26 for 0.12. The maintainer asked for development to go on after 0.11; this is the next step the [handoff](../../docs/agents/product-handoff.md) names. Everything here is **decided here**, and the maintainer may overrule it.

**Status: built on the branch `recovery` on 2026-12-26. Its release waits for the maintainer.**

## Why

The guide's backup is two commands to copy, its restore is four, and its only check is that neither file is empty. An operator learns whether a backup is good on the day they need it. On 2026-12-26 a 0.8.1 site of 98 events was restored by those commands and upgraded to 0.11, and all of it came back; so the steps are right, and what is missing is a way to take them without copying and to know they worked.

## What it does

One script, `deploy/backup.sh`, beside `compose.yaml` on the operator's machine.

- **`./backup.sh`** takes a backup of the running site into a directory of its own under `backups/`, named for the time: the database, the pictures, `.env`, the deployment files, and a checksum of each. The directory has its name only once it is whole; one that failed is removed.
- **`./backup.sh check`** restores the newest backup, or the one named, into a throwaway copy of the site, starts it, and says what came back: hosts, events, replies, and that every picture and video the database names is there. Then it removes the copy.

## Rules

- **A copy of a site never acts as the site.** It has no way out: its network is internal, it publishes no port, and it is given none of the site's settings, so it sends no mail or webhook, and never opens the bucket. The hourly sweep may delete what is due, in the copy alone.
- **It never touches the site it backs up,** beyond reading it. Neither command stops it, and no command here restores over a site: that stays the guide's, by hand.
- **It deletes nothing it did not make in the same run.** Old backups are the operator's to remove.
- **A backup is as private as the site.** Only its owner can read it. It holds `.env`, since without it a restored database cannot be opened on a fresh machine.
- **With S3, the pictures are not in it,** and both commands say so.
- **A failure says what failed,** exits other than 0, and so is seen by cron.
- No database change, no new dependency, nothing added to the image but a small script.

## Not in it

- A button in the site: the app cannot reach the machine's Docker, and should not.
- Sending backups elsewhere, or keeping only the newest: `rclone`, `restic` and cron do both.
- A reminder on Site settings that no backup was taken lately. Worth doing next, if operators use this.
