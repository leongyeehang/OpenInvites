# Configuring an instance

Every setting is an environment variable, kept in `.env` next to `compose.yaml`
([install.md](install.md)). The app reads them when its container starts, so after changing
one, run:

```sh
docker compose up -d
```

`docker compose restart` is not enough: it keeps the values the container was created with.

A value the app cannot use keeps it from starting (it never reports healthy), and
`docker compose logs app` names the variable.
Empty and absent are the same: an empty optional variable takes its default.

**Quoting in `.env`:** a value that holds a `$` or quotation marks goes in single quotes, which
keep it exactly as written. A value over several lines goes in double quotes. Anything else
needs no quotes, spaces included.

The sections below follow the groups in `.env.example`.

## The Compose file

These are read by `compose.yaml` itself rather than by the app.

| Variable | Default | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | Required | Password of the database's own user. Letters and digits only, since `compose.yaml` builds the app's `DATABASE_URL` from it. Read only when the database is first created: to change it later, change it inside Postgres too (`ALTER USER openinvites PASSWORD '...'`). |
| `OPENINVITES_IMAGE` | `ghcr.io/leongyeehang/openinvites:latest` | The image to run. Pin `:1.2.3`, `:1.2` or `:1` to choose when you move to a new release ([upgrade-backup.md](upgrade-backup.md#upgrading)). The same images are on Docker Hub as `leongyeehang/openinvites`. |
| `COMPOSE_PROFILES` | `caddy` in `.env.example` | Starts the bundled Caddy. Remove the line to use a reverse proxy of your own. |
| `APP_PORT` | `3000` | The port on the machine's loopback (`127.0.0.1`) where the app listens for the reverse proxy. |

`DATABASE_URL`, the app's Postgres connection string, is set by `compose.yaml` from
`POSTGRES_PASSWORD`; a value in `.env` is ignored.

## The instance

| Variable | Default | Meaning |
| --- | --- | --- |
| `BASE_URL` | Required | The instance's public address, exactly as a browser shows it, such as `https://invites.example.org`, with no trailing slash and no path. Event links and the links in emails start with it; uploads from any other origin are refused; the bundled Caddy gets its certificate for this name. |
| `AUTH_SECRET` | Required | Signs sessions and the links in emails. At least 32 characters; `openssl rand -hex 32` makes one. Changing it signs every host out, and voids every guest's pass to an invite-only event: they prove their email again. |
| `OPERATOR_CONTACT_EMAIL` | None | Shown on the privacy policy and terms pages, and to hosts who need a password reset on an instance without mail. |
| `OPERATOR_EMAIL` | None | Your own account, to take the instance back (next section). |

### The operator, registration, and host invitations

The first account on a fresh instance is its operator; there is only ever one. It is created with
the setup link the app prints in its log at every start until there is an account
([install.md](install.md#4-create-your-account)). The link is made from `AUTH_SECRET`. The
operator finds **Site settings** in the account menu, under their initials in the header of the
host area (`/instance`); for anyone else that address is a page that does not exist. (The
interface says "site" where these docs say "instance".)

- **Registration** is Invitation only on a fresh instance: only someone holding a host
  invitation can create an account, by email, Google, or GitHub alike. Open lets anyone sign up.
  A change takes effect at once. With mail configured, Open also lets anyone who signs up have the
  instance email addresses of their choosing ([Mail](#mail)).
- **Limits** are set on the same page and read each time they are checked, so a change takes
  effect at once. **Events per host** (50 by default) counts every event a host owns,
  drafts and past events included but not events they only co-host; a host at the limit cannot
  create or duplicate an event until they delete one. **Replies per event** (500 by default)
  counts every reply to an event, whatever its answer; a guest who has not yet replied is told
  the event can't take more replies, while guests who have replied can still change or withdraw
  theirs. **Photos and videos per event** (300 by default) counts the items in an event's album,
  those awaiting a host's approval included; guests and hosts adding more are told how many
  places are left, and those already there stay. Those three are whole numbers from 1 to
  100,000. Since 0.7 the card also sets **Largest photo** (40 MB by default, 1 to 1,000),
  which covers album photos and hosts' pictures (a photo is decoded in memory as it is
  processed, so the largest photo allowed is memory the app may need for each upload); **Largest video** (750 MB, 1 to 10,000) and
  **Longest video** (15 minutes, 1 to 180), which a host may lower for their event; **Storage
  per event** and **Storage for the site** (50 GB each, 0.01 to 100,000 GB), counted as
  uploaded (two albums uploading at the same moment can each overshoot the site's by one post,
  and on local disk every upload stops while the volume has under 1 GB free); and **Remind hosts about albums after** (60 days by default, or Never), the default
  new events start with. Lowering a limit below what exists leaves the existing events,
  replies and uploads alone and refuses only new ones. The same card sets how long
  events are kept ([Retention](#retention)).
- **Host invitations** are single-use links the operator makes on the same page, optionally
  addressed to an email, which then fills in the sign-up form (anyone with the link can still
  use it). The link is shown once, to copy; with mail configured, the operator can have it
  emailed instead. A link works for one account and expires after 14 days, and can be revoked
  while it is pending. The page lists every invitation as Pending, Used, Revoked, or Expired.
- Emailed host invitations count against the mail rate limit (`RATE_LIMIT_MAIL`, 10 an hour by
  default) together with every other email your own address asks for. To send more host
  invitations than that in an hour, copy the links instead, or raise the limit.
- **Reports**: every published or cancelled event page has a "Report this event" link in its
  footer, which opens a form for a reason (20 to 1,000 characters) and an optional email to reach
  the reporter. A report is always kept on the **Reports** page (`/instance/reports`, linked from
  Site settings with the number not yet handled), and, with mail configured, also emailed to
  the email of your operator account (not `OPERATOR_CONTACT_EMAIL`, which is the public
  address). For each report you can open the event, **Delete event** (the event, its guest list
  and everything else about it are deleted, and its reports are marked handled), or **Mark
  handled**. A report whose event was deleted, by you or by its host, reads "Event deleted".
  `RATE_LIMIT_REPORT` (5 an hour) bounds how many a client can send.

An instance upgraded from before there was an operator makes its earliest account the operator
and starts Invitation only.

#### Taking the instance back with `OPERATOR_EMAIL`

If the instance's operator is someone else, or an account you can no longer use, `OPERATOR_EMAIL`
makes an account of yours the operator in their place. That address may sign up whatever the
registration mode, once the instance has an account; the first is made with the setup link.

1. Set `OPERATOR_EMAIL` to an address of yours that is not public, and not the one in
   `OPERATOR_CONTACT_EMAIL`: whoever proves they hold it becomes the operator. Run
   `docker compose up -d`.
2. Sign up with that address, or sign in if the account already exists.
3. With mail, open the verification link sent to it: the account is then the operator. It never
   becomes the operator before its email is verified. Without mail, run
   `docker compose restart app`: at every start, the account with that address becomes the
   operator.
4. Remove `OPERATOR_EMAIL` from `.env` and run `docker compose up -d`, so nobody can use it later.

On an instance without mail there is no verifying an address, so promotion at a start trusts
whoever holds the account with that address, and any host can change their account's email to
it at once. Set the variable only for the start that needs it.

If someone has already created an unverified account with your `OPERATOR_EMAIL` address, you
recover it by resetting its password by email, then verifying it:

1. On the sign-in page, choose **Forgot your password?** and follow the link sent to the address.
   Setting the new password signs the account out everywhere, so whoever created it is signed
   out too.
2. Sign in with the new password and choose **Resend email** in the banner on your dashboard.
   Open the link it sends: the account is now the operator.

### The home page

The page at your address is laid out like an invitation: a gallery poster, the instance's name as
its title, a welcome line under it, a card saying how the site works for a guest and for a host,
and the way in on a bar at the foot of the screen. The **Home page** card, first on Instance
settings, sets it. Changes show on the next visit.

- **Name**: up to 40 characters, on one line. It is the home page's title, and its tab's title in
  the browser; it replaces "OpenInvites" in the header of the host area; and it is in the subject of
  the account emails (the email verification, the password reset, the host invitation and the
  sign-in link) and in the text of all of them but the sign-in link. Left empty, the instance is
  called "OpenInvites".
- **Welcome line**: one sentence under the name, up to 140 characters, also given as the page's
  description when its link is shared. Left empty, the page says "Event invitations, made here: one
  link that is the invite, the reply and the place guests come back to." in the visitor's language.
  The name and the welcome line are shown as you type them, in every language.
- **More options**, folded away unless something in it differs from its default:
  - **Posters on the home page**: **All gallery posters, a different one each visit** (the
    default), **Only the ones I pick**, or **Always the same poster**, choosing from the gallery's
    thumbnails. The poster brings its title font, the title's place on or under it, and its accent
    colour; the home page draws no effect.
  - **Show "Run by" with my display name**: off by default. When on, "Run by" and your display name
    stand under the welcome line, as "Hosted by" does on an event page.

The posters chosen here dress more than the home page. Sign-in and the other signed-out screens
(signing up, the password reset, the sign-in link, the co-host link), the notice pages a guest meets
(the locked page of an invite-only event, the report form, a link the host has reset, an invitation
not ready yet, and the page that stops email about an event), and Site settings with its reports
each wear one of them, held still behind glass: the same poster for each of those areas on every
visit, and the areas mostly apart. A new host's own pages wear one of them too, until they have an
event or pick a poster in Account. The pages drawn without the database (not found, too fast, the
privacy policy and the terms of use) wear one poster of the whole gallery, whatever is chosen here.

The bar follows the registration mode: with **Open**, **Create an account** and **Sign in**; with
**Invitation only**, **Sign in** alone, and the card tells would-be hosts that they join with an
invitation from whoever runs the site. A host who is signed in and opens the address goes straight
to their dashboard. The footer's first link, **Powered by OpenInvites**, leads to the project's
source code on GitHub; if you run a modified version, the licence asks you to offer its source too.

Before the first account exists, the home page is a setup page instead, whatever is stored: **Your
OpenInvites is ready**, three steps, and one button, **Create the operator account**, which works
for whoever has opened the setup link
([install.md](install.md#4-create-your-account)). The first time the operator opens their
dashboard, a welcome points to the name, registration and limits; it shows once for each
operator, so one who takes over with `OPERATOR_EMAIL` sees it once too. An instance upgraded from
an earlier version does not greet the operator it already has.

### Features

Site settings' **Features** card (0.8) switches parts of the site on or off for every event at
once ([ADR-0008](../adr/0008-features-are-modules.md)). Each is on until you switch it off, an
upgraded site included.

- **Album**: guests and hosts add photos to an event's page. Off, no event shows its album or
  takes photos, the hosts' Settings sheet leaves out its Album group, album reminders wait, and
  the photos and videos stay where they are and still count toward storage. While it is off nobody
  but you can remove an item (the hosts' Empty album and every Delete refuse; **Clear the album**
  on the Storage card still works), except that deleting the event, or a host deleting their
  account, still removes its items; the files are still answered at their addresses.
- **Videos**: albums take videos as well as photos. Off, albums take photos only; the videos
  they hold still play, and a clip already sent is still processed. Videos need the album, and a
  usable ffmpeg: without one they stay off whatever the switch says. A live photo is a photo, so
  its motion is made on events whose host unticked **Allow videos** too; this switch is what stops
  it.
- **Voting**: hosts may run a vote on their album's photos and videos, from the Album voting block
  in an event's Settings: up to eight awards, each for photos, videos or both, with one vote per
  person in each; who may vote (everyone who sees the album, only guests who are going, or only
  guests invited personally); an optional closing time, which guests see with its time zone named;
  and whether guests see who added each item (always, once voting closes, or never). Until voting
  closes, guests see no count, and they see who added an item only where the host chose to show
  that always; under never, not even after it closes. Each guest sees the album in an order of
  their own while it is open. An award for photos or videos alone, or one in a tie-break, lists
  only its own items; the picker above the album then offers Whole album too, which shows every
  item without stars, so nothing is out of reach. Once voting closes, every item shows its count,
  the top three wear ribbons, a Winners strip heads the album, and the host can send the winners
  to guests as an announcement already written; a first place shared can go to a tie-break among
  the tied items. Reopening voting ends any tie-break and deletes its votes, after asking with
  their number; the first round's votes stay. Off, no event shows a vote, nothing is deleted (the
  votes, the awards and each event's choices are kept for when it is back on), and every album
  shows who added each item, as before 0.8, whatever its event's choice. Voting needs the album.

  A vote stays until whoever gave it takes it back, its item or that person's reply is deleted,
  its award is removed, or the host turns voting off; reopening voting after a tie-break deletes
  the tie-break's votes alone. Changing who may vote leaves the votes already given counted. A
  vote belongs to a reply, so a person who replies twice under two names has two sets of votes.
  Hosts who mind can approve each guest before they are on the list, or let only guests invited
  personally vote, whose personal invite links tie each reply to one person. A reply made to vote
  again is undone by removing it from the guest list, which removes its votes with it; declining
  it does not, since a declined reply's votes stay counted.

A feature that needs another is off while that one is. Nothing is deleted by switching a feature
off: switching it back on brings back what it held, and an event's own settings for it (who sees
the album, whether its photos wait for approval, its video caps) are kept as they were. The
Storage card's **Process videos for playback** is not a feature switch, and is unchanged by these.

### Storage

Site settings' **Storage** card (0.7) answers how full the site is: what albums and hosts'
pictures take, counted as uploaded (a video's 4K, 1080p and 720p copies, poster and thumbnail never
count); on local disk, what the `uploads` volume really holds and how much of it is free; the five
albums that take the most, each with its hosts; whether the server can process videos (its ffmpeg
version, or that it has none); and the switch **Process videos for playback**, on by default,
which gives each video the sizes its event asks for when it needs them. On S3 the card shows the
counted use only. After upgrading to 0.7 the card says how many files from before the upgrade are
still being measured, until that is done; a photo from before counts the size of the file the site
stored, since the file as sent was never kept. Two albums uploading at the same moment can each
overshoot Storage for the site by one batch, and on local disk every upload stops while the volume
has under 1 GB free. An upload counts from the moment it is asked for, and the card shows what
uploads in progress hold on a line of its own; a batch that receives nothing for an hour, or any
upload not finished within a day, is dropped by the hourly sweep and its room released, so an
upload that never started cannot hold the site.

Beside **Process videos for playback**, the switch **Also make a 4K copy that plays everywhere**
(0.8), off by default, gives a 4K video that is not H.264, such as an iPhone's, which some browsers
cannot play, a 4K H.264 copy as well. It costs one more file of up to about 115 MB a minute of
video, which the storage limits do not count, and on a small server it can take many times the
video's length to make; it is made after the video is ready, never before. Without it, those
browsers play the largest copy the event keeps. The switch counts for what is processed
afterwards. Under the processing lines the card says how many ready videos lack a size their
events ask for (an event's sizes changed since they were processed, the 4K switch turned on, or
videos from before 0.8), and, while processing is on and ffmpeg is usable, offers **Make missing
sizes**: it queues each of them, the copies are made one at a time behind new uploads, and the
videos stay in their albums meanwhile. Until their copies are made the card says how many videos
are having sizes made, on a line of its own, and says that every video has its sizes only once
none lacks one and none is queued. Copies an event no longer asks for are kept.

Videos are processed in the app's own container unless `VIDEO_PROCESSING=worker` moves the work
to a **worker** container: the same image started as `node scripts/video-worker.mjs`, on the same
database and the same `uploads` volume or bucket, with no published port. `deploy/compose.yaml`
holds the service, commented out. The app then only queues each clip; the worker takes it within
a minute and reports itself every minute, and the Storage card says when it was last seen. A
worker not heard from for five minutes is called out on the card, so a stopped one is noticed.

From the card the operator can **Clear the album** of one of the biggest albums, confirming what
goes; its hosts are emailed. **Check for stray files** lists what storage holds that no photo,
video or host's picture names, older than an hour, and removes it on a second confirmation.
Nothing is removed by the clock.

### Retention

A new instance keeps every event until one of its hosts deletes it (0.9). To have events deleted a
set time after they end, untick **Keep forever** on the Limits card of Site settings and give
**Keep events for** from 30 to 3,650 days. An instance first set up before 0.9 keeps the period it
has, which was 365 days (a year) unless you changed it. An event ends at its end time, or its start time if it has none; an
all-day event at the end of its last day, in its own time zone. Drafts and cancelled events are
counted the same way.

Once an event ended the period less 30 days ago, it is marked to be deleted. Its manage page then
says "This event will be deleted on" the day, and the host's dashboard says "Will be deleted on"
it; with mail, each of its hosts, co-hosts included, is emailed once, with that day, the period,
that **Duplicate** keeps the event's details for another time, and that its album and guest list can
be downloaded. Every manage page also names the period.
An event is deleted once it ended the whole period ago and its mark is at least 30 days old, so
nothing is ever deleted sooner than 30 days after its hosts were warned, with mail or without.
Raising the period takes the mark off every event it no longer brings within 30 days of deletion;
such an event is marked, and its hosts warned, afresh when its time comes again. A marked event
still within those 30 days keeps its mark, and its deletion is put off (its pages show the new
day). Lowering the period never deletes an event sooner than 30 days after its mark. A host who
changes an event's dates so that its end moves takes its mark off too; the next check marks it
again if it is still old enough.

Deleting is the same as a host's own **Delete event**: the event goes with its replies and their
answers, questions, comments, announcements, invites, co-hosts, any mail about it still queued,
and its picture's files. Its links stay retired, so whoever opens one is told the event has been
deleted, and its custom link can never be taken by another event. Reports about it stay on the
Reports page, as "Event deleted". Hosts' accounts are not touched.

The check runs in the app container a minute after it starts, then every hour; several app
containers on one database share it without marking or deleting anything twice. An event is
deleted at the first check after its time comes, so up to an hour after it, never before. On an
instance upgraded with years of events behind it, the first check only marks: every event already
old enough is marked at once, its hosts are emailed, and none is deleted for 30 days.

To keep every event, tick **Keep forever** and save. Nothing is marked or deleted then, and the
marks already made are cleared, so if you set a period again later, hosts are warned afresh and
have their 30 days again. On an upgraded instance, an old event's hosts are already emailed by the
first check, a minute after the start, unless Keep forever is saved before it.

## Mail

| Variable | Default | Meaning |
| --- | --- | --- |
| `SMTP_URL` | None: no mail | The SMTP server for outgoing mail. |
| `MAIL_FROM` | Required with `SMTP_URL` | The sender, such as `OpenInvites <no-reply@invites.example.org>`. |

### Configuring SMTP

`SMTP_URL` is one URL holding the server, the port, and the credentials:

- `smtp://user:password@mail.example.org:587` connects on port 587 and upgrades to TLS
  (STARTTLS) when the server offers it, which every provider does.
- `smtps://user:password@mail.example.org:465` uses TLS from the start, on port 465.

A user name or password with characters that mean something in a URL must be percent-encoded:
`@` is `%40`, `:` is `%3A`, `/` is `%2F`, `#` is `%23`. Most transactional mail providers
(Postmark, Mailgun, Amazon SES, Brevo, and the like) give you exactly these values. Send from an
address on a domain your provider is set up to send for (SPF and DKIM), or mail lands in spam.

With mail configured:

- a new host verifies their email before they can create an event;
- a host who forgot their password gets a reset link by email, and setting the new password
  signs them out on every device;
- a host can sign in with a link emailed to them;
- changing an account's email is confirmed from the new address;
- the operator can have a host invitation emailed;
- an event's hosts, co-hosts included, are emailed when a guest replies, waits for their approval,
  joins the waitlist, changes their answer or removes their RSVP, unless they turn it off for the
  event;
- the hosts are emailed when someone comments on the event page, unless they turn it off for the
  event;
- the hosts are emailed once for each upload of a guest's photos and videos that wait for their
  approval, when they approve photos before they're shown, unless they turn it off for the event;
- the hosts are emailed once, so many days after an event as its host chose (60 by default, set
  on Site settings and changed per event), that its album holds photos and videos to empty or
  keep; the reminder deletes nothing;
- the hosts are emailed when the site's operator clears their event's album from Site settings;
- a guest who gave an email is sent their reply, with when and where the event is and their edit link,
  once for each address they give (0.9), unless they said Can't go;
- when a host changes the time or place of an event guests have answered, the editor asks whether to
  tell the guests who knew the old one; those who gave an email are written to only if the host
  presses it (0.9);
- guests who came and gave an email are written to once, from ten the morning after, with the way to
  the album, while it is open and on, and unless the host turns it off for the event; it is off for
  every event made before 0.9;
- guests who gave an email are told when the host cancels the event, if they said Going or Maybe
  or are on the waitlist, whether or not the host had approved their reply yet; guests the host
  declined are not written to;
- the hosts can email an announcement to the guests who gave an email, chosen by their answer or
  their place on the waitlist; on an event where the hosts approve each reply, only to the guests
  they approved;
- the hosts can email the invitation, with their letter and the guest's personal invite link, to
  each person on an event's invite list they gave an email for, one at a time or everyone not yet
  sent at once, while the event is published;
- a guest on an event's waitlist who gave an email is told when a place opens up for them;
- a guest who gave an email is told when the host approves their reply, and whether that put
  them on the waitlist, unless they said Can't go; a declined guest is not emailed;
- guests who gave an email are reminded of an event a week before if they said Maybe, and the day
  before if they said Going, unless the host turns reminders off for the event or has not
  approved their reply;
- a guest proving their email is sent a code to it, when the host asks for it, and so is an
  invited guest opening an invite-only event on a device, when the address is on its invite list;
- an event's hosts are warned 30 days before the instance deletes it for its age
  ([Retention](#retention));
- the operator is emailed each report about an event page, at their account's address (Reports,
  above);
- every email to a guest ends with a link to a page where one tap stops email about that event,
  except the codes a guest asks for: the RSVP form's, which is sent before their RSVP is kept, and
  an invite-only event's, which goes even to an invited guest who has stopped email about the
  event, since without it they could not open the invitation. An invitation's link stops any more
  invitations to that person, and keeps the email the host gave, which is what the code is sent
  to.

A guest gives an email only when the host asks for one on the RSVP form, so only those guests get
mail; an invitation goes only to an email the host typed into the invite list.

Mail also lets a host have the instance email anyone. A host can reply to their own event as many
times as they like, typing any addresses into its RSVP form, and then post announcements to them, or
type them into its invite list and send them the invitation; nothing checks that an address belongs
to someone who asked. Only `RATE_LIMIT_RSVP`, `RATE_LIMIT_CONFIRMATION` and `RATE_LIMIT_MAIL` bound how fast, and they count
per client address; the operator's limits on replies per event and events per host (Limits, above)
bound how many addresses one host can gather. With registration Invitation only, the default, the
hosts are people you admitted. If you open registration on an instance with mail, anyone who signs
up can do this.

The app sends event mail (everything above about an event but the codes guests ask for, which go
at once because the guest is waiting for them) from a queue inside the app container, so there is nothing
else to run. It sends what someone has just queued at once, and checks the queue once a minute,
which is also when it queues the reminders that have fallen due. A message that fails is tried again
after 1, 5, 15 and 60 minutes, then 4 and 12 hours, which outlasts most mail providers' bad
evenings. One that no longer holds by then is dropped instead: to a guest who has stopped mail or taken
back their reply, a reminder of an event that has begun or moved, or anything but the cancellation
and the hosts' announcements about an event called off. One that still fails is kept, unsent, for 30 days (0.9): the event's hosts see who it was
for on its Guest list, Invites and Announcements pages, with **Try again** and **Dismiss**, and Site settings'
**Email** card shows you all of them, with your mail server's own last answer.

Without mail, none of those emails exist: hosts are not asked to verify, and you reset a
forgotten password with the command in [upgrade-backup.md](upgrade-backup.md#resetting-a-hosts-password).
An invite-only event then opens only to its hosts and to the guests invited without an email, by
their personal invite links, as no code can reach the others.

To check mail works after setting it up, sign up a host with an address you can read, or ask for a
password reset for one. If nothing arrives, `docker compose logs app` shows the SMTP server's
answer. Every request that sends one of the account emails (verification, password reset, an email
change, a sign-in link, a host invitation) counts against `RATE_LIMIT_MAIL`, and so does a host's
announcement that emails guests, once however many it reaches, a host's sending of invitations, once
for one or for everyone not yet sent, and each code sent to a guest to prove their email, as well as
each ask for a code on an invite-only event's locked page, whether or not the address is on its
invite list. The hosts' reply emails come from guests' RSVPs, so `RATE_LIMIT_RSVP` bounds them;
their comment emails come from comments, which `RATE_LIMIT_COMMENT` bounds; the emails that
confirm guests' replies count against `RATE_LIMIT_CONFIRMATION`, past which replies are still taken,
without the email; and their emails about
photos awaiting approval come from guests' uploads, one email to each host an upload, which
`RATE_LIMIT_UPLOAD` bounds.

## Sign in with Google and GitHub

| Variable | Default | Meaning |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | None | OAuth credentials for "Continue with Google". The button appears only when both are set. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | None | OAuth credentials for "Continue with GitHub". The button appears only when both are set. |

Set both variables for a provider to add its button to the sign-in and sign-up pages; either one
left unset keeps the button off. Sign-up with Google or GitHub respects the registration mode,
as email sign-up does. Register the redirect URL built from `BASE_URL`:

| Provider | Where to create the OAuth client | Redirect URL to register |
| --- | --- | --- |
| Google | [Google Cloud Console](https://console.cloud.google.com/apis/credentials), OAuth client ID, type Web application | `{BASE_URL}/api/auth/callback/google` |
| GitHub | [GitHub Developer settings](https://github.com/settings/developers), New OAuth App | `{BASE_URL}/api/auth/callback/github` |

Put each client ID and secret in the matching variable, then run `docker compose up -d`.

No automated test can sign in against the real providers, so verify by hand after configuring
them:

1. Confirm both buttons appear on `/sign-in` and `/sign-up`.
2. Sign in with Google using an address that has not signed up before: a host is created and
   signed in, with no "verify your email" banner, and the display name matches the Google
   profile's name.
3. Sign in with GitHub the same way: the display name matches the GitHub profile's name, or the
   GitHub username when the profile has none.
4. Sign up with email and password using an address you also control on Google or GitHub with a
   verified email there, then sign in with that provider using the same address: it signs in to
   the same account rather than creating a second one. A provider address that does not match,
   or is not verified there, does not link.

## Passkeys

Hosts can add passkeys on their account page and sign in with them (a fingerprint, a face or a
screen lock in place of the password). Nothing needs configuring, with two conditions:

- **HTTPS.** Browsers offer passkeys only on a secure origin: `BASE_URL` on `https://`, or
  `http://localhost` for trying an instance on your own machine. On plain HTTP anywhere else the
  sign-in page has no passkey button, and the account page says passkeys need HTTPS.
- **A stable `BASE_URL`.** A passkey belongs to the host name of `BASE_URL`, the domain it was made
  on. Moving the instance to another domain strands every passkey made on the old one: they stop
  working, and hosts sign in with their email and password (or a sign-in link) and add new ones.
  Changing only the port keeps them.

Email and password always keep working beside passkeys, so a host who loses their device, or
removes their last passkey, is never locked out.

## Uploaded pictures and videos

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAX_UPLOAD_MB` | retired in 0.7 | Was the largest picture and photo in megabytes. At the first start after upgrading, its value is read once into **Largest photo** on Site settings, and the variable is ignored from then on. |
| `STORAGE_BACKEND` | `local` | `local` keeps pictures in the `uploads` volume; `s3` in an S3-compatible bucket. |
| `UPLOADS_DIR` | `uploads` | Local storage's directory, relative to `/app` in the container. `compose.yaml` mounts the `uploads` volume at `/app/uploads`: leave it. |
| `S3_ENDPOINT` | Required for `s3` | The provider's S3 endpoint, such as `https://s3.eu-central-1.amazonaws.com`. |
| `S3_REGION` | `us-east-1` | The bucket's region. |
| `S3_BUCKET` | Required for `s3` | The bucket's name. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Required for `s3` | The access key the app signs its requests with. |
| `VIDEO_PROCESSING` | `app` | Where the album's videos are processed: `app`, in the app's container; `worker`, in a second container from the same image started as `node scripts/video-worker.mjs` (see Storage above). Anything else keeps the app from starting. |

A host's picture is never kept as sent. The app re-encodes it without its metadata (a photo's
location never reaches a guest) and stores six files named after the upload's id, in the sizes
the page needs: `<id>-background.webp` (the page's background) and `<id>-background-portrait.webp`
(its middle, for a phone held upright), `<id>-poster.webp` and `<id>-poster-720.webp` (the
picture as the invitation, at two widths) and `<id>-poster-copy.webp` (the small copy blurred
behind it), and `<id>-card.jpg` (the link's preview card). They are removed when the host
replaces the picture or deletes the event or their account.

A photo added to an event's album is kept as three files named after the photo's id:
`<id>-photo-full.jpg` (0.9: its full size, for Download and the album's ZIP), `<id>-photo.webp` (up
to 2048 pixels, for the viewer) and `<id>-photo-thumb.webp` (the album's square thumbnail). The full
size of a JPEG is the picture as sent, never encoded again, with its location, device and every
other detail left out; another format is encoded as a JPEG once, unless that would take more than
twice the room of what was sent (and more than 1 MB), when the photo has no full size. So a photo takes about what was
uploaded plus a few hundred kilobytes, several times what it took before 0.9: allow a gigabyte for
every two or three hundred phone photos. Photos added before 0.9 have the last two files only. An
album's files, videos included, are sent only to visitors the album shows them to
([ADR-0009](../adr/0009-album-files-only-for-who-sees-the-album.md)), so a CDN in front of the
instance does not keep them, and casting a video to a television from the page does not work, while
mirroring the screen does. They are removed with the photo: when
whoever may deletes it, or the event, the guest's reply or the host's account goes.

An Android motion photo (Google's, the older MicroVideo, or Samsung's) carries a few seconds of
video inside its JPEG. While the **Videos** feature is on and ffmpeg is usable, that clip, if it is
no larger than 32 MB, is stored as sent as `<id>-motion-sent` and the video queue makes
`<id>-motion.mp4` from it (0.8): its first three seconds, silent, H.264 at up to 720p, an HDR clip
converted to standard colour. `<id>-motion-sent` is then deleted and the photo becomes a **live
photo**, which plays while held or from its Live mark, never by itself. A clip ffmpeg cannot read,
or one that fails three times, is dropped and the photo stays a still. The photo counts toward
storage as sent, its clip included; both files go with it. An iPhone hands a web page only a Live
Photo's still, so it is added as a photo, which the album tells iPhone guests.

A video added to an album (0.7) is kept as sent only until it is processed, which the queue does one
clip at a time per container: within a minute of the upload when the queue is idle, otherwise once
the job in hand is done. A clip ffmpeg cannot read, or one found
over the event's length cap once measured (a browser cannot always read a clip's length before
sending), is failed at once, and its tile tells its uploader and the hosts so, the length cap by
name; a clip that fails for any other reason is tried three times and then failed, and one the
processor itself did not survive (out of memory, say) is taken again and failed after its third
claim, never retried for ever. A job's lease is ten minutes, renewed every two while it runs (0.8),
so a long encode keeps its job, a processor that dies is replaced ten minutes later, and when the
item is deleted meanwhile its encode stops at the next renewal and what was stored for it is
removed. Its files are named after the item's id: `<id>-video.mp4` (the clip at its original size,
rewrapped as MP4 with its metadata dropped, so a phone's location and device details never reach a
guest, and its index moved to the front, so playing starts at once); `<id>-video-1080p.mp4` and
`<id>-video-720p.mp4` (H.264 copies, made at the sizes the host ticks for the event, each only when
the original is not H.264, larger than that size or far above its bit rate, never larger than the
original, and only while **Process videos for playback** is on); `<id>-video-2160p.mp4` (the 4K
H.264 copy, made only when the operator's **Also make a 4K copy that plays everywhere** is on, off
by default, and only of a 4K original that is not H.264); `<id>-video-poster.webp` (the frame the
player shows first) and `<id>-video-thumb.webp` (the album's square thumbnail). Only the original
counts toward storage. They go with the item, as a photo's files do.

So a video may have up to three copies (4K, 1080p and 720p), and a size whose copy would come out
the same as one already made (720p of a 640×480 clip, say) is skipped. Each copy is capped at a bit
rate of its own, so a minute of video takes at most about 115 MB at 4K, 43 MB at 1080p and 21 MB at
720p, none of which the storage limits count; a 4K copy can take many times the video's length to
make on a small server. A video is ready, and plays, after at most one of them: an original that is
not H.264 gets one copy, from the clip as sent, before it shows in the album, and an H.264 original
none. The other sizes are made afterwards from the stored original, one at a time, smallest first,
each behind every video uploaded meanwhile, so a new upload waits for no other video's copies but
the one being encoded when it arrives, which may run to that copy's timeout (eight times its
video's length at 1080p and 720p, thirty times at 4K, and never under an hour). A size that fails
is dropped and logged (`Videos: making a size of item … failed, so it was dropped`), and the item
stays as it is with the copies it has. On local disk a copy is not started while the `uploads`
volume would be left with under 1 GB free, the floor uploads keep: the video's remaining sizes are
dropped, not retried, with one line in the log (`Videos: the disk is too full to make the … copy
of item …`), and **Make missing sizes** queues them again once there is room. A video that lacks a
size its event asks for (one from before 0.8, an event's sizes changed, or the 4K switch turned
on) gets it when the operator presses **Make missing sizes** on the Storage card (see Storage
above). The player offers Auto, which picks a size for the guest's screen and connection and
steps down when playing stalls, and every size the video has, its original included; a guest's
pick is remembered on their device.

A video recorded in HDR (HLG or PQ, as a recent phone records it) keeps its HDR in the original,
which is a stream copy (0.8). Its copies, poster and thumbnail are converted to standard colour
(BT.709) with ffmpeg's `zscale` and `tonemap` filters, so a guest on any screen sees natural colour
rather than a flat, greyish picture. The app checks for those filters at start and logs the answer;
an ffmpeg without them makes the copies as 0.7 did, which look flatter than the original, and the
Storage card says "HDR videos: this server's ffmpeg lacks the zscale and tonemap filters". When the
check itself fails (ffmpeg did not answer within five seconds, say), the log says so in a line of
its own (`Videos: asking ffmpeg for its filters failed …`), the copies are made as without the
filters, and a restart asks again. An iPhone's Dolby Vision clip is HLG underneath and is kept as
HLG HDR; whether its Dolby Vision record survives the rewrap has not been checked yet. Each video's
HDR kind and frame rate are recorded with the item, for the player and the item's details; a video
from before 0.8 gains them when **Make missing sizes** reaches it.

What an item's files keep of the camera is dropped, as above; what the album shows of it is kept in
the database, at the host's choice (0.8). An open item shows a technical line (a photo's pixels, a
video's size, frame rate, HDR and length, and the file's size); each event's Album settings may also
keep **when each photo and video was taken** and **the camera and its settings** (make, model, lens
and exposure), both off by default. They are read from the upload as it is added, only for the
switches that are on, and stored with the item; turning one off hides it from every page without
erasing it, and nothing is read from items added while it was off. Where a viewer is not shown
who added an item (the host's choice for the album vote decides), the make, model and lens are
left out for them, and so are the aperture and focal length, which are a lens's own figures; the
shutter and ISO stay. Where a picture was taken is never read, under any setting: the GPS part of
a photo's EXIF is never followed, and a video's location tag is never kept.

Whoever added an item, and any host, may give it a **caption** (0.8) of up to 140 characters of
plain text, while adding it or afterwards. It is kept in the database, shown under the item in the
viewer and read as part of its name; no switch of the host's hides it. Writing or changing one
counts against `RATE_LIMIT_COMMENT`.

Processing needs ffmpeg 6 or later, which the image carries
([ADR-0007](../adr/0007-ffmpeg-in-the-image.md)); without a usable one the app starts, refuses
videos, and the Storage card and the event's Album settings say so. A clip being processed into
a 1080p copy took about 300 MB of memory on top of the app's when measured for 0.7; a 4K or HDR
copy needs more, which has not been measured. The parts of an upload in progress and ffmpeg's
scratch files live under `/tmp` in the container, which needs about three times the largest
video free; the parts live on the container that took them, so the site runs one app container
(the worker is a second container, but takes no uploads).

### Configuring S3

S3-compatible services such as AWS S3, Cloudflare R2, Backblaze B2, Wasabi, Garage, and MinIO
work. The app sends path-style requests (`endpoint/bucket/key`), which they all accept; a service
that takes only virtual-hosted requests (`bucket.endpoint/key`) does not work.

1. Create a bucket. It can stay private, with no public access and no CORS rules: guests never
   fetch from the bucket, the app serves the pictures itself.
2. Create an access key allowed to list the bucket and to read, write, and delete its objects.
   On AWS, attach this policy to the key's user, with your bucket's name:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::your-bucket" },
       {
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::your-bucket/*"
       }
     ]
   }
   ```
   `s3:ListBucket` is needed even though the app never lists anything: without it, S3 answers a
   request for a file that is not there with 403 instead of 404, and every request for a
   replaced or deleted picture becomes an error instead of "not found".
3. Set `STORAGE_BACKEND=s3` and the five `S3_` variables, then `docker compose up -d`.

Endpoints and regions on some providers:

| Provider | `S3_ENDPOINT` | `S3_REGION` |
| --- | --- | --- |
| AWS S3 | `https://s3.<region>.amazonaws.com` | The bucket's region, such as `eu-central-1`. |
| Cloudflare R2 | `https://<account id>.r2.cloudflarestorage.com` | Leave the default; R2 takes it as `auto`. |
| Backblaze B2 | `https://s3.<region>.backblazeb2.com` | The region in the endpoint, such as `us-west-004`. |

Switching an instance that already has pictures from `local` to `s3` does not move them: copy
every file from the `uploads` volume to the root of the bucket, under the same names, before
switching ([upgrade-backup.md](upgrade-backup.md#backups) shows how to get them out of the
volume). With S3, the `uploads` volume stays empty.

## Rate limits

Always on, whatever the settings. Each limit counts the requests from one client within a
window, where a client is an IPv4 address or an IPv6 `/64`, and a client past the limit is told
"You're going too fast. Try again shortly." until the window ends. The counts are kept in the
app's memory, so a restart forgets them; they assume a single app container, as `compose.yaml`
runs.

| Variable | Default | What it counts |
| --- | --- | --- |
| `TRUSTED_PROXY_HOPS` | `1` | Not a limit: how many reverse proxies stand in front of the app (below). |
| `RATE_LIMIT_EVENT_PAGE` | `120/1m` | Every request under an event link: the page, its preview card, its calendar file, whether the link exists or not, so links cannot be found by trying them. Opening a personal invite link counts too, whether it exists or not. The host's own changes in the editor do not count, as the editor is not under the event link; their visits to the page do, and so does the refresh that shows a picture they have just uploaded. |
| `RATE_LIMIT_RSVP` | `60/10m` | Sending an RSVP, and removing one. Asking for a code to prove a guest's email, and entering it, each count as sending, on the RSVP form and on an invite-only event's locked page alike. This also bounds the emails that tell hosts about replies. |
| `RATE_LIMIT_UPLOAD` | `20/10m` | Uploading a picture, or asking to add a batch of photos and videos to an album: the ask counts once, however many files, and the parts and finishes that follow count nothing. This also bounds the emails that tell hosts about items awaiting their approval. |
| `RATE_LIMIT_SIGN_UP` | `10/1h` | Signing up, and opening a host invitation link. |
| `RATE_LIMIT_SIGN_IN` | `10/15m` | Signing in, and everything else that checks a password (changing it, deleting an account), starting a Google or GitHub sign-in, signing in with a passkey, and opening a co-host link. |
| `RATE_LIMIT_PASSWORD_RESET` | `10/1h` | Asking for a password reset link, and setting the new password. |
| `RATE_LIMIT_MAIL` | `10/1h` | Every request that sends an account email: signing up with mail on, asking for the verification email again, changing an email, asking for a password reset, asking for a sign-in link, and the operator's emailed host invitations. Also each announcement a host emails to guests, counted once however many guests it reaches; each Send of an invitation from an invite list, and each "Send to everyone not yet sent", counted once however many it reaches; and each code sent to a guest to prove their email, and each ask for a code on an invite-only event's locked page, whether or not the address is on its invite list (so the answer never tells). |
| `RATE_LIMIT_CONFIRMATION` | `60/1h` | Emails confirming guests' replies (0.9). Generous, since a party often shares one address. Past it a reply is still taken, and only its email is not sent. |
| `RATE_LIMIT_COMMENT` | `30/10m` | Posting a comment on an event page, and deleting one, by a guest or a host; and writing, changing or removing an album item's caption (0.8). This also bounds the emails that tell hosts about comments. |
| `RATE_LIMIT_REPORT` | `5/1h` | Sending a report about an event page. This also bounds the emails that tell you about reports. |
| `RATE_LIMIT_VOTE` | `600/10m` | Giving, moving or taking back a vote in an album, and saying what you will bring from a bring list (0.10). 600 in ten minutes, since a party often shares one address: forty guests at a venue voting in four awards pass 120. |

Each limit is written `count/window`, the window in seconds, minutes or hours: `120/1m`,
`60/10m`, `10/1h`. The defaults are for people, some of whom share an address (an office, a
phone network): a team answering one invitation together is never turned away; a script
flooding a guest list, an inbox, or a password is.

### Who the client is: `TRUSTED_PROXY_HOPS`

The app never sees a visitor's connection, only what the reverse proxy tells it. Each proxy adds
the address it saw the request come from to the end of `X-Forwarded-For`, and the app believes
the entry `TRUSTED_PROXY_HOPS` places from the end: the one the outermost proxy added. Entries
further left were written by the visitor, and are never believed.

- `1` (the default): one proxy, such as the bundled Caddy. Caddy replaces whatever
  `X-Forwarded-For` the visitor sent with the address it saw.
- `2`: a CDN, such as Cloudflare, in front of Caddy. Caddy then has to be told to trust the CDN,
  so that it adds its own entry after the CDN's instead of replacing it: uncomment the
  `trusted_proxies` block at the top of the `Caddyfile` and list the CDN's published ranges.
- `0`: no proxy believed. Every visitor shares one allowance of each limit, and the log says so
  at start. Only for trying the instance out alone.

If the log says a request came with no client address in `X-Forwarded-For`, the proxy in front
is not adding one.

The app's port must be reachable only through the proxy. A visitor who could talk to the app
directly could write `X-Forwarded-For` themselves and pass for anyone, a new client with each
request. `compose.yaml` publishes it on `127.0.0.1` only; keep it that way.

## Bot protection

| Variable | Default | Meaning |
| --- | --- | --- |
| `TURNSTILE_SITE_KEY` | None | The site key of a Cloudflare Turnstile widget made for this instance. |
| `TURNSTILE_SECRET_KEY` | None | That widget's secret key. |

Set both to put [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/)'s
check on these forms: signing up with an email and password, a guest's RSVP in every layout,
reporting an event page, and the code that opens an invite-only event's locked page. Each form's submit waits until the check has passed, which for most
visitors happens by itself in a second or two. Every time a form is sent, a guest's code to prove
their email included, the app asks Cloudflare whether the check really passed before it does
anything with the form beyond counting it against the rate limits. A form that fails it says
"Please complete the check and try again." and can be sent again once the check has passed anew.

Not checked: signing in, which takes an account's password, or sends a link only to an account's
own verified address; signing up with Google or GitHub, which goes through the provider's own
sign-in; comments, which only a host or a guest whose reply is on the list can post; and
everything a host does, which needs a host's session. The rate limits cover all of them.

Setting only one of the two keys keeps the app from starting; with neither, nothing changes and
nothing is loaded from Cloudflare.

The check runs in the visitor's browser: on the pages with those forms, the browser loads
Cloudflare's script and talks to Cloudflare, which learns the visitor's address and what it
needs to tell a person from a script. Your privacy policy should say so. The app itself sends
Cloudflare each form's token and the visitor's address, as the rate limits see it.

To get the keys, sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/), open
Turnstile, add a widget with the hostname of `BASE_URL` (without `https://`) and the Managed
mode, and copy its site key and secret key. A widget answers only on the hostnames it was made
for, so a check on any other address fails.

Cloudflare publishes test keys that make the widget pass for anyone: site key
`1x00000000000000000000AA` with secret key `1x0000000000000000000000000000000AA`. They are for
trying the forms out, and protect nothing.

## Privacy policy and terms of use

| Variable | Default | Meaning |
| --- | --- | --- |
| `PRIVACY_POLICY_FILE` | None | The path, inside the container, of a Markdown file for `/privacy`. |
| `PRIVACY_POLICY_MARKDOWN` | None | The Markdown itself, in double quotes. |
| `TERMS_FILE` | None | The same for `/terms`. |
| `TERMS_MARKDOWN` | None | The same for `/terms`. |

Both pages are linked from the foot of every page. Until you give one its text, it shows a
placeholder saying the operator has not published it yet, which variables replace it, and what
such a page usually covers on an instance. Setting both the file and the Markdown for one page
keeps the app from starting, as does a file it cannot read. Raw HTML in the Markdown is shown as
the text it is. `OPERATOR_CONTACT_EMAIL` is shown under both.

A file is the easier way to keep a long text. Put the files in a `legal` directory next to
`compose.yaml` and mount it with a `compose.override.yaml` beside it, which Compose reads
together with `compose.yaml`, so that file stays as shipped:

```yaml
services:
  app:
    volumes:
      - ./legal:/legal:ro
```

Then set `PRIVACY_POLICY_FILE=/legal/privacy.md` and `TERMS_FILE=/legal/terms.md` in `.env` and
run `docker compose up -d`. The app reads the file on every request, so later edits show at
once, without a restart.

## Analytics

| Variable | Default | Meaning |
| --- | --- | --- |
| `ANALYTICS_SNIPPET` | None | HTML put into the head of every page exactly as written. |

For your own analytics tool, such as a self-hosted [Umami](https://umami.is/), paste the script
tag it gives you, in single quotes:

```sh
ANALYTICS_SNIPPET='<script defer src="https://analytics.example.org/script.js" data-website-id="..."></script>'
```

When it is empty, nothing at all is added to any page. OpenInvites itself never sends anything
to the project or anyone else (ADR-0005): no usage counts, no version checks, no crash reports.
What you set under [Webhooks](#webhooks) goes to the addresses you name and nowhere else.

The one thing it counts itself is how often each event page was opened by someone other than its
hosts, which the host sees on the event's page. The count is kept in your database, it counts every
open of the page including link previews fetched by chat apps, and nothing about it is sent anywhere.

## Webhooks

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_URL` | None | Where to send a message when something happens to an event on this site: one or more `http://` or `https://` addresses, separated by spaces. |
| `WEBHOOK_SECRET` | None | At least 16 characters. Signs every message, so the other app can tell it came from here. |

For telling another app you run, such as Home Assistant, n8n or a chat bot, what happens on the
site. Unset, nothing is sent. Each message is a `POST` with a JSON body:

```json
{
  "id": "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  "type": "reply.saved",
  "at": "2027-03-01T09:30:00.000Z",
  "event": {
    "id": "0199a1b2-…", "title": "Ada’s birthday", "state": "published",
    "startsAt": "2027-03-06T11:00:00.000Z", "endsAt": null, "allDay": false,
    "timeZone": "Asia/Singapore", "location": "Ah Ma’s house",
    "manageUrl": "https://invites.example.org/events/0199a1b2-…"
  },
  "reply": { "name": "Mei Lin", "status": "going", "approval": "approved", "plusOnes": 1 },
  "previous": null
}
```

| `type` | When | Besides `event` |
| --- | --- | --- |
| `event.published`, `event.cancelled` | A host published or cancelled an event. | |
| `reply.saved` | A guest replied, or a reply's name, answer, plus-ones or approval changed, whoever or whatever changed it: a place opening up for a guest on the waitlist too. | `reply`, and `previous`, what it was, or `null` for a new one |
| `reply.removed` | A reply was removed. | `reply` |
| `comment.added` | Someone commented. | `comment`: `name`, `body` |
| `album.waiting` | A guest's photos or video wait for a host's approval. | `album`: `name`, `photos`, `videos` |

With a separate video worker, give it the same two variables: it sends the message about a video
that waits for approval.

Messages cover every event on the site and are sent whatever the event's own email settings say.
They hold guests' names and comments, so send them only where you would be happy to keep those.
They never hold an email address, a phone number, an answer to a question, or the event's link.

Any answer from 200 to 299 counts as received. Otherwise the message is tried again after 1, 5 and
15 minutes, then 1, 4 and 12 hours, and then dropped; the container's log says so. Messages can
arrive twice or out of order: `id` is the same each time one is sent, and `at` says when it happened.

With `WEBHOOK_SECRET` set, check a message before you act on it: `X-OpenInvites-Signature` is
`v1=` and the hex HMAC-SHA256, under your secret, of the `X-OpenInvites-Timestamp` header, a full
stop, and the body exactly as it arrived. Refuse one whose timestamp is more than a few minutes old.

## Set by the image

The image sets `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0`, and
`NEXT_TELEMETRY_DISABLED=1` itself. Leave them alone.
