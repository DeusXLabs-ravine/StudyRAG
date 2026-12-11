# Blocked items (as of 2026-12-12)

Each item: what is blocked, what was tried, what unblocks it.

## 1. Paid Gemini key and hard spend limit
- Tried: AI Studio in Chrome. The `studyRAG` key is on the free tier, and Google says free-tier content is used to improve its products, so it must not carry school data.
- Blocked: paid billing needs a Google Cloud Billing account, terms acceptance and a card. An agent cannot do those.
- Unblocks: owner enables billing, then sets `AI_MONTHLY_BUDGET_USD` and `AI_USER_MONTHLY_CAP_USD` and a hard cap in AI Studio.

## 2. WAL archiving and a restore drill from object storage
- Tried: restore drill with a local dump on the staging VPS (PASS, 1 s, 1.2 MB, mechanics only). See `ops/backup/README.md`.
- Blocked: needs the production Postgres and an object-storage bucket (R2/B2, different provider and region from the VPS) with credentials.
- Unblocks: bucket and credentials created and stored outside the repo.

## 3. Load-test latency gate (p95 under 1.5 s at 300 students)
- Tried: 3 clean runs on the shared staging VPS: 0 errors, p95 login 3.4 s, start 2.5 s, submit 2.0 s. See `docs/ops/self-hosting-supabase.md` section 4a.
- Blocked: the box also runs Coolify and the load generator, so the numbers are not a fair test.
- Unblocks: a dedicated test machine, or a quiet window on a larger VPS.

## 4. Cluster-mode socket reset (open bug)
- Symptom: with 4 workers, the first roster import intermittently dies with a socket reset about 2.5 s in and the listener disappears. Single-process mode never did.
- Tried and ruled out: pen test side effects, leftover ssh sessions, startup timing and worker gating, `SCHED_NONE`, close/signal hooks, `NODE_DEBUG`. Attaching strace to the primary did not work.
- Unblocks: a quiet machine to reproduce, then strace or eBPF on the primary.

## 5. Lagos latency test
- Needs a network in Lagos. Script: `docs/ops/latency-check.ps1`. Decides the production region.

## 6. People and legal
- Lawyer and data protection officer, 3 signed pilots by 15 February, partner-teacher question banks (teacher-written only, no Cambridge copyright), `STUDENT_AUTH_SECRET` stored in a password manager.

## 7. Cleanup that needs the owner's say
- `video/` and `AuthKey_F23UK4MQWF.p8` sit untracked in the working tree. If the Apple key was ever pushed anywhere, revoke it in the Apple developer account.
