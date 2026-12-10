#!/usr/bin/env bash
# Timed restore drill: restore the newest backup into a throwaway database and
# check it against the recovery targets. Run monthly and before each go-live.
#
# Required env:
#   BACKUP_BUCKET
#   DRILL_DATABASE_URL   admin connection to a scratch Postgres server (NOT production);
#                        the script creates and drops its own database there.
# Optional env:
#   BACKUP_PREFIX (studyrag/), S3_ENDPOINT, RTO_SECONDS (3600), RPO_SECONDS (86400 for dumps)
#   LOCAL_DUMP=/path/file.dump   skip S3, restore this file (testing the drill itself)
#
# Output ends with RESULT PASS|FAIL. Exit 0 only on PASS. Append the output to the drill log.
set -euo pipefail

: "${DRILL_DATABASE_URL:?DRILL_DATABASE_URL is required}"
PREFIX="${BACKUP_PREFIX:-studyrag/}"
RTO="${RTO_SECONDS:-3600}"
RPO="${RPO_SECONDS:-86400}"
DB="restore_drill_$(date -u +%Y%m%d%H%M%S)"
WORK="$(mktemp -d)"
S3_ARGS=()
[ -n "${S3_ENDPOINT:-}" ] && S3_ARGS+=(--endpoint-url "$S3_ENDPOINT")

cleanup() { psql "$DRILL_DATABASE_URL" -qc "DROP DATABASE IF EXISTS \"$DB\"" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

START=$(date +%s)
if [ -n "${LOCAL_DUMP:-}" ]; then
  cp "$LOCAL_DUMP" "$WORK/latest.dump"
  AGE=0
else
  : "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"
  LATEST="$(aws s3 ls "${S3_ARGS[@]}" "s3://${BACKUP_BUCKET}/${PREFIX}" | awk '{print $4}' | grep -E '^studyrag-.*\.dump$' | sort | tail -n1)"
  [ -n "$LATEST" ] || { echo "no backups found"; echo "RESULT FAIL"; exit 1; }
  echo "[drill] latest backup: $LATEST"
  aws s3 cp "${S3_ARGS[@]}" "s3://${BACKUP_BUCKET}/${PREFIX}${LATEST}" "$WORK/latest.dump" --only-show-errors
  aws s3 cp "${S3_ARGS[@]}" "s3://${BACKUP_BUCKET}/${PREFIX}${LATEST}.sha256" "$WORK/latest.sha256" --only-show-errors
  EXPECT="$(cut -d' ' -f1 "$WORK/latest.sha256")"
  ACTUAL="$(sha256sum "$WORK/latest.dump" | cut -d' ' -f1)"
  [ "$EXPECT" = "$ACTUAL" ] || { echo "checksum mismatch"; echo "RESULT FAIL"; exit 1; }
  TS="${LATEST#studyrag-}"; TS="${TS%.dump}"
  BACKUP_EPOCH=$(date -u -d "${TS:0:4}-${TS:4:2}-${TS:6:2} ${TS:9:2}:${TS:11:2}:${TS:13:2}" +%s)
  AGE=$(( $(date +%s) - BACKUP_EPOCH ))
fi

psql "$DRILL_DATABASE_URL" -qc "CREATE DATABASE \"$DB\""
DRILL_URL="${DRILL_DATABASE_URL%/*}/$DB"
# pgvector and friends must exist on the scratch server; errors on owner/role objects are expected.
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$DRILL_URL" "$WORK/latest.dump" || {
  echo "pg_restore reported errors"; echo "RESULT FAIL"; exit 1; }

echo "[drill] sanity counts"
FAILED=0
for t in schools school_members question_banks quiz_sessions documents; do
  n=$(psql "$DRILL_URL" -Atc "SELECT count(*) FROM public.${t}" 2>/dev/null || echo "MISSING")
  echo "  ${t}: ${n}"
  [ "$n" = "MISSING" ] && FAILED=1
done

ELAPSED=$(( $(date +%s) - START ))
echo "[drill] restore time: ${ELAPSED}s (RTO target ${RTO}s)"
echo "[drill] backup age:   ${AGE}s (RPO target ${RPO}s)"
[ "$ELAPSED" -le "$RTO" ] || { echo "RTO exceeded"; FAILED=1; }
[ "$AGE" -le "$RPO" ] || { echo "RPO exceeded (backup too old)"; FAILED=1; }
if [ "$FAILED" -eq 0 ]; then echo "RESULT PASS"; else echo "RESULT FAIL"; exit 1; fi
