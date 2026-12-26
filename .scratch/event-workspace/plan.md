# One place to run an event: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a published event opens on an Overview, with People, Updates, Album and Settings beside it, and a host can set up and invite without hunting through the editor.

**Architecture:** `/events/{id}` becomes the Overview and the editor moves to `/events/{id}/edit`. A new module, `src/workspace/`, holds the pure rules (rows, filters, kinds, summaries) and the frame every management page shares; pages draw what the rules return. Settings are saved one part at a time through `updateEvent`, under the event's lock.

**Tech stack:** what the app has: Next.js 16 App Router, TypeScript, Tailwind 4 with shadcn/ui, Drizzle on Postgres 18, next-intl, Vitest, Playwright. No new dependency.

**Spec:** [spec.md](spec.md), approved by the maintainer on 2026-12-26. It binds wherever this plan is silent.

**Branch:** `event-workspace`, off `next-features`. The maintainer said to build it. **Nothing is committed, pushed or released until they say so**, so tasks end with a check, not a commit.

## Global constraints

- Read the guide in `node_modules/next/dist/docs/` before writing Next.js code.
- No database change. No new dependency. Nothing leaves the site (ADR-0005).
- Every string is in `messages/en.json`, `zh-Hans.json` and `zh-Hant.json`. Keys nothing reads are removed from all three. The interface says "site", never "instance".
- `CONTEXT.md`'s words in code and interface. The code keeps "announcement"; the hosts' buttons say "update".
- Text 4.5:1, focus rings 3:1, on every gallery poster, colour and upload.
- Who may do what stays as `src/hosts/role.ts` has it. Every page and action goes through `findHostEvent` and `can`.
- A module is imported through its `index.ts` (ADR-0008); the number of files outside `src/album` that import its internals must not grow.
- Match the surrounding comments: full sentences that say what a thing is for.
- Checks for every task: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and the browser specs it names, on a phone and a desktop.

## Review focus

1. A pale or very bright poster: panels, tabs and buttons still read (task 3).
2. Two co-hosts with Settings open, each changing a different part: neither change is lost (task 8).
3. Someone invited by email who replied through the event link: one row, not chased, not mailed again in bulk (task 6).
4. A site without email, and one with the Album switched off: no dead buttons, no empty tab, no promise of email (tasks 10 and 12).
5. An event with hundreds of replies: the filter numbers are of everyone, not of the 100 rows sent (task 6).

---

## Step 1 of the spec

### Task 1: New events ask for an email, as optional

**Files:** modify `src/events/editor-actions.ts`; test `e2e/contact-details.spec.ts`, and any spec that relied on the old default.

- [x] Browser test: a new event's Settings show Email as "Optional", and a guest can reply without one.
- [x] `newEventAction` creates with `emailField: isMailConfigured() ? "optional" : "none"`. The column's default stays `none`; copies keep their source's.
- [x] Specs that need no email field say so through `createDraft`.

### Task 2: Where before the calendar, and one calendar button

**Files:** modify `src/themes/sections/details-section.tsx`, `src/app/e/[slug]/add-to-calendar.tsx`; messages; test the specs that press the calendar links.

- [x] Browser test: in the Poster layout the order is When, Where, Add to calendar; the button opens the three choices by keyboard, and with JavaScript off.
- [x] `AddToCalendar` is a `<details>` whose `<summary>` is the button, holding the three links. An event with no place keeps it under When.

## Step 2 of the spec

### Task 3: The look and the frame

**Files:** create `src/themes/workspace.ts` (`workspaceColours(theme: ResolvedTheme): { ground; panel; line; ink; muted; accent; onAccent; ring; danger; attention }`), `src/themes/workspace.test.ts`, `src/workspace/frame.tsx`, `src/workspace/tabs.tsx`; modify `src/app/globals.css`, `src/app/(host)/events/[id]/layout.tsx`.

- [x] Unit test: for every colour, every gallery poster, and uploads at white, black and mid grey, with each accent, text pairs reach 4.5 and the ring 3 through `contrast()`.
- [x] The frame draws the poster band, title, date, place, state, the four buttons and the tabs; the active tab has `aria-current="page"`.
- [x] Browser test: contrast and axe on each tab, at 390 and 1280, with no sideways scroll.

### Task 4: The addresses move

**Files:** move `src/app/(editor)/events/[id]/page.tsx` to `.../[id]/edit/page.tsx`; `announcements` to `updates`; modify every link and `revalidatePath` that names an event page; create `src/workspace/paths.ts` (`eventPages(id)`: the one list of an event's addresses).

- [x] Browser test: each old address lands where the spec's table says, with its query kept.
- [x] A draft at `/events/{id}` goes to `/edit`. `e2e/events.ts` learns the editor's new address, so the specs that use its helpers do not change.

### Task 5: The Overview

**Files:** create `src/workspace/overview.ts` and its test, `src/app/(host)/events/[id]/page.tsx`.

- [x] Unit tests: the waiting lines without the 14-day rule; answers counted for choice, multiple and yes/no, and the latest three for text, from Going guests alone; what shows first before, and after, the event.
- [x] The page as the spec orders it, refreshing while watched.
- [x] Browser test: headcount and places, each count's link, a notice answered, an event that is over, one with no replies.

## Step 3 of the spec

### Task 6: People, as rules

**Files:** create `src/workspace/people.ts` and its test; modify `src/invites/repository.ts` (`countUnrepliedByEvent`, `listUnsentInvites`, `markInvitesSent`), `src/events/tell-guests.ts`, the CSV route.

**Produces:** `peopleRows(guests, invites): Person[]`, `filterPeople(rows, { show, q, sort }): Person[]`, `peopleCounts(rows): Record<Show, number>`, `SHOWS`, `parsePeopleQuery(params)`.

- [x] Unit tests: tied, matched by email in another case, two invites with one email, search by a plus-one, waitlist order, counts of everyone.
- [x] One rule for "answered", used by every list, count and bulk send.

### Task 7: The People page and Approve all

**Files:** create `src/app/(host)/events/[id]/people/`; add `approveAllAction` to `src/rsvps/actions.ts`; remove `guests/`.

- [x] Browser tests: filter, search, the panel by link and by Back, both ways of removing, Approve all past the capacity with its emails, failed email retried here.

### Task 8: Inviting people

**Files:** create `src/app/(host)/events/[id]/invite/`; remove `invites/` and `share/` once their parts have moved.

- [x] Browser tests: published to invite-only guest's reply; adding sends nothing; draft and no-email wording; the old addresses.

## Step 4 of the spec

### Task 9: Settings saved one part at a time

**Files:** modify `src/events/form.ts`, `src/events/editor-actions.ts`, `src/events/repository.ts`, `src/sections/arrangement.ts`.

**Produces:** `SETTINGS_PARTS = ["who", "ask", "emails", "album"]`, `saveSettingsPartAction(id, part, formData): Promise<SaveResult>`, and an arrangement change `{ type: "guestList"; from; to }`.

- [x] Unit tests: each part keeps every field of the others; a `guestList` change whose `from` is stale is refused.

### Task 10: Kinds, one-line answers and the summary, as rules

**Files:** create `src/workspace/kinds.ts`, `src/workspace/summary.ts` and their tests.

- [x] Unit tests: the three kinds exactly as the spec's table; a new event is an Open party; a copy may be none; no kind removes a question; no email on a site without it; every sentence exists in all three languages.

### Task 11: The Settings page

- [x] Browser tests: every control of the old sheet is on Settings or Album and saves; two co-hosts; the email warning and its button.

### Task 12: Setting up, before publishing

- [x] Browser tests: publish each kind; a missing title or date still stops in the editor; a copy picks no kind.

### Task 13: The Album tab, and the editor's sheets go

- [x] Browser tests: the album, voting and reminder specs from the new tab; the Album off for the site and for the event.

### Task 14: Finish

- [x] The whole browser suite, the documents and release note, screenshots, and a review of the whole branch by a fresh reader.
