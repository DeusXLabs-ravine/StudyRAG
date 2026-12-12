# Backups and restore drills

Targets (pivot plan section 2.7): **RPO under 15 minutes, RTO under 60 minutes.**
Nightly dumps alone give a 24 h RPO. The 15-minute target needs WAL archiving
(below). Until that is proven, treat the real RPO as 24 hours and say so to schools.

## 1. Nightly logical backup
`pg-backup.sh` dumps (custom format), checks the archive is readable, writes a
checksum and manifest, uploads to S3-compatible storage (Cloudflare R2, Backblaze B2
or OVH Object Storage; keep it in a **different provider and region** from the VPS),
then prunes to 7 daily + 4 weekly.

Coolify scheduled task (daily, 02:00 Africa/Lagos):

    bash ops/backup/pg-backup.sh

Env: `DATABASE_URL`, `BACKUP_BUCKET`, `S3_ENDPOINT`, AWS credentials
(`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`). Needs `pg_dump`, `pg_restore`,
`aws`, `node` in the job image. A non-zero exit must alert you; set that up before relying on it.

Local check without uploading: `BACKUP_DRY_RUN=1 bash ops/backup/pg-backup.sh`.

## 2. WAL archiving for point-in-time recovery (needed for the 15 min RPO)
Scripts in `ops/backup/wal/` use only Postgres built-ins and the `aws` CLI (no wal-g or
pgBackRest). They write to a directory (`WAL_ARCHIVE_DIR`) or, when that is unset, to
`s3://$BACKUP_BUCKET/wal/` with the same `BACKUP_BUCKET`, `S3_ENDPOINT` and AWS credentials as
`pg-backup.sh`. Proven on staging with a directory; the bucket path is the same code with one
`aws s3 cp`, but it is **not yet proven against a real bucket**.

1. Copy `ops/backup/wal/` onto the Postgres host or into the container (for example under
   `/etc/postgresql-custom/wal/`, which survives recreate) and make the scripts executable.
2. Settings (`ALTER SYSTEM` or the custom conf; `archive_mode` and `max_wal_senders` need a restart):
   `wal_level=replica` (or `logical`), `archive_mode=on`, `max_wal_senders=5`, `archive_timeout=300`
   (forces a segment at least every 5 minutes so the gap stays under 15), and
   `archive_command='BACKUP_BUCKET=... S3_ENDPOINT=... /path/wal/archive-wal.sh %p %f'`
   (use `WAL_ARCHIVE_DIR=/path` instead for a directory). Keep credentials in the environment of the
   Postgres process, never in the command text.
3. The base backup comes from `pg_basebackup`, which needs a replication entry in `pg_hba.conf` for the
   backup role (for example `local replication <role> trust` on the host, or a password rule).
   Take one weekly; keep WAL back to the oldest base backup you retain.
4. Alert: run `wal/wal-lag-check.sh` every 5 minutes (Coolify scheduled task); a non-zero exit means
   the newest archived segment is older than `WAL_MAX_AGE_SECONDS` (default 600) or missing.
   Also watch `pg_stat_archiver.failed_count`.
5. Prove it (monthly, and before go-live) with `wal/pitr-drill.sh`, run as the postgres user next to
   the server binaries. It takes a base backup, writes a row, notes a target time, writes a second
   row, recovers a throwaway server to the target time from the archive, and passes only if the first
   row exists and the second does not. See its header for variables. It writes two rows to schema
   `ops_drill` on the source.

Failure behaviour, tested on staging: with the archive directory unwritable, `archive-wal.sh` exits
non-zero, Postgres keeps the segment and `pg_stat_archiver.failed_count` rises; once permissions were
restored the archiver caught up on its own in about a minute and the lag check passed again.

## 3. Restore drill (monthly, and before each go-live)
`restore-drill.sh` downloads the newest backup, verifies its checksum, restores it into a
throwaway database on a **scratch** Postgres server, counts rows in key tables, and reports
elapsed time against the RTO and backup age against the RPO. It prints `RESULT PASS` or `FAIL`.

    DRILL_DATABASE_URL=postgres://admin:...@scratch-host:5432/postgres \
    BACKUP_BUCKET=... S3_ENDPOINT=... bash ops/backup/restore-drill.sh

To test the script itself with a local dump: `LOCAL_DUMP=./x.dump DRILL_DATABASE_URL=... bash ops/backup/restore-drill.sh`.

Gate A needs one passing, **timed** drill on a clean machine, not on the production server.
A second drill is due in June 2027.

### Drill log (append one row per drill)
| Date | Backup used | Restore seconds | Backup age | Result | Who | Notes |
|---|---|---|---|---|---|---|
| 2026-12-11 | Fresh `pg_dump -Fc` of the staging DB (1.2 MB, 2 schools, 908 members, 900 attempts) | 1 | 0 s | PASS | Claude, staging VPS | Mechanics only: scratch container on the same VPS, tiny data set, local dump, not a bucket download. It proves the dump/restore path works (the scratch server needs the same `shared_preload_libraries` as the source, or `pg_restore` fails on `pg_net`). It does NOT prove the 60 minute RTO at production size or from object storage. Repeat on a clean machine with real data volume before Gate A. |
| 2026-12-12 | PITR drill (`wal/pitr-drill.sh`): base backup + archived WAL, recover to a target time | 8 total (recovery under 1) | 0 s | PASS | Claude, staging VPS | Archive to a local directory inside the staging db container, scratch server in the same container, tiny data set. Marker row before the target present, row after it absent. Does NOT prove archiving to a real bucket, WAL volume at production size, or the 60 minute RTO. |
