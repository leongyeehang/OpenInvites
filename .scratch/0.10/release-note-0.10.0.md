# OpenInvites 0.10.0

Draft of the GitHub release note for tag v0.10.0, for the maintainer to paste when the release is
published (docs/releasing.md). Nothing here is tagged or published yet.

**Less to chase.** This release is about what a host does between sending the invitation and the
day, and about keeping the day afterwards.

## For hosts

**Waiting for you.** The dashboard gathers what needs a host across their events: replies and photos
to approve, emails that could not be sent, and invited people who have not replied. Each opens the
page where it is dealt with.

**A bring list.** Write what is needed, one thing on each line, and how many. Guests who are coming
take a thing with a tap, and the page shows what is still needed and who has the rest. A guest who
can no longer come lets go of theirs.

**Invite the same people again.** On Invites, pick an earlier event and tick who to add. Nothing is
sent until you send it, and a guest who stopped the earlier event's emails is added without
their address.

**A keepsake.** Download an event as a page with its photos, comments and the names of who said they
were going. It opens on any computer, without the site and without a connection.

**The dashboard says who said they were going,** where it used to say who went.

## For guests

**A calendar that follows the event.** Besides adding the event once, a guest who has replied can
have their calendar follow it: a new time or place, a cancellation, or a change of their own answer
reaches it by itself. How soon is up to the calendar app; Google's can take a day.

## For operators

**A setup link.** A new instance prints a link in its log, and only that link creates the first
account. Before, whoever opened a new site first became its operator.

**Webhooks.** Set `WEBHOOK_URL` and the site tells another app you run, such as Home Assistant or
n8n, when an event is published or cancelled, a guest replies or comments, or photos wait for
approval. Messages can be signed, and never hold an email address, a phone number or a private link.
Unset, nothing is sent anywhere.

## Upgrading

Take a backup, then pull and restart as always. Read
[Upgrading to 0.10](../../docs/operator/upgrade-backup.md#upgrading-to-010).
