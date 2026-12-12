# Blocked items (as of 2026-12-12)

Each item: what is blocked, what was tried, what unblocks it.

## 1. Paid Gemini key and hard spend limit
- Tried: AI Studio in Chrome. The `studyRAG` key is on the free tier, and Google says free-tier content is used to improve its products, so it must not carry school data.
- Blocked: paid billing needs a Google Cloud Billing account, terms acceptance and a card. An agent cannot do those.
- Unblocks: owner enables billing, then sets `AI_MONTHLY_BUDGET_USD` and `AI_USER_MONTHLY_CAP_USD` and a hard cap in AI Studio.

## 2. WAL archiving and a restore drill from object storage
- Done: restore drill with a local dump (PASS, 1 s, mechanics only). WAL archiving scripts and a point-in-time recovery drill in `ops/backup/wal/`, proven on staging against a local archive directory (PASS; failure and catch-up behaviour tested). See `ops/backup/README.md`.
- Blocked: the bucket path (`aws s3 cp`) and the production Postgres settings are untested. Needs an object-storage bucket (R2/B2, different provider and region from the VPS) with credentials, and the production Postgres.
- Unblocks: bucket and credentials created and stored outside the repo. Then set the archive settings on production, run `wal/pitr-drill.sh` and `restore-drill.sh` against the bucket, and schedule `wal/wal-lag-check.sh`.

## 3. Load-test latency gate (p95 under 1.5 s at 300 students)
- Tried: 3 clean runs on the shared staging VPS: 0 errors, p95 login 3.4 s, start 2.5 s, submit 2.0 s. See `docs/ops/self-hosting-supabase.md` section 4a.
- Blocked: the box also runs Coolify and the load generator, so the numbers are not a fair test.
- Unblocks: a dedicated test machine, or a quiet window on a larger VPS.

## 4. Lagos latency test
- Needs a network in Lagos. Script: `docs/ops/latency-check.ps1`. Decides the production region.

## 5. People and legal
- Lawyer and data protection officer, 3 signed pilots by 15 February, partner-teacher question banks (teacher-written only, no Cambridge copyright), `STUDENT_AUTH_SECRET` stored in a password manager.

## 6. Cleanup that needs the owner's say
- `video/` and `AuthKey_F23UK4MQWF.p8` sit untracked in the working tree. If the Apple key was ever pushed anywhere, revoke it in the Apple developer account.
