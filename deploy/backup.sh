#!/usr/bin/env bash
# Backs up an instance, and proves that a backup can be restored. It stays beside compose.yaml and .env:
#
#   ./backup.sh                 takes a backup of the running site into a directory under backups/
#   ./backup.sh check           restores the newest backup into a throwaway copy, and says what came back
#   ./backup.sh check <backup>  the same, of the one named
#
# Taking one only reads the site, which stays up. The copy a check starts cannot act as the site: it
# has no way out to the internet, no published port, and none of the site's settings, so it sends
# nobody anything and never opens a bucket. It is removed at the end, pass or fail. Anything that goes
# wrong is said, and exits with a status other than 0, which cron reports.
# docs/operator/upgrade-backup.md, "Backups", has the rest, and how to restore over a real site.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
cd "$here"
# Everything written here holds the site's secrets and its guests' details.
umask 077

fail() { echo "$*" >&2; exit 1; }
size_of() { du -h "$1" | cut -f1; }

# The site's running container of a service; nothing where the site does not run.
container() { docker compose ps --quiet "$1" </dev/null 2>/dev/null | head -n 1 || true; }

take() {
  [ -f compose.yaml ] && [ -f .env ] || fail "Run this from the directory that holds compose.yaml and .env, with backup.sh in it."
  local app db
  app="$(container app)"
  db="$(container db)"
  [ -n "$app" ] && [ -n "$db" ] || fail "The site is not running here. Start it with: docker compose up -d --wait"

  local storage uploads
  storage="$(docker compose exec -T app sh -c 'echo "${STORAGE_BACKEND:-local}"' </dev/null)"
  uploads="$(docker compose exec -T app sh -c 'echo "${UPLOADS_DIR:-uploads}"' </dev/null)"
  if [ "$storage" = local ] && [ "$uploads" != uploads ] && [ "$uploads" != /app/uploads ]; then
    fail "UPLOADS_DIR is $uploads, which this script does not know how to back up. Take the backup by hand (docs/operator/upgrade-backup.md)."
  fi

  local name
  name="backups/$(date +%Y-%m-%d-%H%M%S)"
  mkdir -p backups
  # It has its own name only once it is whole, so a backup cut short is never taken for one.
  making="$here/$name.unfinished"
  mkdir "$making"
  trap 'rm -rf "$making"' EXIT

  # The database first: a picture added between the two is then only an extra file.
  echo "Backing up the database"
  docker compose exec -T db pg_dump -U openinvites -d openinvites --format=custom </dev/null >"$making/openinvites.dump"
  if [ "$storage" = local ]; then
    echo "Backing up the pictures"
    # A picture deleted while they are read makes tar complain, so they are read again.
    local try=1
    until docker compose exec -T app tar -C /app -czf - uploads </dev/null >"$making/uploads.tar.gz"; do
      [ "$try" -lt 3 ] || fail "The pictures could not be read whole."
      try=$((try + 1))
      echo "Trying the pictures again"
    done
  fi

  # What a fresh machine needs beside them.
  local file
  for file in .env compose.yaml compose.override.yaml Caddyfile backup.sh; do
    if [ -f "$file" ]; then cp "$file" "$making/"; fi
  done
  {
    echo "Taken: $(date)"
    echo "Image: $(docker inspect --format '{{.Config.Image}}' "$app")"
    echo "Pictures: $storage"
  } >"$making/about.txt"
  (cd "$making" && find . -type f ! -name SHA256SUMS -exec sha256sum {} + >SHA256SUMS)

  mv "$making" "$here/$name"
  trap - EXIT
  echo "Backed up into $name: $(size_of "$name")"
  if [ "$storage" != local ]; then echo "The pictures are in your bucket, which this does not back up."; fi
  echo "Prove that it restores with: ./backup.sh check $name"
  echo "Then keep a copy off this machine. It holds the site's secrets and its guests' details."
}

check() {
  local backup="${1:-}"
  if [ -z "$backup" ]; then
    # Named for the time they were taken, so the last by name is the newest.
    backup="$(find backups -mindepth 2 -maxdepth 2 -name SHA256SUMS ! -path '*.unfinished/*' 2>/dev/null | sort | tail -n 1)"
    [ -n "$backup" ] || fail "There is no backup in backups/ yet. Take one with: ./backup.sh"
    backup="$(dirname "$backup")"
  fi
  [ -d "$backup" ] && [ -f "$backup/SHA256SUMS" ] || fail "$backup is not a backup this script took."
  echo "Checking $backup"
  backup="$(cd "$backup" && pwd)"
  (cd "$backup" && sha256sum --check --quiet SHA256SUMS) || fail "A file in it is not as it was when the backup was taken."

  # The release the site runs now, or, on a machine without it, the one the backup was taken on.
  local app db image postgres
  app="$(container app)"
  db="$(container db)"
  image="${OPENINVITES_IMAGE:-}"
  if [ -z "$image" ] && [ -n "$app" ]; then image="$(docker inspect --format '{{.Image}}' "$app")"; fi
  if [ -z "$image" ]; then image="$(sed -n 's/^Image: //p' "$backup/about.txt")"; fi
  if [ -n "$db" ]; then
    postgres="$(docker inspect --format '{{.Config.Image}}' "$db")"
  else
    postgres="$(sed -n 's/^ *image: *\(postgres:[^ ]*\).*/\1/p' "$backup/compose.yaml" | head -n 1)"
  fi
  [ -n "$image" ] && [ -n "$postgres" ] || fail "Which images to check it with could not be found. Name the app's: OPENINVITES_IMAGE=... ./backup.sh check"

  copy="$(mktemp -d)"
  project="openinvites-check-$$"
  trap 'on_copy down --volumes --remove-orphans >/dev/null 2>&1 || true; rm -rf "$copy"' EXIT
  # An internal network has no way out, so nothing the copy does can reach anybody.
  cat >"$copy/compose.yaml" <<YAML
services:
  app:
    image: "$image"
    environment:
      DATABASE_URL: postgres://openinvites:check@db:5432/openinvites
      BASE_URL: http://localhost
      AUTH_SECRET: a-copy-nobody-signs-in-to-and-that-is-removed
    volumes: ["uploads:/app/uploads"]
  db:
    image: "$postgres"
    environment: { POSTGRES_USER: openinvites, POSTGRES_PASSWORD: check, POSTGRES_DB: openinvites }
    volumes: ["db-data:/var/lib/postgresql"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U openinvites -d openinvites"]
      interval: 2s
      retries: 60
volumes: { db-data: {}, uploads: {} }
networks: { default: { internal: true } }
YAML

  echo "Restoring the database into a throwaway copy"
  on_copy up --detach --wait db </dev/null >/dev/null 2>&1 || { on_copy logs db >&2; fail "The copy's database did not start."; }
  on_copy exec -T db pg_restore -U openinvites -d openinvites --no-owner --exit-on-error <"$backup/openinvites.dump" || fail "The database could not be restored."
  local pictures=--no-pictures
  if [ -f "$backup/uploads.tar.gz" ]; then
    pictures=
    echo "Restoring the pictures"
    on_copy run --rm --no-deps -T --entrypoint tar app -C /app -xzf - <"$backup/uploads.tar.gz" 2>/dev/null || fail "The pictures could not be restored."
  fi
  echo "Starting the copy"
  on_copy up --detach --wait --wait-timeout 180 </dev/null >/dev/null 2>&1 || { on_copy logs app >&2; fail "The site did not start on this backup."; }
  # shellcheck disable=SC2086 # Empty, it is no argument at all.
  on_copy exec -T app node scripts/check-restored.mjs $pictures </dev/null || fail "This backup is not whole. Take another, and check that one."
  if [ -n "$pictures" ]; then echo "Its pictures are in your bucket, which was not looked at."; fi
  echo "This backup restores."
}

on_copy() { docker compose --project-name "$project" --project-directory "$copy" --file "$copy/compose.yaml" "$@"; }

case "${1:-}" in
  "") take ;;
  check) check "${2:-}" ;;
  *) fail "Usage: ./backup.sh, or ./backup.sh check [backup]" ;;
esac
