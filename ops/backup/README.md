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
Not scripted: it has to be done on the production Postgres and proven there.
1. Choose pgBackRest or wal-g, pointed at the same bucket under a `wal/` prefix.
2. In `postgresql.conf`: `wal_level=replica`, `archive_mode=on`,
   `archive_command='<tool> archive-push %p'`, `archive_timeout=300` (forces a segment
   at least every 5 minutes so the gap stays under 15).
3. Take a base backup weekly; keep WAL back to the oldest base backup you retain.
4. Prove it: write a marker row, wait 6 minutes, restore to a point just after it into a
   scratch server with `recovery_target_time`, and check the row exists.
5. Alert when the newest archived WAL segment is older than 10 minutes.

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
