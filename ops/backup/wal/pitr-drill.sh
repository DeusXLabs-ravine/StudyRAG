#!/usr/bin/env bash
# Point-in-time recovery drill. Proves that base backup + archived WAL can rebuild the database
# to a chosen moment: a row written before the target must exist, a row written after it must not.
#
# Run as the postgres OS user on a host or container that has the Postgres server binaries
# (pg_basebackup, pg_ctl, psql) and the same server major version as the source. It starts a
# throwaway server on a private port with no network listener and deletes it afterwards.
#
# Required:
#   SOURCE_CONN          libpq URL or conninfo of the source, a role with REPLICATION (superuser is fine)
#   WAL_ARCHIVE_DIR      or BACKUP_BUCKET (+ S3_ENDPOINT): where archive-wal.sh writes
# Optional:
#   SCRATCH_DIR          working directory (default: new temp dir, removed at the end; KEEP=1 keeps it)
#   SCRATCH_PORT         default 55432
#   SCRATCH_PSQL_USER    role to connect to the scratch server as (default postgres)
#   PG_START_OPTS        extra server options, e.g. "-c config_file=/etc/postgresql/postgresql.conf"
#                        (the scratch server must use the same shared_preload_libraries as the source)
#   RTO_SECONDS          budget to compare the restore time against (default 3600)
#
# The drill writes two small rows into schema ops_drill on the SOURCE (not exposed by PostgREST).
set -euo pipefail

: "${SOURCE_CONN:?set SOURCE_CONN}"
if [ -z "${WAL_ARCHIVE_DIR:-}" ] && [ -z "${BACKUP_BUCKET:-}" ]; then
  echo "set WAL_ARCHIVE_DIR or BACKUP_BUCKET" >&2; exit 2
fi
export WAL_ARCHIVE_DIR="${WAL_ARCHIVE_DIR:-}" BACKUP_BUCKET="${BACKUP_BUCKET:-}" S3_ENDPOINT="${S3_ENDPOINT:-}"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${SCRATCH_PORT:-55432}"
SUSER="${SCRATCH_PSQL_USER:-postgres}"
RTO="${RTO_SECONDS:-3600}"
CREATED_SCRATCH=0
if [ -z "${SCRATCH_DIR:-}" ]; then SCRATCH_DIR="$(mktemp -d)"; CREATED_SCRATCH=1; fi
DATA="$SCRATCH_DIR/data"
RESULT=FAIL

cleanup() {
  pg_ctl -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  if [ "${KEEP:-0}" != 1 ] && [ "$CREATED_SCRATCH" = 1 ]; then rm -rf "$SCRATCH_DIR"; fi
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; echo "RESULT FAIL"; exit 1; }
q()  { psql "$SOURCE_CONN" -v ON_ERROR_STOP=1 -X -At -c "$1"; }
sq() { psql -h "$SCRATCH_DIR" -p "$PORT" -U "$SUSER" -d postgres -v ON_ERROR_STOP=1 -X -At -c "$1"; }

# Force the current segment out and wait until the archiver has stored it.
switch_and_wait() {
  local seg last
  seg=$(q "select pg_walfile_name(pg_current_wal_insert_lsn())")
  q "select pg_switch_wal()" >/dev/null
  for _ in $(seq 1 120); do
    last=$(q "select coalesce(last_archived_wal, '') from pg_stat_archiver")
    if [[ "$last" > "$seg" || "$last" == "$seg" ]]; then return 0; fi
    sleep 1
  done
  fail "segment $seg was not archived within 120 s (check pg_stat_archiver.last_failed_wal)"
}

START=$(date +%s)
echo "== base backup"
mkdir -p "$DATA" && chmod 700 "$DATA"
pg_basebackup -d "$SOURCE_CONN" -D "$DATA" -Fp -X none -c fast

echo "== write marker rows on the source"
TAG=$(date +%s)
q "create schema if not exists ops_drill"
q "create table if not exists ops_drill.pitr (id bigserial primary key, note text not null, at timestamptz not null default clock_timestamp())"
q "insert into ops_drill.pitr(note) values ('before-$TAG')"
switch_and_wait
sleep 2
TARGET=$(q "select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'")
sleep 2
q "insert into ops_drill.pitr(note) values ('after-$TAG')"
switch_and_wait
echo "target time: $TARGET"

echo "== recover into scratch server (port $PORT)"
{
  echo "restore_command = '$HERE/restore-wal.sh %f %p'"
  echo "recovery_target_time = '$TARGET'"
  echo "recovery_target_action = 'promote'"
} >> "$DATA/postgresql.auto.conf"
touch "$DATA/recovery.signal"
RSTART=$(date +%s)
# shellcheck disable=SC2086
pg_ctl -D "$DATA" -w -t 600 -l "$SCRATCH_DIR/pg.log" \
  -o "${PG_START_OPTS:-} -c data_directory=$DATA -c port=$PORT -c listen_addresses= -c unix_socket_directories=$SCRATCH_DIR -c archive_mode=off -c max_wal_senders=0" \
  start >/dev/null || { tail -20 "$SCRATCH_DIR/pg.log" >&2; fail "scratch server did not start"; }

for _ in $(seq 1 300); do
  # Errors are expected until recovery finishes and the server accepts connections.
  [ "$(sq 'select pg_is_in_recovery()' 2>/dev/null)" = f ] && break
  sleep 1
done
[ "$(sq 'select pg_is_in_recovery()')" = f ] || fail "recovery did not finish"
RSECS=$(( $(date +%s) - RSTART ))

BEFORE=$(sq "select count(*) from ops_drill.pitr where note = 'before-$TAG'")
AFTER=$(sq "select count(*) from ops_drill.pitr where note = 'after-$TAG'")
TOTAL=$(( $(date +%s) - START ))
echo "before-target row present: $BEFORE (want 1)"
echo "after-target row present:  $AFTER (want 0)"
echo "recovery seconds: $RSECS   total seconds: $TOTAL   RTO budget: $RTO"

if [ "$BEFORE" = 1 ] && [ "$AFTER" = 0 ] && [ "$TOTAL" -le "$RTO" ]; then RESULT=PASS; fi
echo "RESULT $RESULT"
[ "$RESULT" = PASS ]
