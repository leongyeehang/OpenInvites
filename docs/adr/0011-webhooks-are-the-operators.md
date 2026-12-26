# Webhooks are the operator's to set, not a host's

People who run their own site often run other things beside it: Home Assistant, n8n, a chat bot for the family. A webhook lets those act on a reply or a new event without an API to poll.

The obvious place for it is each event's settings, and it is the wrong one. The request is made by the server, from inside the operator's network. A host who could name any address could have the server knock on the router, the NAS or a cloud's metadata address, and learn from how it answers; keeping that safe takes a list of forbidden networks that also forbids the very machines the feature is for. And a host's guests replied to that host on that site, not to whatever address the host typed.

So from 0.10 the addresses are the operator's, in the environment (`WEBHOOK_URL`), and cover every event on the site.

## Consequences

- Nothing is sent until the operator sets an address (ADR-0005). There is no default and no list of partners.
- A message says what happened, with the names and words the event page shows. It never holds an email address, a phone number, an answer to a host's question, the event link or a guest's private link: an address that receives messages need not be trusted with the means to reach a guest or get into an event.
- Messages are signed when `WEBHOOK_SECRET` is set. A redirect is not followed.
- Hosts on a site they do not run cannot set one. If they ask, a choice from addresses the operator has approved would keep this decision; a free field would not.
