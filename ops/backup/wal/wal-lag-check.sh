#!/usr/bin/env bash
# Alert check: exit 1 when the newest archived WAL segment is older than WAL_MAX_AGE_SECONDS
# (default 600 = 10 minutes) or when there is none. Run it from cron / a Coolify scheduled
# task every 5 minutes and alert on a non-zero exit.
#
# With archive_timeout=300 Postgres switches segments at least every 5 minutes, but only when
# there was WAL activity since the last switch. A completely idle database can look stale;
# the checkpoint record written every checkpoint_timeout (5 min default) normally prevents it.
set -euo pipefail

MAX_AGE="${WAL_MAX_AGE_SECONDS:-600}"
NOW=$(date +%s)

if [ -n "${WAL_ARCHIVE_DIR:-}" ]; then
  NEWEST=0
  while IFS= read -r f; do
    m=$(stat -c %Y "$f")
    [ "$m" -gt "$NEWEST" ] && NEWEST=$m
  done < <(find "$WAL_ARCHIVE_DIR" -maxdepth 1 -type f -regex '.*/[0-9A-F]\{24\}')
else
  : "${BACKUP_BUCKET:?set WAL_ARCHIVE_DIR or BACKUP_BUCKET}"
  EXTRA=()
  [ -n "${S3_ENDPOINT:-}" ] && EXTRA+=(--endpoint-url "$S3_ENDPOINT")
  LAST=$(aws s3api list-objects-v2 "${EXTRA[@]}" --bucket "$BACKUP_BUCKET" --prefix wal/ \
    --query 'sort_by(Contents[?!ends_with(Key, `.history`) && !ends_with(Key, `.backup`)], &LastModified)[-1].LastModified' \
    --output text 2>/dev/null || echo None)
  if [ "$LAST" = "None" ] || [ -z "$LAST" ]; then NEWEST=0; else NEWEST=$(date -d "$LAST" +%s); fi
fi

if [ "$NEWEST" -eq 0 ]; then
  echo "WAL LAG: no archived segment found" >&2
  exit 1
fi
AGE=$((NOW - NEWEST))
if [ "$AGE" -gt "$MAX_AGE" ]; then
  echo "WAL LAG: newest archived segment is ${AGE}s old (limit ${MAX_AGE}s)" >&2
  exit 1
fi
echo "WAL OK: newest archived segment is ${AGE}s old (limit ${MAX_AGE}s)"
