# StudyRAG B2B Pivot Plan v2 (hardened)

Date: 2026-12-10. Supersedes `StudyRAG_B2B_Pivot_Plan_2026.pdf` where they differ.
Basis: the original plan, the decisions made since (B2C dropped, PR #3; move from Railway to the OVH VPS; Supabase replaced by self-hosted Postgres and our own auth), and desk research done on 2026-12-10.

**Evidence quality.** Research came from web search of secondary sources (law-firm notes, trade press, vendor pages). Items marked **[verify]** conflict between sources or were not confirmed against a primary document. Nothing here is legal advice; items marked **[counsel]** need a Nigerian data-protection lawyer before launch.

## 1. What changed since the original plan

| Original assumption | New reality | Consequence |
|---|---|---|
| B2C stays alongside, or is frozen | B2C removed (PR #3, tag `b2c-final`) | One product; no tier logic to maintain |
| Railway + Supabase | OVH VPS (Sydney, 4 vCPU, 8 GB, shared with Coolify) + self-hosted Postgres + own auth | We now own uptime, backups, security patching and auth. Phase 1 grows from "schema" to "schema + auth + hosting" |
| 12-week plan | Not achievable solo with the added infra work | Revised to about 16 weeks, aligned to the school term calendar (section 8) |
| Free-key LLM pooling | Paid key with hard caps | Ledger and caps are Phase 0, unchanged |

## 2. Findings that change the plan

### 2.1 Data protection is a launch gate, not a footnote
- Nigeria's NDPA 2023 treats everyone under 18 as a child (via the Child's Rights Act) and requires parent or guardian consent plus age/consent verification mechanisms. Schools are controllers; we are a processor holding minors' data.
- The NDPC's GAID took effect 19 Sept 2025 and replaced the 2019 NDPR. Commentary says it classes cross-border transfer as high-risk and expects a DPIA beforehand **[verify against GAID text]**.
- Registration: the NDPC guidance notice lists primary and secondary schools as controllers of major importance. Sources conflict on the tier and fee: one says schools sit in the highest tier, another says the Ordinary High Level tier at N10,000 (the Ultra High tier is N250,000) **[verify, current notice]**. Either way the school must register, and we should expect schools to ask us for compliance evidence.
- Hosting student data in Sydney and sending prompts to overseas model providers are both cross-border transfers. As of the sources found, the NDPC had not published a formal adequacy list or approved transfer instruments, so the fallback is documented safeguards, a DPIA and the Act's exceptions **[counsel]**.

**Vendor-side registration [counsel].** Once StudyRAG holds data for several thousand students across schools, it may itself qualify as a data processor of major importance. That would mean its own NDPC registration, a certified DPO, an initial compliance audit and annual audit returns (duties listed in GAID commentary; thresholds and fees not confirmed). Ask counsel which tier applies to us and when.

**Actions (Phase 0):** engage counsel for a one-time review, including our own registration tier; draft a Data Processing Agreement for schools; write a DPIA covering hosting location and LLM providers; define retention and deletion; appoint a named data protection contact; keep a processing register.

### 2.2 Do not send student data to DeepSeek
DeepSeek's API is operated from China. For minors' data that is the hardest transfer to defend. **Rule:** DeepSeek is allowed only for teacher-side generation from non-personal material (notes to questions). Anything containing student identifiers, answers or chat goes to Gemini or Nebius, with identifiers stripped before the call where possible. Enforce this in `llmRouter` by data class, not by convention, and log the provider per call in the ledger.

### 2.3 Question-bank copyright (Cambridge)
- Cambridge International's rules for third-party reproduction of past papers cap use at 70% of any paper, exclude papers set before 2016, and do not permit multiple-choice papers, specimen papers or mark schemes under any circumstances. Source attribution is required and permission can be withheld **[verify, current form]**.
- Cambridge's content-creator AI policy says Cambridge content should not be put into generative AI tools without the IP owner's permission. It is written for authors, so its reach over us is unclear **[counsel]**.

**Rules for the product:**
1. Generate original questions from the school's own notes and scheme of work. Do not ingest or reproduce past papers or mark schemes into the system.
2. Question banks are private to one school. No cross-school sharing, ever (copyright, and tenant isolation).
3. Tag every question with provenance (generated from which upload, by which teacher, approved by whom).
4. Write a plain-language upload policy: teachers confirm they have the right to use what they upload.
5. Ask Cambridge's copyright team in writing whether school-private AI-generated questions modelled on a syllabus are acceptable, before launch.

### 2.4 Pricing is not the barrier; trust and adoption are
Reference points (all from secondary sources, single-source each **[verify with vendors]**):
- FlexiSAF: free to 50 students, then from about N1,000 per student per term.
- Edunile: from N100,000 per term for up to 150 students, 30-day free pilot.
- Nersapp results service: about N230 per active student.
- A school-software article lists N300, N600 and N1,000 per student plan tiers.
- Lena (AI tutoring for top-end private schools): reported N15,000 to N20,000 per student per term, with a paid trial at N1,000 to N1,500 per student per term. Sources disagree on its prices.
- Target schools charge roughly N0.7M to N5M per term in fees (premium British schools at the high end).

The original PDF prices are N300,000 per term for up to 100 students (pilot), N900,000 per year for up to 150 (Essentials) and N2,000,000 per year for up to 500 (Professional). Per student per term that is N3,000 (pilot), about N2,000 (Essentials, at full seats over three terms) and about N1,300 (Professional). That is cheap against school fees and roughly in line with school software, but well below AI-tutoring comparables. **Do not lower prices. Test higher.** In the interviews, try N5,000 to N8,000 per student per term for premium British schools, and keep the pilot at N300,000 as the entry offer. Revisit after 10 interviews.

### 2.5 Sales reality
- One AI-tutoring startup reports 20 to 25 back-and-forths to close a single school, and each school has its own decision-maker. A school-software founder reported selling to the wrong person and then seeing 14 of 18 schools default because schools struggled to collect fees.
- A 12-week plan that starts selling in week 10 will fail. **Selling starts now**, in parallel with the build.
- Buyer: head of academics or proprietor/principal signs; HODs and teachers drive adoption. Pitch time saved per teacher, not "AI".
- Billing: invoice per term, in advance, by bank transfer or Paystack link. If unpaid, move the school to read-only, never delete data.

### 2.6 AI cost is fine on paper, but measure it
Assumptions at Gemini 2.5 Flash-Lite list prices (US$0.10 per million input tokens, US$0.40 per million output tokens, **[verify, official page]**) and about N1,385 per US$ (official rate, early Dec 2026; the naira lost 2.53% in November, its largest monthly fall of 2026):
- Per student per term: 60 remediation cards (3k in, 0.6k out each) plus 100 chat turns (4k in, 0.5k out each) is about 0.6M input and 0.1M output tokens, about US$0.10, or roughly N140.
- Question generation is a one-off per teacher and negligible.
- The repo's pipeline does several calls per request (hybrid CRAG, agentic layer, verification), and the router can pick larger models. A 3x to 5x multiplier gives N400 to N700, which would breach the N300 target.
- DeepSeek's price list is unclear (older flat rates versus newer peak/off-peak rates in third-party reports). Do not budget on it until checked **[verify]**.

**Action:** the usage ledger records tokens, model, provider and feature per call. Set the go/no-go cost gate from measured pilot data, and cap per school per month.

### 2.7 Self-hosting risks (VPS)
**Hosting decision (2026-12-10): VPS only for now, no Railway.** The Railway service stays parked until the on-premise (VPS) setup is complete. Revisit afterwards: Railway as primary with the VPS as a cold standby restored from off-site backups (a warm standby is not practical because Railway Postgres does not allow outside replication). Until then the single-VPS risks below apply in full, so the backup drill gate is the only protection and cannot be skipped.

- **Single point of failure.** One 8 GB VPS shared with Coolify and other projects. The runbook says an off-server restore has never been tested.
- **Backups.** Use a tool with point-in-time recovery (WAL-G or pgBackRest; one source claims pgBackRest is unmaintained, so confirm current status before choosing) to off-site object storage. Keep the encryption key off the server. Run a restore drill to a separate host and record the measured restore time. **Gate: no school onboards until one drill has passed and been timed.** Monitor the backup job, because backup failures are silent.
- **Latency.** The VPS is in Sydney; expect several hundred milliseconds of round trip from Lagos (estimate, measure it). That is tolerable for generation but hurts the exam runner and the dashboard. Options: put a CDN in front for static assets; measure from Lagos; provision a new VPS in a European region if the numbers are bad. Decide with data in Phase 1.
- **Capacity.** Postgres with pgvector, the API and the embedding index need their own memory limits, separate from Coolify and other apps. Load-test 300 concurrent students sitting one exam.
- **Security.** Own auth means we own password hashing, rate limiting, lockout, session handling and reset flows. Use well-reviewed libraries, hashed credentials (argon2), per-IP and per-account throttling, audit logs, and automatic security updates. Private network for the database; no public database port.
- **Access control.** With Supabase and PostgREST gone, tenancy is enforced only in the Express layer. Require a school-scoped query helper as the only way to touch tenant tables, plus Postgres row-level security as a second layer. Add automated cross-tenant tests that must pass in CI.

### 2.8 Product hardening for Nigerian schools
- **Student accounts.** Many students have no email. Teacher-created accounts, username plus PIN, teacher-driven reset, CSV roster import with duplicate checks and a dry-run preview.
- **Unreliable connectivity and power.** The exam runner must autosave locally and server-side, resume after drops, handle the clock server-side, and never lose a submitted attempt.
- **Teacher in control.** Nothing reaches students unapproved. Approved items are versioned; edits after publish create a new version.
- **Exam integrity.** Randomized order, per-student timing, one active attempt, an attempt log. Keep claims modest: this is a low-stakes CBT, not a proctored exam.
- **Printable reports** stay in scope (heads and parents ask for them), generated server-side.
- **Existing assets.** Quiz, exam, adaptive and analytics already work. Demo them to teachers now using the current build, before any of the new studio exists.

## 3. Scope (unchanged core, tighter edges)
Build: Teacher Assessment Studio plus school-private approved question bank; auto-graded CBT with targeted remediation; class mastery dashboard with intervention list and PDF reports.
Not yet: ERP, full parent portal, lesson-plan copilot, primary, Google Classroom live sync, any return of B2C or voice features.

## 4. Revised phases (solo, about 16 weeks)

**Phase 0 (weeks 1 to 2): foundations and proof of demand**
- Merge PR #3.
- Usage ledger and per-school caps; single paid LLM key with a hard monthly limit; data-class routing (2.2).
- Counsel engaged; DPA and DPIA drafted.
- Sales: 40-school list, 15 interviews, demos on the current build, test the N5,000 to N8,000 price point.
- Check the first backup design on a throwaway host.

**Phase 1 (weeks 3 to 7): platform**
- Postgres plus pgvector on the VPS; migrate data tooling off `supabase-js`. Sizing from the repo after PR #3: 244 `supabase` references across 26 files in `backend/src` (heaviest: `vectorStore.js` 28, `moduleGenerator.js` 22, `adaptiveLearningService.js` 18, `sharedResearchCache.js` 18). Five weeks for this plus auth, tenancy and backups, solo, is tight; treat week 7 as the earliest finish and cut scope elsewhere before extending it.
- Own auth, roles (school admin, teacher, student), roster import.
- Tenancy schema with a school-scoped query helper and cross-tenant tests.
- Backups with a passed, timed restore drill. Staging environment. Latency measured from Lagos.
- Gate: demand proof (below) and backup drill both pass before Phase 2.

**Phase 2 (weeks 8 to 12): pilot MVP**
- Assessment Studio, approval flow, CBT runner, remediation, dashboard, PDF reports.
- Load test at 300 concurrent students.

**Phase 3 (weeks 13 to 16): pilot**
- Three schools, one or two departments each, aligned to a term start. Weekly check-ins with the HOD.

## 5. Gates and kill criteria
- **Before Phase 2:** at least 3 schools signed to a paid pilot or a written letter of intent. If fewer than 2 after 15 interviews, stop building and revisit the offer, buyer or segment.
- **Before any school onboards:** counsel review done, DPA signed by the school, restore drill passed.
- **Pilot success:** measured AI cost per active student per term at or under target (set from Phase 0 data); teacher hours saved reported by teachers; mastery change from first to second assessment; at least 2 of 3 schools willing to pay for the next term.
- **Stop or change course if:** cost per student is more than 2x target after optimisation, or a cross-tenant leak is found, or fewer than 2 pilots convert.

## 6. Risk register

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| Student data breach or cross-tenant leak | Medium | Severe | School-scoped queries, RLS, CI cross-tenant tests, audit logs, pen test before pilot | Eng |
| VPS failure or data loss | Medium | Severe | PITR backups off-site, timed restore drill, monitoring, documented recovery | Eng |
| NDPA non-compliance (children, cross-border, registration) | Medium | High | Counsel, DPA, DPIA, provider routing by data class, retention policy | Founder |
| Question-bank copyright claim | Low to medium | High | Original generation only, private banks, provenance, Cambridge query | Founder |
| AI cost above target | Medium | Medium | Ledger, caps, cheaper model routing, cache, measure in pilot | Eng |
| Slow sales cycle, wrong buyer | High | High | Start selling now, target head of academics, per-term entry pilot | Founder |
| Schools pay late | High | Medium | Term-upfront invoices, read-only grace, small-school pilots | Founder |
| Poor latency or connectivity in schools | Medium | Medium | Measure from Lagos, offline-tolerant runner, CDN, region option | Eng |
| Solo capacity | High | High | Cut scope first (reports, then dashboard depth); never cut security or backups | Founder |
| Naira depreciation vs USD costs | Medium | Medium | Price in naira with an annual review clause; keep margin buffer | Founder |

## 7. Decisions still needed
1. Solo or team (drives the 16-week estimate).
2. Cambridge IGCSE and AS/A-Level only for the pilot (assumed yes).
3. Region for the production VPS after the latency test.
4. Which counsel to engage and by when.
5. Pilot price point to test (N300,000 per term entry is assumed).

## 8. Calendar note
Nigerian schools run three terms a year, with the school year starting in September. Schools call the terms first (September to December), second (January to April) and third (late April to July). Name terms by month with each school, because "second term" is January for them. **[verify school calendars]**

- A build started 10 Dec ends around early April 2027, so the first pilot window is the late-April-to-July term.
- That term overlaps the Cambridge May/June exam series. Year 11 and Year 13 are sitting real exams or have left, so they are poor pilot users.
- **Soft pilot (April to July 2027):** non-exam years only (Y9, Y10, Y12), one department per school, no revenue promise.
- **Main paid pilot: September 2027** (first term), with all year groups.
- January to April 2027: discovery interviews and demos on the existing build.

## 9. Sources used (secondary; check primaries before relying)
Method note: the `/deep-research` skill could not run (its script is missing), and a Gemini web Deep Research attempt returned an error twice. This plan rests on about 14 standard web searches, so every [verify] item should be checked against a primary source.

- NDPC GAID 2025: https://ndpc.gov.ng/wp-content/uploads/2025/07/NDP-ACT-GAID-2025-MARCH-20TH.pdf
- NDPC registration guidance: https://ndpc.gov.ng/Files/registration.pdf and KPMG summary https://kpmg.com/ng/en/insights/2024/03/nigeria-data-protection-commissions-guidance-notice-on-registration-of-data-processors-controllers-of-major-importance.html
- GAID commentary: https://privacymatters.dlapiper.com/2025/06/nigeria-ndpc-issues-gaid-key-compliance-insights/
- Cross-border transfers: https://aln.africa/?p=7017 and https://www.legal500.com/developments/thought-leadership/cross-border-data-transfers-an-overview-of-legal-requirements-and-compliance-mechanisms-in-nigeria/
- Child data: https://aluko-oyebode.com/insights/child-data-protection-in-nigeria/ and https://aln.africa/insight/privacy-please-digital-age-of-consent-for-children-series-6/
- Cambridge copyright guidance: https://cambridgeinternational.org/Images/714683-application-copyright-guidance.docx and form https://www.cambridgeinternational.org/Images/714682-application-copyright-form.docx
- Cambridge AI policy for content creators: https://www.cambridge.org/authorhub/application/files/7617/2743/0832/AI_Policy_for_Content_Creators.pdf
- Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing
- DeepSeek API pricing: https://api-docs.deepseek.com/quick_start/pricing
- School software pricing: https://nairametrics.com/2026/08/19/top-5-school-management-systems-in-nigeria-what-schools-get-for-their-money/ and https://www.headteacher.ng/best-school-management-software-nigeria-2026/
- Lena pricing: https://nextcapital.substack.com/p/lena-goes-to-school and https://techpoint.africa/feature/lena-gamifying-the-classroom/
- Exchange rate: https://www.withinnigeria.com/2026/12/07/dollar-to-naira-today-december-7-2026-naira-weakens-to-%E2%82%A61385-57-officially-as-black-market-rate-climbs-past-%E2%82%A61470/
- School fees: https://schoolregistry.ng/blog/international-schools-nigeria-fees-2026
- Backups: https://pgbackrest.org/user-guide.html
