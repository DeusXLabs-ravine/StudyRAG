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

## 5. Known gaps
- The backend uses the service-role key, which bypasses row-level security. Tenant isolation is the
  `school_id` filtering in `backend/src/services/school/schoolService.js` plus the pen-test suite.
  RLS policies are a later hardening step.
- A single VPS is a single point of failure: backups and the restore drill are the mitigation, not high availability.
