#!/usr/bin/env bash
# Logical backup of the StudyRAG database to S3-compatible storage.
#
# Required env:
#   DATABASE_URL        postgres connection string (use the direct/non-pooled one)
#   BACKUP_BUCKET       bucket name
# Optional env:
#   BACKUP_PREFIX       key prefix (default: studyrag/)
#   S3_ENDPOINT         e.g. https://<account>.r2.cloudflarestorage.com (R2, B2, OVH)
#   KEEP_DAILY / KEEP_WEEKLY   retention (default 7 / 4)
#   BACKUP_DRY_RUN=1    dump and checksum locally, skip upload and pruning
#
# Exit codes: 0 ok, non-zero on any failure (so Coolify/cron can alert).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"
PREFIX="${BACKUP_PREFIX:-studyrag/}"
KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RETENTION_JS="${HERE}/../../backend/scripts/lib/retention.js"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
NAME="studyrag-${STAMP}.dump"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

S3_ARGS=()
[ -n "${S3_ENDPOINT:-}" ] && S3_ARGS+=(--endpoint-url "$S3_ENDPOINT")

echo "[backup] dumping to ${NAME}"
START=$(date +%s)
# Custom format is compressed and restorable with pg_restore (selective, parallel).
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$WORK/$NAME"
SIZE=$(wc -c < "$WORK/$NAME" | tr -d ' ')
[ "$SIZE" -gt 1024 ] || { echo "[backup] dump suspiciously small (${SIZE} bytes)" >&2; exit 1; }

# Verify the archive is readable before trusting it.
pg_restore --list "$WORK/$NAME" > /dev/null

( cd "$WORK" && sha256sum "$NAME" > "$NAME.sha256" )
cat > "$WORK/$NAME.json" <<EOF
{"name":"$NAME","createdAt":"$STAMP","bytes":$SIZE,"sha256":"$(cut -d' ' -f1 "$WORK/$NAME.sha256")","seconds":$(( $(date +%s) - START ))}
EOF

if [ "${BACKUP_DRY_RUN:-0}" = "1" ]; then
  echo "[backup] dry run: ${NAME} ${SIZE} bytes, not uploaded"
  exit 0
fi

for f in "$NAME" "$NAME.sha256" "$NAME.json"; do
  aws s3 cp "${S3_ARGS[@]}" "$WORK/$f" "s3://${BACKUP_BUCKET}/${PREFIX}${f}" --only-show-errors
done
echo "[backup] uploaded ${NAME} (${SIZE} bytes)"

# Prune: keep newest per day (KEEP_DAILY) and per ISO week (KEEP_WEEKLY).
KEYS="$(aws s3 ls "${S3_ARGS[@]}" "s3://${BACKUP_BUCKET}/${PREFIX}" | awk '{print $4}' | grep -E '^studyrag-.*\.dump$' || true)"
if [ -n "$KEYS" ]; then
  echo "$KEYS" | node "$RETENTION_JS" --daily "$KEEP_DAILY" --weekly "$KEEP_WEEKLY" | while read -r old; do
    [ -n "$old" ] || continue
    echo "[backup] pruning ${old}"
    for ext in "" ".sha256" ".json"; do
      aws s3 rm "${S3_ARGS[@]}" "s3://${BACKUP_BUCKET}/${PREFIX}${old}${ext}" --only-show-errors || true
    done
  done
fi
echo "[backup] done"
