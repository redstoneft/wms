#!/usr/bin/env bash
# WMS watchdog (audit finding O03): nobody was told when the SAE sync failed for days. Runs on the HOST from cron,
# independent of the application, and posts to the business Discord channel ONCE when something goes wrong and ONCE
# when it recovers (state kept in $STATE, same pattern as ~/.sae_watchdog.sh).
#
#   */10 * * * * /bin/bash $HOME/wms/scripts/wms-watchdog.sh >/dev/null 2>&1
#
# Checks: application answers · the four containers run · newest local dump · newest off-site copy · SAE sync per
# entity · ledger reconciliation (balances, pallet locations, negatives) · disk · TLS certificate · HTTP 5xx.
# It cannot report that the whole server is down: that needs a monitor outside this machine.
set -uo pipefail
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

ROOT="${WMS_ROOT:-$HOME/wms}"
STATE="${WMS_STATE_DIR:-$HOME/.wms_watchdog_state}"; mkdir -p "$STATE"
CFG="${OPENCLAW_CFG:-$HOME/.openclaw/openclaw.json}"
# channel: WMS_ALERT_CHANNEL, or the one the SAE watchdog already posts to (kept on the server, not in the repository)
CHANNEL="${WMS_ALERT_CHANNEL:-$(grep -m1 -E '^CANAL=' "$HOME/.sae_watchdog.sh" 2>/dev/null | sed -E 's/^CANAL="?([0-9]+)"?.*/\1/')}"
HEALTH_URL="${WMS_HEALTH_URL:-http://127.0.0.1:8081/api/health/ready}"
PUBLIC_HOST="${WMS_PUBLIC_HOST:-$(grep -E '^ALLOWED_ORIGINS=' "$ROOT/.env.production" 2>/dev/null | cut -d= -f2- | cut -d, -f1 | sed -E 's#^https?://##; s#/.*$##')}"
BACKUP_MAX_H="${WMS_BACKUP_MAX_H:-8}"        # dumps are written every 6 h
SYNC_MAX_MIN="${WMS_SYNC_MAX_MIN:-45}"       # the sync runs every 10 min
# what this installation copies from SAE (purchase orders are off: see SAE_SYNC_ENTITIES in docs/INTEGRATION_SAE.md)
SYNC_ENTITIES="${WMS_SYNC_ENTITIES:-skus customers suppliers customer_orders}"
DISK_MAX_PCT="${WMS_DISK_MAX_PCT:-88}"
CERT_MIN_DAYS="${WMS_CERT_MIN_DAYS:-14}"
DRY="${WMS_WATCHDOG_DRY:-0}"                 # 1 = print instead of posting

TOKEN="$(python3 -c "import json;print(json.load(open('$CFG'))['channels']['discord']['token'])" 2>/dev/null || true)"
post() { # $1 text
  if [ "$DRY" = "1" ] || [ -z "$TOKEN" ] || [ -z "$CHANNEL" ]; then echo "[watchdog] $1"; return 0; fi
  curl -s --max-time 20 -X POST "https://discord.com/api/v10/channels/$CHANNEL/messages" \
    -H "Authorization: Bot $TOKEN" -H "Content-Type: application/json" \
    --data "$(python3 -c 'import json,sys;print(json.dumps({"content":sys.argv[1][:1800]}))' "$1")" >/dev/null
}
sql() { docker exec wms-db psql -U "${WMS_DB_USER:-wms}" -d "${WMS_DB_NAME:-wms}" -tA -c "$1" 2>/dev/null; }

# report <name> <ok|bad> <text when it goes bad> <text when it recovers> [consecutive failures needed, default 1]
report() {
  local name="$1" status="$2" bad="$3" good="$4" need="${5:-1}" flag="$STATE/$1.down" cnt="$STATE/$1.count" n
  if [ "$status" = "bad" ]; then
    n=$(( $(cat "$cnt" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$cnt"
    if [ "$n" -ge "$need" ] && [ ! -f "$flag" ]; then post "🔴 WMS: $bad"; date -u +%FT%TZ > "$flag"; fi
  else
    rm -f "$cnt"
    if [ -f "$flag" ]; then post "🟢 WMS: $good"; rm -f "$flag"; fi
  fi
}
age_h() { # hours since the mtime of $1 (999 when missing)
  [ -e "$1" ] || { echo 999; return; }
  echo $(( ( $(date +%s) - $(stat -c %Y "$1") ) / 3600 ))
}

# 1) the application answers (two misses in a row: a deploy restarts it for a few seconds)
code="$(curl -s -o /dev/null --max-time 15 -w '%{http_code}' "$HEALTH_URL" || true)"
[ "$code" = "200" ] && s=ok || s=bad
report app "$s" "la aplicación no responde (salud = ${code:-sin respuesta}). Los operadores no pueden trabajar." "la aplicación volvió a responder." 2

# 2) containers
down=""
for c in wms-db wms-api wms-web wms-backup; do
  [ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" = "true" ] || down="$down $c"
done
[ -z "$down" ] && s=ok || s=bad
report containers "$s" "contenedor(es) detenido(s):$down." "todos los contenedores están corriendo." 2

# 3) newest local dump
newest="$(ls -1 "$ROOT"/backups/wms-*.dump 2>/dev/null | sort | tail -1)"
h="$(age_h "${newest:-/nonexistent}")"
[ "$h" -le "$BACKUP_MAX_H" ] && s=ok || s=bad
report backup_local "$s" "el último respaldo de la base tiene ${h} h (debe haber uno cada 6 h). Revisar el contenedor wms-backup." "el respaldo de la base volvió a generarse."

# 4) newest off-site copy
h="$(age_h "$STATE/offsite_last_ok")"
[ "$h" -le "$BACKUP_MAX_H" ] && s=ok || s=bad
report backup_offsite "$s" "la copia EXTERNA del respaldo lleva ${h} h sin confirmarse. Si el servidor se pierde, se pierde lo de esas horas. Ver ~/.wms_watchdog_state/offsite.log" "la copia externa del respaldo volvió a confirmarse."

# the database checks only make sense while the database answers
if [ "$(sql 'SELECT 1')" = "1" ]; then
  # 5) SAE sync, per entity
  late="$(sql "SELECT COALESCE(string_agg(entity || ' (' || COALESCE(round(extract(epoch FROM now() - last_ok) / 60)::text || ' min', 'nunca') || ')', ', ' ORDER BY entity), '')
                 FROM (SELECT e.entity, (SELECT max(r.finished_at) FROM integration_runs r WHERE r.entity = e.entity AND r.status = 'OK' AND r.started_at > now() - interval '3 days') AS last_ok
                         FROM unnest(string_to_array('$SYNC_ENTITIES', ' ')) AS e(entity)) x
                WHERE last_ok IS NULL OR last_ok < now() - interval '$SYNC_MAX_MIN minutes'")"
  [ -z "$late" ] && s=ok || s=bad
  report sae_sync "$s" "la sincronización con SAE lleva más de ${SYNC_MAX_MIN} min sin completarse: $late. Los pedidos y productos nuevos de SAE no están entrando." "la sincronización con SAE volvió a completarse."

  # 6) the ledger still adds up
  diffs="$(sql "SELECT (SELECT count(*) FROM inventory_reconcile()) || ' saldo(s), ' || (SELECT count(*) FROM lpn_location_reconcile()) || ' ubicación(es), ' || (SELECT count(*) FROM inventory_balances WHERE qty < 0) || ' negativo(s)'")"
  case "$diffs" in "0 saldo(s), 0 ubicación(es), 0 negativo(s)") s=ok ;; "") s=ok ;; *) s=bad ;; esac
  report reconcile "$s" "EL INVENTARIO NO CUADRA con el libro de movimientos: $diffs. No hacer ajustes hasta revisarlo." "el inventario volvió a cuadrar con el libro de movimientos."
fi

# 7) disk
pct="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
[ "${pct:-0}" -lt "$DISK_MAX_PCT" ] && s=ok || s=bad
report disk "$s" "el disco del servidor está al ${pct} % (límite ${DISK_MAX_PCT} %). Si se llena, la base se detiene." "el disco del servidor bajó a ${pct} %."

# 8) TLS certificate
if [ -n "$PUBLIC_HOST" ]; then
  end="$(echo | openssl s_client -connect 127.0.0.1:443 -servername "$PUBLIC_HOST" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -n "$end" ]; then
    days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
    [ "$days" -ge "$CERT_MIN_DAYS" ] && s=ok || s=bad
    report cert "$s" "el certificado HTTPS vence en ${days} día(s) y no se ha renovado solo." "el certificado HTTPS se renovó (${days} días de vigencia)."
  fi
fi

# 9) server errors (HTTP 5xx) in the last 10 minutes
n5="$(docker logs --since 10m wms-api 2>&1 | grep -c '"statusCode":5' || true)"
[ "${n5:-0}" -eq 0 ] && s=ok || s=bad
report http5xx "$s" "${n5} error(es) interno(s) de la aplicación en los últimos 10 min (docker logs wms-api | grep '\"statusCode\":5')." "ya no hay errores internos de la aplicación."

date -u +%FT%TZ > "$STATE/last_run"
