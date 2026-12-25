# INSTANT ONLINE SUCCESS - main site (success-domain.com)

Owner: Randy Lee Edwards (no "Esq." anywhere), INSTANT ONLINE SUCCESS LLC. Randy, 2026-12-13: the company name is always written in all capital letters, everywhere. Owner/admin login: randymanrandyman6@gmail.com.
Google Cloud project: studio-3817082963-bb722. Cloud Run service: `instant-online-success` (us-central1).
This is Randy's ONLY website (Randy, 2026-12-13). Everything in AI Studio is a builder project, not a website.
The old us-west1 address only forwards here. Members' sites run inside this one.

## What it does
Website builder + hosting membership. People sign up online, build up to 3 business sites with a
chat + live-preview builder, publish them at `[site].success-domain.com` (backup address
`success-domain.com/s/[site]`) or their own domain, and manage billing/cancel from their dashboard.
Moved in from the AI Studio builder (Randy, 2026-12-15): members pick "Multi-page website" or "Landing page
(one page)" when they create a site; WhatsApp / Messenger / X click-to-chat buttons (from their own number/handles,
set on the create form or in the builder chat: "whatsapp +1 555...", "messenger page", "x @handle"); and
Dashboard -> Download ZIP (`/sites/[id]/download.zip`: plain HTML they own + PWA manifest, offline service worker,
icon, sitemap.xml, robots.txt, 404, privacy; forms still post leads to the hosted address). The AI Studio project
needs no keys; every key stays in Secret Manager for this site only.
Includes AI helpers (Gemini), leads inbox, bots (uptime, backups, security), the Governor content
check, the Oracle log (Firestore `oracle` collection) and an owner console at `/owner`.

Price (shown exactly like this before checkout, with an unchecked "I agree" box):
**$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each
site after 3. Cancel anytime online.**
Signup form also requires an email (members sign in with it by emailed link) and an unchecked
"I am 18 or older" box; the server refuses checkout without either, and the 18+ confirmation is saved
on the Stripe subscription (`age18`) and the member record (`confirmed18At`).
Stripe Checkout = `mode=subscription`, `$100/month` price with `trial_period_days=30`, plus a one-time
`$4.99` price. Extra sites ($25/month) are never charged at signup. Amount due today = $4.99.
Membership turns on ONLY from the signature-checked Stripe webhook (`/webhooks/stripe`), never from
the success redirect. Cancel: Dashboard -> Membership -> Cancel membership.
Hosting: Randy hosts every member site. The home page says "built and hosted for you" and
"Hosting included" (Randy, 2026-12-13; this reverses the 2026-12-12 "we do not host" wording).
No promise of income or results anywhere.
Enrollment (`/#enroll`): the unchecked 18+ box is the first field; then email, date of birth (server re-checks 18+) and
phone. Never ask for SSN, EIN or bank login. Before any charge the server blocks an email that is already a member, already
paid, or has an open checkout (sends them back to that same checkout). An `enrollments` record (Firestore) is saved BEFORE
Stripe Checkout; the session carries its id (`client_reference_id` + `metadata.enrollment`) and the signed webhook marks it paid.
Refund Option B (Randy, 2026-12-13): the $4.99 is refundable only before building starts (= before the member creates their
first site; stamped as `buildingStartedAt`), never after. Cancel before building (2 taps: Cancel membership -> Yes, cancel now)
ends the Stripe subscription right away so the $100/month never starts, and QUEUES the $4.99 refund in the Owner Approval
Queue; the money only moves when Randy taps Approve. After building, cancel ends at the period end and the server refuses a
$4.99 refund request. "Cancel my plan" (footer and emails) = `/cancel` (sign in -> Dashboard -> Membership).
`/status` never errors: a failed database read shows "Not reporting yet".

## Run
```
npm install
npm start            # node src/server.js, port 8080, in-memory store, no keys needed
curl localhost:8080/api/health
npm test             # all tests, no network; add STRIPE_SECRET_KEY=sk_test_... for the real Stripe test-mode run (live keys are refused here)
```
Code: `src/server.js` (routes), `src/billing.js` (Stripe), `src/config.js` (plan numbers + key names),
`src/routes/*` (member, owner, builder, legal), `test/*`.

## Deploy (Google Cloud Shell)
Easiest, one line (keys + database + deploy + Stripe test-mode check + health check):
`gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/one-paste.sh?ref=ccr-c2860558-hloo52") #`
(`deploy/one-paste.sh`; the trailing ` #` keeps text a phone adds to a paste from breaking the command. The first part signs
GitHub in once inside Cloud Shell, so the deploy keeps working after this repo is made private. The scripts that
`git clone` from GitHub call `gh_ready` for the same reason.)
Then the domain: `bash ~/ios-app/deploy/3-of-3-domain.sh #`
All-in-one go live (2026-12-18, `deploy/go-live.sh`): domain first, then the 10 key names (SET/EMPTY/MISSING, never values), then
`one-paste.sh` (asks only for missing keys, deploys `$DEPLOY_BRANCH`), then 10 curl checks on success-domain.com and the Cloud Run address:
`gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/go-live.sh?ref=claude/lucid-brahmagupta-77ds6k") #`
Database (2026-12-15): the main project hit Google's per-project database limit (AI Studio made many `ai-studio-...`
databases; none are deleted). When `(default)` can't be made there, `one-paste.sh` makes data project
`ios-data-3817082963` (same billing account) with its own `(default)` Firestore, gives `ios-app@` `roles/datastore.user`
there, and deploys with plain setting `FIRESTORE_PROJECT_ID` (kept on later deploys; backups follow it).
If Google won't make a new project (account project allowance used up), it uses a project Randy already owns that has
no `(default)` database yet (only adds that database; touches nothing else) and remembers it in `~/.ios-data-project`.
If none works: ONLY RANDY CAN DO - ask Google for 1 more project at https://support.google.com/code/contact/project_quota_increase

The older step-by-step scripts, in order:
1. `deploy/1-of-3-setup.sh` - turns on services, stores keys in Secret Manager
2. `deploy/2-of-3-deploy.sh` - deploys branch `$DEPLOY_BRANCH` (default `ccr-c2860558-hloo52`, the main branch), connects the Stripe webhook, schedules bots
3. `deploy/3-of-3-domain.sh` - success-domain.com + wildcard subdomains, HTTPS, backups, budget alerts (load balancer: about $18-25/month)
Older address `instant-online-success-site-pifn4x2yia-uw.a.run.app` (us-west1): `deploy/close-old-checkout.sh` puts
`legacy-gate/` on it (all pages -> main site, Privacy/Terms/Refund kept from a private copy `instant-online-success-site-legacy`,
no Stripe links, no checkout). Nothing deleted; undo line saved to `~/ios-old-site-undo.txt` in Cloud Shell.
Others: `deploy/owner-lock-all.sh`, `deploy/owner-signin-link.sh`, `deploy/rotate-bot-key.sh`.
Stripe keys: Randy approved live mode on 2026-11-30. The setup scripts accept test (`sk_test_`/`pk_test_`) or live
(`sk_live_`/`pk_live_`) keys; `2-of-3-deploy.sh` connects the webhook for whichever mode is saved (one per mode, no duplicates).
The automatic test payment (`npm run test:item20`) only ever runs with a TEST key. Don't change this handling without Randy.

## Network sites (Randy, 2026-12-20)
Randy's own 10 niche stores of digital products, run inside this site (no new Cloud project or database).
Niches come from the doc "100 legitimate ways to make money with digital products".
Code: `src/network.js` (stores, content check, orders, analytics), `src/routes/network.js` (pages), `test/network-test.js`.
- Owner console -> **Network sites** (`/owner/network`, owner-only on the server). Public store: `/n/[store]`.
- All 10 start **OFF**. A store turns on only when it passes the content check (Governor banned lists + no income
  promises, no fake "best seller"/urgency), has a written refund policy, and has at least one product with a price
  and an https delivery link. Products without both show "Coming soon" and can't be bought. Editing in banned
  wording switches a live store OFF.
- Buying = Stripe Checkout `mode=payment` (one time). An order is paid ONLY from the signed webhook
  (`metadata.kind=network_order`, amount and currency must match); it never creates a membership. The download
  link shows only on the paid order page (secret per-order link) and in the receipt email. No refunds run from here.
- "Write descriptions with AI" fills drafts (Gemini); Randy reads them before tapping Save.
- Analytics: views (bots skipped) and sales per store for the last 30 days on the console; optional Google
  Analytics ID (G-XXXXXXX) per store.
- Collections: `network_sites`, `network_orders`, `network_stats`.
ONLY RANDY CAN DO (network sites): make each product file and put it somewhere with an https link; write each
store's refund policy; then tap Turn on. Deploy this branch with the normal one-paste deploy (`DEPLOY_BRANCH`).

## Keys (names only - values live in Secret Manager)
Secrets: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`,
`RESEND_API_KEY`, `GITHUB_TOKEN`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`, `BUSINESS_MAILING_ADDRESS`, `BOT_SHARED_KEY`.
Connected apps: plain setting `CONNECTED_APP_URLS` (comma-separated https links, optional `Name=https://...`); blank = Success Platform at `https://success-platform.ai.studio` + the AI Studio builder project `https://instant-online-success-builder.ai.studio` (added 2026-12-15, owner console only)
(the rest were removed on purpose on 2026-12-13; the Oracle is built into this site, so no separate Oracle app). Owner console -> Connected apps shows each one live (up/down).
Optional Stripe price IDs: `STRIPE_PRICE_SIGNUP`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_EXTRA_SITE` (refused if
they don't match $4.99 / $100 / $25). Plain settings: see `.env.example`. A missing key only makes its
feature say "Not connected"; `/api/health` lists missing key NAMES (never values).

## Rules (Randy's rules for every site)
### Base code
- Keys: read every key from environment variables (populated from Google Cloud Secret Manager). Keep the key names the site already uses. A missing key makes only that feature show "Not connected"; the rest of the site keeps working (no crash at startup).
- /api/health: JSON with site name, ok/up, and the NAMES of missing keys. Never values. No server -> a static status page instead.
- .env.example: every key name the site needs, empty values.
- CLAUDE.md: what the site does, how it runs and deploys, the keys it needs, and every rule in this file.
### Make it work
- Fix build errors, broken pages/links, wrong/missing settings. Run build and tests until they pass. Remove fake data, fake reviews, fake "connected" checkmarks. Anything not built says "Coming soon."
### Governor check
- Exact price terms before checkout; easy online cancel; no earnings or results promises; no fake reviews; a privacy page and a terms page; an unsubscribe link and business mailing address in every marketing email (address comes from a config/env value like BUSINESS_MAILING_ADDRESS, never invented); bots disclose they're AI.
### Lock it down
- No keys in code, logs or commits. Every admin and bot control page is owner-only, checked ON THE SERVER, so only randymanrandyman6@gmail.com gets in. If you find a leaked key, report which key name and which file/commit, NEVER print the value.
### Hard rules
- Never delete or shut off a site, repo, project, branch or data. Never force-push.
- Stripe: live keys are approved for this site (Randy, 2026-11-30). Only Randy puts keys in Secret Manager or switches test <-> live; Claude never does. Automated payment tests use TEST keys only and never charge a real card.
- Money in is fine. Refunds, payouts, transfers, anything moving money out: do not build automatic paths; leave them for Randy's OK.
- Don't ask questions. Collect anything that needs Randy under "ONLY RANDY CAN DO".
- Anything needing Google Cloud (secrets, redeploys): don't run it; list the exact secret names and commands.
- Scripts (Randy, 2026-12-14): Randy runs only scripts Claude wrote. Any script from another AI or coder (Muse, Copilot,
  AI Studio, etc.) comes to Claude first; Claude checks it against these rules and rewrites it before Randy runs it.
- Build on existing open-PR work. Never undo it. Don't merge or open PRs without the coordinator.
