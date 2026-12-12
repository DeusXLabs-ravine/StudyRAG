#!/usr/bin/env bash
# Postgres archive_command target:  archive_command = '/path/archive-wal.sh %p %f'
#
# Destination (first match wins):
#   WAL_ARCHIVE_DIR            local or mounted directory (staging, drills)
#   BACKUP_BUCKET [S3_ENDPOINT] s3://$BACKUP_BUCKET/wal/<segment> via the aws CLI
#                              (same variables and credentials as pg-backup.sh)
#
# Exit 0 only when the segment is safely stored. Any other exit makes Postgres keep the
# segment and retry, so a failing archive shows up in pg_stat_archiver and in the lag check.
set -euo pipefail

SRC="${1:?usage: archive-wal.sh <path> <file>}"
NAME="${2:?usage: archive-wal.sh <path> <file>}"

if [ -n "${WAL_ARCHIVE_DIR:-}" ]; then
  DEST="$WAL_ARCHIVE_DIR/$NAME"
  if [ -f "$DEST" ]; then
    # Postgres may retry after a crash. Same content is success; different content is an error.
    if cmp -s "$SRC" "$DEST"; then exit 0; fi
    echo "archive-wal: $NAME already archived with different content, refusing to overwrite" >&2
    exit 1
  fi
  TMP="$WAL_ARCHIVE_DIR/.$NAME.tmp.$$"
  trap 'rm -f "$TMP"' EXIT
  cp "$SRC" "$TMP"
  sync "$TMP"
  mv "$TMP" "$DEST"
  sync "$WAL_ARCHIVE_DIR" 2>/dev/null || true
else
  : "${BACKUP_BUCKET:?set WAL_ARCHIVE_DIR or BACKUP_BUCKET}"
  EXTRA=()
  [ -n "${S3_ENDPOINT:-}" ] && EXTRA+=(--endpoint-url "$S3_ENDPOINT")
  if aws s3api head-object "${EXTRA[@]}" --bucket "$BACKUP_BUCKET" --key "wal/$NAME" >/dev/null 2>&1; then
    exit 0
  fi
  aws s3 cp --only-show-errors "${EXTRA[@]}" "$SRC" "s3://$BACKUP_BUCKET/wal/$NAME"
fi
