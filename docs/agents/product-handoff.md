# OpenInvites product and architecture handoff

**Current stage — 0.9, 0.10 and 0.11 are finished, and released in that order.** Discovery ended on 26 December 2026, when the founder left the direction to Claude and asked for a finished edition, then for the rest of the planned features, then for one place to run an event. The release notes for [0.9](../../.scratch/0.9/release-note-0.9.0.md), [0.10](../../.scratch/0.10/release-note-0.10.0.md) and [0.11](../../.scratch/0.11/release-note-0.11.0.md) say what each does, and the [workspace spec](../../.scratch/event-workspace/spec.md) says why 0.11 is as it is.

## Decisions made

| Decision | Who and why |
| --- | --- |
| A standard open-source, self-hosted product first, built so that a hosted version stays possible | The founder wanted either and asked Claude to choose. A hosted version would need demand nobody has shown yet. |
| An album is kept until someone deletes it ([ADR-0010](../adr/0010-keep-what-people-made.md)) | Claude's call, on the same terms. New instances keep events for ever; existing ones keep the period they have. |
| An album's files open only for those the album shows it to ([ADR-0009](../adr/0009-album-files-only-for-who-sees-the-album.md)) | Claude's call: the first finding below. |
| Webhooks are the operator's to set, not a host's ([ADR-0011](../adr/0011-webhooks-are-the-operators.md)) | Claude's call: a host's address would have the server make requests inside the operator's network. |
| No telemetry, and no external AI dependency before its privacy, cost, reliability and self-hosting are discussed | The founder's constraints. |

The founder has not hosted a real event with OpenInvites yet. A real gathering is the next step that would teach the most.

**Review baseline — [0.8.1](../../package.json), commit `bd81af5`.** The rest of this document was written at that baseline, from the source, specifications, tests, operator guides and [screenshots](../screenshots/), without running the application or tests. Where 0.9 has changed something, it says so. Check the current revision before relying on the rest. Ideas not marked as built have not been approved.

## How to work with the founder

Act as a technical co-founder, product strategist, principal architect, UX designer and engineering mentor. Make a recommendation, explain the trade-off and say what evidence would change your mind. Push back on unnecessary complexity. Bring an independent idea that the previous discussion missed.

The founder wants to learn how systems work internally. Teach through concrete OpenInvites decisions. For example, walk through two guests requesting the last place at once, explain what PostgreSQL locks, and show what failure the lock prevents. Use diagrams and small worked examples when they clarify a decision.

Keep a short decision log **in the conversation** with the decision, rationale, alternatives, consequences and open questions. Distinguish observed behaviour, documented intent, hypotheses and founder decisions. Ask one or two consequential questions at a time. Recommend a default where useful.

## Where to start in the repository

1. Check the current branch, version, recent changes and applicable repository instructions. Read [CLAUDE.md](../../CLAUDE.md), [CONTEXT.md](../../CONTEXT.md), the [README](../../README.md), [contributor guide](../../CONTRIBUTING.md) and [architecture decisions](../adr/). Use the project's vocabulary, especially host, guest, co-host, operator and instance.
2. Compare [the original product decisions](../../.scratch/openinvites/decisions.md) with the [M6](../../.scratch/m6-invited/spec.md), [M7](../../.scratch/m7-album/spec.md) and [M8](../../.scratch/m8/spec.md) specifications. Explore earlier milestones and review notes in `.scratch/` and `.superpowers/` for rationale. Later decisions sometimes supersede earlier exclusions.
3. Trace the workflows below through [source](../../src/), [schema](../../src/db/schema.ts), [migrations](../../drizzle/), [translations](../../messages/) and [browser tests](../../e2e/). Pay attention to what happens on failure, on a second device, without SMTP and with optional features disabled.
4. Compare the [Dockerfile](../../Dockerfile), [development and test Compose file](../../compose.yaml), [operator deployment](../../deploy/compose.yaml), [operator guides](../operator/), [scripts](../../scripts/), [performance checks](../../perf/) and [CI and release workflows](../../.github/workflows/). State what you inspected and what remains unverified.

## What exists at the baseline

A host creates a themed event page and shares its link. Guests respond without accounts. The same page supports date polling, personal letters, announcements, comments, a schedule and a shared album. Hosts manage questions, plus-ones, capacity, approval, a waitlist and co-hosts. Operators configure registration, branding, features, reports, storage and retention. The interface supports English, Simplified Chinese and Traditional Chinese.

The application uses Next.js App Router, React and TypeScript with Tailwind, Radix and shadcn/ui. Better Auth handles host authentication. Drizzle and postgres.js connect to PostgreSQL 18. Sharp processes images. FFmpeg processes video. SMTP is optional.

```text
Guest, host or operator
          |
      HTTPS proxy (Caddy or operator's own)
          |
      Next.js application
          |-- Pages, server actions and HTTP routes
          |       |-- Domain rules and repositories --> PostgreSQL
          |       |-- Storage interface -------------> Disk or S3
          |
          |-- Scheduler --> Reminders, retention, upload cleanup
          |-- Mail outbox worker --------------------> SMTP
          |-- Video jobs --> FFmpeg here or in a separate worker
```

| Journey | Read first | Question to investigate |
| --- | --- | --- |
| Create and publish | [Editor actions](../../src/events/editor-actions.ts), [event repository](../../src/events/repository.ts), [section guide](../contributing/sections.md) | What can two co-hosts change concurrently without losing work? |
| Open a private event | [Event page](../../src/app/e/%5Bslug%5D/page.tsx), [invitation gate](../../src/invites/gate.ts), [access rules](../../src/invites/access.ts) | What can a person with a forwarded link see? How does email verification change that? |
| Reply and claim a place | [Actions](../../src/rsvps/actions.ts), [admission](../../src/rsvps/admission.ts), [repository](../../src/rsvps/repository.ts), [waitlist](../../src/rsvps/waitlist.ts) | What happens when a party of three is first in line and only one place opens? |
| Change the plan | [Announcements](../../src/announcements/actions.ts), [reminders](../../src/reminders/queue.ts), [calendar export](../../src/calendar/ics.ts) | Which guests learn about a venue change? What happens to a previously downloaded calendar entry? |
| Share memories | [Album visibility](../../src/album/visibility.ts), [video jobs](../../src/album/jobs.ts), [storage](../../src/storage/storage.ts), [voting](../../src/voting/) | Which rules govern viewing, contributing, voting, exporting and deletion? |
| Run the instance | [Startup](../../src/instrumentation.ts), [limits](../../src/instance/limits.ts), [retention](../../src/retention/plan.ts), [recovery guide](../operator/upgrade-backup.md) | Can a household recover its events, media and configuration on a fresh machine? |

## The product bet to challenge

**One event, one link, an experience that changes with the occasion.** A host currently coordinates invitations, chats, spreadsheets, calendars and shared albums. OpenInvites could reduce the work of keeping everyone informed while letting people control their information and preserve their memories.

The person installing the software may be a home server enthusiast. The person deciding whether to use it again may be a friend who has never heard of Docker. Design for both. Test the hypothesis that recurring gatherings such as supper clubs, family dinners and board game nights give hosts a reason to return.

The strongest proposed experiment is to follow a real gathering from invitation to the morning after. Observe what the host still has to do in a group chat, where guests hesitate and whether the host chooses OpenInvites again. Ask about the original birthday party before assuming it took place.

### A concrete product walkthrough

Imagine a dinner with 24 people expected across 21 approved Going RSVPs. The host moves the venue. Eighteen of those responding parties can be emailed.

1. Show the old and new venue together. Offer to review an update, copy a message for chat or change the page only.
2. Explain that 18 parties can receive email and three need another channel. Respect mail preferences. Never imply that everyone has been reached.
3. When a guest returns, highlight the change since their RSVP. Consider explicit acknowledgement for major changes. Keep minor edits quiet.
4. On the day, prioritise directions, permitted entry instructions and the current schedule. Afterwards, offer a thank-you message, photos and a keepsake.

Explore deriving the presentation phase from time, event state and viewer permissions. Preserve the host's arrangement. A small history of meaningful revisions may be sufficient. Check every output for private details, including previews, calendars and emails.

### Other proposals to prioritise or reject

| Idea | Smallest useful experiment |
| --- | --- |
| Host overview | Show pending approvals, unanswered personal invites, headcount, capacity and contact coverage with direct actions. |
| Planning summaries | Aggregate answers by responding party. Ask whether meal choices need answers per person before reporting portions. |
| Clearer navigation | Try Overview, Invitation, People, Updates, Memories and Settings. Combine invitations and replies in People. |
| Faster onboarding | Try an occasion-aware draft before registration. Aim for a simple invitation in two minutes and a guest reply in fifteen seconds. These are unmeasured targets. |
| Privacy preview | Let a host preview the event as a visitor, pending guest, confirmed guest or waitlisted guest at different times. |
| Private circles | Offer to host again with explicitly selected previous guests. Resolve consent, unsubscribe and ownership transfer before persistent membership. |
| Portable keepsakes | Export a guest-safe static HTML page and selected media. Keep private answers, contacts and edit credentials out. Distinguish this from a full operator backup. |
| Day-of tools | Test guest search, optional check-in, a contribution board or a moderated photo wall at a real gathering. |
| Local use | Try recoverable local drafts or an opt-in offline schedule. Keep capacity and access decisions authoritative on the server. Show stale or unconfirmed information clearly. |
| Automation | Validate one integration with Home Assistant or n8n before building a general API. Start with scoped access, minimal payloads and retry-safe operations. |

Preserve the visual invitation editor and expressive guest experience. Explore quieter, more readable management views. Prefer explainable calculations from existing data before adding external AI services.

For current comparisons, check [Partiful](https://help.partiful.com/en-us/articles/15525353-how-do-i-change-my-event-s-location), [Apple Invites](https://support.apple.com/en-lamr/guide/apple-invites/devc61c262ee/ios), [Luma](https://help.luma.com/p/discovering-events), [Gathio](https://gath.io/), [Convite](https://github.com/nicolenohemi/convite) and [RSVP to Me](https://github.com/joe-cole1/rsvp-to-me). Recheck product claims against current primary sources. Self-hostable invitations already have competitors.

### Built in 0.9

- **A changed time or place:** the editor offers to email the guests who knew the old one, to copy a message, or to say they already know. A guest acknowledging the change is not built.
- **A moderated photo wall**, which shows only what the album does.
- **Portable keepsakes, in part:** the hosts download the album as a ZIP and the guest list as a spreadsheet. The static HTML page is not built.
- **The morning after:** the guests who said Going and gave an email are sent the way to the album.

### Built in 0.10

- **Waiting for you:** the dashboard gathers replies and photos to approve, failed emails and people who have not replied.
- **A bring list,** a section of the event page, off until the host writes one.
- **Inviting the guests of an earlier event again.** Nothing is sent until the host sends it.
- **A calendar feed** for each reply.
- **A keepsake:** the static page 0.9 left out.
- **Webhooks,** set by the operator.
- **A setup link,** which alone creates the first account.

### Built in 0.11

- **Host overview:** headcount, places left, what waits, the latest replies, the plan and guests' answers, on the page a published event opens on.
- **Clearer navigation:** Overview, People, Updates, Album and Settings. Guests and invites are one list, People.
- **Faster onboarding, in part:** a kind of event picked before publishing sets the usual choices. A draft before registration is not built.
- **Quieter management views:** solid panels on a tint from the event's poster.

### Built for 0.12

- **`backup.sh`:** one command takes a backup, and another proves that it restores, in a throwaway copy with no way out to the internet ([spec](../../.scratch/recovery/spec.md)).

### Built for 0.13

- **The invitation on its day:** a notice at its top gives the time, the place, the map and the schedule on the day, and leads to the album from the start on ([spec](../../.scratch/event-day/spec.md)). The host's arrangement is left as it is.

Not started: anything with AI, which the founder wants to discuss first, and a hosted service.

## Engineering findings

Observations from the baseline, and where each stands in 0.10.

- **Private media: done.** The file route asks the album's own viewer rule, and no shared cache may keep an album's file (ADR-0009). A CDN in front needs its `/uploads/` cache cleared once.
- **Reply and settings saved in two steps: done.** Each is one transaction with its answers or questions.
- **Mail marked as sent before it was queued: done.** The change and its mail are one transaction, and the hosts see each email to a guest that failed, with Try again and Dismiss.
- **First account becomes the operator: done in 0.10.** Only the setup link in the log creates it.
- **Product accuracy: done in part.** The dashboard says who said they were going (0.10). A personal link still counts a request as an open.
- **Operations: open.** Rate limits and upload parts still assume one app container. The upgrade guide covers the extra disk that full-size photos take.
- **Ownership: done in part.** Downloading an album and keeping events for ever are built. A 0.8.1 site of 98 events was restored by the guide and upgraded to 0.11 on 26 December 2026, and all of it came back; from 0.12 an operator can prove their own.

The baseline's own table:

| Priority | Evidence and concern | What a good outcome looks like |
| --- | --- | --- |
| Before private media is offered publicly | The [file route](../../src/app/uploads/%5Bid%5D/%5Bfile%5D/route.ts) served recognised URLs without the album viewer check and allowed a year of public caching. M8 explicitly deferred this. | Protected media follows current viewer permissions across thumbnails, full files, video ranges and HEAD requests. Cache policy matches visibility. Explain limits on revoking copies already downloaded. |
| High | [RSVP actions](../../src/rsvps/actions.ts) saved answers after the RSVP transaction. [Editor actions](../../src/events/editor-actions.ts) also saved settings and questions separately. | One logical submission succeeds or rolls back together. Recheck current event and question rules during writes. Cover concurrent edits and retries. |
| High | [Invites](../../src/invites/actions.ts) marked mail sent before queueing. Guest mail (`src/mail/queue-guest-mail.ts`, gone in 0.9) logged queue failures. [Outbox](../../src/mail/outbox.ts) retries SMTP failures. | Record the business change and intent to send together where appropriate. Expose queued, accepted by SMTP, retrying and failed states honestly. |
| Before public registration | [First account admission](../../src/instance/admission.ts) gives the first account the operator role. | The server operator can reliably provision the initial account. Review moderation, abuse controls, mail limits and recovery. |
| Product accuracy | [Dashboard](../../src/dashboard/shelves.ts) labelled Going RSVPs as people who went. [Personal links](../../src/app/i/%5Btoken%5D/route.ts) recorded a request as an open. | Separate RSVP intent, expected headcount, verified attendance and link requests. Avoid inferring human readership. |
| Operations | [Rate limits](../../src/rate-limit/rate-limit.ts) use process memory. [Upload parts](../../src/album/tmp.ts) live on one container. Generated video copies cost physical storage beyond uploaded bytes. | Document single-app assumptions, account for temporary space and renditions, and test recovery before adding replicas. |
| Ownership | Album reminders and whole-event retention have different purposes. | Explain when media will disappear, what keeping an album means and how to export it before event deletion. |

## Architecture recommendations to evaluate

- **Keep one modular application.** Follow [ADR-0008](../adr/0008-features-are-modules.md). The [boundary test](../../src/features/boundaries.test.ts) tracked 24 external album importers at the baseline. Explore an album module with clear server and browser interfaces, ownership of cleanup and permissions, and tests for feature switches. Defer runtime plugins.
- **Keep PostgreSQL.** Preserve transactional admission and waitlist rules. Move settings out of the event table when ownership or access patterns warrant it. Keep structured documents such as themes and section arrangements in JSONB where useful. Consider versioning those documents.
- **Keep one codebase.** Personal deployments can use one app, PostgreSQL and a volume. Private communities can add HTTPS, SMTP and an optional worker. Managed hosting adds resource accounting, monitoring, moderation, reliable backups and optionally object storage. Validate demand for shared organisational ownership before introducing workspaces.
- **Make ownership practical.** Rehearse restoration of database, media and required secrets on a clean installation. Consider version-pinned upgrades, a Compose worker profile and private operator diagnostics. Keep [ADR-0005](../adr/0005-no-telemetry.md) intact.
- **Measure before scaling.** Test real phones, mobile browsers, concurrent replies, mail outages, interrupted uploads and a busy album alongside guest traffic. Introduce infrastructure only when measurements justify the cost.

## Tentative sequencing

| Proposed phase | Intended outcome |
| --- | --- |
| 0.9 | Built: trustworthy media access, RSVP and mail reliability, changes that reach guests, album download. Left for later: album boundaries |
| 0.10 | Built: what needs a host's attention, past guests, a bring list, calendars that follow, a keepsake page, webhooks, the setup link |
| 0.11 | Built: one place to run an event, with its people, updates, album and settings |
| 0.12 | Built, not released: operators can prove recovery |
| 0.13 | Built, not released: the event page knows its day, which 0.11 was first to be |
| 1.0 | Real gatherings and independent installations validate the release |
| Later | Repeat gatherings, private circles, integrations and sustainable managed hosting |

Challenge this order. A smaller release may be preferable. Consider managed hosting, per-occasion packages or community plans while keeping self-hosting genuinely useful. Defer ticketing, native apps, social feeds, general chat, mandatory distributed infrastructure and further video expansion until a real need emerges.

## Next conversation and eventual deliverable

Start with evidence from real use: what happened at the first real gathering, once there has been one. Then explore guest identity, modularity and deployment priorities. Avoid asking everything at once.

For the first response, summarise changes since the baseline, the highest-impact verified observations, one overlooked opportunity and the smallest experiment worth running. Explain one architecture trade-off through a concrete workflow. End with the most consequential open question or two.

When the founder explicitly asks for a master implementation prompt, translate only agreed decisions into scoped phases with user stories, non-goals, dependencies, permissions, data changes, failure behaviour, migration and rollback plans, deployment guidance, accessibility, translations, tests and measurable acceptance criteria. List unresolved decisions separately. Producing the prompt and implementing code are separate tasks.
