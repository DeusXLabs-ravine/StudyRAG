# Self-hosting the data layer on the VPS (Gate A runbook)

Decision (2026-12-11): run the **Supabase stack on the Desux VPS via Coolify** rather than rewrite
244 `supabase-js` references and build our own auth. The app code does not change: only
`SUPABASE_URL`, the keys and (for the browser) `VITE_SUPABASE_*`. Own auth and plain Postgres stay
deferred until after the sprint. Read `~/.agents/skills/desux-vps/references/vps-runbook.md` before
touching the server.

## 1. Stand up the stack
1. In Coolify add the official **Supabase** one-click service (or the compose from
   <https://supabase.com/docs/guides/self-hosting/docker>) on the VPS. Give it its own domain
   (for example `db.<your-domain>`), HTTPS on.
2. Generate new secrets: `POSTGRES_PASSWORD`, `JWT_SECRET`, then the `ANON_KEY` and
   `SERVICE_ROLE_KEY` JWTs signed with that secret (the Supabase docs have the generator).
3. Configure SMTP for magic-link emails (self-hosted auth sends none without it). Keep the existing
   `supabase-email-templates/`.
4. Set `GOTRUE_SITE_URL` and the redirect allow-list to the app origin and `/auth/callback`.
5. Limit memory for the Supabase containers so a coding agent or a heavy query cannot starve the box.
6. Postgres needs the `vector` extension (the stack image includes it): `create extension if not exists vector;`.

## 2. Move the data
1. Freeze writes (maintenance banner) at an agreed time, outside school hours.
2. From the hosted project, dump data and schema:
   `pg_dump "$HOSTED_DB_URL" --no-owner --no-privileges -Fc -f studyrag.dump`
   Include the `auth` schema users: `pg_dump "$HOSTED_DB_URL" --schema=auth --data-only -Fc -f auth.dump`.
3. Restore into the new Postgres: `pg_restore --no-owner --dbname "$NEW_DB_URL" studyrag.dump`, then
   the auth dump (users, identities). Do this first on **staging** and time it.
4. Apply any migrations not in the dump (`backend/migrations/20261211_*.sql`, `20261212_*.sql`) with
   `backend/migrations/run.js` or `psql`.
5. Storage buckets: copy objects (documents) across with the S3 API or `supabase storage cp`.
6. Check row counts per table against the hosted project before cutover.

## 3. Cut over
1. Set on the app: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STUDENT_AUTH_SECRET`, and build the
   frontend with the new `VITE_SUPABASE_URL` and anon key (a frontend rebuild is required).
2. Redeploy; hit `/api/health`; sign in with email, sign in as a PIN student, run one quiz.
3. Keep the hosted project read-only for two weeks as the rollback path (swap the env back and redeploy).

## 4. Gate A checklist (all must be ticked before a real school is onboarded)
- [ ] Nightly backup running and alerting (`ops/backup/README.md` section 1).
- [ ] WAL archiving proven with a marker-row test (section 2 there).
- [ ] One passing timed restore drill on a clean machine (`restore-drill.sh`, RESULT PASS, under 3600 s).
- [ ] `node backend/scripts/tenant-pentest.js` against staging: RESULT PASS with all controls green.
- [ ] `node backend/scripts/load-test.js --students 300` against staging: RESULT PASS.
- [ ] Region decided from the Lagos latency measurement (`docs/ops/latency-check.ps1`).
- [ ] `STUDENT_AUTH_SECRET` stored in the password manager (losing it locks every PIN student out).
- [ ] Paid Gemini key with a hard monthly limit, `AI_MONTHLY_BUDGET_USD` and `AI_USER_MONTHLY_CAP_USD` set.

## 4a. What the first staging run found (2026-12-11, OVH Sydney 4 vCPU, shared with Coolify)
Applied: base schema and migrations `20261211` to `20261213` were applied cleanly on Postgres 17.
Pen test: 28 probes, PASS on every run. Load test, 300 students at concurrency 100, single-process
backend, fresh database: 0 errors, but p95 login about 3.4 s, start 2.5 s and submit 2.0 s against the
1.5 s target. Gate A's load-test box therefore stays **unticked**. Retest on a box that is not shared.

Settings that mattered (copy these into the production stack):
- **gotrue**: set `GOTRUE_DB_MAX_POOL_SIZE` (10). With no cap it opened enough connections to hit
  Postgres `max_connections` (100) and logins failed with 502 and "Invalid or expired token".
  Also raise `GOTRUE_RATE_LIMIT_TOKEN_REFRESH` and `GOTRUE_RATE_LIMIT_SIGN_IN_SIGN_UPS`; their
  per-IP defaults throttle a whole school behind one connection.
- **Postgres**: the db container needs the Supabase `webhooks.sql` init script mounted, or startup fails
  with "role supabase_functions_admin does not exist". A restore scratch server must use the same
  `shared_preload_libraries` as the source (`pg_net` etc.).
- **Bind everything to 127.0.0.1** (gateway, Postgres, backend) and put Traefik/Coolify in front.
- **Username space**: each first-name+initial pair has about 9,990 usernames. Repeated synthetic load
  tests with identical names exhaust it ("Could not generate a unique username"); reset the staging DB
  between load-test series.

Resolved: the 4-worker cluster showed intermittent socket resets ("UND_ERR_SOCKET" on the first roster
import) that single-process mode never did. Cause: the primary's SIGTERM handler killed the workers,
the `exit` handler then respawned them, and the primary only quit after a fixed 5 s timer. A backend
started inside that window was served by the dying generation, which dropped every connection when the
timer fired. A kernel trace (bpftrace on `inet_sock_set_state`) showed the old primary closing the
listener mid-request. `server.js` now stops respawning during shutdown and exits as soon as the last
worker is gone. Verified on staging: old code with a strict teardown wait passed 4/4, fixed code with
no wait passed 3/3 (one overlap run still hit the old code's timer), and two full cluster load tests
ran with 0 errors across 3,000 requests. Lesson for test harnesses: wait for the old primary to exit
before starting the next backend. The latency gate still fails on this box (login p95 about 3.8 s,
CPU-bound on scrypt with Postgres on the same 4 vCPUs); see BLOCKED.md item 3.

WAL archiving and point-in-time recovery: scripted in `ops/backup/wal/` and proven on staging against a
local archive directory (`pitr-drill.sh` PASS, total 8 s on a tiny database). The Supabase image has no
wal-g or pgBackRest on the PATH, so the scripts use Postgres built-ins and the `aws` CLI. Two staging
details: `pg_basebackup` needs a `replication` line in `pg_hba.conf` (the image has none), and the archive
directory sits on the `db-config` volume so it survives a container recreate.

Still to do on a real production Postgres: point archiving at the object-storage bucket (needs the
bucket and credentials), then run the PITR and restore drills from that bucket.

## 5. Known gaps
- The backend uses the service-role key, which bypasses row-level security. Tenant isolation is the
  `school_id` filtering in `backend/src/services/school/schoolService.js` plus the pen-test suite.
  RLS policies are a later hardening step.
- A single VPS is a single point of failure: backups and the restore drill are the mitigation, not high availability.
