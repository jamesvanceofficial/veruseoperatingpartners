@AGENTS.md

# VERUS OS (COMPASS)

Internal command center for **VERUS OPERATING PARTNERS LLC** — NOT the same
project as the existing `verus-compass`/`oil-oasis` app
(`/root/frank-dev/oil-oasis`), which serves VERUS Energy Partners (a
different VERUS business, oil & gas). Never touch that project from here.

Operating flow this product exists to run: Lead → Discovery → Business
Assessment → Enterprise Score → Build Recommendation → Proposal → Build
Package → Client Onboarding → Projects → Tasks → Meetings → KPIs → Support
Subscription → Retention/Upsell.

## Definition of done (standing rule — every task, every time, unasked)

A task is **not done** until every one of these has actually happened, in
this order:

1. Coded.
2. `npm run typecheck` — clean.
3. `npm run build` — clean.
4. Deployed — `bash deploy.sh`.
5. Container confirmed healthy — `docker ps` shows `healthy`, and
   `docker logs verus-os --tail N` shows no new errors from the deploy.
6. Verified working on the live site — `curl` status checks against the
   actual running container at minimum; a real end-to-end exercise of the
   changed behavior (e.g. hitting the actual API route, not just guessing
   from the code) whenever the change is reachable that way. If something
   fails here, fix it and re-run from step 2 — do not commit a fix you
   haven't rebuilt and reverified.
7. Committed — `git add -A` (never selective/partial staging — everything
   changed goes in) and pushed to `origin/main`.
8. **Drift check** — after pushing, confirm local and remote agree and
   that what's running is what's committed:
   - `git status --short` is empty (nothing left uncommitted).
   - `git rev-parse HEAD` matches `git rev-parse origin/main` (the push
     actually landed and origin/main is what you think it is).
   - No edits were made to the working tree between the deploy in step 4
     and the commit in step 7 — the commit must capture exactly what was
     deployed and verified, not a "close enough" approximation of it.

Never report work as finished before this entire chain has completed.
Never stop partway and describe remaining steps as if they were done.

## Scope rule

**Never build anything not explicitly requested.** This product is built in
stages. If a feature isn't in the current stage's instructions, it doesn't
get built yet — no placeholder screens for future stages beyond an honest
empty shell if one was explicitly asked for, no speculative schema, no
"while I'm in here" additions.

## Standing rules

- The no-browser rule is scoped, not absolute. For VISUAL AND DESIGN work
  on the marketing site and any client-facing page, Playwright MAY be
  installed and used to screenshot pages and view them, so design output
  can be judged and corrected directly rather than guessed at from markup.
  For routine functional verification — does it compile, does it build,
  does the URL respond, is the data right — the old rule still stands:
  `npm run typecheck`, `npm run build`, `curl` for status codes, reading
  files, and direct database queries, never a screenshot. Don't reach for
  Playwright to confirm a route returns 200 or a field saved correctly —
  only to judge how something actually looks.
- No background agents. Work in the foreground so failures surface
  immediately.

## Naming / hosting (decided — do not deviate)

- Folder: `/opt/verus-os`
- Container: `verus-os`
- Port: `3009` (host) → `3000` (container)
- Domain: `verusoperatingpartners.com`, with `www` redirecting (301) to the
  bare domain
- ONE Next.js app serves BOTH the public marketing site (at `/`, no auth)
  AND COMPASS (behind `/login`)
- Product name shown inside the authenticated app: **COMPASS**
- Traefik routing is a FILE-PROVIDER route at
  `/docker/traefik/dynamic/verus-os.yml` — NOT docker labels. Docker-label
  auto-discovery has previously failed silently for a new container on this
  VPS's Traefik instance (root cause never found on a prior project); this
  file-provider pattern is the proven-working one. Deploy with
  `bash deploy.sh` (build, wait for a quiet moment, restart).

## Public / private routing split

- `src/app/(marketing)/` — the public VERUS website (Stage 18), no auth,
  at `/` and its sibling pages. See "The Public Website (Stage 18)" below.
- `src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`, same
  semantics) gates everything else: unauthenticated requests to any
  non-public path redirect to `/login?next=<path>`. Public paths: `/`,
  `/login`, `/reset-password`, `/update-password`, `/scan`, `/assessment`,
  and the Stage 18 marketing pages (`/what-we-do`, `/the-assessment`,
  `/builds`, `/systems-and-support`, `/case-studies`, `/about`,
  `/contact`), and the Stage 42 routes in `marketing/routes.ts` — plus,
  unconditionally, `/sitemap.xml`, `/robots.txt` and `/og` (the share
  image), which crawlers/unfurlers must reach with no session.
- Everything under the `(app)` route group requires a session (enforced
  again at the layout level via `redirect()` as defense in depth, not just
  the proxy).
- `/scan` (Stage 7) — the free Quick Scan, public, no auth. `/assessment/[token]`
  (Stage 7) — the share-link runner for a Full Assessment sent to a
  client. Both live outside `(app)`, both do every read/write through
  `src/shared/supabase/admin.ts` (never the request-scoped client — RLS on
  the assessment tables is `to authenticated` only, so an anon request has
  zero access via the normal client regardless). `/assessment/[token]`'s
  only authorization is resolving the token to one assessment id in
  `getAssessmentByToken()`; nothing downstream ever accepts a client-
  supplied assessment id. See `/api/public/*` route handlers.

## Design tokens

**One look everywhere (Stage 55).** The public site, Marketing and COMPASS
share the one `:root` token set in `src/app/globals.css`; never hardcode a hex
value in a component and never add a second palette:

```
--ground: #08090b;   --raised: #121316 (--surface);  --light: #f4f4f0;
--mark: #c4f43b (fills, the accent);  --accent-text: accent as text;
--text: white;       --muted: #8e9198;
--green / --yellow / --red: status only
```

The old navy/gold names (`--navy`, `--gold`, `--cream`, `glow-gold-*`,
`cr-tone-gold`, tone `"gold"`) are gone. Older sections below still use them
when describing what was built then: read `--gold` as `--mark` or
`--accent-text`, `--navy` as `--ground`, `--cream` as `--text`. The compass
rose is the only brand mark (`VerusWordmark`, `CompassMark`, the favicon, the
email header). Body text is at least 14px and labels 12px in COMPASS. Every
screen builds from `src/shared/ui/*` (Card, Table, Button, FormField, Badge,
EmptyState, Stat, PageShell/PageHeading, SaveSelect, LinkButton).
See "COMPASS redesign (Stage 55)".

Page width/padding is one system, `.page-container` (globals.css):
`max-width: var(--page-max)` (2200px in COMPASS, 1320px on the public site) centered, `padding-inline:
var(--page-pad)` (48px) — used by PageShell and every page that builds its
own header instead of using PageShell (organization/opportunity detail
layouts). A section that needs to escape the padding without escaping the
cap (the kanban board) uses `.bleed-x`, which cancels exactly
`var(--page-pad)` — never hand-roll a different negative margin. Every
label/eyebrow/column-header uses `.section-label`, not a repeated Tailwind
string, so hierarchy can't drift. Every input/select/textarea uses
`.field-control` (+ `.field-select` for the hand-drawn chevron on
selects) — never bare browser chrome.

## Role model

Four roles (`src/shared/roles.ts`): `verus_admin`, `verus_staff`,
`client_owner`, `client_user`.

- `verus_admin`/`verus_staff` see everything — not scoped to a single org.
- `client_owner`/`client_user` are scoped to exactly one `org_id` (set on
  their `profiles` row) and must NEVER see another org's data. Every table
  that holds org-scoped data gets an `org_id` column and an RLS policy
  using the `fn_is_verus_staff()` / `fn_my_org_id()` helpers from migration
  `0001` — copy that pattern for every new table, never a bespoke
  predicate.
- Enforce role checks server-side (API routes / Server Components), never
  in the client only — see `requireStaff()` in
  `src/shared/apiGuards.ts` for the pattern (get session → look up `profiles.role` → reject before doing
  anything with the admin/secret-key client).

## Delete

Organizations, Opportunities, Assessments (any status), and Build
Packages are deletable, staff only, from each record's own detail page —
`src/shared/ui/DangerZone.tsx`, a deliberately unstyled/muted text control
set off by a hairline, never a prominent button. It always confirms via
`window.confirm()` with a message the caller builds server-side naming
exactly what else goes, with real counts (`getOrganizationDeletePreview`/
`getOpportunityDeletePreview`/`getBuildPackageDeletePreview` in each
module's `data.ts`; assessments only need `getAnswerCount` since
answers/scores cascade 1:1). The actual delete is usually a single
`admin.from(table).delete().eq("id", id)` — every org-scoped table's
`org_id` FK is `ON DELETE CASCADE` (an assessment's `opportunity_id`,
by contrast, is `ON DELETE SET NULL` — deleting an opportunity unlinks
assessments/build packages/meetings/communication log from it, never
deletes them), so the DB does the cascade; the API route never has to
hand-delete children. Contacts already had delete (`ContactsPanel.tsx`,
plain `window.confirm`) — copy its route pattern, not its confirm-message
shape, for anything new.

**Build Package delete is the one exception with real follow-up logic**,
not just a cascade delete — `deleteBuildPackage()` in `buildPackages/data.ts`
also moves the linked opportunity (if any) back to `build_package_proposed`
via the same `transitionStage()` helper every other stage change uses
(logged in `opportunity_stage_history` like any other move), undoing the
forward move creation made. The confirm message names phase/scope-item
counts plus how many of those items already have progress recorded
(status other than `not_started`), so deleting a partially-worked package
is never a silent loss. The source assessment is never touched by this —
nothing in the delete path writes to `assessments`/`assessment_answers`/
`assessment_category_scores` — so its score, recommendation, and answers
are exactly what they were, and a fresh build package can be created from
it immediately (verified directly: created, marked progress, deleted,
confirmed the assessment's score/tier/reasoning/answer count were
byte-for-byte identical before and after, then created a second package
from the same assessment and confirmed it started clean — 0% progress,
every item `not_started`, no rows anywhere still referencing the deleted
package's id).

## Client Report (Stage 16)

`/business-assessments/[id]/report` (`ClientReportView.tsx`) is a
distinct, executive-document view of a completed Full Assessment —
never quick_scan, gated 404 otherwise. It shares no markup with the
internal admin screen (`AssessmentReportView.tsx`): no override
dropdowns, no Save, no Delete, nothing an internal user would need —
verified by rendering the actual component tree against real data and
grepping the output for exactly those strings. Reached via a "Client
report ↗" button on the internal detail page (opens in a new tab, shown
only once an assessment is completed), with a "Download PDF" button on
the report itself that's just `PrintButton` — `window.print()` and the
browser's own Save-as-PDF, since this project doesn't use a headless-
browser/PDF-generation dependency for anything.

On screen it stays the normal dark COMPASS theme. Printing is handled by
the `.client-report` block in `globals.css` (scoped so it can never
affect any other page's printing) — it redefines the SAME CSS custom
properties every component already reads color from (`--cream`,
`--muted`, `--navy`, `--gold`, etc.) to a print-safe light palette, so no
component needs print-specific markup; `.cr-tone-{green,yellow,red,gold}`
restore a tone-bearing element's real color where the blanket
`.glass-panel *` override would otherwise flatten it to plain text.
`.cr-avoid-break` / `.cr-page-break` are the page-break primitives every
section is built from. Page numbers use the CSS `counter(page)` trick in
a `position: fixed` footer — best-effort (Chromium's print/Save-as-PDF
honors it; it degrades to a blank page-number span where a browser
doesn't, not a broken layout) since this project has no way to generate
PDFs itself to guarantee it, and browser print/PDF rendering isn't
something the standing verification rules can check directly (no
Playwright/screenshots) — only James's own print/PDF check can confirm
the visual rendering actually looks right.

All report copy — the category weighting rationale, the tone-aware
"what this score means" blurb per category, and each category's typical-
cost/fix-involves pair for the Three Biggest Constraints section — lives
in `reportCopy.ts`, written once and reused for every client, same
pattern as `buildTiers.ts`/`bottleneckCopy.ts`. `BuildTierInfo.timeline`
(also `buildTiers.ts`) is a new static per-tier field for the Recommended
Path section — there's no real build-package timeline tracked anywhere
yet. The back page's VERUS contact details are a placeholder
(`VERUS_CONTACT` in `reportCopy.ts`) — only the company name and the
`verusoperatingpartners.com` domain are verified facts; there's no real
phone/email on file anywhere in this app, so none is fabricated. Replace
`VERUS_CONTACT` with real contact details before this goes to an actual
client.

**Scope of Work (Stage 17)**, between Recommended Path and What Happens
Next: build phases generated from THIS assessment's own bottleneck
ranking, not a template — `computeScopeOfWork()` in `scopeOfWork.ts`
(pure function). A fixed 1-week Foundation & Scope Lock phase, then one
phase per top-ranked bottleneck category (however many `TIER_PHASE_PLAN`
says that tier's scope and budget actually cover — foundation: 1,
growth: 2, enterprise: 4; Custom returns `null` and the section falls
back to a one-line "scoped individually" note instead of the phase
table), then a fixed Training & Handover phase. Week ranges always sum
to exactly the tier's planned `totalWeeks` (`splitWeeks()` distributes
any remainder week to the earlier — i.e. higher-ranked — phases, so the
biggest constraint gets the most time) — kept inside the human `timeline`
range string on the same tier in `buildTiers.ts` by construction, not
independently. Per-category phase name/deliverables/artifact/dependency
copy lives in `reportCopy.ts` alongside the other per-category report
content. Verified by computing the plan directly for every tier
(including the fewer-real-bottlenecks-than-tier-capacity edge case) and
confirming the weeks always sum correctly and the phase order always
matches the assessment's actual ranking, plus a full component-tree
render confirming the section lands between the other two by name.

**Portal and automation scope (Stage 18)** — need-based, never tier-gated.
`assessment_operational_needs` (same shape/RLS as the other three
business-profile tables) captures `portal_need` (customers/partners/
both/no) + `portal_details` free text, and `automation_tasks` (a
multi-select of ten common ones, see `AUTOMATION_TASKS` in `labels.ts`) +
`automation_tasks_other` free text — asked in the same pre-questions step
as financial/presence/workforce. `BUILD_TIER_INFO` in `buildTiers.ts` no
longer mentions portals at all (removed from Foundation's and Growth's
`excluded`, and from Enterprise's unconditional `included` — a business
either needs one or it doesn't, regardless of tier). The actual per-
assessment scope is computed by `getEffectiveBuildScope()` in
`effectiveScope.ts`: starts from `BUILD_TIER_INFO[tier].included`, pulls
off the subscription line (always last), appends a tier-scaled portal
line from `PORTAL_SCOPE_BY_TIER` when `needsPortal()` is true (view-only
at Foundation, +document exchange at Growth, full multi-role at
Enterprise), appends one named deliverable per selected automation task,
then puts the subscription line back — so it's always last regardless of
what got injected. Every consumer of "the build's scope"
(`BuildRecommendationPanel.tsx`, `ClientReportView.tsx`'s Recommended
Path) reads scope through this function now, never
`BUILD_TIER_INFO[tier].included` directly, so a client's actual
portal/automation needs show up consistently everywhere scope is
displayed — and live-update with the override dropdown in
`BuildRecommendationPanel.tsx`, same as before. `computeScopeOfWork()`
also takes `operationalNeeds` now: when a portal's needed it inserts a
dedicated "Client & Partner Portal" phase (real deliverables: access and
permissions, per-user-type visibility, login/account management, and the
data walls between customers) positioned after the bottleneck phases and
before Training & Handover, and EXTENDS the plan's `totalWeeks` by a
tier-scaled amount (`PORTAL_PHASE_WEEKS`) rather than eating into
bottleneck-phase time, since it's real additional scope. `computeBuildRecommendation()`
takes `hasPortalNeed`/`automationTaskCount` and pushes `needTier` up
(capped at 2 when both apply together) the same way weak margin / no web
presence already did, so a business needing a portal plus several
automations lands on a higher tier than one needing neither — verified
directly (same base inputs, tier jumped from foundation to enterprise).

**Support tier value justification + ladder (Stage 20)**, in the client
report's Recommended Path section, right after the subscription card:
`supportTierValue.ts` gives each of Base/Growth/Pro/Enterprise (never
Custom — quoted, no fixed numbers to justify) a static "what this would
cost otherwise" breakdown (`SUPPORT_TIER_VALUE`) — market-rate hosting/
infra, the SaaS licenses the system replaces, and that tier's included
ongoing work converted to hours at `AGENCY_HOURLY_RATE` ($125/hr) — plus
a one-sentence "who this tier is for" and "when you outgrow it."
`getSupportTierValueJustification()` sums the three into a market total;
every tier's price sits genuinely below it (verified: 25-51% below
market, strictly increasing up the ladder — $475/$1,150/$3,075/$5,125
market value for $350/$750/$1,500/$2,500 actual price). The client report
shows ALL FOUR tiers as a ladder (`ClientReportView.tsx`), not just
theirs — a "Your tier" badge marks the recommended/effective one, and
between each adjacent pair a delta line shows the exact price jump plus
2-3 concrete NEW items that tier adds, reusing the same
`BASE_ITEMS`/`GROWTH_ITEMS`/`PRO_ITEMS`/`ENTERPRISE_ITEMS` arrays the
cumulative included-scope lists are built from (now exported from
`buildTiers.ts` for this) rather than restating what's new in prose.
Fixed a pre-existing content bug while touching this: Pro's "12 change
requests per month" sat in the same cumulative included list as Growth's
"5 change requests per month" with nothing distinguishing which applied
— reworded to "12 change requests per month (up from 5)".

**Support pricing model replaced (Stage 21)** — researched against market
rates, this is the locked model; it fully supersedes Stage 20's numbers
and architecture. `SUPPORT_TIER_INFO` in `buildTiers.ts` is now base fee
plus per-seat overage, not flat: Base $500/mo (10 seats, $35/extra seat, 2
included hrs/mo, 2-business-day response), Growth $1,200/mo (25 seats,
$30/extra, 6 hrs, next-business-day), Pro $2,500/mo (50 seats, $25/extra,
12 hrs, same-business-day), Enterprise $4,000+/mo (unlimited seats, 24
hrs, same-day with a dedicated contact), Custom quoted. This ALSO fixed
the Stage 20 stacking bug at its root: the old model built each tier's
included-scope list by spreading cumulative increment arrays
(`BASE_ITEMS`/`GROWTH_ITEMS`/`PRO_ITEMS`/`ENTERPRISE_ITEMS`, now deleted),
which let a higher tier's line (e.g. "12 hours") sit alongside a lower
tier's un-superseded line (e.g. "2 hours") in the same list. Every tier
now states its seats/extra-seat-rate/included-hours/response-time as
single explicit fields on `SupportTierInfo` — structurally impossible to
duplicate — plus a hand-written `whatsNewFromPreviousTier: string[] |
null` the ladder's delta line reads directly instead of diffing arrays.
Scope itself is reorganized under four fixed headings per tier
(`SupportTierScope`: `keepingItRunning`, `keepingItCurrent`,
`keepingItUsed`, `access`) instead of a flat included/excluded list, shown
both in the client report's Recommended Path subscription card (the
client's own effective tier, in full) and in `BuildRecommendationPanel.tsx`
(the internal admin view, same structure, plus the raw seats/rate/hours/
response fields for staff). `supportTierValue.ts`'s
`getSupportTierValueJustification()` now also computes `costPerUser`
(price ÷ includedSeats, `null` for Enterprise's unlimited seats) and reads
`includedHoursPerMonth` straight from `SUPPORT_TIER_INFO` instead of a
separate hours table, so the displayed hours and the market-value math can
never drift apart; the agency rate moved to `AGENCY_HOURLY_RATE` ($150/hr,
was $125), and a new `MANAGED_IT_PER_USER_RANGE` ($100-250/user/mo)
constant backs the report's "your cost per seat lands below market"
sentence — verified for all four tiers (cost-per-user comes out to
$48-50/seat, comfortably under $100). `supportAddOns.ts` (new) holds the
flat-fee add-on list (additional seats at the tier rate, client/partner
portal $400/mo, marketing $2,000/mo, SEO $1,200/mo, social $900/mo,
bookkeeping $700/mo, additional automation builds $500 each, additional
dev hours $175/hr) and the VA staffing program (a $1,000 one-time
per-VA assignment fee covering sourcing/screening/training plus one free
30-day replacement, then hourly billing at a $10-$17.50/hr rate card by
role, 20 hrs/week minimum, plainly stated terms that VERUS trains the
system but doesn't supervise the VA day-to-day) — both rendered in a new
"Available Add-ons" section on the client report, positioned right after
the Support Ladder. The Combined First-Year Investment figure needed no
code change — it reads `SUPPORT_TIER_INFO[tier].price` live, so it picked
up the new prices automatically; reverified directly rather than assumed.
**Known limitation**: `Assessment.build_recommendation_reasoning` /
`support_recommendation_reasoning` are one-time TEXT snapshots taken at
assessment-completion time (see the Migrations rule's snapshot pattern) —
they do NOT retroactively update when this static pricing config changes.
Any already-completed assessment (as of this stage, RBL Safety LLC's real
Full Assessment) will keep showing its OLD reasoning prose with the old
prices, while the live tier-lookup-driven parts of its report (the ladder,
value justification, add-ons) correctly show the new ones — a genuine,
not-yet-resolved inconsistency for that one real record, left alone per
the scope rule rather than silently recomputed.

**Pricing release control (Stage 22)** — findings and price are two
separate moments; a new `pricing_released`/`pricing_released_at`/
`pricing_released_by` triple on `assessments` (off by default) decides
which the client sees. While off, the client report
(`/business-assessments/[id]/report`) and the completed-assessment view
reached via the public share link (`/assessment/[token]`, which renders
`AssessmentReportView`) show every diagnostic section — score,
categories, constraints, business profile, scope of work — with every
dollar figure replaced by a deliberate placeholder instead of a blank or
broken layout: whole pricing-only blocks (the exec summary cost card, the
Support Ladder, Available Add-ons, Combined First-Year Investment) become
a single `PricingGateCard` reading "Investment reviewed together."; a
price embedded inline in an otherwise-useful card (the build/support tier
headline price, the extra-seat-rate stat) is swapped for the same phrase
in place; a price woven into freeform copy (a scope-list item's "($35/mo
per additional seat)" aside, or the stored `build_recommendation_reasoning`/
`support_recommendation_reasoning` snapshot text) is stripped by
`redactPriceMentions()` — both live in the new shared `pricingGate.ts`,
imported by both `ClientReportView.tsx` and `BuildRecommendationPanel.tsx`
so the two surfaces redact identically. Staff always sees full pricing
regardless of the flag — `BuildRecommendationPanel`'s `showPricing = canEdit
|| pricingReleased`, and `canEdit` is already exactly "is VERUS staff" at
every call site, so this same one prop also correctly gates the internal
`/business-assessments/[id]` page for a `client_owner`/`client_user` who
navigates there directly, not just the two surfaces named in the request —
a client viewer is a client viewer regardless of route. Toggled from the
internal assessment view via `PricingReleaseControl.tsx` (staff-only,
"Release pricing to client" / "Hide pricing from client", one click each
way) → `POST /api/assessments/[id]/pricing-release` (staff-guarded, same
`requireStaff()` pattern as every other mutation route) →
`setPricingReleased()` in `data.ts`, which stamps who/when on release and
clears both back to null on hide — the fields always describe the CURRENT
state, never a history of past releases, same convention as
`build_tier_override_by`/`_at`. Verified end-to-end: rendered the actual
`ClientReportView` and `AssessmentReportView` component trees (the latter
via a stubbed `AppRouterContext.Provider`, since `BuildRecommendationPanel`
is a client component that calls `useRouter()`) against a real completed
throwaway Full Assessment with pricing hidden — confirmed zero literal
`$` characters anywhere in the gated client report while every diagnostic
section still rendered — then released pricing and confirmed real dollar
figures and the redacted asides both came back, then hid it again and
confirmed `pricing_released_at`/`_by` cleared to null, then confirmed an
unauthenticated `POST` to the release endpoint is rejected with 401. This
pass caught and fixed two real leaks the first implementation missed:
`BuildRecommendationPanel`'s build-tier `ScopeList` (whose last item is
`buildTiers.ts`'s `subscriptionScopeLine()`, e.g. "...then Growth at
$1,200/mo") and the stored `support_recommendation_reasoning` snapshot
text — both were rendered unredacted before the fix.

**Cover page (Stage 23)** — two changes to the front cover only (the back
page is untouched). `BrandMark` (`src/shared/ui/BrandMark.tsx`) gained a
`"cover"` size — `h-20` for the real uploaded logo, `text-[34px]` for the
text-mark fallback — substantially bigger than `"lg"` (`h-10`/`text-[20px]`),
which every in-app header still uses; the fallback-to-text-if-no-logo
behavior already existed in `BrandMark` and needed no change, only a
bigger variant. "Confidential" moved out of the centered title block to
its own top-of-page line (`.section-label`, no `cr-tone-gold` — muted, not
gold) — the cover section is now `flex flex-col` with that line first and
a `flex-1` wrapper centering the logo/title/date block in the remaining
space, so it reads as a document marking rather than a subtitle both on
screen and under the existing `.cr-cover { height: 9.2in }` print rule.
The running footer already said "{orgName} · Confidential" on every page
before this stage — unchanged. Verified two ways: rendered the actual
`ClientReportView` cover directly and confirmed "Confidential" precedes
"Business Assessment" in the HTML with no `cr-tone-gold` nearby, and
separately uploaded a real throwaway PNG to the `brand` storage bucket,
pointed `app_settings.logo_url` at it, and confirmed the actual running
container renders it via a real `<img>` tag on a live public page
(`/scan`) — `BrandMark`'s `createServerSupabase()`/`cookies()` call only
works inside a genuine Next.js request, so the image-rendering branch
can't be exercised by a raw script render the way the text-fallback
branch can; this is why that half of the check ran against the live
container instead. Cleaned up the test logo and reset `app_settings` back
to `null` (its real state — no logo has been uploaded yet) afterward.

## Build Packages (Stage 9)

Manages the actual work VERUS sells after an assessment is accepted —
`src/modules/buildPackages/`. The only creation path is FROM a completed
Full Assessment: one click (`CreateBuildPackageButton.tsx`, a plain POST,
no intermediate form) carries over the effective build tier
(`build_tier_override ?? recommended_build_tier`), that tier's price
(`BUILD_TIER_INFO[tier].price`), and the assessment's already-computed
Scope of Work — nothing retyped. Lands on the new package's detail page;
deposit/balance/dates/status/notes get filled in afterward via the edit
form, which is the only form this stage has (see below for why "create"
isn't a separate form page).

**Scope items come from each phase's own deliverables, not the flat
Recommended-Path scope list** — a deliberate design decision, not an
oversight. `effectiveScope.ts`'s `included` array (Website, CRM, SOPs,
Dashboards, Setup, Implementation, the subscription line) is a flat,
marketing-style summary built for the client report's tier comparison; it
has no natural per-phase grouping. `scopeOfWork.ts`'s phases, by contrast,
already carry their own itemized `whatWeDo` deliverables per bottleneck
category (plus Foundation & Scope Lock / Portal / Training & Handover) —
exactly the granularity a trackable build checklist needs. So
`generateBuildPackagePlan()` in `generatePlan.ts` (pure function, no DB)
turns each phase's `whatWeDo` items into that phase's scope items.
**Categorization (fixed after an audit of a real generated package found
nearly every item landing on "software" by default)**: every deliverable
string this app can ever generate is static copy — `reportCopy.ts`'s
`CATEGORY_BUILD_DELIVERABLES` per bottleneck category, the fixed
scope-lock/portal/handover phase text in `scopeOfWork.ts`, or a generated
"`<automation task> automation`" line — never freeform text. So
`categorizeScopeItem()` maps every one of those known strings to its
actual category BY HAND in an exact-match table (`DELIVERABLE_CATEGORY_MAP`
in `generatePlan.ts`), across all nine `scope_category` values (website,
software, systems_process, sop_documents, automation,
dashboards_reporting, people_hiring, training_handover, portal) — a
keyword/phase-kind guess only fires as a defensive fallback for a string
that isn't in the table (e.g. if `reportCopy.ts`'s copy changes later),
and should never fire for anything generated today. Automation deliverables from the
business profile (Stage 18) don't correspond to any bottleneck-category
phase, so they attach to Training & Handover, where automations actually
get wired up and validated at the end of a build. The subscription line is
never carried over as a scope item at all — it's a different, ongoing
product (see `subscriptions`/`subscription_line_items`), not build scope.
A Custom build has no fixed phase structure (`computeScopeOfWork()`
returns null), so it gets one fallback "Build" phase (week 1-1) holding
the generic "scoped individually" line plus any automation deliverables,
so the one-click flow never silently drops data for Custom.

Creating a package also moves its linked opportunity (via the assessment's
`opportunity_id`, if any) to `build_package_sold` through the existing
`transitionStage()` helper — the same one the kanban and edit-form stage
changes use, so the transition is logged in `opportunity_stage_history`
exactly once, however it happened.

**Pages**: `/build-packages` (list, filterable by status/org — no create
button, since creation always starts from an assessment or the org tab);
`/build-packages/[id]` (detail — org/tier/status header, Stat row for
price/payment status/overall progress/first billing date, a payment/dates
Card, then every phase as its own card with a progress bar and its scope
items, each with a staff-only status `<select>` that PATCHes immediately);
`/build-packages/[id]/edit` (the one form — org/assessment/tier are always
shown read-only and are never editable, since they're what the generated
phases were built from; price/deposit/balance+paid/dates/status/notes are
the only ever-editable fields). Organizations gained a real `build-packages`
tab (`ORG_TABS`/`BUILT_TAB_SLUGS` in `organizations/tabs.ts`) listing that
client's packages, plus a "Start one" section listing the org's completed
Full Assessments — each shows "Create build package" if it doesn't have
one yet, or "View build package →" if it does (multiple packages per
assessment aren't blocked at the DB level, e.g. a genuine re-build, but
the UI nudges toward one per assessment).

**Payment status** (`unpaid`/`deposit_paid`/`paid_in_full`) is computed at
read time from `deposit_paid_at`/`balance_paid_at` in
`buildPackages/data.ts` — never a stored column, same "derived, not
redundant" convention as an assessment's effective tier. Saving the edit
form with "paid" checked sets the `_paid_at` timestamp only if it wasn't
already set (preserves the real original paid-at across later edits);
unchecking it clears the timestamp back to null, mirroring how a tier
override clears when reverted.

**Progress** rolls up from scope-item status: a phase's `progressPct` is
`complete / total` for its own items; a package's `overallProgressPct` is
the same ratio across every phase. Both computed at read time in
`getBuildPackageDetail()`, never stored.

**Connected to the client report's billing date (requirement carried over
from Stage 14's "no build-package/handover date tracked anywhere yet"
limitation)**: `computeFirstBillingDate()` in `assessments/buildTiers.ts`
adds `STABILIZATION_PERIOD_DAYS` to a build package's `handover_date`.
`getAssessmentReport()` now also returns `buildPackageHandoverDate` (the
most recent linked package's `handover_date`, queried directly rather
than through the buildPackages module to avoid a circular import, since
`buildPackages/data.ts` itself calls `getAssessmentReport()`). Both
`ClientReportView.tsx`'s subscription card and `BuildRecommendationPanel.tsx`'s
"First billing" cell show the real computed date once handover_date is
set, falling back to the original "N days after handover" phrasing until
then — verified both ways directly (rendered the actual report component
tree before and after setting a real handover_date and confirmed the text
switches over correctly, not assumed from the ternary alone).

## Projects and Tasks (Stage 10)

`src/modules/projects/` and `src/modules/tasks/` — the actual delivery
work, one project per build-package phase, one task per scope item.

**Generation** (`generateProjectsFromBuildPackage()` in `projects/data.ts`,
triggered by a single "Generate Projects" button on the build package
detail page, staff only): one project per phase (name, `build_package_id`,
`build_package_phase_id`, `category_id` — resolved by looking up
`assessment_categories` by the phase's `category_name`, null for
scope-lock/portal/handover/custom phases, which have no category), one
task per scope item in that phase (title = the scope item's description,
`scope_item_id` set, status carried over from the scope item's CURRENT
status via `scopeItemStatusToTaskStatus()` — not always blank, since a
build package might already have some progress recorded before Generate
Projects is ever clicked). Phase week ranges (1-based, relative) become
real calendar dates via `phaseDatesFrom()`, anchored to the build
package's own `start_date` — a project/task gets real
`start_date`/`due_date` only when that anchor exists; with no
`start_date` set yet, dates stay null rather than guessing (Stage 10's
literal "carrying the phase week ranges across as dates where they
exist"). Blocked from running twice on the same build package
(`getProjectCountForBuildPackage() > 0` → rejected) so re-clicking never
piles up duplicates; a second, independently-created build package (e.g.
after Stage 9's delete-and-recreate flow) generates its own fully
separate set of projects with no cross-contamination — verified directly.

**The two-way status sync (requirement 6)** is the one place this stage
has real bidirectional logic, not just CRUD: `updateTask()`
(`tasks/data.ts`) and `updateScopeItemStatus()` (`buildPackages/data.ts`)
each do a single direct write to the OTHER table when the linked side
exists — neither ever calls back into the other, so they can't loop.
`tasks/scopeItemSync.ts` holds the one-way-each mapping: task
`open`/`in_progress`/`complete` maps cleanly to scope item
`not_started`/`in_progress`/`complete` in both directions; a task set to
`blocked` or `cancelled` has no clean scope-item equivalent, so it leaves
the scope item exactly as it was rather than forcing a guess onto
build-tracking data (verified directly: marking a task "blocked" does not
touch its scope item's status). Deleting a task never deletes its linked
scope item (only unlinks by removing the task) — the delete-confirmation
message says so explicitly when a task has one.

**Completion percentage** (a project field, per requirement 2) is always
computed at read time from its tasks — `complete / total`, 0 with no
tasks — never stored, same convention as a build package's own progress
rollup.

**Pages**: `/projects` (list, filterable by client/status),
`/projects/[id]` (detail — completion/owner/dates Stat row, build
package/phase/category fields, then its task list with an inline
staff-only status `<select>` per task that PATCHes immediately and
triggers the scope-item sync same as anywhere else), `/projects/new` +
`/projects/[id]/edit` (one `ProjectForm`, org/build-package/phase are a
cascading dependent-dropdown chain exactly like `OpportunityForm`'s
org→contacts pattern — picking an org loads its build packages via
`GET /api/organizations/[id]/build-packages`, picking a build package
loads its phases via `GET /api/build-packages/[id]/phases`); `/tasks`
(list with "My Tasks"/"Overdue" quick-filter chips plus org and build
package dropdowns — a build-package filter resolves through that
package's projects since tasks don't carry `build_package_id` directly),
`/tasks/new` + `/tasks/[id]/edit` (one `TaskForm`; tasks have no separate
detail page — edit doubles as it, per the same reasoning as
`build_packages`, and carries the `DangerZone` for delete). Organizations
gained real `projects`/`tasks` tabs (`ORG_TABS`/`BUILT_TAB_SLUGS` in
`organizations/tabs.ts`).

**Delete** (staff only, `DangerZone`, same style as everywhere else):
a project's confirm message names its task count (tasks cascade via the
existing `project_id` FK, verified directly); a task's confirm message
flags when it's tracking a build-package scope item, since deleting the
task does NOT delete that scope item — only removes the link.

## Meetings and Accountability (Stage 11)

`src/modules/meetings/` — every meeting is an executive operating record,
not scratch notes: Agenda, Notes, Decisions, and Action Items are always
four visually separate sections on the detail page (`RecordSection`
components plus a dedicated `MeetingActionItemsPanel`), never one
freeform blob.

**Related record** is one of opportunity/build_package/project, at most
one at a time — the form presents this as a single "Related to" type
picker plus a dependent record dropdown (not three separate always-visible
fields), reusing the exact cascading-dropdown pattern `OpportunityForm`
established for org→contacts: picking a type fetches that org's records
through the same lightweight option endpoints Stage 9/10 already built
(`/api/organizations/[id]/opportunities`, `.../build-packages`,
`.../projects`). `getMeetingDetail()` resolves whichever FK is set into
one display label (e.g. "Build Package: Growth Build").

**Attendees** are contacts, staff, or free-text guests in one list —
`meeting_attendees` already had exactly this shape from the Stage-1
foundation migrations (`contact_id`/`profile_id`/`display_name`), so this
stage only needed the UI. Saving a meeting always replaces the full
attendee list (`replaceAttendees()`: delete all, re-insert what's
submitted) rather than diffing — the list is always small enough that a
full replace is simpler and cannot drift.

**Action items → tasks (requirement 3)**: `convertActionItemToTask()`
carries description/assignee/due date straight into a new task (org_id
and project_id inherited from the meeting), then stamps
`meeting_action_items.linked_task_id` — idempotent, so re-clicking an
already-converted item returns the existing task instead of creating a
duplicate (verified directly). That link is forward-only (action item →
task), so "linked back to the meeting it came from" is served by a
reverse lookup instead of a second column: `getMeetingForTask()` queries
`meeting_action_items` for a row whose `linked_task_id` matches, and the
task's edit page shows an "Originated from meeting: X →" line when one
exists. Deleting a meeting cascades its attendees and action items (both
FK'd to `meeting_id` `on delete cascade`) but never touches a task an
action item was already converted to — verified directly: delete the
meeting, confirm the action item row is gone, confirm the task survives.

**Pages**: `/meetings` (list, filterable by client/type),
`/meetings/[id]` (detail — the executive-record layout above, plus
attendee badges and the action items panel), `/meetings/new` +
`/meetings/[id]/edit` (one `MeetingForm`). Organizations gained a real
`meetings` tab. Delete is staff-only `DangerZone`, confirming with real
attendee/action-item counts and stating plainly that an already-converted
task is not affected.

`formatDateTime()`/`toDatetimeLocalValue()` (new, in `shared/format.ts`)
are the first date+time (not just date) helpers in the app — meetings are
the first record type that needed a real time, not just a day.

## Support Tickets (Stage 29)

`src/modules/support/` — extends the `support_tickets`/
`support_ticket_replies` tables that already existed from the Stage 1
foundation migrations but were never built on, rather than replacing
them (see the Database tables entries above for the exact schema
changes).

**Response-time SLA, the actual point of the feature.** `sla.ts` is a
pure-function module (no DB access, same convention as `scoring.ts`):
`computeResponseDueDate(tier, createdAt)` maps a `SupportTier` to a real
business-day-aware due timestamp — base: 2 business days, growth: next
business day, pro: same business day (rolls to the next business day if
submitted on a weekend), enterprise: a flat 4 hours (tighter than pro's
own same-day promise, matching "same day, with a dedicated contact"),
custom: `null` (no fixed SLA, "Defined per engagement" — never a guessed
number). `getSlaState(dueAt, firstRespondedAt, now)` turns that into
`overdue`/`due_soon` (<4h left)/`on_track`/`met`/`no_sla`, rendered
everywhere by the one shared `SlaBadge.tsx` so a missed or approaching
deadline reads identically on the list and the detail page. A ticket's
SLA is "met" the moment `first_responded_at` is stamped — `addReply()` in
`data.ts` stamps it automatically on a ticket's first non-internal STAFF
reply (never on a client's own reply, never on an internal note), and
once stamped a ticket can never show as overdue again regardless of
`response_due_at`, even if the status later changes.

**Resolving which tier to use — `subscriptions` has no creation UI yet.**
`resolveSupportTierForOrg()` prefers the org's active subscription's own
`support_tier` column (Stage 29, added to `subscriptions` for exactly
this) since that's a real billing fact; with no subscription UI built yet
that column is often empty, so it falls back to the org's most recently
completed Full Assessment's EFFECTIVE support tier
(`support_tier_override ?? recommended_support_tier`, the same
override-or-recommended convention used everywhere else in the app). If
neither source has a tier, the ticket gets `response_due_at: null` — "no
SLA" is shown honestly rather than fabricating a due date from a guess.
This was verified directly against the real seeded `Northline Mechanical`
demo org (no subscription row, one completed Full Assessment) and
correctly resolved to that assessment's recommended tier.

**The first real client write access in the app.** Requirement drove a
genuine, narrow exception to the "staff-write-only, no exceptions" rule
stated in the Role model section above: `support_tickets_client_insert`
lets a client open a ticket for their own org (`org_id = fn_my_org_id()`);
`support_ticket_replies_client_insert` lets them reply to their own org's
ticket but is blocked at the RLS `WITH CHECK` from ever setting
`is_internal = true`. This is why the pre-existing `waiting_on_client`
status can ever resolve — without a client reply path it would be a dead
end. Status/priority/assignment changes and internal notes stay
staff-only, exactly as asked; a client never gets an edit control for any
of them. Because every mutation route goes through the admin client
(bypasses RLS, per the standing "server checks role before touching the
admin client" pattern), the `/api/support-tickets/[id]/replies` route
does its own explicit org-match check for a non-staff caller before
inserting — RLS alone doesn't protect an admin-client write, only a
request-scoped one.

**Internal notes share the replies table, not a second one** —
`support_ticket_replies.is_internal` (default false) distinguishes a
staff-only note from a real client-visible reply, rendered in visibly
different treatments by `TicketThread.tsx` (an amber-bordered block with
an "Internal Note" badge vs. a plain glass panel) so staff can never
mistake one for the other while scanning a thread, and excluded from a
client's own reads by `support_ticket_replies_isolation`'s RLS policy —
verified directly (a real client session, authenticated via
`signInWithPassword`, reading a ticket with one internal note and one
real reply saw only the real one; an insert attempt with
`is_internal: true` was rejected at the database with a permission-denied
error, not just hidden by the app).

**Pages**: `/support-tickets` (list — staff sees client/status/priority/
assigned-staff filters and every ticket; a client sees only their own via
RLS with no filter UI needed. The default view, no status filter chosen,
shows only `new`/`open`/`waiting_on_client` tickets sorted by how close
`response_due_at` is to now — Postgres can't sort by a computed SLA
distance without a generated column, so the sort happens in the page
after fetching), `/support-tickets/[id]` (detail — request text, the
`SlaBadge`, staff-only `TicketControls` for status/priority/assignment
that PATCH immediately per-field same as `TaskStatusSelect`, the thread,
a reply form with an internal-note toggle staff-only sees, staff-only
`DangerZone` delete naming the real reply count including internal
notes), `/support-tickets/new` (one form, `TicketForm.tsx` — shows an org
picker for staff, hidden entirely for a client since their own org is
implicit; a `?org_id=` query param from an org's own tab page pre-selects
it). Organizations gained a real `support-tickets` tab (the slug already
existed in `ORG_TABS`, unbuilt until now — added to `BUILT_TAB_SLUGS`).
The Dashboard (a Stage-1 empty shell until now) gained its first real
content: an Open Tickets / Overdue stat pair reading
`getOpenAndOverdueCounts()`, everything else on the page left as the
honest "nothing else yet" placeholder — Stage 29 didn't touch anything
beyond what was asked.

**Email** (`notify.ts`) reuses the exact Resend infrastructure and env
vars `marketing/notify.ts` already established (`RESEND_API_KEY`/
`LEAD_NOTIFICATION_FROM`/`LEAD_NOTIFICATION_TO`) — `notifyNewSupportTicket`
on creation (to James), `notifyClientOfReply` on a staff reply (to the
ticket's `opened_by` profile's email, looked up at send time). Both
follow the established convention exactly: logged and swallowed on
failure, never blocks or fails the actual save.

**Verified end-to-end directly against the database** (not just
typecheck/build, per the standing verification rules — no browser
involved, this is the same "script using the admin client and a real
signed-in session" pattern already established for prior stages):
created a real ticket for `Northline Mechanical`, confirmed
`response_due_at` computed correctly for all four fixed tiers plus the
weekend-rollover case for "same business day," confirmed a staff internal
note plus a real reply both save with `first_responded_at` stamped only
by the real one, confirmed a client's own authenticated session sees the
real reply and never the internal note, confirmed that same session is
blocked from inserting an internal note or reading another org's tickets,
confirmed a client can self-service insert a ticket for their own org but
is blocked from inserting one for a different org, confirmed the overdue
SLA state and the dashboard's overdue count both pick up a backdated
`response_due_at`, and confirmed status changes to `resolved` stamp
`resolved_at`. All test tickets and temporary staff/client accounts were
deleted after — nothing left behind in the database.

## Subscriptions (Stage 30)

`src/modules/subscriptions/` — extends the `subscriptions`/
`subscription_line_items` tables that already existed from the Stage 1
foundation migrations (see the Database tables entries below for the
exact schema additions) rather than replacing them.

**Created from a build package, one click, nothing retyped** —
`CreateSubscriptionButton.tsx` on the build package detail page mirrors
`CreateBuildPackageButton.tsx`'s exact pattern (plain POST, no
intermediate form, lands on the new record's detail page).
`createSubscriptionFromBuildPackage()` requires a real `handover_date` on
the build package first ("at handover" is the trigger — there's nothing
for `computeFirstBillingDate()` to compute from without one, so the
button shows a "set a handover date first" message and staff-only control
stays hidden until it exists) and is blocked from running twice on the
same build package, same convention as Projects generation. It resolves
the EFFECTIVE support tier from the build package's source assessment
(`support_tier_override ?? recommended_support_tier`, same convention as
everywhere else) — falling back to `DEFAULT_SUPPORT_TIER_FOR_BUILD[tier]`
only if the build package has no assessment link — sets
`first_billing_date` via the existing `computeFirstBillingDate()` in
`assessments/buildTiers.ts` (never reimplemented), and creates exactly
one `base_plan` line item at that tier's real price. Verified directly:
created a real build package from Northline Mechanical's real completed
assessment, confirmed creation is blocked with no handover date, confirmed
the resolved tier/seats/first-billing-date/price all matched the
assessment and `SUPPORT_TIER_INFO` exactly (90 days after a 2026-06-01
handover landed on 2026-08-30), and confirmed a second creation attempt
on the same build package is blocked.

**The subscription header holds no price — every priced component is its
own `subscription_line_items` row**, exactly as asked: description,
`monthly_price`, `quantity`, `start_date`/`end_date` (`end_date is null`
= currently active). `mrr.ts` is a pure-function module (no DB access,
same convention as `sla.ts`/`scoring.ts`): `computeMRR()` sums
`monthly_price * quantity` over every line item with a null `end_date` —
literally, regardless of whether `start_date` is in the future, so a
subscription created today during its 90-day stabilization window
already counts toward live MRR (the request never asked for a
start-date-aware exclusion, and adding one would be undocumented,
invented behavior). `computeMRRByCategory()` splits that same sum by the
new `revenue_category` column; `computeNewMRRThisMonth()` sums MRR from
line items whose `start_date` falls in the current calendar month, the
dashboard's "new MRR" proxy.

**The locked add-on list lives in one place, `assessments/
supportAddOns.ts`, already built in Stage 21 for the client report** —
`addOnCatalog.ts` bridges it into ready-to-insert line-item shapes
(`itemType`/`revenueCategory`/`monthlyPrice`/`billing`) rather than
re-typing the eight add-ons a second time and risking drift from what the
client report shows. Software vs. service is assigned explicitly per
entry (seats/portal/automation builds/dev hours = software; marketing/
SEO/social/bookkeeping = service — VA staffing is service too), never
inferred from the description text at read time. "Additional user seats"
prices itself from the SUBSCRIPTION's own tier
(`SUPPORT_TIER_INFO[tier].extraSeatRate`) at add-time, not a fixed number.
Two of the eight (`automation_build`, and implicitly the VA assignment
fee below) are real one-time charges, not recurring revenue —
`addCatalogLineItem()` closes those immediately (`end_date = start_date`
on insert) so they show in billing history but are correctly excluded
from `computeMRR()`'s "open line items only" definition, never
double-counted as ongoing MRR.

**VA placements are deliberately not a flat catalog entry** — the request
called them out as "separate": a one-time $1,000 assignment fee (same
immediate-close treatment as the automation-build one-time charge) plus a
SECOND, open, recurring line item for the hourly work, where `quantity`
IS the hours logged that month and `monthly_price` is the role's locked
hourly rate from `VA_ROLES` — staff edits `quantity` directly in
`LineItemsTable.tsx` each month as real hours come in, the same inline-
edit-on-blur pattern the price field itself uses. Both lines get created
in one `addVaPlacement()` call from `AddLineItemPanel.tsx`'s VA tab, so a
placement is never half-added.

**Requirement 8, verified directly, not assumed**: `support/data.ts`'s
`resolveSupportTierForOrg()` was written in Stage 29 to already check
`subscriptions.support_tier` before falling back to the assessment — no
code change was needed here, only verification that it actually behaves
that way now that real subscriptions exist. Confirmed: set a
subscription's tier to `pro` while its org's assessment still recommended
`growth`, and `resolveSupportTierForOrg()` correctly returned `pro`; then
paused that same subscription (only an `active` one counts) and confirmed
it correctly fell back to the assessment's `growth` recommendation — the
fallback for a client with no subscription yet is intact, not removed.

**Pages**: `/subscriptions` (list, filterable by status/tier — no create
button beyond "New Subscription," since the one-click path lives on the
build package itself), `/subscriptions/[id]` (detail — MRR/software-MRR/
service-MRR/seats stat row, an inline staff-only status control same
pattern as `TicketControls`, the line items table, and
`AddLineItemPanel`'s three tabs: catalog / VA placement / a free-form
custom line item for anything not in the locked list, e.g. the base plan
itself if a subscription was started manually rather than from a build
package), `/subscriptions/new` (manual path — org picker, no build
package required, for a subscription that didn't originate from one),
`/subscriptions/[id]/edit`. Organizations gained a real `subscription`
tab (the slug already existed in `ORG_TABS`, unbuilt until now) showing
every subscription for that org (almost always one) with its own line
items and MRR inline, not just a summary. The old `/software-support`
placeholder page (Stage 1, "Active support plans and their status will
appear here") is exactly what this stage built — the sidebar nav entry
now points at `/subscriptions` instead; the orphaned stub page file was
left in place rather than deleted, since nothing links to it anymore and
deleting an unrelated file wasn't asked for.

**Dashboard** (superseded by Stage 40 — the tiles now read synced Stripe data, not line items) gained the six numbers asked for: Total MRR, New MRR This
Month, Software MRR, Service MRR, Active Subscriptions, and Upcoming
Renewals (active subscriptions with a `renewal_date` in the next 30
days) as a stat row, plus a standalone past-due-accounts warning line
that only renders when the count is actually above zero — never an empty
"0 accounts past due" banner competing for attention on a normal day.

**Line item removal**: `LineItemsTable.tsx` gives every open line item
both an "End" action (sets `end_date` to today — stops it counting toward
MRR going forward while preserving its billing history, the same
"deactivate, don't erase" instinct as everywhere else in this app) and a
"Remove" action (an actual `DELETE`, for a line item added by mistake) —
each confirms via `window.confirm()` with wording that explains the
difference, so a real monthly VA-hours adjustment doesn't get destroyed
by the wrong button. Subscription delete itself is the standard
staff-only `DangerZone`, confirm message naming the real line-item count.

**Verified end-to-end directly against the database**, same "admin
client + real records, not a browser" pattern as Stage 29: created a real
build package from Northline Mechanical's real assessment, walked it
through the blocked-without-handover-date case, real creation, the
resolved tier/seats/price/first-billing-date, blocked duplicate creation,
attaching three catalog add-ons plus a full VA placement and confirming
the line item count and MRR (both total and by category) came out exactly
right including the one-time charges correctly excluded, the Stage 29
tier-resolution fallback chain in both directions (subscription present
→ used; subscription paused → falls back to the assessment), and the
dashboard metrics query. Everything created for the test — the
subscription, its line items, and the test build package — was deleted
afterward.

## Proposals (Stage 31)

The document that gets signed — the step between the client report and
the money. A brand new `proposals` table (unlike Stages 29/30, which
extended existing empty tables), staff-only RLS with no client policy at
all: unlike a support ticket or subscription, a proposal recipient is
often a prospect with no login yet, so the public share-link token is the
only legitimate client-facing path — same precedent as
`communication_log`'s "staff-only read AND write," not the default
org-scoped-client-read shape most tables use.

**Generated from an assessment, one click, nothing retyped**
(`generateProposalContent()` in `generate.ts`, called from
`createProposalFromAssessment()` in `data.ts`): client name, enterprise
score, band, the top three bottlenecks (same `bottleneckRank`-ascending
`top3` derivation `ClientReportView.tsx` already uses) written out in
plain language via the existing `CATEGORY_BOTTLENECK_COPY`/
`CATEGORY_TYPICAL_COST`/`CATEGORY_FIX_INVOLVES` copy, the effective build
tier and price, the effective scope (`getEffectiveBuildScope()`,
portal/automation needs included), the scope-of-work phases
(`computeScopeOfWork()`) written out as per-phase text blocks, the
effective support tier, and the combined first-year value
(`buildPrice + supportPrice * 9`, the same formula used everywhere else
this number appears) — all resolved through the same override-or-
recommended convention every other stage already uses
(`build_tier_override ?? recommended_build_tier`, support tier falling
back through `DEFAULT_SUPPORT_TIER_FOR_BUILD` when neither an override
nor a recommendation exists). A "Proposal" button on the assessment
detail page (`GenerateProposalButton.tsx`) generates one and lands on its
detail page; a second click from the same assessment is allowed (no
one-per-assessment block, matching the build-package precedent for a
genuine re-proposal), with the button becoming "View proposal →" once one
exists (`getProposalByAssessmentId()`, most-recent-first).

**Every section is plain, freely-editable `text`, never JSONB** — this
app's established convention for user-editable prose (meetings'
`agenda`/`notes`/`decisions` are the precedent) over a rigid schema for
content that's explicitly supposed to be adjusted per client (requirement
3). Generated content is bulleted (`• item`) or blocked
(`Phase Name (Weeks X-Y)\n• deliverable...`) plain text, edited via
textareas in `ProposalForm.tsx` — nothing here writes back to the source
assessment; the assessment's own recommendation snapshot is untouched by
any edit made here, same "generate once, then diverges" pattern as a
build package's phases being a snapshot rather than a live link.

**Payment terms** (`payment_terms`: paid_in_full / half_upfront) drive a
computed `deposit_amount`/`balance_amount` split
(`computePaymentSplit()`), recomputed automatically whenever either the
terms or the build price changes (`updateProposal()` in `data.ts` fetches
whichever of the two didn't change from the current row before
recomputing, so changing just one never leaves the other stale).

**Status** (draft/sent/accepted/declined) with real timestamps:
`markProposalSent()` stamps `sent_at`; `recordProposalAcceptance()`
stamps `accepted_at` plus the typed `signed_name`/`signed_title`, and —
if the proposal has a linked opportunity — moves it to
`build_package_sold` through the existing `transitionStage()` helper,
logged in `opportunity_stage_history` exactly like any other stage
change. `recordProposalDecline()` stamps `declined_at` plus an optional
`decline_reason`. **`transitionStage()`'s `changedBy` parameter was
widened from `string` to `string | null`** to support this — a client
accepting via the public share link has no staff profile behind the
transition, and `opportunity_stage_history.changed_by` was already
nullable at the DB level (verified via `psql \d` before making the
change, not assumed).

**Share link** — token, expiry, and revocation follow the exact assessment
share-link pattern (`randomBytes(24).toString("base64url")`, the same
revoked-then-expired check order in `getProposalByToken()`), scoped to
`/proposal/[token]` (singular, distinct from the internal `/proposals`
list) and added to `proxy.ts`'s public-path allowlist alongside
`/assessment`.

**The public page** (`/app/proposal/[token]/page.tsx`) renders the same
`ProposalDocument` component the internal detail page previews — one
document, two audiences, matching the Client Report precedent of a
single shared presentational component — wrapped in the existing
`.client-report` print class (reused exactly as-is, no new print
stylesheet) with a `PrintButton`. No internal control of any kind lives
in `ProposalDocument` itself; the only interactivity on the public page
is `ProposalAcceptDeclineWidget` (a separate client component, `no-print`
by class so it never appears in a Save-as-PDF), which only renders when
`status === "sent"` — a sticky-header "Jump to Accept / Decline ↓" link
appears only in that state too. **Verified visually via Playwright**
(screenshot + `page.pdf()`, since this stage explicitly asked for it —
the standing no-Playwright rule is scoped to routine functional
verification, not this): the first pass had the accept/decline banner
sitting above the cover, before the client had read anything: moved it
to sit directly after the Acceptance/Signature section instead, so the
call-to-action follows naturally from having just read the whole
document, with the header link as a shortcut for anyone who wants to skip
straight there. The same PDF pass caught two real copy bugs in
`generate.ts`, both now fixed: the timeline text appended ", from kickoff
to handover" onto `BuildTierInfo.timeline`, which already ends in "from
kickoff to handover" on every tier, producing a visible duplicate
("6-9 weeks from kickoff to handover, from kickoff to handover"); and the
recommendation text spliced `BuildTierInfo.forCompanies` (a standalone
label like "Most clients.") in as its own sentence between two others,
reading as a sentence fragment — reworked to weave it into the first
sentence instead ("...built for most clients.").

**On acceptance**, the proposal detail page offers one-click build
package creation reusing the existing `CreateBuildPackageButton` as-is
(pointed at the proposal's own `assessment_id` — no new component or
logic needed), shown once `status === "accepted"` and gated on the same
`getBuildPackageByAssessmentId()` check the assessment detail page
already uses, so it can't offer to create a second package once one
exists.

**Pages**: `/proposals` (list, filterable by org/status — same pattern as
every other filterable list in this app), `/proposals/[id]` (detail —
status/tier header, share-link panel, the accepted-state build-package
offer or the declined-state reason, a read-only preview of the full
document, staff-only `DangerZone`), `/proposals/[id]/edit` (one
`ProposalForm`, every generated text/number field editable, org/
assessment/tier shown read-only since they're what the content was
generated from), and the public `/proposal/[token]`. No manual "create
from scratch" page — per the request, the only creation path is
generation from a completed Full Assessment, and requirement 9's page
list doesn't call for one either.

**Delete** is staff-only `DangerZone`, confirming with the real company
name and current status — a plain delete with no follow-up logic (unlike
a build package's delete, which moves its opportunity back a stage);
deleting a proposal never touches the opportunity a prior acceptance may
have already transitioned, since that transition is a real, independent
fact about the CRM pipeline that happened, not something scoped to the
proposal record's own lifecycle.

**Verified end-to-end against the database**, same "admin client + real
records, not a browser" pattern as Stages 29/30 — but here using a fully
throwaway org/opportunity/completed-Full-Assessment fixture (rather than
mutating a real client's real opportunity stage) specifically because
acceptance has a real side effect on the linked opportunity that a
delete does not undo: generated a proposal and confirmed every carried-
over field matched the source report exactly, confirmed the paid-in-full
and half-upfront payment splits (including recomputation when only the
price changes), confirmed share-link generation/resolution/revocation
(including a garbage token and a revoked token both correctly resolving
to nothing), confirmed acceptance stamps the signed name/title and moves
the linked opportunity to `build_package_sold` with a null-`changed_by`
row in its stage history, confirmed decline on a second proposal from the
same assessment stamps its reason, confirmed an anon client sees zero
rows against the staff-only `proposals` table, then deleted the throwaway
organization and confirmed the cascade took the opportunity, assessment,
category scores, stage history, and both test proposals with it — nothing
left behind. Separately confirmed live over curl: `/proposals`
unauthenticated redirects to login (307), `/proposal/<bad-token>` 404s,
an unauthenticated `POST /api/proposals` is rejected (401), and an
unauthenticated `POST /api/public/proposal/<bad-token>/accept` 404s.

## Stripe Sync and MRR (Stage 40)

`src/modules/stripe/` — a **read-only** mirror of the connected Stripe
account (`acct_1T5srl2at2coPQ6Z`, VERUS OPERATING PARTNERS LLC). The
dashboard's MRR tiles read from this mirror — the only hand-entered
`subscription_line_items` they use are service lines billed outside Stripe
(see Tiles below) (the `/subscriptions` module and its
own per-subscription MRR are untouched, just no longer what the dashboard
reports).

**Read-only by construction**: `client.ts` exposes only `stripeGet`/
`stripeListAll` — there is no POST/DELETE helper anywhere, so nothing in
COMPASS can create/change/cancel anything in Stripe. API version is pinned
(`STRIPE_API_VERSION`, 2024-06-20) so the shape read never shifts. The
next invoice is therefore COMPUTED, not previewed: Stripe's old GET
upcoming-invoice endpoint refuses these subscriptions (they're
`billing_mode = flexible`) and its replacement, `create_preview`, is a
POST. `compute.ts` (pure functions) takes the next invoice as the current
period end, priced at whatever items are in effect at that moment — a
schedule phase starting exactly then wins, so a scheduled increase shows
its new amount. The scheduled change is the first future schedule phase
whose items differ from today's (or a future `cancel_at`, → $0). Amounts
are list price (unit × quantity), normalized to monthly by interval.
Verified against every subscription's real latest Stripe invoice: all
recurring amounts match; the only differences are mid-cycle proration
invoices (`subscription_update`) and a one-time `verus_referral_5000`
coupon (duration `once`, first invoice only) — no ongoing discounts or tax
exist on any subscription at the time of writing.

**Classification is by Stripe product ID** (`PRODUCT_PLAN_PRODUCT_IDS` in
`config.ts` — Verus Trading Bot + Extra broker account). A subscription
made only of those is a product plan: an individual subscriber, Product
MRR, never matched to an organization, never flagged as unmatched.
Everything else is a client subscription: Client MRR once linked to an
organization; until then it's "unmatched" — in neither Product nor
Client nor Total, but named with its MRR by the data-quality banner so it
can't be missed. Add a new product's ID there when a new self-serve plan
launches.

**Matching** (`match.ts`, pure): customer email against every
`contacts.email` (case-insensitive) first, then normalized company name
(lowercased, punctuation and trailing LLC/Inc/Co/etc. stripped) against
`organizations.name` — only when it points at exactly ONE organization;
anything ambiguous stays unmatched. Never creates an organization. Runs
only on client subscriptions with no link yet, so a link (automatic or
manual) is never overwritten by a later sync — the upsert writes only
Stripe-sourced columns. Manual attach (`AttachOrgControl.tsx` →
`PATCH /api/stripe/subscriptions/[id]`, staff only) is also how a wrong
automatic match is corrected (attach to the right org); there's
deliberately no "detach to nothing", since the next sync would just
re-match it.

**Schedule**: `src/instrumentation.ts` → `scheduler.ts` starts an
in-process timer (1 minute after boot, then hourly) — version-controlled
and shipped with every deploy, not a host crontab that could drift from
git. Skipped during `next build`. On demand: "Sync Stripe Now"
(`StripeSyncButton.tsx` → `POST /api/stripe/sync`, staff only) on the
dashboard and `/subscriptions/stripe`. `runStripeSync()` holds an
in-process lock so the timer and a click can't overlap; every run is
logged in `stripe_sync_runs`. Subscriptions that drop out of Stripe's live
list are re-fetched individually so a cancellation shows as `canceled`,
not a stale `active`.

**Tiles** (`getStripeDashboardMetrics()` in `data.ts`), classified
LINE BY LINE, in this order: (1) a Stripe line whose product — or price,
which overrides its product — carries metadata `verus_category` =
`service` (read from the product list on every sync, stored as
`is_service`/`service_key` on each item in `items`/`scheduled_items`) →
**Services MRR**; (2) the other lines of a subscription linked to a client
organization → **Client MRR** (RBL Safety); (3) the other lines of a
product-plan subscription (self-serve, not tied to an org — the Verus
Trading Bot) → **Product MRR**. A subscription carrying a platform line and
a service line splits across Client and Services by line, never counted
twice (`splitMonthly()` in `compute.ts`). `is_product_plan` is judged on
the non-service lines only, so a service line on top doesn't turn a
Trading Bot subscription into a client one. The platform lines of an
unmatched client subscription stay in no tile until attached (named in
the banner, as before); its service lines still count in Services.
Services MRR also adds open COMPASS `subscription_line_items` with
`revenue_category = 'service'` (for anything billed outside Stripe),
EXCEPT one whose organization already has a counted Stripe service line
for the same service — matched by service key (`verus_service` metadata,
else inferred from the name: va/seo/social/bookkeeping/marketing,
`serviceKeyFromText()` in `services.ts`) or an identical name. That line
item is excluded and named in the banner as a suspected duplicate.
`computeServicesBreakdown()` (pure, `services.ts`) is the one place this
is decided, shared by the tile and the banner. Total = Product + Client +
Services. $0 Services today: no Stripe product is tagged and no COMPASS
service line items exist. (The `/subscriptions/[id]` page's own
per-subscription Software/Service line-item labels are a separate thing
and were left as-is.) Active Subscriptions = Stripe status `active`; Upcoming
Renewals = next invoice within 30 days; New MRR This Month = MRR of
counted subscriptions created this calendar month. "This month"/"30 days"
are UTC (the server clock), and every timestamp shown says UTC. Every tile
carries a hint naming its source and the last successful sync time;
Total/Client also name the next scheduled change (e.g. RBL's Dec 7, 2026
move from $1,000 to $1,622/mo). Revenue and the banner render for VERUS
staff only — the Stripe tables are staff-only, so a client viewer would
otherwise see $0 tiles.

**Data-quality banner** (`DataQualityBanner.tsx`, `getDataQualityIssues()`):
renders only when something's wrong — an `active_client` organization
(excluding `is_demo`) with no live linked Stripe subscription, a live
client Stripe subscription with no linked organization, or a COMPASS
service line item suspected of duplicating a Stripe service line. Product-plan
subscribers are never flagged. Verified live by temporarily clearing
Northline's demo flag and unlinking RBL's subscription (banner named both
orgs and the unlinked subscription with its MRR), then restoring both.

**Pages**: `/subscriptions/stripe` (staff only — unmatched client subs with
attach controls, linked client subs with "Move", Trading Bot subscribers,
ended subs, recent sync runs); the organization Subscription tab gained a
"Stripe · Billing of Record" section (MRR now, next invoice, scheduled MRR,
current vs. scheduled items).

## The Public Website (Stage 18)

`src/app/(marketing)/` — what paid traffic lands on: Home (`/`), What We
Do, The Business Assessment, Build Packages (`/builds` — the internal
build-package list already owns `/build-packages`), Software Systems &
Support (`/systems-and-support` — the internal nav already owns
`/software-support`), Case Studies, About James Vance, Contact/Apply.
One shared `(marketing)/layout.tsx` wraps all of them in
`MarketingHeader`/`MarketingFooter` (`src/modules/marketing/`) — a
distinct, lighter chrome from both the authenticated `(app)` shell and
`/scan`'s deliberately nav-free minimal header, which stays untouched.
`MarketingHeader` is `"use client"` (the mobile hamburger menu needs
state) but never imports `BrandMark` directly — `BrandMark` is itself an
async Server Component (reads `app_settings` via a cookie-based client),
and a client module can only ever receive a Server Component as a prop,
never import and instantiate one — same `brand: React.ReactNode` prop
pattern `AppShell` already used. This broke the build once already; fixed
by rendering `<BrandMark>` in the (Server Component) layout and passing
it down, not inside the header itself.

**Positioning language is locked** — `marketing/positioning.ts` holds it
word for word (`POSITIONING.notConsulting`, `.approach`,
`.systemsAndProcesses`, `.whoWeServe`, `.delivery`), reused verbatim
across Home/What We Do/About rather than retyped. Do not rephrase it,
including `.approach`'s slightly unusual phrasing — it was given exactly
as locked text, not paraphraseable copy.

**Case studies** (`marketing/caseStudies.ts`) — RBL Safety and Radiant
Moments, written as "what was built" / "what changed," no invented
numbers, no testimonials. Each carries a `quotePlaceholder` field
(`"[Client quote to be added]"`) rendered on the Case Studies page,
clearly marked rather than left blank or faked — replace with a real
quote once one exists, never fill it with an invented one in the
meantime.

**Pricing pages never show a price list** (requirement 5) — `/builds`
and `/systems-and-support` pull tier content live from
`BUILD_TIER_INFO`/`SUPPORT_TIER_INFO` (so it can never drift from what
the client report says) but never render `.price`/`.priceLabel`, and run
every included/scope-list string through the same `redactPriceMentions()`
used for Stage 22's pricing-release gating to strip any embedded dollar
figure (e.g. the build tier's trailing subscription line, or a support
tier's "($35/mo per additional seat)" aside) — seats/hours/response-time
numbers stay visible since they're quantities, not prices, matching the
Stage 22 convention exactly. **A real leak this caught**: redacting the
*visible text* isn't enough if a list item's ORIGINAL unredacted string is
still used as the React `key` prop — React key values get serialized into
the page's HTML/RSC payload for hydration, so the raw "$500/mo" was
reaching the page source even though the rendered text correctly showed
"the reviewed rate." Fixed by keying every such list off the redacted
string instead of the raw one. Caught by grepping the actual live HTML
response for known dollar amounts after deploy, not by reading the
component code and assuming it was correct. The Business Assessment page
(`/the-assessment`) is the one deliberate exception — it states $2,500
plainly, per requirement 5, and also reads real category names/weights
and band labels live from `assessment_categories`/`assessment_bands` via
the admin client (same reasoning as `/scan`: that RLS is `to authenticated`
only, so an anon page has to read it through the admin client, same as
the public quick-scan flow already does), degrading gracefully to a
category-list-free version of the page if the read ever fails.

**Contact/Apply (requirement 6)** — `marketing/data.ts`'s
`submitContactInquiry()` needed zero schema changes: every form field
maps onto an existing `organizations`/`contacts`/`opportunities` column.
Revenue range (a bucket, not a number) goes into `organizations.notes`
as self-reported text, exactly like the Quick Scan flow already does for
the same reason — same precedent, not a new pattern. Runs via
`POST /api/public/contact`, admin client, no staff guard (same reasoning
as `/api/public/scan`: every write-RLS policy on these tables is
staff-only, so an anon request via the request-scoped client would have
zero access regardless). Lands on `/contact/thank-you`, which points back
at `/scan` while they wait.

**"Notify me" is email via Resend** (`marketing/notify.ts`,
`notifyNewLead()`) — the `resend` npm package, gated behind
`RESEND_API_KEY`/`LEAD_NOTIFICATION_FROM`/`LEAD_NOTIFICATION_TO` env vars
(gitignored `.env.local`, never committed). Never blocks or fails the
form submission — the CRM record is already saved by the time this runs,
so a missing key or a Resend outage degrades to "no email sent," not a
lost lead or a 500 to the visitor. There was no notification
infrastructure anywhere in this app before this stage (the existing Quick
Scan lead-capture flow just relies on checking the CRM Pipeline) — this
was a deliberate, asked-first decision, not assumed.

**SEO** (requirement 8): every marketing page has its own real
`title`/`description`/`openGraph` metadata export. `src/app/layout.tsx`
gained `metadataBase` (required — without it, Next silently resolves
Open Graph image URLs to `localhost` in production, breaking every
social-share preview; caught from the build's own warning, not assumed).
`src/app/(marketing)/opengraph-image.tsx` generates one shared branded OG
image for the whole site via `next/og`'s `ImageResponse` (no static
asset — it's built from the same locked palette in `globals.css`, so it
can't drift from the brand). `src/app/sitemap.ts` lists every marketing
page plus `/scan`, not `/contact/thank-you` (a post-submission utility
page, not meant to be indexed).

**Mobile** (requirement 7): every layout in this stage is mobile-first
Tailwind (`grid-cols-1` before any `sm:`/`lg:` override, no fixed pixel
widths anywhere in `(marketing)/` or `modules/marketing/` — verified by
grep, not assumed) and reuses `.page-container`'s existing responsive
`--page-pad` (48px → 20px under 640px, from Stage 1). `MarketingHeader`
collapses to a hamburger menu below `lg:`. Per the standing verification
rules, this app never uses Playwright/screenshots — so "tested at 375px"
here means confirmed responsive-by-construction (real breakpoints, no
fixed widths, the shared mobile padding override) via curl and code
review, not a rendered visual check; James does that part.

**About page real bio (Stage 26)** — the placeholder generic content
noted below was replaced with James's own approved bio, supplied verbatim
and never paraphrased: four fixed paragraphs in `about/page.tsx`
(`FIRST_PARAGRAPH`/`REMAINING_PARAGRAPHS`), a `SECTORS` chip band (Real
Estate, Oil & Gas, Telecommunications, Security, Construction, Sales,
Business Development) and a `CAPABILITIES` chip band (Business
Development, Acquisitions, Project Management, Sales Leadership,
Operational Systems, Process Improvement, Strategic Relationships) — both
pulled directly from the approved copy, not invented groupings. Chips
reuse the exact `glass-panel px-4 py-2` pill style already established on
the home page's "What VERUS Builds" list, not a new component. The hero's
visual is `OperatorDiagram` (`modules/marketing/AboutIcons.tsx`) — a
central node connected to seven satellite nodes, echoing the seven-sector
band on the same page — drawn in the same SVG line-art style as
`CategoryIcons.tsx`, never a photo, since no real photo or additional
biographical fact beyond the approved copy exists to use. This replaced
the old positioning-only page and its `POSITIONING`-quoting approach
cards entirely — the "Known placeholder, not fabricated" note that used
to live here no longer applies; there is nothing generic left on this
page to replace.

**Visual overhaul — real product visuals, layout variety, expanded
content, restrained motion (Stage 24)**. The marketing site's original
pass (above) was every section centered with no visuals; this stage fixed
that without touching the locked design tokens or positioning language.

*Hero visuals are the real report components, not screenshots.*
`BandScale`, `CategoryBars`, and `RankedBottleneckList` were extracted out
of `ClientReportView.tsx`/`AssessmentReportView.tsx` into standalone,
prop-driven components under `modules/assessments/` — both report views
were refactored to import and render the SAME extracted components, so
the marketing site can never visually drift from what a real client
actually sees. `AnimatedScoreGauge` (`modules/marketing/animation/`) wraps
the real `ScoreGauge` (unmodified, still used as-is by `QuickScanResult`)
and RAF-drives its `score` prop from 0 to target on scroll-in, rather than
duplicating the SVG. `marketing/sampleAssessment.ts` is the one fictional
dataset on the site — real category names/weights and real band
thresholds, but the per-category scores and the resulting enterprise
score/band/bottleneck ranking are all computed programmatically through
the actual scoring formulas (`categoryScore/10*weight` summed;
`(10-score)*weight` for bottleneck impact), never a hand-picked number, so
it can't be internally inconsistent under scrutiny. `ReportPreviewFrame`
composes `AnimatedScoreGauge` + `RankedBottleneckList` against that sample
data inside a CSS 3D-tilted panel (`[perspective:1600px]` +
`rotateY/rotateX`, no library) as the "shown at an angle" report preview.
Case studies deliberately got NO fabricated chart/score against the real
RBL Safety/Radiant Moments records — attaching sample data to a real
client would misrepresent an actual score; their expansion (a new
`situation` field, full Built/Changed layout) is real content only.

*Layout variety*: `TwoColSection` (visual/text, `reverse` to flip),
`PullQuote`, and `StatBand` are the new alternating-layout primitives used
across Home/What We Do/The Assessment in place of "centered heading over
cards"; background plane alternates between the base gradient and
`--surface` per section so sections read as distinct bands.

*Motion*: `modules/marketing/animation/` — `useInView` (one-shot
`IntersectionObserver`, disconnects after first trigger),
`FadeUp` (opacity/translate on scroll-in), `AnimatedNumber` (RAF count-up,
ease-out cubic), all respecting `prefers-reduced-motion` (both a JS
`matchMedia` check and Tailwind's `motion-reduce:` variant) — reduced
motion jumps straight to the end state, never gets stuck mid-animation.
Home, The Assessment, Case Studies, and What We Do got full content and
layout rewrites; Build Packages, Software Systems & Support, About, and
Contact got the `FadeUp` motion treatment applied for site-wide
consistency but no content or layout changes, since they weren't named in
this stage's content-expansion scope.

*Content*: Home added a plain-spoken who-this-is-for/who-this-is-not-for
section and a real 6-question FAQ (`WHO_THIS_IS_FOR`/
`WHO_THIS_IS_NOT_FOR`/`FAQ_ITEMS` in `positioning.ts`) via a client-side
`FaqAccordion`. The Assessment page shows one real seeded question
(`SAMPLE_QUESTION` in `sampleAssessment.ts`) with all four answer choices,
plus an explanation of the 0-3 answer ladder. What We Do added a
per-build-category breakdown (websites/software/SOPs/dashboards/
automations/documentation/ongoing support), each with concrete
`includes` bullets, alternating sides via `TwoColSection`.

**Verifying the report-view refactor against real data**: because
`BandScale`/`CategoryBars`/`RankedBottleneckList` now back BOTH the
marketing site and the one real completed Full Assessment in the database
(RBL Safety LLC), the standing no-Playwright rule's usual verification
(typecheck/build/curl) can't render an authenticated internal page. Closed
that gap with a one-off script (written under the project root, deleted
before commit) using `renderToReadableStream` — not `renderToStaticMarkup`,
which can't await async Server Components like `BrandMark` — to render
`ClientReportView` and `RankedBottleneckList` directly against
`getAssessmentReport()`'s real output for RBL Safety LLC via the admin
client, confirming full output length, all ten category names, the band
scale, and the ranked list all render correctly, and that no internal-only
string (`Save`/`Delete`/`Override`) leaks into the client-facing view.
This is direct DB-backed server rendering, not a browser or screenshot —
consistent with the standing verification rules, and the closest
equivalent to a real request this app's rules allow for a page a live curl
can't reach.

**Playwright visual QA pass (Stage 25)** — the no-browser rule was scoped
(see Standing Rules) to allow Playwright for judging and fixing visual
design specifically. `playwright` is now a devDependency; its Chromium
browser and system deps are installed in this container
(`npx playwright install --with-deps chromium`), never Docker-labeled or
added to the production image — it's a local dev/QA tool only, not a
runtime dependency. Screenshotting every marketing page (plus `/scan`)
full-page at 1440px and 375px surfaced three real defects invisible to
typecheck/build/curl: (1) `what-we-do`'s seven build-category visuals were
empty glass-panel boxes holding only a number and a title — replaced with
real hand-drawn SVG line-art diagrams in `CategoryIcons.tsx` (a browser
frame, an app window, stacked SOP documents, a bar/line dashboard chart,
connected automation nodes, a document, a shield-check), stroked in the
locked brand tokens, never a stock photo; (2) `/scan`'s wrapper forced
`min-h-screen` with top-aligned content, leaving a large dead gap below a
short form on any viewport taller than the content — fixed by keeping the
viewport-height wrapper (a `min-h-full` percentage-based wrapper doesn't
resolve against `body`'s own `min-h-full`, so switching to that quietly
reintroduced the bug — viewport units were the correct fix) but centering
the `<main>` content vertically within it (`flex-1 justify-center`) so the
empty space reads as intentional whitespace around a centered form, not a
broken layout; (3) the hero `ReportPreviewFrame`'s "shown at an angle" 3D
tilt (`rotateY/rotateX`) was too subtle at -8°/3° to read as intentional —
increased to -16°/6° with a stronger directional drop-shadow. Also
tightened section vertical padding/gaps across every marketing page
(`py-16 sm:py-20/24` → `py-11/12 sm:py-14/16` site-wide, `what-we-do`'s
per-category row `gap-16` → `gap-10`) since the original spacing, while
individually reasonable, compounded into excessive dead space page over
page. **Screenshot-capture artifacts that were investigated and confirmed
NOT real bugs, so they were not "fixed" in application code**: a single
instant `window.scrollTo` jump leaves most below-the-fold
`FadeUp`/`AnimatedNumber`/`AnimatedScoreGauge` elements stuck at their
pre-animation `opacity-0` state in a screenshot (real visitors scroll
gradually, so this never happens to them) — worked around in the
screenshot script with a stepped scroll, not a code change; and a faint
duplicate of the footer's copyright line renders near the top of some
very-tall (2000px+) single-viewport Chromium screenshots — confirmed via
`elementFromPoint` and a full DOM text search that no such element exists
at that position or anywhere but the real footer, so this is a headless-
Chromium tile-rendering quirk specific to unusually tall single-frame
captures, not a rendering bug in the app.

**Real imagery, motion, and logo wiring (Stage 27)** — the site had zero
photography or real product screenshots before this stage; text-on-
gradient was the entire visual language. Fixed without touching the
locked tokens or positioning copy.

*Product screenshots, never real client data.* A `Northline Mechanical`
organization (obviously fictional, `notes` field states plainly it's a
seeded demo org for marketing screenshots) got a real Full Assessment
answered and completed through the actual data-layer functions
(`createAssessment`/`saveAnswer`/`completeAssessment` in
`assessments/data.ts`, not hand-written SQL), using the same category
score targets as `sampleAssessment.ts` so the resulting score (45,
Emerging Operator) matches the fictional data already shown live
elsewhere on the site — one consistent illustrative story, not two
disconnected ones. Two Playwright screenshots were captured against this
real org and never any real client: the public share-link runner
mid-question (`/assessment/[token]`, reachable with no auth) for the
assessment-runner shot, and the real `ClientReportView` at
`/business-assessments/[id]/report` — which required creating a
temporary `verus_staff` auth user + profile row to log in as, screenshot,
then delete immediately after (never left in the system). Both raw
screenshots were cropped with `sharp` to just the relevant content (no
dead margins, no confidential banner) and saved as optimized WebP under
`public/images/product/`. `BrowserFrame.tsx` wraps both in a subtle
title-bar mockup (three muted dots, a fake address pill) — never the
cliché red/yellow/green traffic lights. `HeroReportVisual.tsx` shows the
report screenshot at a real CSS 3D tilt (`perspective` + `rotateY/rotateX`
on a nested div, separate from the outer parallax div — combining both
transforms on one element would have one silently overwrite the other)
with restrained scroll parallax; `RunnerScreenshotVisual.tsx` shows the
runner screenshot flat, with a lighter parallax drift. Both replace what
requirement 6 explicitly forbade building: neither is an interactive
assessment on the marketing site, both are static images of the one real
flow at `/scan`.

*Photography.* Six free-to-use Unsplash photos (construction, warehouse,
office, a road-work truck — verified as `images.unsplash.com/photo-...`,
never a paid `plus.unsplash.com` Unsplash+ image) were downloaded,
resized, desaturated and darkened with `sharp`
(`saturation: 0.3, brightness: 0.75`), and saved as WebP under
`public/images/photography/` — never hotlinked. `PhotoSection.tsx` is the
one shared way any page uses one as a section background: a `92%` navy
tint plus a top/bottom black gradient, strong enough that a bright source
photo (the office desk shot originally left a face and shirt clearly
visible right behind body text) still reads as pure atmosphere. Used on
Home (`Who This Is For`/`Not For`, and the closing CTA) and once per case
study in `caseStudies.ts`'s new `photo` field — a real, industry-
appropriate atmosphere shot, never a photo implying it's the actual
client or their real site.

*Motion.* `useParallax.ts` (new, alongside the existing `useInView`/
`FadeUp`/`AnimatedNumber`) mutates `style.transform` directly via `rAF`
on scroll instead of a React state re-render, and is a no-op under
`prefers-reduced-motion`. A new `.hover-lift` utility in `globals.css`
(`translateY(-4px)` + a stronger shadow, transition-only — no motion
under reduced-motion) is applied to every marketing card that reads as a
scannable/clickable option: case study cards, build/support tier cards,
and the "How It Works"/"Four Steps" step cards — not applied to purely
informational single-panel cards (the score/gauge showcase, the fit
lists), where a lift would signal interactivity that isn't there.

*Logo, favicon, OG image.* The marketing header/footer already rendered
the real uploaded `app_settings.logo_url` via `BrandMark` (built in
Stage 18/23) — nothing to fix there. The favicon and OG image did not: a
static `favicon.ico` can never reflect an uploaded logo, and
`opengraph-image.tsx` only ever drew the text wordmark. Added
`src/app/icon.tsx` — a dynamic favicon reading the same
`app_settings.logo_url` (admin client, since a favicon request has no
guaranteed cookie/session context) and falling back to a gold "V"
monogram; updated `opengraph-image.tsx` to show the real logo image above
the headline when one exists, falling back to the existing text wordmark
otherwise. **Real bug this introduced, caught and fixed**: Next serves
both as dynamic routes at `/icon` and `/opengraph-image-<hash>`, and the
proxy's middleware matcher only ever excluded `_next/static`/`_next/image`/
`favicon.ico`/`api` — every OTHER path falls through to the auth check
unless explicitly listed. `/opengraph-image` was already covered by an
existing `isMetadataPath` check; `/icon` was not, so the new favicon
404'd into a login redirect for every single page load. Fixed by adding
`/icon` to that same `isMetadataPath` check. **A second, separately
caught instance of the identical bug**: the new `public/images/` photos
and product screenshots hit the exact same gap (nothing in the matcher or
`PUBLIC_PATHS` covers arbitrary `public/` files, only specific generated
routes) — every image 404'd the same way before `/images` was added to
`PUBLIC_PATHS`. Both were caught by literally curling the asset URLs
after deploy and seeing 307-to-`/login`, not by reading the proxy code
and assuming it was fine.

**Compass rose motif and general visual depth pass (Stage 32)** —
targeted feedback that the site read "flat and safe." `CompassRose.tsx`
(`src/shared/ui/`, shared across marketing/assessments/proposals — not
`modules/marketing/` — since it's used from all three) draws a real
16-point mariner's compass rose entirely in SVG, generated
programmatically from trig (no static asset): 4 primary points (N/E/S/W),
4 intercardinal, 8 secondary intercardinal, each a faceted kite split
into a lit half (`--gold-light`) and a shadowed half (`--gold` at lower
opacity, always on the same side, implying one consistent light source),
a degree ring with minor/major tick marks, and three fine concentric
rings — every color one of the locked tokens, `opacity` the one knob
callers use to push it down to watermark level.

`CompassHeroBackground.tsx` (marketing-only, `"use client"`) is the hero
centerpiece: rotates a full turn every 5 minutes (`compass-spin-slow` in
globals.css, `prefers-reduced-motion` disables it) and drifts with the
existing `useParallax` hook. **A real bug caught only by screenshotting
and zooming in, not by reading the code**: the first version centered the
rose behind the whole hero, and at 1440px its dense central hub — where
every spike converges — sat directly behind the headline, with one spike
visibly slicing through the text. Fixed by moving the rose toward the
LEFT side (mostly behind the opaque report-screenshot mockup, which
hides the busy hub entirely) and adding a `mask-image` linear-gradient
fade on the container itself (`black` through 48%, `transparent` by
68%) — the mask guarantees the text column is clear by construction,
not by hoping the positioning math stays clear of it as copy changes.
Took four rounds of screenshot-and-crop to land on: big enough to bleed
off the hero's top/bottom/left edges, positioned so its visible slice
falls in the gap between the mockup and the masked-out text column, and
opacity/spike-width tuned up twice after the first two passes read as
generic radiating lines rather than a recognizable compass (spikes
widened, ring/tick opacity dropped slightly relative to them so the star
reads as the dominant shape). `CompassDivider.tsx` is the quieter reuse
on two section dividers (the Pull Quote and Proof Points sections) — a
static, non-rotating partial rose bleeding off one edge at ~0.09 opacity;
the Proof Points one was first placed on the LEFT, directly behind that
section's own opaque bottleneck-list card (invisible), and was moved to
the RIGHT (behind the plain-background text column, like Pull Quote)
once that was noticed in the same screenshot pass. The same
`CompassRose` also appears as a faint static watermark (`opacity={0.07}`,
no animation) behind the cover of both `ClientReportView.tsx` and
`ProposalDocument.tsx` — verified on screen AND in the actual print PDF
output (Playwright's `page.pdf()`), where it correctly adopts the
print-safe palette `.client-report` already redefines, since it's drawn
from the same CSS custom properties as everything else on the page.

**Other depth/flare, all additive and scoped to avoid regressing the
internal CRM app's existing look**: a `.grain-overlay` fixed noise
texture (an inline SVG `feTurbulence` data URI, `mix-blend-mode:
overlay`, 3.5% opacity) applied only via the `(marketing)` layout —
deliberately not on `body` globally, since nobody asked for the dense
internal tables/forms to look different. `.glow-gold-idle` gives primary
buttons (and only primary — `Button`/`LinkButton` everywhere, app and
marketing both) a resting glow that intensifies on hover, layered on
top of the existing shared `.glow-gold-hover` rather than changing it,
so secondary/ghost buttons are untouched. `.glass-panel-elevated` is an
opt-in deeper-shadow modifier (used so far only on the home page's
score-gauge card) rather than a rewrite of the shared `.glass-panel`/
`.glass-panel-strong` every screen in the app already depends on — a
global shadow change was a bigger blast radius than this feedback, which
was clearly about the public-facing site, actually asked for. `.gold-
hairline` (a center-faded 1px gradient line) fills the one home-page
section boundary that had no separator at all; every other transition
already had one via the pre-existing `border-y border-[var(--hairline)]`
pattern, which is itself already gold-tinted. `.hero-light-sweep` is a
single non-looping diagonal light pass on hero load (plain CSS
`animation`, no JS, `both` fill-mode holds the invisible end state).
`ScoreGauge.tsx` (the real gauge — Quick Scan, client report, and this
marketing sample all share it) gained a blurred "ghost" arc on a slower
`stroke-dashoffset` transition (900ms vs. the real arc's 500ms) behind
the real one — the lag between the two while animating is what reads as
a comet trail; invisible at rest since both arcs converge to the same
offset once the sweep settles, so it's a no-op everywhere the gauge
doesn't animate.

**Verified via Playwright screenshots at 1440px and 375px, iterated
across four rounds** per the explicit request (the standing no-Playwright
rule is scoped to allow this for visual/design judgment specifically) —
the hero-overlap bug above was the real finding; also confirmed the
compass reads correctly at 375px (confined to roughly the first
viewport-height of the hero rather than centered in the much-taller
mobile stacked layout, which would have put it far below the fold), the
button glow renders on `/scan`'s real submit button, the grain class is
present on marketing HTML and absent from `/dashboard`'s, and the
internal `/business-assessments/[id]/report` page (via a temporary
`verus_staff` account created, screenshotted, and deleted immediately
after — the same precedent as Stage 27) and a real public proposal share
link both show the cover watermark correctly on screen and in print.

**What We Do density fix (Stage 33)** — direct feedback that the seven
build-category diagrams sat as small squares in oversized columns, with
a large dead gap to their own text. `what-we-do/page.tsx`'s per-category
section was restructured from seven full-width alternating
`TwoColSection` rows into a dense 2-up `grid` where each category is ONE
`glass-panel-strong` card holding both the diagram and its text side by
side (stacked on mobile) — the fix is structural, not just a size bump:
diagram and text can no longer be at opposite ends of the screen because
they share a card. The seventh (Ongoing Support) spans both columns as a
closing row. Page height dropped from 3847px to 2857px at 1440px width
(a ~26% reduction) from tightening the section's own vertical padding
and the grid gap alone. Each diagram sits in a new `.diagram-screen`
panel (globals.css) — a warm radial glow plus a fine graph-paper grid
background, replacing the old flat panel fill — plus a soft blurred gold
glow behind the icon itself, and is rendered larger relative to its now
properly-sized container. `IconReveal.tsx` (new, in `modules/marketing/`)
wraps each icon and toggles an `.icon-draw-in`/`.in-view` class pair via
the existing `useInView` hook; the CSS targets `> svg > *` generically
with staggered `transition-delay`s per `nth-child`, so every hand-drawn
icon's own mix of rect/line/circle/path elements fades up in sequence on
scroll with zero per-icon markup changes. `SupportIcon` and
`DocumentationIcon` (the two sparsest of the seven, at 2 and 6 elements)
gained a few extra details each (a secondary offset outline, corner
accent dots, an inner ring, a small checkmark) so they read as
comparably rich to the other five.

**Audited every other marketing page for the same "small element in an
oversized container" pattern (requirement 6) and found none** — Builds
and Systems & Support's hero `DiagramHero` (a 380px square) sits well
matched against its text column; Case Studies' large real photos next to
shorter paragraph text is normal editorial pacing, not a broken layout;
The Assessment, About, and Contact all pair real content of comparable
visual weight. Verified by screenshotting all seven marketing pages
full-page at 1440px and comparing page heights/proportions before
concluding only What We Do's category section actually had the defect —
not by assuming the rest were fine.

**Verified via Playwright screenshots at 1440px and 375px, iterated
across two rounds**: the first pass fixed the diagram/text pairing and
texture but left a residual gap — the diagram panel's fixed height
didn't match its row's actual text height in cards with more bullet
points (SOPs, Automations), leaving dead space at the bottom of the
diagram column. Fixed by switching the card to `items-stretch` and the
diagram panel to `min-h-36` with `h-auto` on `sm:`, so it fills exactly
as tall as its row's content on every card, confirmed by re-screenshotting
and checking each card's icon-panel and text-column bottom edges align.

**The Assessment: real fixes over stock imagery and flat data (Stage
34)** — three specific problems, all confirmed by direct inspection of
`dashboard-laptop.webp` before touching anything, not assumed from its
filename: it was a literal generic analytics-dashboard stock photo with
meaningless numbers ("57.1%", "479K", "17min") sitting behind the exact
section arguing VERUS produces real measurement, not generic dashboards.
Removed entirely (the file deleted, not just unreferenced — it was
explicitly the subject of the complaint, unlike an incidentally-orphaned
file elsewhere in this app that gets left in place). The section's
`PhotoSection` wrapper is now a plain `bg-[var(--surface)]` band with a
`CompassDivider` for brand texture instead — reusing Stage 32's motif
rather than inventing a new treatment.

**Audited every marketing page's photography for the same mistake and
found no other offender** — every other `PhotoSection`/`PhotoFrame` src
was opened and confirmed to be a real work/people photo (construction,
warehouse, a handshake, a whiteboard discussion, someone's actual desk,
a checklist being filled in by hand) rather than staged business-stock
imagery, so nothing else needed to change.

**Hero fixed with a reusable "stage" pattern, not just a bigger image**:
`ScreenshotStage.tsx` (new) wraps the existing, unmodified
`ScreenshotVisual` in a `.diagram-screen` backdrop (the same textured
panel What We Do's category diagrams use — Stage 33) sized to the full
column height (`min-h-[480px]` on `sm:`) with a soft gold glow and a
faint compass watermark behind it, so the screenshot sits on a designed
surface instead of floating in empty space that happens to be however
tall the text column next to it is. The screenshot itself also grew
(`max-w-md` → `max-w-xl`).

**The category-weight section, previously ten identical flat rows with a
number, now makes the weighting the point**: `CategoryWeightChart.tsx`
(new, `"use client"`) draws one bar per category with LENGTH
proportional to weight — Operations (20) draws a bar four times the
length of Vision (5), the exact ratio named in the brief — plus bolder,
larger type on the top two categories for a second layer of hierarchy,
and each bar animates from zero width once scrolled into view via the
same `useInView` hook every other reveal on the site uses. This is a
new, purpose-built component, not a repurposing of `CategoryBars.tsx`
(the real client-report component one section down on this same page) —
that one's bar is tied to a category's live SCORE with red/yellow/green
tone, a completely different meaning from a STATIC weight distribution,
and reusing it would have misrepresented what the bar means.

**Extended the exact same "flat panel → textured stage" fix to
`DiagramHero.tsx`** (used by Builds, Systems & Support, About, and What
We Do's own top hero) once it became clear, screenshotting those pages
side by side with the newly-upgraded assessment hero, that they now read
as comparatively flat by the bar this stage had just raised — one shared
component change fixed all four pages' heroes consistently rather than
leaving the site visually inconsistent. Audited every other page for a
flat list where the underlying data has real hierarchy worth showing
(requirement 4's third check) and found none — build/support tier cards
compare different products side by side, not a shared magnitude scale,
so a bar-length treatment there would misrepresent them; `RankedBottleneckList`
is a real client-report component shared with the internal app and was
left untouched, since redesigning it wasn't asked for and would affect
what an actual client sees, not just this marketing page.

**Verified via Playwright screenshots at 1440px and 375px**: the compass
divider was first placed on the same side as the now-opaque weight-chart
card (invisible behind it, the identical mistake Stage 32 made and fixed
once already) — caught by the same zoomed-crop technique and moved to
the text-column side, where it's actually visible. Confirmed live: zero
references to the deleted stock photo remain in the rendered HTML of any
page, and the weight chart's bar-length ratios read correctly against
the real seeded category weights (20 down to 2) at both breakpoints.

**Services page (Stage 38)** — `/services` (`(marketing)/services/page.tsx`),
in the header nav and footer between Systems & Support and Case Studies,
plus `proxy.ts`'s `PUBLIC_PATHS` and `sitemap.ts`. Content lives in
`marketing/services.ts` (`SERVICE_AREAS`, `WHY_THROUGH_VERUS`,
`SERVICE_TIMING`, `SERVICES_PRICING_NOTE`) — the four areas (Marketing/
SEO/Paid Advertising, Personal Assistants, Administration, Virtual
Assistance) with the supplied copy. **Every service name that also exists
in the client report's add-on config is pulled from
`assessments/supportAddOns.ts` by reference**, never retyped: the three
marketing add-ons and Bookkeeping via `addOnName()`, the VA roles via
`vaRoleName()`/`VA_ROLES`, and the 20-hr/week minimum via
`VA_MINIMUM_HOURS_PER_WEEK` — both lookups throw if the configured name
no longer exists, so a rename in the config fails the page loudly rather
than silently dropping a chip. Prices from that config are deliberately
never read (no `priceLabel`, no `hourlyRate`, and `VA_TERMS` is not
rendered because one of its lines quotes a local-hire hourly rate) — the
page shows no price list, same stance as Builds and Systems & Support,
and says pricing is confirmed on the call or in the assessment. Timing
is stated exactly as given and nowhere else: virtual assistance and
administration follow a completed build, marketing can start any time;
Personal Assistants carries no timing claim since none was supplied.
Four new SVG diagrams in `marketing/ServiceIcons.tsx` (same line-art
style/tokens as `CategoryIcons.tsx`), mapped by slug in
`serviceIconMap.tsx` so `services.ts` stays a JSX-free data module, plus
a `StaffedSystemDiagram` hero in `PageHeroIcons.tsx`. Layout is the
site's standard alternating `TwoColSection` rows with alternating
`--surface` bands, `FadeUp`/`IconReveal` motion, a `PhotoSection` "why
through VERUS" band, a `CompassDivider` timing section, and a
`PhotoSection` pricing/CTA close. Home gained a "Services" block (after
How It Works) — four linked cards reading the same `SERVICE_AREAS` data
and icons, pointing at `/services#<slug>`. Verified via Playwright
screenshots at 1440px and 375px over two rounds: the only fix needed was
the Home cards' icon panels, which at 96px tall made the icons read small
in a wide panel (the Stage 33 "small element in an oversized container"
pattern) — enlarged to 128px panels with 112px icons.

**Compass as the guiding visual + home page flow (Stage 39)** — visual/
layout only; no copy, pricing, structure or nav changes. The home hero's
`CompassHeroBackground` (a 175vw rose bleeding off the edge behind a
right-fade mask) was replaced by `HeroCompassStage.tsx`: the same
`CompassRose` drawn whole and uncropped in a square stage sized to the
visual column, at much higher contrast, with the real report screenshot
laid over its lower-right quadrant so the hub and N/W/S points stay in
view. It never sits behind the text column, and on a phone the same full
rose just scales down. `src/shared/ui/CompassMark.tsx` is the small
scaled-down mark (same `CompassRose`, no new artwork): `CompassHandoff`
(hairline, mark, hairline) replaces the home page's two `gold-hairline`
dividers, and the mark sits beside the eyebrow on `/scan` and
`/the-assessment` and beside the title on `/assessment/[token]`. The two
large bleeding `CompassDivider`s on home were removed (other pages keep
theirs). Home now alternates text/visual sides strictly down the page
(hero text-left, Problem visual-left, See It text-left, Start Here
visual-left, Proof text-left). Every home section uses `.section-y`
padding and `.section-stack` gaps (globals.css), and every card on the
page is `Card strong` (`CategoryBars`/`RankedBottleneckList` gained an
opt-in `strong` prop, default unchanged for the client report); the stat
row now sits in a card too. Services cards on home are typographic only
(index, title, lead), with no icon panel, until real screenshots are
supplied. **Real bug fixed**: `.section-label` is unlayered CSS, so its
`color: var(--muted)` beat Tailwind's layered `text-[var(--gold-light)]`
utility and every "gold" eyebrow on the site rendered grey (confirmed
via computed style). Marketing eyebrows now use `.section-eyebrow`
(11px/600/0.14em, gold-light); the home Fit cards' green/red labels use
the `!` important modifier for the same reason. Internal-app uses of
`section-label` are untouched.

**Public site redesign (Stage 41)** — new palette, type and homepage.
*Theme*: `.mkt` in `globals.css` (applied by `(marketing)/layout.tsx` and
`/scan`'s root div) redefines the shared tokens inside that subtree only —
ground `#08090b`, raised `#121316`, light `#f4f4f0`, accent `#c4f43b`,
white, muted-on-dark `#8e9198`, muted-on-light `#5a5c63`; `--navy`/
`--navy-2` map to ground/raised and `--gold`/`--gold-light` to the accent,
so no navy or gold can render on a public page (verified by walking every
element's computed colours on all eleven public routes) and the compass
rose re-tints to the accent with no new artwork. `.mkt-light` (light
sections) and `.mkt-accent` (full-bleed CTA bands) re-scope text/surface
tokens for their backgrounds. Headings 700 / -0.04em; Geist Mono only via
`.mono-label`/`.section-eyebrow`/`.section-label` (small uppercase, wide
tracking); `.font-tabular` falls back to Geist inside `.mkt`. Glass panels
become flat 20px-corner raised surfaces. Buttons become pills (min 44px):
`buttonStyles.ts` now also emits marker classes `btn btn-<variant>` that
have NO styles outside `.mkt`, so the app's buttons are untouched. Fonts
are still loaded from Google Fonts via `next/font/google` in
`src/app/layout.tsx` (self-hosted at build time). The favicon (`icon.tsx`,
shared with the app) was left gold.
*Nav* (`MarketingHeader.tsx`) carries only the homepage sections (What we
do / What we've built / How we help / Next steps → `/#…` anchors), Log in
and a "Book a call" pill; link targets live in `marketing/links.ts` (a
plain module, so server components get real strings — constants exported
from the `"use client"` header would arrive as client references). The
footer links everything else, including the pages that left the nav (The
Assessment, Build Packages, Systems & Support, Services, Case Studies,
About, What We Do). "Book a call" → `/contact`, "Take the free scan" →
`/scan` — neither form changed.
*Homepage* (`(marketing)/page.tsx`, components in `marketing/home/`):
hero (rotating compass behind the right side, `compass-spin-slow`, off
under reduced motion) → RBL Safety product shot in `BrowserShot` →
`Marquee` (list rendered twice, second copy `aria-hidden`; reduced motion
stops it and drops the copy) → What we do (light) → accent CTA → What
we've built intro → six platform rows from `home/platforms.ts`
(alternating dark/light, screenshots in `public/images/platforms/`) → How
we help → accent CTA → What happens next (light) → free scan block.
Copy was supplied verbatim — don't rephrase it. The old homepage's
components (`HeroCompassStage`, `CompassHandoff`, etc.) are no longer used
by the homepage but were left in place.

**Operating Partner repositioning, AI section, service pages (Stage 42)** —
supersedes every earlier public-site note it conflicts with (Stage 18's
locked positioning lines, the $2,500 exception, Stage 38's four service
areas as the hub, Stage 41's nav and homepage order).

*Identity*: `marketing/positioning.ts` is the single source — `IDENTITY`
(role, the one line, the three "what an operating partner is" lines),
`METHOD` (Find it / Build it / Run it) and `SIX_LINES` (titles, copy and
links). VERUS is the operating partner for owner-run companies; never a
software shop, coaching or mentoring. Always "systems and processes",
both. Never lead with the assessment. **No prices on any public page, no
exceptions** (`/the-assessment` lost its $2,500; `/builds` drops the
config's priced subscription line; `/systems-and-support` still runs tier
text through `redactPriceMentions()`). The only dollar figures left are
the $1M–$25M who-we-serve line and the forms' revenue ranges.

*Pages*: `/ai` + four, and `/services/{advertising,social-media,seo,
virtual-assistants}`. The eight detail pages are data in
`servicePages.ts`, one layout (`ServicePageView.tsx`), two `[slug]` routes
that 404 on anything not in `routes.ts`. Routes live in `marketing/routes.ts`, read
by the proxy, the sitemap and the routes — add a page there plus its
content. `blocks.tsx` holds the section blocks every public page uses.
The virtual-assistant rules come from `services.ts` (`VA_RULES`).

*Proof rule*: proof may only use facts in `home/platforms.ts` and
`caseStudies.ts`. `proof` names a platform and renders its supplied copy
unchanged; pages with no real proof (social media, SEO) omit it, and AI
office staff / AI customer assistants say plainly that the system shown is
not an AI example. `quotePlaceholder` is no longer rendered — add a real
quote before showing one.

*Motion*: `motion/SystemInMotion.tsx` + `motion/scenarios.ts`, styled by
`.sim*` in globals.css (container queries: across when wide, down a rail
when narrow). The component only advances `data-state`. Stops off-screen,
on a hidden tab and on its Pause button; reduced motion shows every stage
finished. Always labeled "Example", with no amounts or client names.

*SEO*: use `pageMetadata()` from `marketing/seo.tsx` for every public page
— a page-level `openGraph` REPLACES the parent's, which is why every page
but Home had no share image. The image is now the `/og` route (was
`opengraph-image.tsx`). `/robots.txt` (`app/robots.ts`) is new; it used to
redirect to login. Organization JSON-LD is in the marketing layout, `/scan`
and `/start`; `FaqBand` is the way to render a FAQ, since it carries the
FAQPage data. `/start` now sits in `.mkt`, leads with the call, and is
still noindex with no navigation.

**Platform videos (Stage 43)** — `PlatformShot` (`marketing/home/`) is the
one way to show a platform anywhere on the public site: a recording for the
slugs in its `VIDEO_SLUGS`, otherwise the still from `platforms.ts`.
Recorded: W2D LeadFlow, VERUS Trading Bot (public product site), Radiant
Moments, etrax (Stage 69). Still images only: RBL
Safety (no admin key in its own environment) and VERUS Trading (its own
password login, no sign-in link) — none could be entered within the stage's
view-only rules. Files are `public/videos/platforms/<slug>.{webm,mp4,jpg}`
(1280x800, silent, under 2.5 MB); `/videos` is in `proxy.ts`'s public paths.
`PlatformVideo` server-renders only the lazy poster, adds the `<video>` when
it first scrolls into view, pauses off-screen and on its Pause button, and
never loads video under reduced motion. To add one: record GET-only with the
mask, view frames from every second of the ENCODED file, drop the three
files in, add the slug. The mask rule that worked: scramble every text node
before it is painted unless it is a string in that app's own source, then
blur it, and always mask dollars, emails, phones, addresses, initials and
names even when they are in the source. The recording scripts were one-off
and are not in the repo. Home has no separate hero product shot (Stage 42
replaced it with `SystemInMotion`), so video starts at the platform rows.

**AI use-case pages (Stage 44)** — seven pages under `/ai`
(`ai-office-assistant`, `ai-appointment-setter`, `ai-medical-scheduling`,
`ai-reminders-and-notifications`, `ai-lead-follow-up`,
`ai-advertising-automation`, `ai-social-media-automation`), on the Stage 42
pattern: content in `servicePages.ts`, layout in `ServicePageView`, one
scenario each in `motion/scenarios.ts`. `AI_USE_CASE_ROUTES` in `routes.ts`
is spread into `AI_ROUTES`, so the proxy, sitemap, footer and `[slug]` route
pick them up. `AI_USE_CASE_PAGES` (these seven) and `AI_KIND_PAGES` (the
Stage 42 four) split `AI_PAGES`. A page with `steps` is a use-case page: it
gets the numbered "what the AI does" band and the free scan as the second
call to action (hero and `CtaBand scan`); pages without it are unchanged.
"What AI can take off your plate" is on `/ai` (all eleven, replacing the old
"Four kinds" heading) and, names only, on Home after the six lines.
*Honesty*: these describe what VERUS builds, not past work. Proof appears on
four pages, each note saying the platform is NOT an example of that AI
(office assistant: etrax; appointment setter and advertising: Radiant
Moments; lead follow-up: W2D LeadFlow). Medical, reminders and social media
have none because no real platform supports them; don't add one until it
does. The medical page makes no HIPAA or certification claim: its only
privacy statement is that requirements are scoped and built in for each
practice. Keep it to that sentence.

**The client is in charge (Stage 45) — standing copy rule for every public
page.** VERUS builds whatever the client wants built. The CLIENT decides
what the AI does by itself and what waits for a person. No public page may
say or imply that VERUS won't build, won't allow or doesn't do a kind of
work, or that VERUS imposes an approval, a limit or a hand-off to a person.
Write it as the client's choice: "It can run fully by itself, or stop for
your approval wherever you want it to. We build it to your rules." Outbound
calls and texts are "built to your rules and to the laws that apply to your
business". Never turn that into a promise that something is legal or
compliant. These stay as they are and are not "limits": every answer that
VERUS does not guarantee leads, sales, rankings or ad results; the answer
that customers are told they are talking to AI; the virtual-assistant rules
in `services.ts`; the medical privacy sentence, word for word; and the
platform proof copy and notes (facts about existing systems).

**The owner runs the business (Stage 52) — standing copy rule for every
public page, email template and meta description.** Public copy never says
or implies that VERUS runs the client's company or business: no "we run
it", "stay(s) to run it", "stay on to run it", "run it with you", "build it
and run it". VERUS builds it, fixes it, stays on as the operating partner,
supports and improves what it built, and runs the client's advertising,
social media and staffing each month. "Run it" stays where the client or a
customer runs something (the VERUS Trading Bot study). The line is
`THE_LINE` in `positioning.ts`: "We build it. We fix it. You run it."

**Lead form, compass, video and photos up front (Stage 46)** — supersedes
the Stage 41/42 hero and layout notes it conflicts with.

*Lead form*: `LeadForm.tsx` (name, company, email, phone, one optional line)
posts to the unchanged `/api/public/contact` (the optional line is
`biggestProblem`) and goes to `/contact/thank-you`. It renders only through
`PageHero form` — one per page, id `lead-form` — on Home, /ai, /services,
/what-we-do, all AI and service detail pages and /start. `MobileCallBar`
(marketing layout and /start, under 768px) scrolls to it and hides while it
is on screen; with no form on the page it links to /contact, and it never
shows on /contact or /scan (that page is itself the form).

*Compass*: `HeroCompass.tsx` sits behind every hero at full accent strength
with a glow (`.hero-compass`/`.hero-scrim` in globals.css). Its hub goes in
the gap between the headline and the form; `.hero-scrim` keeps the text
readable. If a headline gets longer, check it against the hub. `CtaBand`
carries the same compass in black.

*Calls to action*: aim for no more than about two screens (1800px at
1440x900) between them. `BookACall` is the inline button, `MidCta` the
mid-page band, `CtaBand` the closing one.

*Photos*: superseded by Stage 56 (site imagery) below.

*Video*: Home's "See it running" shows every platform once (Stage 69).
`PlatformBand` shows one platform beside a short note; a detail page whose
proof platform has a recording shows it right under the hero. Pages with no
such proof lead with `SystemInMotion` instead — don't add a video there.

*Text*: no paragraph over three lines at 1440px. `plain.points` replaced
`plain.body` in `servicePages.ts`. Locked copy (platforms, case studies,
James's bio) was never cut: it is set wider or one sentence to a line.

**Hero headline (Stage 48)** — `HERO` in `positioning.ts` holds the label,
headline and sub-line that open Home, /start and the share image (`/og`,
and its alt text). It replaced "The operating partner owner-run companies
never get." on Home and "Could your company run for 30 days without you?"
on /start. `IDENTITY.role` and `IDENTITY.oneLine` are unchanged and still
feed the footer and the Organization data. `HomeHero` in `blocks.tsx`
renders it with fixed line breaks (four lines under 768px, three above),
and `.hero-headline` sizes the type from its column, so the longest line
just fits: new words need new breaks and new sizes. It must stay the
largest type on the page (the accent bands are 68px), which is why these
two heroes have a wider headline column and their own compass position
(`data-place="wide"`). From 1024 to 1279px the column is too narrow for
that on three lines, so there it is 50-57px. There was no Stage 47.

**Six case studies (Stage 49)** — one per platform in `home/platforms.ts`,
at `/case-studies/<platform slug>`, with `/case-studies` as the index.
Content is `caseStudies.ts`, layout `CaseStudyView.tsx`, paths
`CASE_STUDY_ROUTES` in `routes.ts` (read by the proxy, sitemap and footer).
Every study has the same four parts in order: The problem, What we built,
How it runs day to day, See it working. On RBL Safety only (`staffed`) the
third is titled "What we run and staff".

*Facts*: a study may only restate `platforms.ts`, the two Stage 18 studies
or facts James supplied. The two older studies were cut to short points, so
`situation`, `whatChanged`, `photo` and `quotePlaceholder` are gone. Only
RBL Safety has a staffing fact: `RBL_STAFFING` in `platforms.ts`, word for
word, used in its study, its `built` copy and the proof on
/services/virtual-assistants. The other five claim no staffing; when James
supplies a fact for one, add it to `run` and set `staffed`. They are called platforms, never clients, because not
all six are.

*Links*: `CaseStudyLink` goes with a platform wherever it is shown as proof
(`PlatformBand`, `PlatformDetail`, the Home rows), except on /start, which
has no site links. `liveUrl` ("See it live", new tab) is only for the two
anyone can open without a login: verustradingbot.com and
myradiantmoments.com.

*Form*: these pages carry the lead form in the closing section (`FormBand`)
instead of the hero, still one per page with id `lead-form`. /start's page
title now matches the Stage 48 headline.

**Lead follow-up, booking and traffic (Stage 50)** — everything automatic:
no lead waits on a click to be answered, booked, reminded or chased. Code is
`src/modules/automation/` (email, booking, job, screens) and
`src/modules/tracking/` (page views, ad tags). Supersedes earlier notes that
send "Book a call" and the phone bar to `/contact` or the hero form: both go
to `/book`. `/contact` and the hero lead form are unchanged.

*Email*: `email.ts` is the ONLY sender for automated email. `queueEmail()`
records the email in `automated_emails` under a unique `dedupe_key` BEFORE
anything is sent; `deliverEmail()` claims the row, sends through Resend with
that key as the idempotency key, and writes one `communication_log` row
(with `recipient` and `result`). Never call Resend for a visitor anywhere
else, and never reuse a key for a different email. All copy is in
`templates.ts`; visitor emails always carry `SITE_ADDRESS` and the stop link.
Names and companies come from a public form, so they go through
`firstName()`/`safeText()` before being emailed from our domain. Replies and
James's copies go to the `verus_admin` profile's email. The older
`notifyNewLead`/`notifyQuickScanCompleted` notices are separate and untouched.

*Leads*: each lead form, contact form, scan or direct booking adds a `leads`
row beside the CRM records. Only leads with a row are ever followed up, so
nobody already in the CRM gets email. The row holds the private
`booking_token` (`/book/<token>`), the `stop_token` (`/stop/<token>`) and the
first source. `/stop` sends its request from the browser (POST), so email
scanners opening links can't trigger it; `email_stops` then blocks the
follow-up and missed-call emails to that address (Stage 51).

*Booking*: `slots.ts` (pure) lists open half-hour starts; `getOpenSlots()`
feeds it every uncancelled meeting (no length set = 60 minutes) and booking.
The `call_bookings_no_overlap` constraint is the final word on two people
taking one time. A booking creates a `discovery_call` meeting, moves the
opportunity lead/nurture/lost -> `discovery_scheduled` through
`transitionStage()` (never backwards), and emails both sides an invite.
Someone booking on plain `/book` with the email of an earlier lead is that
lead; otherwise the contact form's `submitContactInquiry()` creates them.
`/call/<token>` reschedules or cancels. Changing the time on the meeting
itself moves the booking and its reminders too, but does NOT email the
visitor; the "Reschedule or cancel" button on the meeting page does.

*Job*: `scheduler.ts` runs `runAutomation()` every 5 minutes, started beside
the Stripe scheduler in `instrumentation.ts`. Follow-ups stop on a booking, a
stop, a newer form from the same address, or the opportunity leaving Lead. An
email more than a day late is skipped, so switching a sequence on never sends
a backlog. Missed calls: see Stage 51.

*Traffic*: `SiteTracker` posts to `/api/public/track` from the marketing
layout, `/scan` and `/start`; any new public page outside that layout needs
it, and its path must be in `INDEXED_ROUTES` (`marketing/routes.ts`) or
`tracking/paths.ts`. No names, no IP addresses, referrer host only, and
private-link tokens are cut from the path. Ad tags load only when an ID is
set, and never on a private-link address. `/marketing/traffic` (Stage 54) is staff only and reads `fn_traffic_report()`, which runs
under the caller's RLS.

*Times*: see "COMPASS redesign (Stage 55)". Public booking pages still show
the visitor's own time zone.

**No manual trap, days off, stop link (Stage 51)** — principle: nothing may
go wrong for a lead because James did not press something.

*Call outcomes* (`outcome.ts`): silence counts as held. `meetings.held_at`
and `missed_at` both null means nobody has said, and nothing is sent. Fifteen
minutes after a booked call ends, the job emails James "did the call happen?"
with two no-login buttons (`/answer/<token>?call=happened|no-show`). The page
records the answer with a POST on load, so mail scanners can't answer.
`answer_token` belongs to one booked time (a new time gets a new one) and the
first answer settles it; corrections go through "Mark as held" / "Mark as
no-show" on the meeting (`/api/meetings/[id]/outcome`). Only a no-show queues
the missed-call email: now, or through `automated_emails.not_before` at the
next `missed_send_time` when outside sending hours (that time to 8:00 PM,
booking time zone). It is dropped if the deal moved past Discovery Scheduled,
they rebooked, or it was corrected to held first. Never send a visitor email
because an answer is missing.

*Days off*: `slots.ts` skips `isFederalHoliday()` (`holidays.ts`, any year,
the holiday and its observed weekday) while
`automation_settings.block_federal_holidays` is on, and every range in
`booking_days_off`. Neither touches calls already booked.

*Stop link*: `isStoppable()` in `email.ts` is the one list of what it ends:
`followup_*` and `missed_call`. Email about a call the person booked, and the
first reply to a form they sent, always goes. A new marketing-type email must
be added there.

**The line and the free assessment (Stage 52)** — `METHOD` is now We build
it / We fix it / You run it, and `HERO.subline` opens with the line.
`MethodSteps` takes `build`/`fix`/`run`; a service page's own `build.find`
copy fills the "We fix it" step. The short assessment at `/scan` is "the free
assessment" everywhere a visitor, lead or COMPASS user reads it (buttons:
`FREE_ASSESSMENT_LABEL`, "Get your free assessment"; the COMPASS label for
`quick_scan` is "Free Assessment"); `/the-assessment` is always "the full
Business Assessment". Database values (`quick_scan`, origin values,
opportunity source `website scan`) and the `/scan` route are unchanged;
`/free-assessment` is a permanent redirect to `/scan` in `next.config.ts`,
and the sitemap keeps `/scan`, the real page. The hero `LeadForm`'s button is
"Get my free assessment" everywhere. On `/start` only (`then="assessment"`),
a successful submit stores the new lead's token and details in session
storage (`assessments/carryLead.ts`, never the URL, since the page carries
ad tags) and goes to `/scan`, which skips the intake step and posts
`leadToken`; `/api/public/scan` then attaches the result to that lead's
company and opportunity (`submitQuickScan(…, existing)`), creates no second
lead, and sends the scan-result email once (its key is per lead). The ad
Lead event fires once, on the form, not again when the assessment finishes.
Leaving midway changes nothing: the lead exists and its follow-ups run.

**Free assessment questions, replies, results call (Stage 53)** —
supersedes Stage 52 where it says only /start goes into the assessment:
every hero `LeadForm` now does (the thank-you page is only the fallback when
session storage is blocked), and its line reads "Next: twenty questions,
about four minutes. No call needed." *Questions*: migration `0065` added
`assessment_questions.question_set` ('main' | 'free', every existing row
'main') and `struggle_reply`, plus 20 new 'free' rows (two per category,
version 2). `getQuestionsForType()` gives quick_scan the 'free' rows and full
the active 'main' rows, so the full Business Assessment is still exactly its
120 questions; the old `is_quick_scan` 'main' subset is no longer asked
anywhere but stays, untouched. Completed free assessments keep their own
answer snapshots; carry-forward into a full assessment skips the new
questions because they aren't in the full set. Never edit or delete
question rows: add a new set instead. *Wizard* (`QuickScanWizard.tsx`): one
question per screen, "Question N of 20", a 0/1 answer shows the question's
`struggle_reply`, a 2/3 answer `STRENGTH_REPLY`; it moves on after 2 s or at
the next tap or key, Back steps back, and after the last reply the answers
go in. *Result* (`QuickScanResult.tsx`): score and band, "Your three weakest
areas" (`weakestAreas()`, lowest score, ties to the heavier category) with
`FIRST_FIX` lines, then `THE_LINE` and "Book your free results call" (a
plain link to `/book/<the lead's booking token>`, so the booking attaches to
the same lead and the ad tags never see the token), then all ten
categories. COMPASS shows the result without the button; the share link's
button goes to plain `/book`. The result email uses the same lines and
button (`assessments/freeAssessment.ts` is the one source). *Background*:
`/scan` only, `public/images/backgrounds/office-night-{2560,1280}.webp`,
fixed behind every screen under a dark overlay. *Meta automatic events are
off* (`autoConfig` false in `adTags.ts`): its automatic button-click event
sent every clicked link's full address, so a click on the results-call
button (or the "Reschedule or cancel" link after booking on `/book`) sent
the private token to Meta. Only PageView, Lead and Schedule are sent.


**Site imagery (Stage 56) — standing rule.** Site imagery is generated for
VERUS to illustrate the text beside it. It shows no real person, client or
workplace, and no alt text, caption or copy may say or imply that it does.
Real proof is only the product videos, the platform screenshots and the
facts in `platforms.ts` / `caseStudies.ts`. New images are supplied by the
owner; never add stock photos. Every image is an entry in `photos.ts` (key,
alt text, optional `focus` object-position) with `<key>-640.webp` and
`<key>-1200.webp` (16:9) in `public/images/photography/`; `office-night`
reuses the Stage 53 files under `public/images/backgrounds/` via `files`.
`PhotoKey` is the strict key list, so a missing image fails the build.
`CARD_PHOTOS` (cards that link to a page), `SIX_LINE_CARD_PHOTOS` (the
six-lines cards on Home and /services: Social media and SEO shows
`found-in-search`), `METHOD_PHOTOS` (We build it / We fix it / You run it;
`MethodSteps photos` overrides it on one page) and `PAGE_PHOTOS` (AI and
service pages) assign them; page-level props cover the rest. Rules: no image
repeats on a page, cards and method photos included; `clinic-schedule`
only for the medical page; never a person beside a real client's story,
so case-study slots use only images with no person in them. A slot with no
honest match has no photo (`Split`, the service-page steps band and the
case-study hero all lay out without one) until the owner supplies one.
Known exceptions forced by the card mapping: `/ai` shows both office cards
with `paperwork-handled`, and the medical card shows `clinic-schedule`
wherever it is a related card.

**Empty slots filled, repeats ended (Stage 57)** — supersedes Stage 56
where they conflict. Fourteen more owner-supplied images in `photos.ts`
(problem shots per AI/service page, `six-lines-hub` on every six-lines band
and most "What it connects to" slots, `assistant-team`, `ai-office-assistant`
and others). `owner-night` is only on Home and /start. `clinic-schedule` may
appear wherever the AI medical scheduling card appears, and nowhere else.
*Case studies use only real platform material*: `caseStudies.ts` `shots`
are regions of the platform's own screenshot or frames of its own masked
recording, cut into `public/images/platforms/shots/` (names and dollar
figures blurred) and shown in the browser frame at their own shape
(`Split visual`). Every study's hero is a shot; a shot wins over a photo in
the same slot. Generated images never go in a case-study hero. An empty slot
waits for a real screenshot from the owner — never fill it with a generated
image.
## Marketing section (Stage 54)

`/marketing` (Overview), `/marketing/{campaigns,funnels,leads,traffic}`,
`/marketing/campaigns/ad?id=`, `/marketing/leads/[id]`. Code is
`src/modules/marketingOps/`; the old `modules/marketing/` is the public site.
VERUS staff only: the section layout AND every page call `requireMarketing()`
(not found for anyone else), and signed out `proxy.ts` answers a real 404,
not the login redirect. `/traffic` redirects to `/marketing/traffic`. Nothing here ever shows an invented number: a figure we can't know is a dash.

*Counting*: `funnel_events` holds one row per person per step (per question
for `question_answered`), enforced by the `funnel_events_once` constraint. A
person is a lead's email if known, else the anonymous visit id. The browser
reports only what the server can't see (`tracking/funnel.ts` ->
`/api/public/funnel`); every other step is derived from our own records by
`fn_funnel_reconcile()`, which is safe to run any number of times and runs
after a form, an assessment, a booking, and in the 5-minute automation job.
Never insert a server-side step by hand: add it to that function. A call with
no answer counts as held 24 hours after it ends. Steps count on the day they
happened, in the booking time zone. `tracking_started_at` marks when live
tracking began; earlier rows carry `backfilled`.

*Joining* (`attribution.ts`, pure): first visit wins; `utm_content` = the Meta
ad ID, else `utm_campaign` = the campaign's ID or name, else Unattributed.
Until Meta is connected the utm values themselves stand in for campaigns.
Revenue is the active linked Stripe MRR of the lead's company. Counts on the
Overview are everyone; costs divide by the people from ads only.

*Meta* (`meta/`): GET only. `client.ts` has no POST or DELETE helper; keep it
that way. API version is pinned there. The key is typed in Settings >
Marketing, encrypted (`secret.ts`, keyed from `SUPABASE_SECRET_KEY`, so
changing that secret means pasting the Meta key again) into
`marketing_secrets`, which no login can read. It is sent in a header, never
in an address, and cut out of every error. Only ticked campaigns
(`meta_campaigns.included`) have ad sets, ads and daily figures; every sync
re-reads the last 28 days.

*Hourly job* (`scheduler.ts`): reconcile, Meta sync if there is a key, watch
list. The rules are pure functions in `watch.ts`, judged on running ads and on
spend since tracking began. `watchRun.ts` opens, emails and clears
`marketing_flags`: one email per item, sent again only for a funnel drop after
7 days or a broken sync after a day.

*Call prep*: `CallPrepCard` is on the lead page and on the lead's deal and
company pages. `leadStatus.ts` mirrors the follow-up rules in
`automation/job.ts`: change them together.

*Tests*: `npm test` runs the pure logic (`marketingOps.test.ts`) with Node's
own test runner; `scripts/test-hooks.mjs` resolves the imports.

## COMPASS redesign (Stage 55)

Supersedes older notes on the app's look, menu, dashboard, times and tables.

*Scopes*: `.app` (signed-in layout, shared assessment and proposal pages),
`.auth` (login, reset, new password) and `.mkt` (public site) only adjust size
and spacing on the shared tokens. The Marketing section no longer uses `.mkt`.
Unlayered CSS beats Tailwind utilities, so an override needs `!`.

*Times*: every date and time shows in the time zone from Settings through
`shared/format.ts` (`formatDate`, `formatDateTime`, `formatLongDate`) or
`LocalTime`. `ownerTime.ts` holds the zone, loaded by `instrumentation.ts`,
set again when Settings is saved, and passed to the browser by `<OwnerZone>`,
which any new layout showing times needs. "Today" is `ownerToday()`, never
`new Date().toISOString()`. A `datetime-local` field goes through
`toDatetimeLocalValue`/`fromDatetimeLocalValue`.

*Tables*: give a `Table` column a `sort` accessor and it sorts in the browser.
On a phone each row becomes a card and a "Sort by" menu appears; don't
hand-build a list table.

*Menu*: `shared/nav.ts` is the only list. `staffOnly` hides an entry from
client logins, and the page must still call `requireStaffPage()` (not found
for anyone else). Empty sections sit in "Not built yet"; move one to its group
when it is built. Company tabs without a page are hidden by `visibleTabs()`
but keep their addresses.

*Access*: `shared/publicPaths.ts` lists what opens signed out. Form option
routes (contacts, deals, packages, projects, phases) are staff only.
`safeNext()` guards the login return address.

*Forms*: every mutation route checks its body with `firstProblem()`
(`shared/validate.ts`), so bad input comes back as a sentence. An inline
status select is a `SaveSelect`, which shows a failed save and puts the old
value back. A company that has a client login can't be deleted: the route says
so, since the database requires a client login to have a company.

*Dashboard*: `modules/dashboard/data.ts` plus the page. Six sections in a
fixed order (Today, Pipeline, Marketing, Revenue, Attention, Support), each
loaded through `section()` so one failure doesn't blank the page. Revenue
still comes only from `getStripeDashboardMetrics()`; how a figure is counted
goes in the `info` prop of `Stat`. A client login gets its own short version.

*Email*: every email, internal notices included, goes through `renderEmail()`
in `automation/templates.ts` (light background, readable in light-mode apps);
`facts` is its label and value list.

*Tests*: `npm test` also runs `src/shared/shared.test.ts`.

## Call to client, client access (Stage 58)

Supersedes older notes on stages, proposals, client access, the menu, the
uploaded logo and support due times.

*Stages*: eight (`opportunities/labels.ts`): Lead, Assessment finished, Call
booked, Call held, Proposal sent, Client, Lost, Nurture. `moves.ts` (pure) has
the old-name mapping and `stageAfter()`, the only rule for automatic moves:
never backwards; Lost and Nurture are left only for a new booking, a proposal
sent or a signature. Every automatic move goes through `advanceDeal()`.
Follow-ups run in `FOLLOW_UP_STAGES`. `counted_held_at` on a booking makes
"counted as held" move the deal once.

*Disqualify*: `opportunities/disqualify.ts`, one route (`/api/disqualify`) for
a lead, deal or company. It means Lost with a reason starting "Disqualified",
the addresses on the stop list, the company inactive. Marketing counts Leads
(everyone), Disqualified and Qualified. Companies flagged `is_demo` are left
out of every count: a new count or total must leave them out too.

*Proposals*: `createProposalFromDeal()` writes one from a finished free
assessment (`source = 'free_assessment'`, which must never claim a full
Business Assessment); the full-assessment path is unchanged. `prices.ts` holds
the money rules, shared by form and server. A new build size or support tier
rewrites only the sections nobody edited (`followTiers`). `payment_link` is
pasted by staff; COMPASS never writes to Stripe. "Mark as sent" does not email
the proposal ("Send to client" does, see Stage 59). After an answer, `finishAnswer()` in
`afterAnswer.ts` does the rest (stage, build package from the signed scope,
kickoff task, emails); it is safe to repeat and the 5-minute job finishes any
that were cut short. Reminder days are in Settings; `reminders.ts` decides.

*Client access*: the database refuses client logins every table except their
own profile, projects, client meetings, tickets and non-internal replies
(migration `0067`). Everything else a client sees is read in
`clientPortal/data.ts` with the admin client: name the columns, filter by the
org id from `getViewer().clientOrgId`, never add notes or values. Client pages
are `/dashboard`, `/projects`, `/meetings`, `/support-tickets` and a released
report; every other app page starts with `requireStaffPage()`. A new table
gets a staff-only policy unless a client is meant to read it.
Client logins are managed on the company's Client Logins tab
(`clientPortal/logins.ts`). Removing access sets `profiles.access_removed_at`
and bans the sign-in; it never deletes anyone. Invite links carry the code
after the `#` and spend it only when the button is pressed.

*Also*: the compass is the only mark (the logo upload is gone; a stored file
is kept but unused). Support due times count 9 to 5 Eastern on business days,
skipping federal holidays (`automation/businessDays.ts`).

*Tests*: `modules/callToClient.test.ts` uses `shared/testDb.ts`, an in-memory
stand-in for the database client.

## Business-owner filter on the lead forms (Stage 61)

*Questions*: `qualify/rules.ts` (pure) is the one source for role and team
size, who is qualified (owner or partner, manager or director) and the name and
company checks. `QualifyQuestions` shows them on the hero `LeadForm` (every page
that has it, /start included) and the /scan contact step. The answers are saved
as `business_role`/`team_size` on the lead, contact and company. `/contact` and
`/book` don't ask: the role stays null ("Not asked") and those leads are treated
as before.

*Sorting*: `sortLead()` in `opportunities/disqualify.ts` runs in the two form
routes. Not qualified goes through `disqualify()` with no email of any kind and
no owner alert; they still see their result, with a thank-you in place of the
booking button (`canBook: false`). `leads.sorted_at` marks it done, and the
5-minute job finishes any that were cut short (`sortLeftovers()`). A lead that
isn't sorted yet gets no email either (`isUnsorted()`). Any new email or alert
about a lead must check `isTurnedAway()` first.

*Stops*: `email_stops.reason` is `asked` (the person's own, never lifted),
`disqualified` (staff) or `role` (their answer; lifted when the same address
sends a qualified form). A `role` stop is not set when the address has a live
deal at another company, since anyone can type anyone's address into a form.

*Requalify* (`requalify()`, button on the deal): back to the furthest stage
really reached, company active, our own stops lifted, and the follow-ups counted
from `leads.requalified_at` instead of the day they came in.

*Ad signal*: `reportLead()` in `tracking/adTags.ts` is the only way a lead event
is sent to Meta or Google, and only when the server answered `qualified: true`.
A form that doesn't ask the role sends none.

*Marketing*: `utm_term` is the ad set on our ad links, so ad sets show without
Meta connected. `LeadQuality` (Overview, Leads) is `CampaignTable` with three
columns; `rows.ts` builds the tree for both.

*Tests*: `modules/qualify/qualify.test.ts`.

## Company info, contact form, repeat forms (Stage 62)

Supersedes Stage 61 where it says /contact doesn't ask, and older notes on the
/contact fields: its Industry, Website and Employee count boxes are gone, since
the shared questions cover them. Only a direct booking on /book still asks none.

*Questions*: `QualifyQuestions` now also asks the kind of business (a pick-list,
"Other" needs their own words) and an optional website or Facebook page, on the
hero form, /scan and /contact. "I don't have a business" hides all of them. The
list, checks and `tidyWebsite()` are in `qualify/rules.ts`. Saved on the lead
(`business_type`, `business_type_other`, `website`) and in the company's own
`industry` and `website`. Only `isWebAddress()` values may become a link.

*Repeat forms* (`qualify/repeat.ts`, rule in `repeatRule()`): matched by email,
or by phone when the email is new. Someone still in play gets no second lead: the
form goes to `lead_submissions`, blanks are filled in, nothing on file is
replaced, the owner is told, and an answer that doesn't qualify never disqualifies
the lead that is already there. The browser gets the submission's own token,
never the lead's booking link, because anyone can type anyone's address.

*Needs review*: someone disqualified before who now claims a qualifying role is a
new lead with `review_reason` set and `reviewed_at` empty (`needsReview()`).
Until staff press Approve (`opportunities/review.ts`) or Disqualify they get no
email, reminder or booking button, and the owner gets one alert. Marketing counts
them as disqualified until approved. Approving counts follow-ups from that day
through `requalified_at`.

*What the forms answer*: `qualified` is their role, `canBook` whether a call is
offered, `newLead` the only thing `reportLead()` may be given.

*Alerts*: every owner alert about a lead opens with `leadFacts()`, the ad last.

*Tests*: `modules/qualify/company.test.ts`.

## Send proposal, Active Client, internal tasks (Stage 59)

Built after Stage 62. Supersedes Stage 58 where it says COMPASS never emails a
proposal, and the Stage 40 banner's list of clients without Stripe.

*Send to client* (`proposals/send.ts`, `/api/proposals/[id]/email`): starts with
the company's primary contact, editable, and saves the address on the proposal,
so the reminders and the confirmation go to the same person. It marks the
proposal sent, moves the deal, then queues one email (`proposal_sent:<id>:<sent_at>`).
`startWaiting()` only applies to the proposal as it was read, which is what stops
a double click. Sending again restarts the reminder days. No address, a
disqualified deal or a lead waiting for review: refused with a sentence, nothing
sent. An email that failed is retried by the job only while that sending is still
the current one. "Mark as sent" (`/send`) is for a proposal sent by hand and never
emails.

*Acceptance*: `finishAnswer()` sets the company's type to Active Client, never for
`is_demo`, and nothing changes it back. `clientsWithoutStripe()` lists every
Active Client with no live linked Stripe subscription in the dashboard's
Attention rows.

*Internal tasks*: `tasks.internal` (default false; the kickoff task is true). Any
new client-facing read of tasks must filter it out. An action item that became an
internal task is hidden with it, on the screen and by its policy
(`fn_task_is_internal()`).

*Tests*: `modules/proposals/send.test.ts`.

## Premium proposal, deposit and payments (Stage 60)

Supersedes older notes on the proposal document, `computePaymentSplit()` and
"paid in full" as the starting terms.

*Document*: `ProposalDocument` is the one document (staff page and private
link), styled by `.pd` in globals.css. Sizes come from its own width
(container queries), so it works beside the menu, on a phone and in print
(light, `.client-report` palette). `documentText.ts` (pure) reads the editable
text into cards; a line that fits no slot is kept as plain text. The old
"Excluded" text shows only as "Can be added", and `canBeAdded()` drops any line
that says VERUS won't do something. Never use a `<header>` in it: print hides
them. `platforms` picks up to three for "Work we've built"; the picture and the
line come from that platform's case study (`platformProof.ts`), never written
here. `validUntil()`: the date set by hand, else 30 days after sending, and the
private link lasts at least as long.

*Plan* (`paymentPlan.ts`, pure, the only place money is split): whole dollars,
the remainder in the last payment, always the full price. New proposals start
from Settings; the plan is fixed once sent and the price once accepted.

*Schedule*: `client_payments`, made by `finishAnswer()` through
`ensureSchedule()`. Number 0 is due at signing. A "Half up front" payment has
`due_note` and no date, so nothing is ever sent about it. Going back to Draft or
sending again removes an unpaid schedule and is refused once a payment is paid.
`setPaymentPaid()` also keeps the build package's paid dates in step.

*Reminders*: `paymentStepsDue()` before and on the due date to the client, then
one alert to the owner; daytime hours only. They are about money owed, so the
marketing stop link doesn't end them. These emails are the only ones that carry
an amount.

*Stripe*: `settleFromStripe()` at the end of the hourly sync, GET only. A
payment settles one scheduled payment: same email, same amount, after signing,
the earliest. Two companies that fit: left for a person. "Mark unpaid" puts the
Stripe payment in `ignored_charge_ids` so the next sync doesn't undo it.

*Shown on*: the proposal page, the company page, the client's Your build page and
dashboard Attention (`PaymentSchedule`). Demo companies are never chased,
matched or listed.

*Tests*: `modules/proposals/payments.test.ts`.

## Clean platform screenshots (Stage 63)

No platform picture may show an error, an empty panel or a private detail; replace it
with another real screen, never by editing the problem out. New proposals start
with RBL Safety only (`proposals.platforms` default, migration `0073`): VERUS
Trading's picture is mostly hidden. It and etrax (clean since Stage 69) are
selectable. W2D's
`w2d-leadflow-pipeline.webp`, `w2d-leadflow.jpg` and video poster show Service
Tickets. etrax, RBL Safety and VERUS Trading need the owner's login, so new
captures of them come from the owner.

## Outreach and Integrations (Stage 64)

Supersedes older notes on where the Meta key is typed (now Integrations), and
Stage 63 where it says etrax's picture is still shown: a platform with no clean
picture has `image: null` and is shown without an empty frame.

*Sending goes through Resend* (Stage 66, the owner's final decision): see
"Outreach sends through Resend" below.

*Outreach* (`modules/outreach/`, `/marketing/outreach`): prospects live in their
own tables, never in leads or the pipeline until they answer. `importer.ts` is
the only way in (CSV, Apollo, webhook, API key); `rules.ts` (pure) holds who is
left out, merge fields, the ramp, the send window and the pause rule.
`state.ts` holds what ends a sequence; a new ending goes through `mark()`. The
footer and unsubscribe link are added when an email is built, so they can't be
edited away. No open tracking. example.com addresses import but are never sent
to. Staff edit and enroll; only `verus_admin` launches, pauses and resumes.
"Send test to me" goes to the owner's address only.

*Links*: `/go/<token>/<email>` sets an httpOnly cookie and redirects to `/scan`
with plain tags; opening it changes nothing. A form sent with the cookie is the
opt-in, by the usual qualifying rules, source "Outreach". `/unsubscribe/<token>`
acts by POST only.

*Intake*: `qualify/intake.ts` `takeLead()` is the one path for the contact form,
webhooks and API keys. `leads.quiet` (API keys) means nobody is ever emailed
about that lead. Neither ever sends a Meta Lead event.

*Integrations* (`modules/integrations/`, `/settings/integrations`, the owner
only: `requireAdminPage()` / `asAdmin()` in `route.ts`, which every route uses).
Its tables have RLS on and no policy. Secrets go through `secretBox.ts`, are
shown once or never, and come back as the last four characters; put errors
through `withoutSecrets()`. The key comes from `SUPABASE_SECRET_KEY`: changing
that means saving every secret again. Every change calls `audit()`.
- Calls to an address someone typed go only through `callOut()`: https, public
  addresses, no redirects.
- Webhooks out: the database queues them (`fn_webhook_events` trigger; "payment
  due" from the job). A new event needs the trigger and `events.ts`. Signed the
  Standard Webhooks way, six retries, off after 20 failures in a row.
- `operations.ts` is the one list behind the REST API (`/api/v1`), the MCP tools
  (`/api/mcp`, protocol 2026-07-28 plus the older handshake) and their
  documentation. Nothing in it may send email, launch, delete, touch Stripe or
  Meta, or return a private link or token.
- Outside MCP servers are only called by their Test button.

*Jobs*: webhooks every minute, outreach every two, started in
`instrumentation.ts`. *Tests*: `outreach.test.ts`, `integrations.test.ts`.

## Outreach sends through Resend (Stage 66)

*Decision, the owner's and final*: outreach campaign emails go out through the
existing Resend account. Don't lock it again, don't ask again, and don't put
warnings about it on the screens.

*Sender*: `sendOutreachEmail()` in `automation/email.ts`, from
`outreachAddress()`: `james@` on the domain of `LEAD_NOTIFICATION_FROM`. Lead
follow-up and system mail keep `LEAD_NOTIFICATION_FROM` itself. Replies go to the
`verus_admin` profile's email. `outreachProvider()` is null only when the server
has no email key; there is no domain check. A campaign may launch once somebody is
in it and its emails pass `stepProblem()`. "Send test to me" goes the same way as
a real one, with links that belong to nobody.

*Reports*: the Resend plan has no webhook left (its six belong to other sites), so
`reports.ts` asks Resend about our own sent emails, by ID and GET only, before each
run of the two-minute job: delivered, bounced, reported as spam, suppressed. It
doesn't say whether a bounce was permanent, so every bounce stops the address.
`/api/hooks/outreach` does the same from a signed webhook and refuses every call
until `RESEND_WEBHOOK_SECRET` is set; both may run together. That account sends
for other sites too, so `readResendEvents()` drops everything not sent from the
outreach address. Never change that account's other webhooks or domains. Resend
doesn't receive mail for this domain, so COMPASS can't see a reply by itself:
staff press "Replied" on the prospect, which is what stops the sequence.

*Tests*: `outreach.test.ts` plays Resend's answers back; no test reaches it.

## One page per business, Finance (Stage 65)

Supersedes older notes on company tabs, the lead and deal pages, the dashboard's
Revenue tiles (Stage 40), the CRM list, and the menu headings.

*Words*: staff screens, emails to the owner, errors and the API never say "deal" or
"opportunity": say the business name and its stage. Database names, `Opportunity*`
code names and `/crm-pipeline` addresses did not change. A test scans for it.

*Business page* (`/organizations/[id]`): the only page about a business. Its sections
and their ids are `SECTIONS` in `organizations/tabs.ts`; link with `businessUrl()`. The
old tabs, `/crm-pipeline/[id]` and `/marketing/leads/[id]` only redirect there. A
business with several pipeline records shows `mainRecord()`. `nextStep()` (pure)
picks the one line and button. Nothing new is offered for one that is Lost,
disqualified or waiting for review, and `createProposalFromDeal()` refuses too.

*Reasons*: `opportunity_stage_history.reason`/`automatic` hold why and whether a rule
did it; `statusReason()` writes the sentence and `StatusNote` shows it with who and
when. Every stage change passes `why` to `transitionStage()`. Changes by hand go
through `moveByHand()`: Lost and Nurture need a reason, and a disqualified business
is brought back only by Undo (a rule did it) or Requalify (a person did).

*Finance* (`modules/finance/`, `/finance`, `verus_admin` only: `openFinance()` on pages,
`asOwner()` in routes, tables with RLS on and no policy). `rules.ts` is pure: every
movement of money is an `Entry` with a day and a business line, and every total is a
sum of entries. `loadFinance()` is the one source, also for the dashboard, the paying
column in Organizations and the payments on a business page; never add up money
anywhere else. Rules that must hold:
- Months are Eastern time, whatever the booking zone is.
- Paying, in trial and past due are three numbers, never added together.
- `stripe_payments` is one row per balance transaction, GET only, the whole history
  re-read at each hourly sync. A payment counts on the day its invoice was paid; a
  refund or dispute on the day it went back. Stripe's own account fees belong to no
  customer and go with the clients line.
- `paidOutsideStripe()` stops a scheduled payment and its Stripe payment both counting.
- A bill counts from the day it is due. Nothing is estimated: unknown is a dash.
- Meta spend is a cost by `meta_campaigns.line_id` (none set: the clients line).
- Demo companies are left out.

*Menu*: headings in the accent colour with a line between groups. `adminOnly` in
`shared/nav.ts` hides an entry from staff.

*Tests*: `modules/finance/finance.test.ts`, `modules/organizations/business.test.ts`.

## AI assistant, agreement checkbox, Terms and Privacy (Stage 67)

Supersedes older notes where a lead is created at the end of `/scan` (now at the
contact step), and the plain `docker compose up -d --build` in `deploy.sh`.

*Agreement*: `qualify/consent.ts` holds the one checkbox's wording; what is on screen
is what is recorded (`consent_at`, `consent_page`, `consent_text` on lead, contact and
repeat form). Every public lead form shows `AgreementCheckbox` and its route refuses
without it. No `consent_at` means never texted, and no assistant or pick-up email.
A change of wording changes the Twilio registration too. `/terms` and `/privacy` are
`LegalPage`; change `LEGAL_UPDATED` with their text.

*Assistant* (`modules/assistant/`): `brain.ts` `respond()` is the one brain for every
channel. `rules.ts` (pure) decides stops, hand-offs, quiet hours and follow-up days,
and `guardReply()` takes prices, figures and time spans that are in no source out of
every reply: the model is asked to follow the rules, this file makes sure.
`knowledge.ts` is built from the public site's own copy; never add facts there. It
books only through `bookCall()`/`rescheduleCall()`/`cancelCall()`. `whyNot()` is asked
before any message: never to a disqualified, Lost, quiet or waiting business. A chat
where someone only typed an address is `verified = false`: it shows nothing on file.
The model key is `ANTHROPIC_API_KEY` or the "AI model" card (`model.ts`); without one
web chat and follow-ups are off. Client library: `@anthropic-ai/sdk`.

*Channels*: `web.ts` (browser key in `assistant_conversations.token`, never shown to
staff screens), `emails.ts` (kinds `assistant_*` and `pickup_*`, all ended by the stop
link; follow-ups never share a day with the day 1, 3 and 7 emails), `texts.ts` (every
text is queued and checked again in `sendQueuedTexts()`; STOP, START and HELP are
answered by Twilio itself, never by us; `text_stops` is for good until START).
`/api/hooks/twilio` accepts only calls signed with the saved auth token. Texts can be
switched on only when Twilio says the campaign is approved (`approval.ts`).
`inbound.ts` reads replies from Resend only for our own `reply_address`; that account
is shared, so nothing else in it may be opened. The bare domain's mail is at Zoho: never
turn on Resend receiving for it.

*Unfinished assessments*: `assessment_drafts` holds every answer as it is given;
`/scan/<token>` restores them. Pick-up emails need no model key.

*Owner*: Settings > Assistant (owner only), Conversations (staff), a section on the
business page, dashboard Today, and Marketing's Assistant panel. Staff can reply only
after "Take over".

*Job*: `assistant/scheduler.ts`, every 20 seconds. *Deploy guard*:
`scripts/deploy-guard.mjs`, run by `deploy.sh` between build and restart: waits up to
ten minutes while someone is on the assessment or in a chat.

*Testing*: `assistant.test.ts` plays the model, Twilio and the mailbox.
`ANTHROPIC_BASE_URL` points the library at a local stand-in. Resend refuses
example.com addresses, so test leads there are never emailed.

## Twelve photos, Home in eight sections, etrax recording (Stage 69)

Supersedes the Stage 41, 42 and 46 notes on the homepage's order, and older notes
that say etrax has no picture.

*Home*: eight sections, in order: hero with the lead form; "Which one of these is your
company?"; THE_LINE with what an operating partner is and three steps (`STEPS` in the
page, not `MethodSteps`); "See it running", every platform once with its recording or
still, the case study's `lead` and its link; "One job, start to finish."; six lines of
work with the AI list under it; the free assessment; the closing band. One call to
action per section at most, alternating between a call and the free assessment. Ids the
menu links to: `#how-we-help`, `#how-it-works`, `#see-it-running`, `#what-we-do`.

*Photos*: twelve were replaced under the same keys. When a file changes, rewrite its
alt text and `focus` in `photos.ts` from the new image.

*etrax*: the recording shows the buy list, one purchase order down to its lines total,
and that order's shipment. Names, products, suppliers, addresses, order and item
numbers and every dollar figure are masked. Today, Pricing, Bulk, Products, Customer
Orders and the lower part of a purchase order were left out: they showed warnings,
unread rows or empty panels. Its poster frame is the case study's hero and the
proposal picture. Recording needs the owner's authenticator code each time.

## COMPASS flow: path, one thread, calling, follow-up plans, no 1,000 cap (Stage 70)

Supersedes older notes on the menu, the dashboard, the CRM list and kanban, the
Organizations and Marketing > Leads lists, the business page's order, Conversations,
the day 1, 3 and 7 emails, the Subscriptions page and 40px buttons.

*NO READ STOPS AT 1,000 (standing rule)*: the database API returns at most 1,000 rows
and says nothing. Every server client uses `wholeFetch` (`shared/supabase/wholeFetch.ts`),
which reads on until there is nothing left. A list screen is paged by the database with
the true total: `readPage()` (`shared/paging.ts`) + `ListScreen` / `Pager`; search and
filters run in the database, never on the loaded page. Counts and sums are worked out in
the database, except Finance and the assistant's figures, which read every row. A job
loops until nothing is left. Never write `.limit(n)` above 1 or `.range()` outside
`paging.ts`; a deliberate limit carries a `// limit:` comment saying why.
`noCap.test.ts` fails the test run otherwise.

*Path* (`opportunities/path.ts`, view `v_businesses`): New lead, Assessment done, Call
booked, Proposal sent, Deposit paid, In build, Active client. The eight stages stay
underneath: lead 1; assessment_finished 2; call_booked and call_held 3; proposal_sent 4;
client 4 until a first payment, then 5, 6 (build in progress), 7 (build complete). Lost
and Nurture keep the furthest step reached. Not a fit and Needs review are `place`, beside
the bar. `fn_path_reconcile()` moves steps forward only, from real records (5-minute job,
after the Stripe sync, a payment or a build change). A step chosen by hand
(`path_by_hand_at`) stands against anything older. Screens say "Not a fit"; the stored
reason still starts "Disqualified".

*Addresses*: Today is `/dashboard`, Pipeline `/crm-pipeline`, All clients `/clients`,
Billing `/subscriptions`, a business `/organizations/[id]`. `/organizations`,
`/marketing/leads`, `/software-support` and `/today` redirect (`next.config.ts`).
"Needs you today" is the view `v_needs` plus `listSetup()` (`dashboard/needs.ts`).

*Thread* (`modules/thread/`): nothing is copied. `v_thread_items` reads calls, texts,
emails, chats and notes from where they are stored; `v_threads` is one row per business.
`ThreadView` shows the same thread on Conversations and the business page; `actions.ts`
is the only way a reply is sent. Answering by hand takes over from the assistant.

*Calls* (`modules/calls/`): the owner's phone rings first and a key must be pressed, then
the lead's; US and Canada only. Everything comes in on `/api/hooks/twilio`, signature
checked. Recordings stay at Twilio and are played through a staff-only route, never a
public address. Words need recording on; the breakdown needs the AI model.

*Follow-up plans* (`modules/followups/`, `/marketing/follow-ups`): two plans, paused until
the owner turns them on. They REPLACE the day 1, 3 and 7 emails, so with the plan paused
nobody gets those. Only leads with `consent_at`; texts only with Twilio approved; a step
more than a day late is skipped; stops on a reply, a booking, not a fit, an opt-out or
past Proposal sent. Ask me first is the default. `runFollowUps()` runs in the 5-minute job.

*Billing* (`modules/billing/`, view `v_billing`): `organizations.payment_type` (monthly,
one_time, plan) is the staff's choice; left empty it is worked out from the payments.
Finance shows monthly money apart from one-time and plan money (`receivedSplit()`).

*Database tests*: `large.db.test.ts` (over 1,200 fake records of each kind, seeded by
`scripts/large-data.sql`) and `flows.db.test.ts` (an empty database) need a throwaway
Postgres and PostgREST on 127.0.0.1 with every migration applied, given in
`TEST_DB_URL`/`TEST_DB_KEY` and `FLOWS_DB_URL`/`FLOWS_DB_KEY`. They refuse any other host
and are skipped without them. Never point them at the live project.

## Dashboard, call script, ad names (Stage 72)

Supersedes the Stage 70 notes on Today and "Needs you today", and raw utm values standing in for names (Stage 54). There was no Stage 71 commit.

*Ad names* (`marketingOps/names.ts`, `nameStore.ts`, table `ad_names`): the one place a campaign, ad set or ad
has its name, with its source. `typed` is never overwritten; `fn_ad_names_from_meta()` runs after each Meta sync and
fills the rest. Never show a Meta ID as a name: no name is `NOT_LOADED` plus Rename, the ID only as small muted
text. Our links: campaign tag in `utm_campaign`, ad set in `utm_term`, ad in `utm_content`. Phone numbers on screen
go through `formatPhone()` (`shared/phone.ts`).

*Dashboard* (`/dashboard`, `dashboard/needs.ts`, `numbers.ts`): every figure is read by the function its own page
uses; a new one must be too, and `large.db.test.ts` compares them. Open leads are path steps 1 to 4. "Do next" is
`v_needs` in the order of rank, then `sort`; `doNext()` puts past-due subscriptions beside late payments and setup
last, and shows seven. Money is the owner's only.

*Call script* (`modules/callScript/`): `script.ts` (pure) holds the master script, `lines.ts` the prepared pair for
each of the ten areas and four ads, and the closest example, which is only ever a platform in `platforms.ts`. The
owner's changes are in `call_script.words` (only what differs; Settings > Assistant), and a price is refused. Without
a finished assessment the `_new` versions are used, so no line speaks of results. With the AI key the assistant
writes two lines once per set of answers (`call_sheets.lines_for`); `checkLines()` refuses a price, a figure not on
record, a platform name or a promise, and the prepared lines stand. Times come from `getOpenSlots()`.

*After a call* (`outcomes.ts`): one tap, saved on the call COMPASS placed in the last 12 hours, else on a row with
`own_phone`. Call back shows in Do next at its time. Three tries on three days hand the lead to the `new_lead` plan
(`handToPlan()`), with the same rules as any enrollment; otherwise the screen says why not. A recorded call's
breakdown goes to `call_sheets.heard` and is saved only when a person confirms it.

*Tests*: `callScript.test.ts`; outcomes and script data in `flows.db.test.ts`.

## Deploys clean up after themselves (Stage 73) — standing rule

Supersedes older notes on what `deploy.sh` does. Every deploy cleans up its own leftovers. **Never a server-wide
prune** (`docker system/image/builder/volume prune` without an `id=` of ours), and nothing of another project on this
server is ever touched: containers, images, volumes, build cache, files, backups or logs. If it isn't clear whose
something is, it stays and is reported.

*`deploy.sh`, in order*: stop before building if under 8 GB is free (and say what uses the space); name the live image
`verus-os-verus-os:before`; build; deploy guard; restart; live check (container healthy and six public pages answer
200). A failed live check ends the deploy there and nothing is removed. After a passed one, `scripts/disk.mjs clean`
keeps the running image and `verus-os-verus-os:previous` (the rollback copy), removes older COMPASS images and
COMPASS's build cache one ID at a time, and empties `.next/cache` and `.next/dev`. Every build is therefore a full one.

*How ours is told apart*: the Dockerfile's stage names (`verus-os-deps/build/runtime`), `: verus-os-build;` in front
of every `RUN`, and the image label `com.verus-os.project=verus-os`. A new stage or `RUN` needs the same mark;
`disk.test.ts` fails without it. `.dockerignore` keeps old build output out of builds (it was 3.5 GB in each). The
`.env` files must stay in: the build reads them.

*Low-disk warning* (`modules/server/disk.ts`, table `disk_checks`): the hourly marketing job records free space, read
from inside the container. Under 15% free, the owner's "Do next" shows it second at the latest; it clears at the next
hourly check. What uses the space can only be seen from the server, so it is measured at each deploy and the line says
when. Names come from `plainName()`, never a folder or a code.

## Lead form, one question per screen (Stage 74)

Supersedes older notes on the hero `LeadForm`, /contact's own form (`ContactForm.tsx` is unused), and where a sent form goes (it now
shows the next step instead of opening `/scan`).

*Form* (`marketing/LeadForm.tsx`, rules in `modules/leadForm/steps.ts`, pure): the one form on every page that has one. Seven steps;
someone without a business skips 3 to 5. Each answer to the first four has one reply line there: true, plain, no figure, no promise,
never that VERUS runs the company (a test checks). Who qualifies did not change. Answers are kept in the browser for 7 days
(`saved.ts`). For someone from an ad, `/api/public/form-order` says which answer of question 1 comes first, by the ad's saved name
(`hurtOfAd()`); nothing is preselected. The wrapper `#lead-form` must stay one element: the phone call bar watches it.

*Started, did not finish* (`starts.ts`, table `form_starts`, `/api/public/form-start`): nothing is saved before a full phone or email is
typed on step 7. Then the business, contact and pipeline record are made WITHOUT a row in `leads`. Everything automatic runs on `leads`,
so nothing can reach them: never give them one before they send the form. Place `started` in `v_businesses`, outside every open count.
`submitContactInquiry()` is where anyone who comes back, by form, booking, chat or phone, lands on the same record. Someone who is a
lead already is only noted on their page.

*After it* (`NextStep.tsx`): assessment or call; no call for anyone who isn't offered one. `/book` knows who just sent a form
(`ThankYouPicker`), without their private link in the address.

*Funnel*: `funnel_events` `form_step` (1 to 7, 8 = sent), `next_assessment`, `next_booking`. Reaching a step counts the ones before it
(`marketingOps/formFunnel.ts`).

*Entry video*: put `entry.mp4`, `entry.webm` and `entry.jpg` in `public/videos/hero/` and deploy: Home plays it behind the headline and the
form in place of the compass. Without both videos the hero stays as it is.

## Outreach lists and AI connections (Stage 76)

There was no Stage 75 commit (no Partners page). Supersedes Stage 64 where it says a prospect has one list, and that
`OPERATIONS` is the only list behind the API and the MCP tools.

*Lists* (`outreach/lists.ts`, `/marketing/outreach/lists`): people are on lists through `outreach_list_members`;
`outreach_prospects.list_id` is unused. Someone COMPASS has already joins a list without a second record: only blanks are
filled in (`fn_outreach_fill`), and for an AI only where they were found and why they fit. `addPeople()` in `importer.ts`
is the only way in. Adding a list to a campaign never sends: `enroll()` refuses a running one until it is paused.
Merging moves members, enrollments and leads together (`fn_list_merge`) and archives the emptied list.

*Where a lead came from*: `leads.list_id`, set when the lead is made (from `ProspectRef.listId`, or a warm lead).
`fn_list_line()` is the one sentence, used by `v_businesses.from_list` and `v_timeline`. `utm_source = 'list'` is a warm
lead, never an ad.

*Results*: `listResults()` (`fn_list_results`) is the one source for every screen. Money comes from `loadFinance()`, for the
owner only; an AI never gets it.

*AI connections* (`integrations/ai/`, `/settings/integrations/ai/[id]`, owner only): a connection's key is an ordinary API
key with `connection_id` and the permission `lists`. `AI_OPERATIONS` is everything it can do; the API, MCP tools, the post
address (`/api/hooks/ai`) and the instructions are all made from it. Nothing in it may send, launch, delete, export, or read
leads, clients, money or other connections, and every one checks that the list is the connection's own. Anything else is
refused in words and logged (`ai_calls`). A refusal never says that someone is a lead or a client. The switch and limits are
read on every call. "May also add warm leads" is off by default; such a lead is `quiet` unless proof of agreement came with
it (`readAgreement()`).

*Instructions* (`guide.ts`): screen, clipboard and PDF (`pdf.ts`, no library) from the same blocks. Never give it a key.

*Review*: `outreach_lists.ai_added_at` after `reviewed_at` puts the list in Do next.

*Tests*: `integrations/ai/ai.test.ts`; `shared/flows.lists.ts`, run by `flows.db.test.ts`.

## Prospects with a phone number, an email, or both (Stage 77)

Supersedes Stage 64 and 76 where they say a prospect needs an email, and that an AI fills in only where somebody was
found and why they fit.

*Who comes in*: a phone number or an email is enough; only neither is refused. `readPhone()` (`shared/phone.ts`) is the
one reader of phone numbers: American unless a country code is given, stored as "+16625550196", shown through
`formatPhone()`. The database has the same rule in `fn_phone_clean()`; change them together. A number or an address that
isn't real is left out and the person stays when the other one is good (`unused`).

*One person, one record* (`sortProspects()`, `fn_outreach_match`): by email first, then by phone. A match fills blanks and
never replaces or empties anything; another number or address is kept in `extra`. When the email is one person's and the
number another's, the email wins and `phone_of` notes the other for staff: Merge (`fn_prospect_merge`; the other record
stays with `merged_into`, so old links work) or "They are two people". Read prospects with `merged_into is null`.

*Do not call*: `call_stops` is keyed by the NUMBER, so it holds on every list. Nothing in the app lifts it. It ends calls
only; "Not a fit" and an unsubscribe end calls and emails. Whether somebody can be emailed or called is `can_email` and
`can_call` in `v_list_people`: never work it out again elsewhere.

*Campaigns*: `enroll()` takes only people with an email; `previewEnroll()` says so before anyone confirms.

*Call list* (`/marketing/outreach/lists/[id]/calls`, view `v_call_list`, in the order people were given) opens
`/marketing/outreach/prospects/[id]/call`: the same nine steps with the `*_cold` words in `callScript/script.ts`. What a
list was built for is read aloud there. `callScript/cold.ts` has the outcomes. "Walkthrough booked" makes the lead (origin
`call`, source the list by its name, no `consent_at`), with or without an email: a lead may now have an EMPTY email, so
never look one up by it, and no visitor email is queued without one. The assistant never calls or texts a prospect; the
Text button opens only when the number belongs to a lead who ticked the agreement and Twilio is approved.

*Tests*: `outreach.test.ts`, `callScript.test.ts`, `shared/flows.calls.ts` (run by `flows.db.test.ts`).

## Migrations rule

**Every schema change lands as a numbered SQL file under
`supabase/migrations/` first, additive only (never drop/rename a column in
place).** Migrations are then run directly against `DATABASE_URL` (present
in `.env.local`, gitignored) — the file is still the source of truth and
must exist and be committed before (or in the same change as) running it.
This project has the automatic-RLS event trigger enabled — every new table
starts with RLS ON and returns nothing until you write an explicit policy
for it. Never ship a table without one.

The app must degrade gracefully when a migration hasn't been run yet
(`relation does not exist`, Postgres error code `42P01`) — see
`src/shared/session.ts`'s `getMyProfile()` for the pattern: return a typed
"not configured" result, never let a missing table crash a page.

**Every marketing page brought to the Home standard (Stage 28)** — Stage
27 gave Home real imagery, parallax, and hover-lift; every other page had
almost none of it. Fixed page by page, plus one real bug in the imagery
itself.

*The PhotoSection overlay was too heavy.* Stage 27's 92% navy tint made a
photo "read as almost nothing" per direct feedback — lightened to 55%
navy + a top/bottom black gradient (light in the middle, where cards
already carry their own contrast). `PhotoSection` also gained its own
scroll parallax directly on the background `<img>` (sized 130% height /
`-15%` top offset so the drift never reveals an edge), so every page
using it gets the same motion as the hero, not just Home.

**Real bug this uncovered**: `useParallax`'s offset was unbounded — an
element far below the fold, before ever scrolling, computes distance-
from-viewport-center against its position at rest, which for a section
near the bottom of a long page produces a translate of several hundred
pixels. For a full-bleed background image sized only 130% of its own
section, that blew straight through the 15% buffer and pushed the image
completely out of view — a section-shaped hole where the photo used to
be. Fixed by clamping the computed offset to `maxOffsetPx` (default 40,
comfortably inside the buffer for any section taller than ~270px).
Caught by evaluating the actual computed `style.transform` on a fresh
page load, not by reading the formula and assuming it was bounded.

**Some source photos still needed per-image correction even after the
overlay fix**: a photo with a large bright-white area (a laptop dashboard
screenshot, a white notebook desk, a tablet screen) stays visibly bright
under the same overlay a darker photo disappears under, since `brightness`
multiplies existing pixel values — 255×0.75 is still ~191. Reprocessed
`dashboard-laptop.webp` and `checklist.webp` at `brightness: 0.45` (down
from 0.75) and `whiteboard-discussion.webp` at `0.55`, all `saturation:
0.25-0.28`; caught by looking at each PhotoSection screenshot individually
rather than trusting one uniform `sharp` setting to work for every photo.

*Shared components built once, reused everywhere*: `ScreenshotVisual.tsx`
replaces the Stage 27 `HeroReportVisual`/`RunnerScreenshotVisual` pair —
one component, a `tilt` boolean, used for the Home hero, the Home "See It"
runner section, and The Assessment's new hero (a real screenshot at an
angle, replacing the live gauge that used to be there — the live
`AnimatedScoreGauge` moved into the page's existing "The Result" section
instead, so the count-up motion isn't lost, just relocated).
`DiagramHero.tsx` panel-frames a page's SVG hero diagram with the same
parallax; three new ones in `PageHeroIcons.tsx`
(`SystemsMapDiagram`/`BuildStackDiagram`/`UptimeShieldDiagram`) plus the
existing `OperatorDiagram` cover What We Do/Builds/Systems & Support/
About. **Real RSC bug caught building this**: `DiagramHero` first took an
`Icon` component-reference prop — React rejects passing a function
directly from a Server Component page into a `"use client"` module
("Functions cannot be passed directly to Client Components"), caught only
at `next build`'s prerender step, not by typecheck. Fixed the same way
`AppShell`/`MarketingHeader`'s `brand` prop already works: `DiagramHero`
takes already-rendered `children`, and every call site instantiates its
own icon element (`<DiagramHero><BuildStackDiagram .../></DiagramHero>`)
rather than passing the component itself. `PhotoFrame.tsx` gives a photo
real visual weight (bordered, parallaxed, no navy wash) instead of a
background — used for Contact's hero and, replacing Case Studies' faint
full-section photo wash entirely, one prominent framed photo per case
study in a proper alternating `TwoColSection` next to that case's
Situation text.

*Per page*: What We Do and Systems & Support each gained a diagram hero
plus one `PhotoSection`; Builds' photo sits specifically behind the tier-
card section per the brief; The Assessment's hero is now the tilted
runner screenshot; Case Studies gained a real photo hero band and
per-case-study `PhotoFrame`s; About's existing `OperatorDiagram` hero
picked up parallax via `DiagramHero`, plus a `PhotoSection` behind Core
Capabilities — the approved bio copy itself was never touched. Contact
got a `PhotoFrame` hero, a restructured `ContactForm` (three numbered,
labeled sections — About You / About Your Business / What You Need —
instead of one flat field grid), and a new "What Happens Next" trust
band. `/scan`, the highest-stakes page, got the `checklist.webp`
`PhotoSection` background plus a real `StatBand` (10 categories/20
questions/4 minutes/100-point scale) between the intro copy and the form
— **a real layout bug found and fixed here**: a `-pt` suffix on "100"
wrapped onto its own line inside a narrow centered column at large
stat-number font sizes; fixed by widening the stat band's own container
independently of the narrower intro-text column above it, and dropping
the suffix in favor of a plain "Point Scale" label rather than fighting
the wrap. `hover-lift` was extended to every remaining scannable card
grid (support tier cards, the-assessment's category-weight cards,
Contact's next-steps cards) that didn't already have it from Stage 27.

*Nine photos total now in `public/images/photography/`*, all
`images.unsplash.com/photo-...` (never a paid `plus.unsplash.com`
Unsplash+ image), downloaded, resized, desaturated, and self-hosted —
never hotlinked, per the standing rule from Stage 27.

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — read
  ONLY via static `process.env.X` member access in
  `src/shared/supabase/env.ts` (never a dynamic `process.env[name]` lookup
  — that exact pattern silently broke login on a prior project because
  Next.js can only inline `NEXT_PUBLIC_*` vars into the browser bundle for
  a statically-analyzable expression).
- `SUPABASE_SECRET_KEY` — server-only, used by `src/shared/supabase/admin.ts`
  (the full-access client). Never import `admin.ts` from a `"use client"`
  file, never send this key to the browser.
- Build-time: `docker-compose.yml` passes the two `NEXT_PUBLIC_*` vars as
  Docker build ARGs (baked into the client bundle at `npm run build` time,
  standard Next.js requirement) via a plain `.env` file at the project root
  (compose's own variable-substitution file — separate from `.env.local`,
  which is what the running container loads via `env_file:`). Both are
  gitignored; never commit either, never echo their contents.
- `RESEND_API_KEY` / `LEAD_NOTIFICATION_FROM` / `LEAD_NOTIFICATION_TO`
  (Stage 18) — server-only, used by `src/modules/marketing/notify.ts` to
  email James when the public Contact/Apply form is submitted. Loaded via
  `env_file: .env.local` at runtime like `SUPABASE_SECRET_KEY` — no
  `docker-compose.yml` change needed when these get filled in, just a
  redeploy. All three are blank until real values are provided; the form
  degrades to "lead saved to CRM, no email sent" until then, never a
  broken submission.
- `RESEND_WEBHOOK_SECRET` (Stage 66) — server-only, not set: the signing secret of
  a Resend webhook pointing at `/api/hooks/outreach`, if one is ever added.
- `ANTHROPIC_API_KEY` (Stage 67) — server-only, optional, not set: the key saved on
  the "AI model" card is used instead.
- `STRIPE_SECRET_KEY` (Stage 40) — server-only, read-only use (GET
  requests only, see the Stripe Sync section). Lives in the gitignored
  root `.env` (compose's substitution file, NOT `.env.local`) and reaches
  the running container via `docker-compose.yml`'s `environment:` block —
  never baked into the image, never committed, never printed. Without it,
  the hourly sync logs a warning and stays off; the button returns 503.

## Database tables (update this list every time a migration adds one)

Default RLS shape (call out every deviation): **read** = staff see all
rows, `client_owner`/`client_user` see only rows where `org_id =
fn_my_org_id()`. **write** (insert/update/delete) = staff only
(`fn_is_verus_staff()`). Client write access across the whole schema was
deferred to Stage 17 (client portal) until Stage 29 opened the first,
narrow exception: `support_tickets`/`support_ticket_replies` — a client
can open a ticket and reply to their own org's ticket, nothing else
(never update status/priority/assignment, never an internal note). Every
other table below is still staff-write-only, no exceptions.

- `organizations` — full CRM entity (Stage 3): name, type (prospect /
  active_client / former_client / referral_partner / vendor /
  strategic_opportunity), status, industry, website, phone,
  primary_address, employee_count_estimate, annual_revenue_estimate,
  `location_count` (Stage 8 — input to the build recommendation
  algorithm), source, `referred_by_org_id` (self-FK), `assigned_owner` (FK
  profiles), notes, created_at, updated_at. Read = default (was already
  staff-only write until Stage 3 added write policies). `is_demo`
  (migration `0061`, boolean, default false) marks a fictional demo org —
  set on Northline Mechanical only. A demo org keeps its real type
  (Northline stays `active_client` so the marketing screenshots look
  right); the flag only excludes it from the dashboard data-quality check
  (active client with no linked Stripe subscription). No UI edits it.
- `profiles` — id (= `auth.users.id`), full_name, email, role, org_id,
  created_at. `client_owner`/`client_user` require a non-null `org_id`.
  Write: staff can insert/update any profile; a user can update their own
  row but a trigger (`fn_prevent_self_role_change`) blocks changing their
  own `role`/`org_id`.
- `app_settings` — singleton row (`id = 1`), `logo_url`, `updated_at`.
  Publicly readable, no longer written: the logo upload went in Stage 58 (service
  role, bypasses RLS; no RLS write policy needed or added).
- `contacts` — org_id, full_name, title, contact_role, email, phone,
  is_primary, notes.
- `opportunities` — org_id, name, primary_contact_id, stage (Lead → ... →
  Support Subscription Active / Lost / Nurture), owner, source,
  expected_value, probability, pain_points, business_goals, next_action,
  next_action_date, notes, lost_reason, stage_changed_at (Stage 6 added
  name/pain_points/business_goals/next_action/next_action_date/notes).
- `opportunity_stage_history` — immutable append log of stage transitions.
  Insert-only (staff); no update/delete policy exists at all.
- `assessment_categories` — the 10 VERUS categories, seeded with locked
  weights (Operations 20, Systems 15, People 15, Leadership 12, Sales 10,
  Finance 10, Technology 8, Marketing 5, Vision 3, Enterprise Readiness 2 —
  sums to 100). Read = all authenticated (taxonomy, not org data).
- `assessment_bands` — seeded: Founder Dependent 0-39, Emerging Operator
  40-59, Growth Company 60-79, System-Driven Company 80-89, Enterprise
  Ready 90-100. Read = all authenticated.
- `assessment_questions` — 120 questions seeded (Stage 7, version 1): 12
  per category, `answer_options` (jsonb, exactly 4 `{value,label}` choices
  worth 0/1/2/3 — nothing in place / ad hoc / documented / documented and
  running well), `is_quick_scan` flags the 2-per-category subset the free
  Quick Scan uses. Read = all authenticated.
- `assessments` — one row per assessment sitting: org_id, opportunity_id,
  conducted_by, status, `assessment_type` (quick_scan/full, Stage 7),
  started_at/completed_at, enterprise_score, band_id, price_paid, notes,
  `share_token`/`share_token_expires_at`/`share_token_revoked_at` (Stage 7
  — the public `/assessment/[token]` runner's only credential). Stage 8
  (Build Recommendation Engine — Full Assessment only, computed once at
  completion, never for quick_scan): `recommended_build_tier` (foundation/
  growth/enterprise/custom), `recommended_build_price`,
  `build_recommendation_reasoning`, `recommended_support_tier` (base/
  growth/pro/enterprise/custom), `recommended_support_price`,
  `support_recommendation_reasoning`; staff override, recorded
  independently for build and support: `build_tier_override`/
  `build_tier_override_by` (FK profiles)/`build_tier_override_at`,
  `support_tier_override`/`support_tier_override_by` (FK profiles)/
  `support_tier_override_at` — effective tier is always `override ??
  recommended`, computed at read time, never stored redundantly. Stage 22:
  `pricing_released`/`pricing_released_at`/`pricing_released_by` (FK
  profiles) — see the Client Report section's Stage 22 entry. Fixed
  scope-per-tier and pricing live as static config in
  `src/modules/assessments/buildTiers.ts`, not in the database — as of
  Stage 21 each support tier states its own complete, standalone scope
  under four headings (`SupportTierScope`), never built from shared
  cumulative arrays (that pattern is what caused Stage 20's stacking bug;
  see the Stage 21 entry above) the way build tiers' included/excluded
  lists still are. The monthly support
  product is always labeled "Software, Systems & Support Subscription"
  (`SUPPORT_SUBSCRIPTION_NAME` in that same file) — never a "Compass
  subscription". Stage 14: the subscription is bundled with every build,
  not an optional add-on — `DEFAULT_SUPPORT_TIER_FOR_BUILD` (also in
  `buildTiers.ts`) pairs foundation→base/growth→growth/enterprise→pro/
  custom→custom, and each `BUILD_TIER_INFO[tier].included` ends with a
  line naming that pairing and its price, built from `SUPPORT_TIER_INFO`
  rather than typed out by hand. `STABILIZATION_PERIOD_DAYS` (90) is
  covered by the build price — the subscription starts billing that many
  days after handover, which is why `BuildRecommendationPanel.tsx` shows
  it as "what keeps running and when it starts billing," not a
  recommendation to accept or decline. There's no build-package/handover
  date tracked anywhere yet (Build Packages hasn't shipped as its own
  stage), so the panel states the 90-day timing relative to handover
  rather than showing a fabricated calendar date — once a real handover
  date exists somewhere, that's where a literal first-billing date should
  be computed from, not before. The panel also shows a live First-Year
  Value (`buildInfo.price + supportInfo.price * 9`, the 9 months billed
  after the included period) driven by the same live-selected tiers as
  the scope lists.
- `assessment_answers` — one row per question answered per assessment.
  Snapshots `question_text_snapshot`/`category_id_snapshot`/`weight_snapshot`/
  `answer_options_snapshot` (Stage 7) at answer time — re-captured from the
  live question on every save while the assessment is still open, so a
  completed assessment stays accurate even after the question bank
  changes later. Unique on `(assessment_id, question_id)` — NOT partial;
  a partial unique index can't be an `ON CONFLICT` target for the
  upsert in `saveAnswer()` (Postgres requires the predicate to match
  exactly), and it was never needed since Postgres already treats every
  NULL as distinct from every other NULL in a unique index.
  `is_not_applicable` (Stage 11) marks a question as genuinely not
  applying to this business — `answer_value` stays null, distinct from a
  question with no row at all (never answered yet). `saveAnswer()` always
  writes `carried_forward_at: null` AND `is_not_applicable` on every save,
  so re-answering a not-applicable question (or a carried-forward one)
  always clears both flags in the same write.
- `assessment_category_scores` — per-assessment, per-category rollup:
  raw_score, weighted_score, bottleneck_rank, `not_applicable_count`
  (Stage 11). Scoring engine (Stage 7, `src/modules/assessments/scoring.ts`,
  pure functions, no DB access): category score = sum(answers) / (questions
  answered × 3) × 10; enterprise score = sum over categories of (category
  score / 10 × weight); bottleneck rank = (10 − category score) × weight,
  highest first. Same formulas for Quick Scan and Full — they're
  answered-count-relative, not fixed to a bank size. Not-applicable answers
  are excluded from `computeScores()`'s input entirely (same as
  never-answered — answer_value is null either way), never counted as a
  zero. `CategoryScoreDetail.lowConfidence` (computed at read time in
  `getAssessmentReport()`, not stored) is true when
  `not_applicable_count / totalQuestionCount > 1/3` for that category —
  shown as a "Low confidence" badge on both the Full report and the Quick
  Scan result. `AssessmentReport.notApplicableCount` is the assessment-wide
  total, queried independently (not summed from categoryScores) so a
  category with EVERY question marked not applicable — which then has no
  score row at all, same as one with zero real answers — still counts
  toward it.
- `assessment_financial_profiles` / `assessment_business_presence` /
  `assessment_workforce` (Stage 12) — one row per assessment
  (`assessment_id` unique FK), every column nullable, captured as a
  point-in-time snapshot on a FULL assessment only (never quick_scan,
  never on the organization record — the whole point is comparing them
  across reassessments). RLS mirrors `assessment_answers`: no denormalized
  `org_id`, an EXISTS join through the parent assessment instead, staff
  write-only. Financial: last/current year revenue, gross/net margin,
  net profit last year, monthly overhead, payroll % of revenue, cash on
  hand, AR outstanding, largest customer % of revenue, owner's comp.
  Average revenue per employee is never stored — always computed
  (`revenuePerEmployeeFrom()` in `profileData.ts`) from revenue ÷ real
  headcount. Presence: physical location (yes/no/home_based) + address,
  website + URL, `social_channels` (text[] — linkedin/facebook/instagram/
  tiktok/youtube/twitter/google_business/none), reviews status, email
  domain status. Workforce: W2/1099/VA/management counts, staffing
  feeling, hiring status + roles + time-to-fill, 12-month turnover %.
  `realHeadcountFrom()` (W2 + contractors + VAs) is used instead of
  `organizations.employee_count_estimate` wherever it's available, both
  for revenue-per-employee and for build recommendation sizing — see
  `buildRecommendation.ts`, where confirmed real revenue/headcount from
  these tables outweighs the organization's self-reported estimates, and
  a weak net margin or no website + no Google Business Profile pushes the
  recommendation up a tier the same way a severe bottleneck does. The
  runner shows this as a "before the questions begin" step
  (`BusinessProfileForm.tsx`) that only appears on a truly fresh session
  (nothing answered yet) — otherwise reachable via "Edit business profile"
  in the sidebar — and the report shows it via `BusinessProfilePanels.tsx`,
  which renders each of the three panels only if something was actually
  saved for it.
- `proposals` (Stage 31) — a brand new table, not an extension of an
  existing one. org_id, `assessment_id` (nullable FK assessments, `on
  delete set null` — the source it was generated FROM), `opportunity_id`
  (nullable FK opportunities, `on delete set null`), status (draft/sent/
  accepted/declined), `prepared_by` (nullable FK profiles, `on delete set
  null`), proposal_date, company_name, then every generated section as
  its own plain-text/number column (never JSONB — see the Proposals
  section): enterprise_score, band_label, constraints_text, build_tier,
  recommendation_text, scope_of_work_text, included_text, excluded_text,
  timeline_text, build_price, payment_terms (paid_in_full/half_upfront),
  deposit_amount, balance_amount, support_tier, support_price_label,
  first_year_value, investment_notes, verus_responsibilities_text,
  client_responsibilities_text, next_steps_text, signed_name, signed_title,
  sent_at, accepted_at, declined_at, decline_reason, and the same
  share_token/share_token_expires_at/share_token_revoked_at triple every
  other share-linked record uses. RLS is staff-only read AND write, no
  client policy at all — see the Proposals section for why (a prospect at
  this stage often has no login yet; the public share-link token is the
  real client-facing channel, same reasoning as `communication_log`).
- `build_packages` — org_id, opportunity_id, `assessment_id` (Stage 9 — the
  source assessment it was created FROM, nullable FK, `on delete set
  null`), tier (foundation/growth/enterprise/custom), status (proposed/
  sold/in_progress/complete/cancelled), price, deposit/balance amounts +
  `deposit_paid_at`/`balance_paid_at` (whether-paid is `IS NOT NULL` on
  these, same convention as `share_token_revoked_at` — never a separate
  boolean column), start_date, target_completion_date, `handover_date`
  (Stage 9 — what the 90-day subscription billing counts from, see
  `computeFirstBillingDate()` in `assessments/buildTiers.ts`), notes.
  **Note**: `actual_completion_date` also exists on this table (from the
  original Stage-1 migration) but is unused everywhere in the app —
  `handover_date` was added instead of repurposing it, since renaming a
  column in place is against the migrations rule and reusing an
  differently-named column under a new meaning in code, with nothing in
  the schema itself hinting at that, would be a real trap for whoever
  reads this schema next.
- `build_package_scope_items` — one row per tracked deliverable
  (website/software/systems_process/sop_documents/automation/
  dashboards_reporting/people_hiring/training_handover/portal — widened
  from an original six-value set that let almost everything collapse into
  "software"; see `categorizeScopeItem()` under Build Packages below),
  status (not_started/in_progress/complete), nested under a
  `build_package_phases` row via `phase_id` (Stage 9, `not null`, `on
  delete cascade`).
- `build_package_phases` (Stage 9) — one row per phase carried over from
  the source assessment's already-computed Scope of Work
  (`computeScopeOfWork()` in `assessments/scopeOfWork.ts`) at build-package
  creation time: phase_number, name, week_start, week_end, kind
  (scope-lock/bottleneck/portal/handover/custom), category_name/
  category_score (set for a bottleneck phase, null otherwise). A snapshot,
  not a live link — same snapshot philosophy as `assessment_answers` — so
  a later change to the question bank or tier config never rewrites an
  already-sold package's phases. See the "Build Packages (Stage 9)"
  section below for how phases/scope items are actually generated.
- `subscriptions` — org_id, build_package_id, plan_name, status, seats,
  start_date, renewal_date, cancelled_at, `support_tier` (Stage 29,
  nullable — base/growth/pro/enterprise/custom, matching the `SupportTier`
  type everywhere else in the app; `plan_name` is a free-text display
  label, never guaranteed to match it), `first_billing_date` (Stage 30 —
  the literal date from `computeFirstBillingDate()`, a snapshot taken
  once at creation, never recomputed). Never stores a price directly —
  see `subscription_line_items` below. Gained its first real creation UI
  in Stage 30 (`/subscriptions/new`, and the one-click path from a build
  package) — the "no creation UI yet" gap noted in the Support Tickets
  section above is closed as of this stage.
- `subscription_line_items` — **where MRR lives**: monthly_price *
  quantity per priced component (base_plan/addon/module/upgrade), open
  `end_date` = still active. MRR per client = sum where `end_date is
  null`, grouped by the parent subscription's org_id. `revenue_category`
  (Stage 30, `software`/`service`, default `software`) — an explicit
  column, not inferred from the description at read time, since the
  locked add-on list mixes real software line items with agency services
  (marketing/SEO/social/bookkeeping/VA staffing) and the dashboard needs
  to split MRR between them honestly. See the Subscriptions section above
  for the full add-on catalog and VA-placement billing shape.
- `stripe_subscriptions` (Stage 40) — the read-only Stripe mirror, one row
  per Stripe subscription: ids, customer email/name, product summary,
  primary item's unit_amount/quantity/billing_interval, all items (jsonb),
  monthly-normalized `mrr`, status, `is_product_plan`, created/period/cancel
  dates, computed `next_invoice_date`/`_amount`, `scheduled_change_at`/
  `scheduled_mrr`/`scheduled_items`, and the COMPASS link: `org_id`
  (nullable FK, `on delete set null` — deleting an org makes its
  subscription unmatched again), `match_method` (email/name/manual),
  `matched_at`, `matched_by`. **Staff-only read, no write policy** (every
  write is the server-side sync or attach route via the admin client) —
  deliberately not the default org-scoped client read, since it holds every
  Stripe customer's email including individual Trading Bot subscribers.
- `stripe_sync_runs` (Stage 40) — one row per sync: trigger (schedule/
  manual), triggered_by, status (running/success/error), started/finished,
  subscriptions_synced, newly_matched, error. Staff-only read, no write
  policy.
- `revenue_transactions` — append-only money ledger: assessment_fee /
  build_deposit / build_balance / subscription_charge / vendor_commission /
  refund, amount, direction (in/out), polymorphic `related_table` +
  `related_id` (no enforced FK — deliberate), status.
- `vendor_agreements` — org_id (the vendor/affiliate), agreement_type
  (referral_partner/vendor/white_label), commission_type, commission_value,
  terms, status.
- `vendor_revenue_events` — vendor_agreement_id, source_org_id (the client
  that generated it), amount, event_date, status, revenue_transaction_id.
  Read = staff + the vendor's own org only (never the source client's org —
  would leak the vendor's commission rate).
- `projects` — org_id, build_package_id, `build_package_phase_id`/
  `category_id` (Stage 10, both nullable FKs — see the Projects and Tasks
  section), name, description, status, `priority` (Stage 10, added — the
  original migration only had it on tasks), owner, start_date, `due_date`
  (Stage 10 — the original `target_end_date`/`actual_end_date` were never
  used anywhere and are left as unused leftovers rather than repurposed,
  same reasoning as `build_packages.actual_completion_date` in Stage 9),
  completion percentage always computed at read time from its tasks,
  never stored.
- `tasks` — project_id (nullable), org_id (nullable — supports purely
  internal tasks), title, description, assignee, status, priority,
  due_date, completed_at, `notes` (Stage 10, added), `scope_item_id`
  (Stage 10, nullable FK to `build_package_scope_items` — see the
  Projects and Tasks section for the two-way status sync this drives).
  Staff-only write, no exceptions (see decision above re: Stage 17).
- `meetings` — org_id (nullable — supports internal meetings), opportunity_id,
  `build_package_id` (Stage 11, added), project_id — at most one of these
  three is expected set at a time (app-level convention, not a DB
  constraint), title, meeting_type (Stage 11 replaced the original
  four-value placeholder set with the real nine: discovery_call/
  assessment_review/build_kickoff/weekly_client_meeting/
  internal_verus_review/monthly_business_review/support_review/
  build_review/sop_systems_review — table was empty in production so this
  was a straight replacement, not a data migration), `scheduled_at`
  (date+time in one timestamptz, no separate columns needed), agenda,
  notes, decisions, `follow_up_date` (Stage 11, added), created_by.
- `meeting_attendees` — meeting_id, contact_id (nullable), profile_id
  (nullable), display_name (for attendees not in the system). Already
  matched Stage 11's requirements exactly when it shipped in the Stage-1
  foundation migrations — no schema change needed, only a UI.
- `meeting_action_items` — meeting_id, description, assignee, due_date,
  status, linked_task_id (nullable promotion to a real task — forward-only;
  see the Meetings and Accountability section for how a task finds its
  way back to the meeting it came from). Also already matched Stage 11's
  requirements exactly — no schema change needed.
- `kpi_definitions` — name, unit, scope (verus_internal/client),
  higher_is_better. `client`-scope defs are readable by all authenticated
  users; `verus_internal` defs are staff-only read.
- `kpi_values` — time series: kpi_definition_id, org_id (nullable = VERUS
  internal KPI), period_start/end, value, recorded_by.
- `sops` — internal master SOP library. Staff-only read AND write — never
  client-visible.
- `client_sop_deliverables` — org_id, source_sop_id (nullable), the
  client-facing customized artifact delivered as part of a build package.
- `documents` — org_id (nullable = internal-only), title, category,
  file_url, uploaded_by, polymorphic `related_table`/`related_id`.
- `client_health_scores` — org_id, period, score, status (green/yellow/red),
  factors (jsonb), notes. Staff-only read AND write — internal scoring
  tool, not shown to clients.
- `support_tickets` — org_id, subscription_id (nullable), subject,
  description, priority (low/medium/high/urgent), status (Stage 29
  replaced the Stage 3 placeholder set — new/open/waiting_on_client/
  resolved/closed, default `new`; table was empty in production so this
  was a straight redefinition, not a data migration), opened_by,
  assigned_to, opened_at, resolved_at, resolution_notes,
  `response_due_at`/`first_responded_at` (Stage 29, see the Support
  Tickets section). Read = default org scoping. Write: staff can do
  anything; **the first real client write access in the app** — a client
  can insert a ticket for their own org (`support_tickets_client_insert`)
  but never update one (status/priority/assignment stay staff-only,
  matching the request). This narrows, not removes, the "Client write
  access... deferred to Stage 17... every table... staff-write-only, no
  exceptions" line elsewhere in this doc — that statement is no longer
  true for this one table and `support_ticket_replies` below; every other
  table it was written about is unaffected.
- `support_ticket_replies` — ticket_id, author, body, `is_internal`
  (Stage 29, default false) — threaded replies AND staff-only internal
  notes share this one table, distinguished by the flag rather than a
  second table. Write: staff can insert either kind; a client can insert
  a reply to their own org's ticket but is blocked at the RLS `WITH CHECK`
  from ever setting `is_internal = true` — enforced in the database, not
  just app code. Read: `support_ticket_replies_isolation` excludes
  `is_internal` rows from a client viewer even on their own org's ticket.
- `communication_log` — org_id, opportunity_id (nullable), contact_id
  (nullable), type (call/email/note), direction (inbound/outbound,
  nullable for notes), subject, body, occurred_at, logged_by. **Staff-only
  read AND write** — deliberately not the default org-scoping every other
  table uses.
- `automation_settings`, `leads`, `call_bookings`, `automated_emails`,
  `email_stops`, `page_views` (Stage 50, migration `0063`) — see "Lead
  follow-up, booking and traffic" above. **All staff-only read, no write
  policy**: every write is server-side with the admin client. The same
  migration added `meetings.duration_minutes`/`held_at`/`cancelled_at` and
  `communication_log.recipient`/`result`. `leads`, `call_bookings` and
  `automated_emails` cascade with their organization; `page_views` holds
  nothing that identifies a person and is not tied to one.
- `booking_days_off` (Stage 51, migration `0064`) — starts_on/ends_on,
  inclusive dates in the booking time zone. Staff-only read, no write policy.
  The same migration added `meetings.missed_at`,
  `call_bookings.answer_token`/`answer_used_at`,
  `automated_emails.not_before` and
  `automation_settings.block_federal_holidays`.
- `assessment_questions.question_set`/`struggle_reply` (Stage 53, migration
  `0065`) — see "Free assessment questions, replies, results call" above.
- Stage 54, migration `0066`: `funnel_people`, `funnel_events`,
  `marketing_settings` (one row), `marketing_secrets`, `meta_campaigns`,
  `meta_ad_sets`, `meta_ads`, `meta_ad_daily`, `meta_sync_runs`,
  `marketing_flags`; see "Marketing section" above. **All staff-only read, no
  write policy**, except `marketing_secrets`, which has no policy at all. The
  same migration added `page_views.fbclid` and
  `leads.utm_content`/`utm_term`/`fbclid`/`person_id`.
- Stage 58, migration `0067`: `profiles.access_removed_at` and the client
  access rules. `0068`: the eight stages, `call_bookings.counted_held_at`,
  proposal columns (`source`, `call_notes_text`, `client_name`,
  `client_email`, `payment_link`, `stop_token`, `kickoff_task_id`,
  `answered_done_at`), `build_packages.proposal_id`/`support_tier`, the
  proposal reminder settings, and new versions of the marketing functions.
  The "default RLS shape" above no longer gives clients a read of most tables.
- Stage 61, migration `0069`: `business_role`/`team_size` on `leads`,
  `contacts` and `organizations`, `leads.sorted_at`/`requalified_at`,
  `email_stops.reason`, and new versions of the two marketing functions.
- Stage 62, migration `0070`: `lead_submissions` (a form sent by someone who
  already is a lead; staff-only read, no write policy), `business_type`,
  `business_type_other`, `website`, `phone_key`, `review_reason` and
  `reviewed_at` on `leads`, and new versions of the two marketing functions.
- Stage 59, migration `0071`: `tasks.internal`, `fn_task_is_internal()` and a new
  read policy on `meeting_action_items`.
- Stage 60, migration `0072`: `client_payments` (staff-only read, no write
  policy; cascades with its proposal and company), `deposit_percent`,
  `payment_count`, `monthly_payment_link`, `valid_until` and `platforms` on
  `proposals`, and the payment settings on `automation_settings`.
- Stage 64, migration `0074`: `integration_connections`, `integration_audit`,
  `webhook_endpoints`, `webhook_deliveries`, `inbound_webhooks`, `inbound_calls`,
  `api_keys` (**RLS on, no policy at all**: server only), and `outreach_settings`
  (one row), `outreach_lists`, `outreach_imports`, `outreach_prospects`,
  `outreach_campaigns`, `outreach_steps`, `outreach_enrollments`,
  `outreach_messages`, `outreach_events` (staff-only read, no write policy). Also
  `leads.quiet`, two more origins, two more stop reasons, and new versions of the
  marketing functions.
- Stage 65, migration `0075`: `business_lines`, `stripe_payments`, `outside_clients`,
  `outside_client_months`, `other_revenue`, `finance_costs`, `finance_dismissed_bills`
  (**RLS on, no policy at all**: server only). Also `reason`/`automatic` on
  `opportunity_stage_history`, `meta_campaigns.line_id` and
  `stripe_subscriptions.ended_at`.
- Stage 66, migration `0076`: `outreach_messages.checked_at`.
- Stage 67, migration `0077`: `assistant_settings` (one row), `assistant_conversations`,
  `assistant_messages`, `assistant_usage`, `text_stops`, `assessment_drafts` (**staff-only
  read, no write policy**; the `token` columns can't be read by any login, so name the
  columns), the consent columns on `leads`, `contacts` and `lead_submissions`,
  `leads.time_zone`, the lead origin `chat` and two connection kinds.
- Stage 70, migration `0078`: `proposal_views`, `business_threads`, `call_settings` (one
  row), `calls`, `call_lines`, `followup_plans`, `followup_steps`,
  `followup_enrollments`, `followup_messages` (**staff-only read, no write policy**),
  `organizations.payment_type`, the path columns on `opportunities` and its history, the
  lead origin `call`, the follow-up hours on `automation_settings`, and the views and
  functions named in "COMPASS flow" above.
- Stage 72, migration `0079`: `ad_names`, `call_script` (one row), `call_sheets` (**staff-only read, no write
  policy**), the outcome columns on `calls`, `fn_ad_names_from_meta()`, `fn_followup_outlook()`, and new versions of
  `v_timeline`, `v_needs` and `fn_today`.
- Stage 73, migration `0080`: `disk_checks` (one row an hour, plus one per deploy with `biggest`; **staff-only read, no
  write policy**).
- Stage 74, migration `0081`: `form_starts` (**staff-only read, no write policy**; its `token` can't be read by any login, so name the
  columns), three more steps in `funnel_events`, and new versions of `v_businesses` (place `started`, `hurts`, `started_at`), `v_timeline`,
  `v_needs`, `fn_today`, `fn_followup_outlook` and `fn_marketing_report`.
- Stage 76, migration `0082`: `ai_connections`, `ai_calls`, `ai_connection_days`, `outreach_list_members` (**staff-only read, no write
  policy**), the builder and review columns on `outreach_lists`, more fields on `outreach_prospects`, `outreach_enrollments.list_id`,
  `leads.list_id`/`warm`, `api_keys.connection_id`, and new versions of `v_businesses`, `v_timeline`, `v_needs` and `fn_marketing_report`.
- Stage 77, migration `0083`: `call_stops` (**staff-only read, no write policy**), `calls.prospect_id`/`list_id`,
  `outreach_prospects.email` may be empty, `merged_into`, `phone_of`, `not_a_fit_at`/`_reason`, `call_notes`, `solo_phone` (a unique
  number for those without an email), the view `v_call_list`, and new versions of the list, match, merge and results functions.
- Storage bucket `brand` (public): holds an old uploaded logo, unused since
  Stage 58.
