#!/usr/bin/env bash
# Postgres restore_command target:  restore_command = '/path/restore-wal.sh %f %p'
# Same destination variables as archive-wal.sh. A missing segment must exit non-zero:
# that is how Postgres learns it has replayed everything that was archived.
set -euo pipefail

NAME="${1:?usage: restore-wal.sh <file> <path>}"
DEST="${2:?usage: restore-wal.sh <file> <path>}"

if [ -n "${WAL_ARCHIVE_DIR:-}" ]; then
  cp "$WAL_ARCHIVE_DIR/$NAME" "$DEST"
else
  : "${BACKUP_BUCKET:?set WAL_ARCHIVE_DIR or BACKUP_BUCKET}"
  EXTRA=()
  [ -n "${S3_ENDPOINT:-}" ] && EXTRA+=(--endpoint-url "$S3_ENDPOINT")
  aws s3 cp --only-show-errors "${EXTRA[@]}" "s3://$BACKUP_BUCKET/wal/$NAME" "$DEST"
fi
