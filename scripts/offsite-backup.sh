#!/usr/bin/env bash
# Copies the WMS database dumps OFF this server (audit finding O01): the backup sidecar writes them to ./backups on the
# same disk as the database, so losing the server would lose both. This script uploads every new dump (and its sha256)
# to a PRIVATE Supabase Storage bucket and prunes old copies there.
#
# Runs on the HOST from cron (hourly is fine: it only uploads what is not there yet):
#   40 * * * * /bin/bash $HOME/wms/scripts/offsite-backup.sh >> $HOME/.wms_watchdog_state/offsite.log 2>&1
#
# Configuration (read from the production env file, never printed):
#   BACKUP_OFFSITE_URL / BACKUP_OFFSITE_KEY   storage project URL and SECRET key (default: SAE_SUPABASE_URL / SAE_SUPABASE_KEY)
#   BACKUP_OFFSITE_BUCKET                     default wms-respaldos (created private if missing)
#   BACKUP_OFFSITE_KEEP_RECENT                newest dumps always kept (default 8 = two days at one every 6 h)
#   BACKUP_OFFSITE_KEEP_DAILY_DAYS            beyond those, the first dump of each day is kept this many days (default 14)
#
# Restore from the off-site copy: scripts/offsite-backup.sh --fetch <name.dump> <dir>  then scripts/restore.sh <dir>/<name.dump>
set -euo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

ROOT="${WMS_ROOT:-$HOME/wms}"
ENV_FILE="${WMS_ENV_FILE:-$ROOT/.env.production}"
DIR="${WMS_BACKUP_DIR:-$ROOT/backups}"
STATE="${WMS_STATE_DIR:-$HOME/.wms_watchdog_state}"
mkdir -p "$STATE"

# values are read one by one (the env file is docker-compose syntax, not shell: never `source` it)
val() { { grep -E "^$1=" "$ENV_FILE" 2>/dev/null || true; } | tail -1 | cut -d= -f2- | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
first() { for n in "$@"; do v="$(val "$n")"; if [ -n "$v" ]; then printf '%s' "$v"; return 0; fi; done; return 0; }

URL="$(first BACKUP_OFFSITE_URL SAE_SUPABASE_URL)"; URL="${URL%/}"
KEY="$(first BACKUP_OFFSITE_KEY SAE_SUPABASE_KEY)"
BUCKET="$(first BACKUP_OFFSITE_BUCKET)"; BUCKET="${BUCKET:-wms-respaldos}"
KEEP_RECENT="$(first BACKUP_OFFSITE_KEEP_RECENT)"; KEEP_RECENT="${KEEP_RECENT:-8}"
KEEP_DAILY_DAYS="$(first BACKUP_OFFSITE_KEEP_DAILY_DAYS)"; KEEP_DAILY_DAYS="${KEEP_DAILY_DAYS:-14}"
[ -n "$URL" ] && [ -n "$KEY" ] || { echo "[offsite] $(date -u +%FT%TZ) no storage URL/key configured"; exit 2; }

api() { curl -sS --max-time "${TMO:-120}" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" "$@"; }
log() { echo "[offsite] $(date -u +%FT%TZ) $*"; }

remote_list() { # name<TAB>size, sorted by name
  TMO=60 api -X POST "$URL/storage/v1/object/list/$BUCKET" -H 'Content-Type: application/json' \
    -d '{"prefix":"","limit":1000,"sortBy":{"column":"name","order":"asc"}}' |
    jq -r 'if type == "array" then .[] | select(.id != null) | [.name, (.metadata.size // 0 | tostring)] | @tsv else error("list failed: \(.)") end'
}

if [ "${1:-}" = "--list" ]; then remote_list; exit 0; fi
if [ "${1:-}" = "--fetch" ]; then
  name="${2:?usage: --fetch <name.dump> <dir>}"; out="${3:-.}"; mkdir -p "$out"
  TMO=600 api --fail -o "$out/$name" "$URL/storage/v1/object/$BUCKET/$name"
  TMO=60 api --fail -o "$out/$name.sha256.remote" "$URL/storage/v1/object/$BUCKET/$name.sha256"
  want="$(cut -d' ' -f1 "$out/$name.sha256.remote")"; got="$(sha256sum "$out/$name" | cut -d' ' -f1)"; rm -f "$out/$name.sha256.remote"
  [ "$want" = "$got" ] || { log "CHECKSUM MISMATCH for $name"; exit 1; }
  log "fetched $out/$name (sha256 ok)"; exit 0
fi

# 1) the bucket exists and is private
code="$(TMO=30 api -o /dev/null -w '%{http_code}' "$URL/storage/v1/bucket/$BUCKET")"
if [ "$code" != "200" ]; then
  TMO=30 api --fail -o /dev/null -X POST "$URL/storage/v1/bucket" -H 'Content-Type: application/json' -d "{\"id\":\"$BUCKET\",\"name\":\"$BUCKET\",\"public\":false}"
  log "created private bucket $BUCKET"
fi
[ "$(TMO=30 api "$URL/storage/v1/bucket/$BUCKET" | jq -r '.public')" = "false" ] || { log "bucket $BUCKET is PUBLIC: refusing to upload"; exit 3; }

# 2) upload what is not there yet (the two newest dumps: a missed run catches up)
remote="$(remote_list)"
uploaded=0
for f in $(ls -1 "$DIR"/wms-*.dump 2>/dev/null | sort | tail -2); do
  name="$(basename "$f")"; size="$(wc -c < "$f" | tr -d ' ')"
  [ -f "$f.sha256" ] || continue                                  # still being written
  if printf '%s\n' "$remote" | grep -q "^$name	$size$"; then continue; fi
  # the .sha256 was written inside the backup container (its path is /backups/…): compare the digest, not the path
  [ "$(cut -d' ' -f1 "$f.sha256")" = "$(sha256sum "$f" | cut -d' ' -f1)" ] || { log "local checksum FAILED for $name: not uploaded"; exit 4; }
  TMO=900 api --fail -o /dev/null -X POST "$URL/storage/v1/object/$BUCKET/$name" -H 'Content-Type: application/octet-stream' -H 'x-upsert: true' --data-binary "@$f"
  TMO=60 api --fail -o /dev/null -X POST "$URL/storage/v1/object/$BUCKET/$name.sha256" -H 'Content-Type: text/plain' -H 'x-upsert: true' --data-binary "@$f.sha256"
  uploaded=$((uploaded + 1))
  log "uploaded $name ($size bytes)"
done

# 3) the newest local dump is really there, complete
remote="$(remote_list)"
newest="$(ls -1 "$DIR"/wms-*.dump 2>/dev/null | sort | tail -1)"
[ -n "$newest" ] || { log "no local dumps in $DIR"; exit 5; }
nname="$(basename "$newest")"; nsize="$(wc -c < "$newest" | tr -d ' ')"
printf '%s\n' "$remote" | grep -q "^$nname	$nsize$" || { log "VERIFY FAILED: $nname ($nsize bytes) is not in the bucket with that size"; exit 6; }

# 4) retention in the bucket: the newest KEEP_RECENT, then the first dump of each day for KEEP_DAILY_DAYS days
dumps="$(printf '%s\n' "$remote" | cut -f1 | grep -E '^wms-[0-9]{8}T[0-9]{6}Z\.dump$' | sort || true)"
total="$(printf '%s\n' "$dumps" | grep -c . || true)"
cutoff="$(date -u -d "-$KEEP_DAILY_DAYS days" +%Y%m%d)"
del=()
if [ "$total" -gt "$KEEP_RECENT" ]; then
  seen_day=""
  while IFS= read -r d; do
    [ -n "$d" ] || continue
    day="${d:4:8}"
    if [ "$day" \< "$cutoff" ] || [ "$day" = "$seen_day" ]; then del+=("$d" "$d.sha256"); else seen_day="$day"; fi
  done < <(printf '%s\n' "$dumps" | head -n "$((total - KEEP_RECENT))")
fi
if [ "${#del[@]}" -gt 0 ]; then
  body="$(printf '%s\n' "${del[@]}" | jq -R . | jq -sc '{prefixes: .}')"
  TMO=60 api --fail -o /dev/null -X DELETE "$URL/storage/v1/object/$BUCKET" -H 'Content-Type: application/json' -d "$body"
  log "pruned $(( ${#del[@]} / 2 )) old dump(s) from the bucket"
fi

kept="$(( total - ${#del[@]} / 2 ))"
printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$nname" "$nsize" > "$STATE/offsite_last_ok"
[ "$uploaded" -gt 0 ] && log "ok: $kept dump(s) off-site, newest $nname" || true
