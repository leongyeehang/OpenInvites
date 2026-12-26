# OpenInvites 0.12.0

Draft of the GitHub release note for tag v0.12.0, for the maintainer to paste when the release is
published (docs/releasing.md). Nothing here is tagged or published yet.

**A backup you can trust.** This release is for whoever runs the site.

## For operators

**One command takes a backup.** `./backup.sh`, beside `compose.yaml`, keeps the database, the
pictures, your settings and the deployment files in one directory, with a checksum of each. The site
stays up.

**Another proves that it restores.** `./backup.sh check` restores a backup into a throwaway copy of
your site, starts it, and says how many hosts, events and replies came back and whether every picture
and video is there. The copy has no way out to the internet and none of your settings, so it sends
nobody anything, and it is removed at the end.

With pictures in an S3 bucket, back the bucket up with its provider's own tools: the script does not.

## Upgrading

Nothing in your database changes. The deployment files gain one, `backup.sh`: fetch it as in
[Backups](../../docs/operator/upgrade-backup.md#backups).
