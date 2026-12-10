# StudyRAG B2B Pivot Plan v2.1 (hardened)

Date: 2026-12-10. Supersedes `StudyRAG_B2B_Pivot_Plan_2026.pdf` where they differ.
Basis: the original plan; decisions made since (B2C dropped, PR #3; hosting on the OVH VPS only for now; Supabase replaced by self-hosted Postgres and our own auth); two research passes on 2026-12-10: about 14 standard web searches, then a Gemini Deep Research report (conversation `https://gemini.google.com/app/a482dcefa17327ee`).

**Evidence quality.** Both passes are secondary-source research. The Gemini report cites GAID article and schedule numbers, a Lagos calendar, Gemini and DeepSeek prices and WonderNetwork latency readings; none of these were checked against primary documents by us. Items marked **[verify]** need a primary-source check. Items marked **[counsel]** need a Nigerian data-protection lawyer. This is not legal advice.

## 1. What changed since the original plan

| Original assumption | New reality | Consequence |
|---|---|---|
| B2C stays alongside, or is frozen | B2C removed (PR #3, tag `b2c-final`) | One product; no tier logic to maintain |
| Railway + Supabase | OVH VPS only for now (Sydney, 4 vCPU, 8 GB, shared with Coolify), self-hosted Postgres, own auth. Railway parked | We own uptime, backups, patching and auth. Phase 1 grows from "schema" to "schema + auth + hosting" |
| 12-week plan | Not achievable solo with the added infra work | About 16 weeks, aligned to the Lagos term calendar (section 8) |
| Free-key LLM pooling | Paid keys with hard caps | Ledger and caps are Phase 0 |
| Sydney VPS acceptable | Research reports Lagos to Sydney-area round trips of 342 to 433 ms versus 104 ms to London and 120 ms to Frankfurt **[verify by measuring]** | Region is now an open decision (section 7) |

## 2. Findings that change the plan

### 2.1 Data protection is a launch gate
- NDPA 2023 treats everyone under 18 as a child (Child's Rights Act) and requires verifiable parent or guardian consent. Schools are the controllers; we are a processor, bound by a written processing agreement (NDPA s.29; the Gemini report also cites GAID art. 34) **[verify]**.
- GAID took effect 19 Sept 2025 and replaced the 2019 NDPR.
- **Registration (Gemini report, citing GAID Schedule 7 and legal commentary) [verify, counsel]:** an entity is a data controller or processor of major importance if it handles more than 200 data subjects in six months, offers commercial ICT services that store others' personal data, or works in a priority sector such as education. So both the schools and StudyRAG qualify. Reported tiers:

| Entity | Tier | Registration fee | Annual compliance audit return |
|---|---|---|---|
| Private secondary schools | Ordinary-High | N10,000 | Exempt at this tier |
| StudyRAG under 1,000 subjects | Ordinary-High | N10,000 | Exempt while in this tier |
| StudyRAG 1,000 to 5,000 subjects | Extra-High (risk) | N100,000 | Required via a licensed DPCO by 31 March |
| StudyRAG over 5,000 subjects | Ultra-High (risk) | N250,000 plus N5,000 per sub-processor | Required, plus international security standards |

  Earlier sources conflicted on the school tier; the Gemini report resolves it to Ordinary-High but is itself secondary. Confirm with counsel and the current NDPC notice.
- **DPO:** every such entity needs one (NDPA s.32). A contracted, part-time DPO is allowed, so a fractional NDPC-certified DPO fits a solo vendor.
- **DPIA:** required before processing high-risk data, including AI that profiles pupils (NDPA s.28, GAID art. 28). The report says it must be signed by a certified DPO and submitted to the NDPC before processing begins **[verify]**.
- **Consent and CSV rosters:** teacher-uploaded rosters of minors need documented guardian consent; routine class administration may rest on the enrolment contract, but optional AI profiling needs explicit consent. **Design rule: import opaque school IDs, class codes and first name or initials only. No emails, birthdates or full names unless the school warrants consent.** Log consent opt-in and withdrawal.
- **Cross-border:** hosting abroad and calling overseas LLM APIs are two separate transfers (NDPA ss.41 to 43, GAID Schedule 5). Document the legal ground for each host and API provider, bind sub-processors to no-training terms, strip identifiers before prompts, and disclose international processing in school privacy notices **[counsel]**.
- **Breach:** processor alerts the school immediately (target a 12 to 24 hour contract SLA); the school notifies the NDPC within 72 hours (s.40). Keep a breach log. Penalties reach the greater of N10,000,000 or 2% of annual gross revenue for major-importance entities.

**Actions (Phase 0):** engage counsel (including our own registration tier); contract a fractional DPO; draft the school DPA with a consent warranty; write the DPIA covering hosting region and LLM providers; define retention and deletion; keep a processing register; build the consent log.

### 2.2 Student data and DeepSeek
DeepSeek is operated from China, the hardest transfer to defend for minors' data, yet it is the cheapest model in the cost model (2.6). **Rule:** DeepSeek is allowed only for teacher-side generation from non-personal material. Student chat, student answers and anything with identifiers go to Gemini or Nebius. Whether pseudonymised short-answer batch marking may use DeepSeek is a **[counsel]** question. Enforce routing by data class in `llmRouter`, never by convention, and log provider per call in the ledger.

### 2.3 Question-bank copyright (Cambridge)
- Cambridge owns its syllabuses, past papers, mark schemes and examiner reports. The Gemini report cites Cambridge Handbook rule L3 against distributing past papers electronically, and says Cambridge cannot permit reproduction of third-party material inside papers (passages, photos, diagrams) even for centres. It found no published licence letting third-party SaaS ingest or index past papers for AI **[verify]**.
- The earlier search found Cambridge's publisher-permission form (cap of 70% per paper, no pre-2016 papers, no multiple-choice, specimen papers or mark schemes) **[verify]**.
- Consumer past-paper sites exist, but tolerance is not a basis for B2B sales; school exams officers bound by Cambridge compliance will reject a vendor that threatens their centre status.

**Rules:** never store, vectorise or display verbatim Cambridge past papers or mark schemes in the shared platform; generate original questions aligned to public syllabus codes, assessment objectives and command words; school-uploaded mocks live in tenant-locked storage under an ownership warranty; every item carries provenance; no Cambridge affiliation claims. Write to Cambridge's copyright team before launch.

### 2.4 Pricing: defensible only if positioned as a specialist
Reference prices (all secondary; confirm with vendors **[verify]**):

| Product | Type | Reported price |
|---|---|---|
| CloudNotte | School management and CBT | from N149 per student per term |
| Nersapp | Results | about N230 per active student |
| SchoolKit | School management | N45k per term up to 200 students; N180k per term up to 1,200 |
| Edunile | School management | N100k per term up to 150; N800k per term up to 2,000 |
| BlueBic | ERP and CBT | from N60k per term for 50 students |
| FlexiSAF | ERP and CBT | from N1,000 per student per term |
| Edves | ERP with AI, IGCSE and A-Level support | quote-based; an older figure of about US$9 per student per year |
| Lena | AI maths tutor | N8,000 per month households; N20,000 per student for schools (term or year unclear) |
| Gradely | AI tutor | from N6,000 per month (families) |
| Tutopiya | IGCSE and A-Level resources | from N173,000 per year |

- Against ERPs, N5,000 to N8,000 per student per term looks expensive. Against specialist AI and exam products and against premium fees it is defensible. Reported annual fees: roughly N2.9M to N15M+ at established British schools, and N31M to N35M at Charterhouse Lagos (single directory source **[verify]**). N6,000 per term is 0.05% to 0.6% of termly tuition.
- **Edves is the direct threat**: it already advertises IGCSE and A-Level item banks and rubric-assisted theory grading inside an ERP. Position as a departmental tool with no ERP migration and deeper per-paper diagnostic and misconception feedback.
- **Pilot pricing:** the original N300,000 per department term (up to 100 students) is N3,000 per student. Do not present it as the standard price. Invoice the pilot as standard value (N6,000 to N8,000 per student) less a one-time Founding Pilot Credit; renewals at per-student rates with a 50-student minimum. Test the real price in interviews before fixing it.
- Original tiers for reference: Essentials N900,000 per year (150 students), Professional N2,000,000 per year (500), about N2,000 and N1,300 per student per term. Revisit after the interviews.

### 2.5 Sales reality
- No published data on school edtech sales-cycle length or default rates in Lagos and Abuja was found. Do not assume one.
- Decision split: proprietor or director holds the budget; principal, heads of department and the Cambridge exams officer gatekeep adoption; the bursar schedules payments.
- Failure modes reported by Nigerian school-software vendors: weak change management and abandonment within weeks without hands-on onboarding; expectation of local WhatsApp and phone support; fee arrears that make bursars delay supplier invoices; connectivity and power interruptions.
- One earlier-found founder report: 14 of 18 early schools defaulted in one term.
- **Terms:** 100% prepayment per term before seats activate, or 50% on day one and 50% at week 4 with automated quota suspension on arrears. Collect by Paystack transfer or USSD (about 1.5% plus N100, capped at N2,000). Optional 15% discount for full-year prepayment. Unpaid accounts go read-only, never deleted. No compute on credit.
- Include a one-hour HOD training and a WhatsApp support line in every pilot.
- Selling starts now, in parallel with the build.

### 2.6 AI cost model (Gemini report; re-run on real ledger data)
Rates in the report **[verify on the official pages]**: Gemini 2.5 Flash-Lite legacy-only; Gemini 3.1 Flash-Lite US$0.25 input, US$1.50 output per million (earliest shutdown notice 7 May 2027, inside Term 3); Gemini 3.5 Flash-Lite US$0.30 input, US$2.50 output; DeepSeek Flash off-peak US$0.15 input and US$0.60 output, peak double; thinking tokens billed as output; batch about 50% off. FX N1,367.69 per US$ (base), N1,477.11 stress.

Per student per term, NGN, base and stress FX:

| Usage | Gemini 3.1 F-L | Gemini 3.5 F-L | DeepSeek peak | DeepSeek off-peak |
|---|---|---|---|---|
| Lean: 60 calls, 70% cache | 56 / 60 | 87 / 94 | 47 / 51 | 24 / 26 |
| Moderate: 120 calls, 70% cache | 155 / 167 | 243 / 262 | 131 / 141 | 66 / 71 |
| Heavy: 240 calls, 50% cache | 531 / 573 | 820 / 886 | 467 / 505 | 234 / 253 |
| Thinking bloat: 240 calls, no cache | 1,068 / 1,154 | 1,626 / 1,756 | 986 / 1,065 | 494 / 533 |

**Reading:** the N300 target holds for lean and moderate use on any model; heavy use passes only on DeepSeek off-peak; unconstrained use fails everywhere. The repo's multi-call pipeline (hybrid retrieval, agentic layer, verification) is the main risk, so measure it. **Rules:** thinking off by default; at least 70% prompt caching on shared syllabus text; per-student termly output-token quota (about 100,000); batch non-urgent marking; because of 2.2, student-facing traffic mostly cannot use the cheapest model, so budget it at Gemini rates. Paystack fees, hosting, backups and support are outside the AI budget. Set the cost gate from pilot ledger data.

### 2.7 Self-hosting risks (VPS)
**Hosting decision (2026-12-10): VPS only for now, no Railway.** Railway stays parked until the on-premise setup is complete; then revisit Railway primary with the VPS as a cold standby restored from off-site backups (a warm standby is not practical: Railway Postgres does not allow outside replication). Until then the single-VPS risks below apply in full.

- **Latency and region (open decision).** The Gemini report cites WonderNetwork readings from Lagos on 10 Dec 2026: London about 104 ms, Frankfurt about 120 ms, nearby Australian cities 342 to 433 ms (Sydney itself was not in the table). That adds roughly one second of connection setup per fresh connection. **Action:** measure from a Lagos connection to the Sydney VPS before deciding. If confirmed, the options are a new VPS in an EU region (London or Frankfurt, at OVH or elsewhere) for production, with the Sydney box as dev, staging and backup restore target; or CDN-fronted static assets plus aggressive caching. **Measured 2026-12-10 from the developer's machine** with `docs/ops/latency-check.ps1` (3 samples, TCP connect to port 443, median): Sydney VPS 367 ms, AWS Sydney 383 ms, London 111 ms, Paris 113 ms, Frankfurt 120 ms, Cape Town 68 ms. A fresh HTTPS load took about 1.2 s to the VPS versus 0.34 s to London. This matches the report's direction. It is one machine at one time, so repeat from school networks and mobile data (20 or more samples, evening peak) before deciding. An EU host also helps the transfer story but does not remove the duty to document it **[counsel]**.
- **EU VPS option (web research only; nothing ordered or changed) [verify at the OVH order page]:**
  - Cost: a plan matching the current box (4 vCores, 8 GB) is listed around US$8.50 a month, with other pages showing different specs and prices (a 6 vCore, 12 GB plan at US$12.32). Budget about EUR 8 to 12 a month plus VAT, and a few dollars a month for R2 backup storage. OVH reported VPS and cloud price rises of about 9% to 11% from April 2026.
  - Location: the datacentre is chosen at order time and cannot be changed later, so the Sydney box cannot be moved. Whether London or Frankfurt is offered for VPS was not confirmed.
  - Backups: OVH's free backup is daily, kept 24 hours and not customisable; the paid option keeps 7 days in the same datacentre. Neither replaces WAL archiving to off-site R2.
  - Move plan: order and harden the EU VPS; add it to the existing Coolify as a second server over SSH (confirm multi-server support on our version); deploy Postgres with pgvector and the app there with WAL archiving to R2; do a timed restore onto the Sydney box; cut over by DNS with a low TTL. Keep the Sydney box as staging and the restore target. The move is cheap because no production data exists on the new stack yet.
- **Single point of failure:** auth, student records and pgvector on one box. A runaway HNSW index build can exhaust RAM. Give Postgres explicit memory limits, separate from Coolify and other apps.
- **Backups, targets:** RPO at most 15 minutes, RTO at most 60 minutes. Use continuous WAL archiving with PITR (pgBackRest or WAL-G; one source says pgBackRest is unmaintained, so check) plus weekly full and daily incremental physical backups to an off-site S3-compatible bucket with separate credentials and the encryption key stored off the server. Set `archive_timeout` and alert within 15 minutes on archive errors or missed backups. `pg_dump` alone is not enough (no PITR, no roles).
- **Restore drills:** timed restore to a separate host before any school onboards, then every 90 days, validating pgvector indexes, row counts and login.
- **Security:** own auth means we own hashing (argon2), throttling, lockout, resets, sessions and audit logs. Private network for the database; automatic security updates.
- **Access control:** with PostgREST gone, tenancy is enforced in Express. Require a school-scoped query helper as the only path to tenant tables, row-level security as a second layer, and CI tests that fail on any cross-tenant read.
- **Capacity:** load-test 300 concurrent students sitting one exam.

### 2.8 Product hardening for Nigerian schools
- Student accounts without email: teacher-created, username plus PIN, teacher-driven resets, CSV import with dry-run preview (pseudonymised per 2.1).
- Connectivity and power: exam runner autosaves locally and on the server, resumes after drops, uses server time, never loses a submitted attempt.
- Teacher approves everything before students see it; approved items are versioned.
- Exam integrity: randomised order, per-student timing, one active attempt, attempt log. Claim a low-stakes CBT, not proctored exams.
- Printable reports stay in scope.
- Existing assets (quiz, exam, adaptive, analytics) work now; demo them to teachers on the current build.

## 3. Scope (unchanged core)
Build: Teacher Assessment Studio with a school-private approved question bank; auto-graded CBT with targeted remediation; class mastery dashboard with intervention list and PDF reports.
Not yet: ERP, parent portal, lesson-plan copilot, primary, Google Classroom sync, any return of B2C or voice features.

## 4. Phases (solo, dated to the Lagos calendar)

**Phase 0 (11 Dec 2026 to 8 Jan 2027, during Term 1 close and the break):**
- Merge PR #3. Usage ledger and caps; paid keys with hard monthly limits; routing by data class.
- Counsel and fractional DPO engaged; DPA, DPIA and consent log drafted.
- Sales: 40-school list; 15 interviews as teachers return; demos on the current build; test the N5,000 to N8,000 price.
- Measure Lagos latency to the Sydney VPS; decide region.
- Draft backup design on a throwaway host.

**Phase 1 (11 Jan to about 19 Feb 2027, Term 2 first half): platform**
- Postgres plus pgvector; migrate off `supabase-js`. Sizing: 244 `supabase` references in 26 files in `backend/src` after PR #3 (heaviest `vectorStore.js` 28, `moduleGenerator.js` 22, `adaptiveLearningService.js` 18, `sharedResearchCache.js` 18). Six weeks is already tight alongside auth, tenancy and backups; cut features before cutting this.
- Own auth, roles, pseudonymised roster import; school-scoped query helper and cross-tenant tests.
- PITR backups with a passed, timed restore drill. Staging.
- **Gate A (platform):** restore drill passed, cross-tenant tests green, region decided.

**Phase 2 (about 22 Feb to 16 Apr 2027): pilot MVP**
- Assessment Studio, approval flow, CBT runner, remediation, dashboard, PDF reports; original AO-tagged item bank for 3 to 4 subjects.
- Load test at 300 concurrent students. Closed teacher alpha with one friendly department on fake or consented data.
- **Revised (see section 9):** the 1 March to 16 April revision sprint is now the first paid offer, run as a service-led pilot on the current app, not skipped (section 9). The platform work in Phase 1 continues in parallel and serves the Term 3 pilot.

**Phase 3 (3 May to 30 Jul 2027, Term 3): paid pilot**
- 3 to 5 schools, one or two departments each, Year 10 (IGCSE year 1) and Year 12 (AS) only. Written exams run 26 Apr to 11 Jun, so Year 11 and Year 13 are unavailable.
- Second restore drill in June.

**Phase 4 (August to mid-September 2027):** review gates, close full-price per-student contracts before September resumption; upgrade NDPC tier if nearing 1,000 data subjects.

## 5. Gates and kill criteria
- **Legal gate (before any real student data, target before Phase 3 onboarding):** registration filed, DPO contracted, DPIA signed and filed, school DPA signed with consent warranty, transfer records done, zero verbatim Cambridge content.
- **Platform gate (A above):** passed restore drill, cross-tenant tests green, p50 round trip from Lagos acceptable (the report suggests under 130 ms; set our own after measurement).
- **Cost gate:** simulated 100-student load projects at or under N200 per student per term; fail above N250.
- **Commercial gate:** signed pilot order at the per-student list price with credit shown, at least 50% prepaid, HOD trained, support channel live. No credit deployments.
- **Demand gate:** at least 3 schools committed (paid or written intent) before Phase 2 starts. Under 2 after 15 interviews: stop and revisit offer, buyer or segment.
- **Scale gate (target late July 2027):** at least 70% weekly active completion, measured AI cost at or under N300, school-hours uptime at least 99.5%, at least one school signs full-price renewal for September.
- **Stop or change course if:** cost is above 2x target after optimisation, a cross-tenant leak is found, or fewer than 2 pilots convert.

## 6. Risk register (ranked)

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| 1 | NDPA/GAID breach on minors' data and cross-border flows | Severe (fines to N10M or 2% of revenue) | DPO, DPIA, DPA, pseudonymised imports, consent log, provider routing, counsel |
| 2 | Cambridge copyright claim or centre backlash | Severe | Original items only, private banks, provenance, written query to Cambridge |
| 3 | VPS outage, data loss or poor latency | High | PITR to off-site, timed drills, memory limits, region decision from measured latency |
| 4 | Cross-tenant data leak (own auth, no PostgREST) | Severe | School-scoped helper, RLS, CI tests, pen test before pilot |
| 5 | AI cost and FX overrun | Medium | Ledger, quotas, non-thinking default, caching, batch, dual provider; avoid models with near shutdown dates |
| 6 | Pilot price anchored at N3,000; school arrears | Medium | Show list price with credit; prepayment; read-only on arrears |
| 7 | Solo overload, rushed launch, teacher churn | High | Phase gates; cut scope (reports, then dashboard depth) before security or backups; local WhatsApp support; training |
| 8 | Edves already sells IGCSE items inside an ERP | Medium | Departmental, no-migration positioning; deeper diagnostics |
| 9 | Model price or deprecation changes | Medium | Provider abstraction in `llmRouter`; recheck prices monthly |
| 10 | Naira depreciation | Medium | Naira pricing with annual review clause; margin buffer |

## 7. Decisions still needed
1. **Production region.** Measure from Lagos, then choose between the Sydney VPS (with CDN) and a new EU VPS. This changes the hosting decision recorded above, so it is yours to make.
2. ~~Solo or team~~ Decided: small team (section 9).
3. Counsel and DPO: who, by when.
4. Whether student-facing traffic may ever use DeepSeek under pseudonymisation.
5. Final sprint price after the first 5 to 10 school conversations (starting point in section 9).
6. Cambridge IGCSE and AS/A-Level only for the pilot (assumed yes).

## 8. Calendar (Lagos 2026/27 harmonised calendar per the Gemini report **[verify with each school; Abuja via FCT]**)
Schools call September to December first term, January to April second term, late April to July third term. Name terms by month when talking to schools.

| Window | Lagos calendar | Cambridge 2027 | Use |
|---|---|---|---|
| to 18 Dec 2026 | Term 1 ends | May/June entries closed | Book January demos with HODs |
| 21 Dec to 8 Jan | Break | Nov results 14 Jan | Phase 0 |
| 11 Jan to 19 Feb | Term 2, first half | Entry deadline Feb | Phase 1; no cold launch |
| 22 to 26 Feb | Mid-term break | Practicals from March | Teacher onboarding prep |
| 1 Mar to 16 Apr | Term 2, second half (31 days; Eid 10 to 11 Mar; Easter 26 to 29 Mar) | Revision | Phase 2 build and alpha |
| 19 to 30 Apr | Easter break | Written exams start 26 Apr | Convert alpha feedback; lock Term 3 contracts |
| 3 May to 30 Jul | Term 3 (57 days; Eid 17 to 18 May; mid-term 14 to 18 Jun) | Written exams to 11 Jun; results mid-Aug | Phase 3 pilot, Y10 and Y12 |
| Aug to mid-Sep | Long vacation | Oct/Nov entries about mid-Aug | Phase 4 contracts |

Charterhouse and other British schools may shift half-term and Easter dates slightly.

## 9. Business decisions (founder interview, 2026-12-10)

**Situation as stated:** no school demand evidence yet; small team (engineering, sales and outreach, support and onboarding; no Cambridge curriculum expert); first revenue needed within about 3 months, enough to part-pay the team; direct access to some heads and teachers plus parents' networks; willing to deliver a hands-on service before the product is self-serve.

**What this changes**
- The original first paid pilot (3 May 2027) is later than the runway. The only paid window before then is the Term 2 revision sprint, 1 March to 16 April 2027.
- **First offer: Revision Sprint Pilot.** A service-led pilot on the current app (quiz, exam, adaptive practice and analytics already exist). The team handles setup by hand: accounts, uploads, question review, a mock-exam and a diagnostic report per department. Year 10 and Year 12 first; Year 11 and Year 13 are sitting exams from 26 April.
- **Starting price:** N300,000 per department (up to 100 students), shown as a list value of N600,000 less a founding credit, 50% paid on signing. Additional department in the same school N200,000. Hold the price until the first 5 to 10 conversations, then fix it. Not lower: a department's students pay N1M to N5M per term in fees, and a low price anchors renewals.
- **Revenue reality:** 3 schools with 2 departments each is about N1.8M (roughly US$1,300). This proves demand and covers running costs; it does not fund salaries. Part-paying the team needs roughly 8 to 10 schools, a higher-priced service tier, or other income meanwhile.
- **Quality control without a curriculum role:** partner-school teachers review questions, in return for free access and a visible credit. One named teacher signs off each question bank before students see it.
- **Parent and head access:** use it for introductions and for the first five conversations, with the aim of 3 signed sprint pilots by 15 February.

**Sprint minimum that must work (scope with the team this week)**
- Teacher-created student accounts without email. The current app signs students in through Supabase (likely email). Smallest fix: teacher-issued username and PIN or magic links, with pseudonymised rosters.
- A teacher approval step before students see questions.
- A per-department results view and a printable report.
- Legal minimum before any real student data: signed school DPA with a guardian-consent warranty, DPO contact, no verbatim Cambridge content. Counsel review is still needed.

**Sprint go/no-go:** at least 3 signed (50% paid) by 15 February, otherwise do not run the sprint and use March for the closed alpha instead.

## 10. Sources
Method: a standard web-search pass plus a Gemini Deep Research report, both secondary.
- Gemini Deep Research report: https://gemini.google.com/app/a482dcefa17327ee (browser sign-in required; cites WonderNetwork Lagos latency tables, Edunile calendar and pricing, GAID Schedule 7, Cambridge Handbook, KofaStudy fees, Gemini and DeepSeek pricing pages).
- NDPC GAID 2025: https://ndpc.gov.ng/wp-content/uploads/2025/07/NDP-ACT-GAID-2025-MARCH-20TH.pdf
- NDPC registration guidance: https://ndpc.gov.ng/Files/registration.pdf and https://kpmg.com/ng/en/insights/2024/03/nigeria-data-protection-commissions-guidance-notice-on-registration-of-data-processors-controllers-of-major-importance.html
- GAID commentary: https://privacymatters.dlapiper.com/2025/06/nigeria-ndpc-issues-gaid-key-compliance-insights/
- Cross-border: https://aln.africa/?p=7017 and https://www.legal500.com/developments/thought-leadership/cross-border-data-transfers-an-overview-of-legal-requirements-and-compliance-mechanisms-in-nigeria/
- Child data: https://aluko-oyebode.com/insights/child-data-protection-in-nigeria/
- Cambridge copyright guidance: https://cambridgeinternational.org/Images/714683-application-copyright-guidance.docx and form https://www.cambridgeinternational.org/Images/714682-application-copyright-form.docx
- Cambridge AI policy for content creators: https://www.cambridge.org/authorhub/application/files/7617/2743/0832/AI_Policy_for_Content_Creators.pdf
- Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing
- DeepSeek API pricing: https://api-docs.deepseek.com/quick_start/pricing
- School software pricing: https://nairametrics.com/2026/08/19/top-5-school-management-systems-in-nigeria-what-schools-get-for-their-money/ and https://www.headteacher.ng/best-school-management-software-nigeria-2026/
- Lena: https://nextcapital.substack.com/p/lena-goes-to-school and https://techpoint.africa/feature/lena-gamifying-the-classroom/
- Exchange rate: https://www.withinnigeria.com/2026/12/07/dollar-to-naira-today-december-7-2026-naira-weakens-to-%E2%82%A61385-57-officially-as-black-market-rate-climbs-past-%E2%82%A61470/
- Lagos latency: https://wondernetwork.com/pings/Lagos (per the Gemini report)
- Backups: https://pgbackrest.org/user-guide.html
