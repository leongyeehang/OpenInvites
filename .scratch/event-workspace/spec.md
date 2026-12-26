# OpenInvites: one place to run an event

Written 2026-12-26, after the design review the maintainer brought and the mock-up made from it ([clickable, private to the maintainer](https://claude.ai/artifact/Qk4uVzZtJwfBS1DaRPiDfF)). What the maintainer agreed to is marked **(maintainer, 2026-12-26)**. Everything else is **(decided here)**, and the maintainer may overrule it before the ticket that carries it starts.

**Status: approved by the maintainer on 2026-12-26 and built. What was built differently is under "As built", at the end.**

The earlier specs stay binding except where this one says it replaces them.

## In short

- A published event opens on an **Overview**: who is coming, what needs you, and the plan. A draft still opens in the editor.
- Every event page has the same five tabs: **Overview, People, Updates, Album, Settings**.
- Guests and Invites become one list, **People**, with search and filters.
- Before publishing, a host picks the closest of **three kinds of event** and reads what it means for guests. After publishing, the site asks how they want to **invite people**.
- Settings become **four parts**, each showing its answer in one line. Album options move to the Album tab.
- New events ask for a guest's email, as optional, so that reminders reach somebody.
- On the invitation, guests see where the event is before the calendar buttons, which become one.

No database change is needed. The upgrade deletes nothing, and old links keep working.

## Why

The invitation is good; running the event afterwards is not. Today:

- Every event opens in the editor, even one that has been over for months. Guests, Share, Hosts, Invites, Announcements and the photo wall are links in the editor's More sheet (`src/editor/top-bar.tsx`), and each page only leads back to the editor.
- One person can be on two pages. An invited guest is on Invites, and on Guests too. Neither page has search or filters.
- After publishing, the host lands on Share, which offers the event link. For an invite-only event that link alone lets nobody in, and the page does not say so.
- Settings is one list of about 25 controls, nearly half of them about the album (`src/editor/settings-sheet.tsx`). Two more, who sees the guest list and comments, are in Arrange.
- Reminders and the morning-after email are on for a new event, but asking for an email is off. A host who changes nothing has reminders that reach nobody, and the only word of it is a hint in Settings.

## Goals

1. Within a few seconds of opening a published event, a host knows how many are coming and what needs them.
2. A first-time host can publish without opening a single settings part, and the event works as they expect.
3. There is one place for each job, on a phone as on a desktop.

**Not in this spec:** redesigning the dashboard, the design tools or the new-event page; an activity history; "preview as this guest"; meals, tables or check-in; any new kind of message to guests.

**It would be a failure if:** the site started to feel like office software; a host's existing settings, replies or links changed on upgrade; or anything were emailed to a guest without the host pressing a button for it, beyond the automatic emails that exist today.

## Approaches

1. **Move the editor, and give events a home (chosen).** `/events/{id}` becomes the Overview, and the editor moves to `/events/{id}/edit`. Links in emails already sent, and hosts' bookmarks, then land on the Overview, which is where they should. The cost: the browser tests that open the editor at the old address must change, and that is a lot of them.
2. **Add an Overview beside the editor.** `/events/{id}` stays the editor and the Overview gets its own address. Cheaper, but every existing link still opens the editor, and the event has two front doors.
3. **Improve the More sheet.** Cheapest, but the event would still be run from inside a design tool, which is the problem.

The maintainer agreed to what hosts will see. Choosing 1 to build it is **(decided here)**.

## The pages

| Address | What it is | Replaces |
| --- | --- | --- |
| `/events/{id}` | Overview; a draft goes on to `/edit` | the editor |
| `/events/{id}/edit` | The editor | |
| `/events/{id}/people` | People | `/guests`, `/invites` |
| `/events/{id}/updates` | Updates | `/announcements` |
| `/events/{id}/album` | Album | part of Settings |
| `/events/{id}/settings` | Settings | the Settings sheet, part of `/share` |
| `/events/{id}/invite` | Invite people | `/share`, the forms on `/invites` |
| `/events/{id}/publish` | Setting up, for a draft only | |
| `/events/{id}/hosts` | Co-hosts, unchanged, reached from Settings | |

- Each replaced address redirects to its new one for good, keeping what it asked for: `/invites` opens People on No reply, `/invites?from=` opens Invite people on that earlier event, `/announcements?draft=` keeps the draft, and `/events/{id}?sheet=settings` opens Settings.
- The photo wall and the download addresses stay where they are.
- Who may do what does not change (`src/hosts/role.ts`). A co-host sees everything except deleting the event and managing co-hosts.

### The frame

- The top shows the poster, title, date and place, on the poster's blurred copy as now. Below it are the five tabs. A cancelled event says Cancelled beside its title.
- The buttons are Preview, Edit invitation, Write an update and **Invite people**, which is the main one. A cancelled event or one that is over has no Invite people.
- The Album tab is left out when the operator has the Album switched off.
- A draft has no Overview or Updates, and its main button is **Continue the invitation**. Its People and Settings work, since a host may prepare the guest list first.
- On a phone the tabs stay on one line and may scroll sideways; nothing else does.

### The look **(maintainer, 2026-12-26)**

- Solid, near-white panels on a soft tint taken from the event's poster, with the poster itself across the top. This replaces M8's glass panels **on an event's management pages only**. The dashboard, Account and Site settings keep theirs.
- Text on the panels is always dark. The tint and the button colour are worked out from the event's theme by the rules in `src/themes/legibility.ts`, so all text keeps 4.5:1 and focus rings 3:1 with **every** gallery poster, colour and upload. The mock-up was tried with one dark poster only, so pale and very bright ones are checked first.
- The page is wider than now on a desktop, as the dashboard is.

## Overview

From the top, on a phone in this order:

1. **Notices:** a new time or place guests have not been told of, the album's reminder, and the date the event will be deleted. The first stays in the editor as well, since that is where a host has just changed the plan. For a draft, the date it will be deleted and where a copy came from stay in the editor, which is a draft's only front page.
2. **Who is coming:** the headcount, places left when there is a capacity, and the other counts. Each count opens People with that filter.
3. **Waiting for you:** the dashboard's lines for this event (`src/dashboard/waiting.ts`), with one difference: people who have not replied are shown however far off the event is. Not drawn when nothing waits.
4. **Latest replies:** the last five, and See everyone.
5. **The plan:** when, where, who can open it, how often it has been opened, and Change the plan, which opens the editor. While guests vote on a date, this shows the votes so far and leads to the editor's date sheet.
6. **Answers** to the host's questions, from guests who are Going. Choices and yes/no are counted; written answers show the latest three and lead to People.

With no replies yet, 2 and 4 become one panel saying so, with Invite people. Once the event is over, the album comes first, then who said they were going, the keepsake and Make a copy.

Overview and People refresh themselves while the host watches, as the guest list does now.

## People **(maintainer, 2026-12-26)**

One row for each person: everyone who replied, and everyone invited who has not. The two database tables stay as they are.

**When a reply and an invite are the same person.** Usually the reply was made through the invite, and the database ties them. But on an open event, someone invited by email may reply through the event link instead, and then nothing ties them. Telling guests of a new plan already treats a matching email as that person; the unreplied count and "Send to everyone not yet sent" do not. From now on every list and count uses one rule: an unanswered invite whose email matches a reply's, in any case, counts as answered, matched one to one as `tieRepliesToInvites` does. It is one row in People, is not in No reply, is not chased on the Overview or the dashboard, and is not sent another invitation in bulk. The database is not changed by it, because an email a guest typed is not proof of who they are: the panel says the reply came through the event link, and still offers the invite's own actions.

- **Filters**, each with its number: All, To approve, Going, Waitlist, Maybe, No reply, Can't go, Declined. To approve, Waitlist and Declined appear only when the event uses them or somebody is in them.
- **Search** covers names, plus-ones' names, emails and phone numbers. **Sort** is latest first or by name. The waitlist always keeps its own order, with its numbers.
- The filter, the search and the open person are in the address, so Back works and a line on the Overview can lead straight to them. The server does the filtering and sends 100 rows at a time, as an operator may allow far more replies than the usual 500.
- **A row** has the name, the answer, how many people, and when. Everything else is in the person's panel, beside the list on a desktop and in place of it on a phone.
- **The panel** holds what the two pages offer now: contact details, answers, what they are bringing, changing the reply, Approve and Decline, Move to Going, their personal link to copy or share, sending the invitation, their letter while letters are on, and how the invitation stands (opened, sent, could not be sent, emails stopped). On an invite-only event it keeps the warning, beside a link with no email on it, that anyone with the link can get in.
- **Removing** keeps today's two actions, each with its own confirmation and wording. **Remove** takes a reply off the event, with that guest's comments and photos and the invite tied to it. **Delete the invite** stops the link and keeps any reply. Someone who replied through an invite has both, as now, so a host can still withdraw an invite without losing the reply.
- **Email that could not be sent** keeps its notice, with Try again and Dismiss, at the top of People, Invite people and Updates. The Overview's and the dashboard's lines about it lead to People.
- **Approve all** is new. It shows under To approve when more than one waits, asks first, and approves in the order replies came, through the path turning approval off takes today (`approvePending`). Guests past the capacity join the waitlist, and guests who gave an email are told, as with one approval. The confirmation says both.
- Under No reply, **Send to everyone not yet sent** is offered as it is today.
- Download list gives the same columns as now, whatever filter is on. Someone matched by email is no longer in it twice.

## Setting up and publishing **(maintainer, 2026-12-26)**

Publish in the editor first checks for a title and a date, as today. Then it opens **How should {title} work?**, with three kinds, the four settings parts folded, and **What this means for guests** beside the Publish button. This is one more step than now, and one tap passes it.

| Kind | Who can open it | Capacity | Plus-ones | Names | Approval | Email |
| --- | --- | --- | --- | --- | --- | --- |
| Open party | Anyone with the link | None | 1 | Not asked | No | Optional |
| Sit-down dinner | Anyone with the link | 12 | 1 | Asked | Yes | Required |
| Private celebration | Only people invited | None | 1 | Asked | No | Optional |

- A new event starts as an Open party, so that is the one shown as picked. The mock-up gave it two plus-ones; this keeps today's one, so that new events do not quietly get bigger.
- Which kind is picked is worked out from the settings and never stored. When they match none of the three, as for a copy of an earlier event, none is picked and nothing changes until the host picks one.
- Picking a kind changes only the columns in the table. Sit-down dinner also adds the question "Any dietary needs?" when the event has no questions. No kind ever removes a question or anything on the bring list.
- **What this means for guests** is made from the settings as they stand, in plain sentences, by one pure function used here and in Settings.
- **On a site without email,** new events do not ask for one, kinds leave that setting alone, and the Emails part says the site sends none.

**Existing events keep the settings they have.** Only events made after the upgrade start with email as Optional.

## Inviting people **(maintainer, 2026-12-26)**

Publishing leads to Invite people, headed "{title} is published". The same page opens later from the main button, under a plain heading.

- **Anyone with the link:** share the link; invite people by name; invite guests from an earlier event; show the QR code.
- **Invite-only:** it says first that only people on the list can open it. Then come inviting by name and from an earlier event. The event link and its QR code come last, saying who can use them. On a site without email that is worded as Invites words it today.
- Inviting by name keeps one guest with their details, or a pasted list. Letters are switched on and written here too.
- Adding people never sends anything. Afterwards the page says how many were added and offers Send, when the site has email and the event is published, and See them in People.
- The custom link and Reset link move to Settings.

## Settings **(maintainer, 2026-12-26)**

Four parts, each folded to its title and its answer in one line. More than one may be open.

| Part | What is in it |
| --- | --- |
| Who can come | Who can open it, capacity, plus-ones (0 to 10, as now), their names, approval |
| What guests tell you | Email, the code that checks it, phone, questions, the bring list |
| What guests see | Who sees the guest list (everyone, after they reply, only hosts), comments |
| Emails | Reminders, the morning-after email, and the hosts' own emails about replies, comments and new photos |

- A control shows only when it matters: plus-ones' names only with plus-ones, the code only when email is asked for and the site can send it, comment emails only with comments on, and the photo and morning-after emails only when the operator has the Album on.
- When reminders or the morning-after email are on and no email is asked for, Emails says that guests get none, with a button that makes email Optional.
- Beside the parts are What this means for guests; the event link, with changing and resetting it; co-hosts; and Download a keepsake (for any event but a draft, whether or not the Album is on), Make a copy, Cancel the event and Delete the event, each worded and confirmed as today.
- The guest list and comments **stay in Arrange too**, because they are sections of the invitation. Both places save through `changeEventArrangement`, so they cannot disagree. Arrange can only choose between "everyone" and "after they reply" once the list is on, and refuses that choice while it is off, so that a page left open cannot reveal names. Settings needs all three in one step, so it gets a change of its own that also says what the page was showing, and is refused if that is no longer so.
- The editor's Settings button opens this page, and the Settings sheet goes. The editor's More keeps only the link, the way to the event's pages, Make a copy, Cancel and Delete.

**Saving.** Each change saves as it is made, as now, and says Saved or what was wrong beside it. Today's sheet posts every setting each time. Now that settings are on two tabs, a save must carry only its own part and leave the rest as stored, read under the event's lock. This extends what `keptSettings` does for the album. It also stops two co-hosts with the page open from undoing each other's changes in different parts.

## Album and Updates

- **Album:** items waiting for approval, leading to the event page where they are approved today; who can see it; approval; the photo wall; downloading and emptying it; its reminder; voting. Videos and photo details (sizes, limits, time taken, camera, order) are one folded part. The rules are unchanged. When the host has switched the album off in Arrange, the tab says so and offers to switch it on.
- **Updates:** today's announcements page, with the notice about a new time or place. The host's buttons say "update", and the guests' page and the code keep "announcement".

## The invitation, for guests **(maintainer, 2026-12-26)**

In the Poster layout, Where comes straight after When, and then one **Add to calendar** button, which opens the three choices there are now. A guest who has replied still finds the calendar that follows the event there. The Broadsheet and the Thread offer the calendar elsewhere, so their order stays; they get the same single button. It must work with a keyboard and without JavaScript.

## Testing

- **Rules, tested alone:** merging replies and invites into rows, matching by email included, filters and their numbers, search, which kind is picked, what a kind changes, the one-line answers, the plain-language summary, and what a save of one part keeps.
- **In the database:** a save of one part leaves the others, with two hosts at once; Approve all with a capacity.
- **In the browser:** publishing each kind; an invite-only event from publishing to a guest's reply; every old address; a co-host's view; a site without email; the Album switched off; the keyboard; and accessibility, on a phone and a desktop.
- **The look:** contrast over every gallery poster and colour, and a pale, a dark and a very bright upload.
- **Words:** English, Simplified and Traditional Chinese. The one-line answers and the summary are whole sentences or phrases in each language, never glued together from English pieces.

## Order of work

Each step leaves the app whole, so each can be released by itself. What is already on `next-features` (0.9 and 0.10) should be released first, so that this does not hold it back.

1. The small fixes: email as Optional for new events, and the invitation's order.
2. The look, the frame, the moved editor and the Overview. The tabs are Overview, People (today's guest page), Updates and Settings (which opens today's sheet in the editor). Invites and Share are reached from Invite people. There is no Album tab yet; its options stay in the sheet.
3. People and inviting people, together, because today's Invites page is both the list and the forms. The old Guests, Invites and Share addresses redirect from here on. Changing and resetting the link stay on Invite people until the next step.
4. Settings, setting up, and the Album tab, together, since they share how settings are saved. The Settings sheet is removed in this step.

## Left to the builder

File layout, component names, exact spacing and the exact wording, within the rules above and `CONTEXT.md`. Proposed for `CONTEXT.md`, which only the maintainer changes: **People** (everyone invited or who has replied), and **update** as the hosts' word for an announcement.

## As built

Where the build says more than the design, or does it another way:

- The Overview does not list "guests who know an earlier plan" under Waiting for you: the notice at its top says it, with what to do. The dashboard still does.
- Invite people's link to People counts, and leads to, those invited who have yet to reply, so that the number is the one found there.
- On an invite-only event of a site without email, the event link is said to work only on a device that has already opened the invitation with a personal link, since no code can be sent.
- A question added in Settings keeps its id from its first save. Before, going on in the same form replaced it, and lost what guests had answered in between.
- The editor's More also has Overview, for an event that is not a draft.
