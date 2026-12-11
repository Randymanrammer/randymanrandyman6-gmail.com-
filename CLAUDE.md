# Instant Online Success - main site (success-domain.com)

Owner: Randy Edwards, Instant Online Success LLC. Owner/admin login: randymanrandyman6@gmail.com.
Google Cloud project: studio-3817082963-bb722. Cloud Run service: `instant-online-success` (us-central1).

## What it does
Website builder + hosting membership. People sign up online, build up to 3 business sites with a
chat + live-preview builder, publish them at `[site].success-domain.com` (backup address
`success-domain.com/s/[site]`) or their own domain, and manage billing/cancel from their dashboard.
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
Enrollment first: `/checkout` saves an `enrollments` record (email, 18+, price consent) BEFORE Stripe, and its ID rides on the
Checkout Session (`client_reference_id` + metadata); the webhook marks that exact enrollment `paid`.
Membership turns on ONLY from the signature-checked Stripe webhook (`/webhooks/stripe`), never from
the success redirect. Cancel: Dashboard -> Membership -> Cancel membership.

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

5 website builders, one codebase: each builder is deployed in its OWN Google Cloud project, one at a time
(finish and check #1 before #2). Builder #1 = success-domain.com and sets nothing extra. Builders #2-#5 set
`BUILDER_ID=builder-N`, `BRAND_NAME`, `BRAND_COLOR`, `SITE_DOMAIN` before `2-of-3-deploy.sh`. Checkouts carry
`metadata.builder`; each builder's webhook ignores other builders' Stripe events (untagged = builder-1). No page
uses a bare Stripe payment link (it skips enrollment).

The older step-by-step scripts, in order:
1. `deploy/1-of-3-setup.sh` - turns on services, stores keys in Secret Manager
2. `deploy/2-of-3-deploy.sh` - deploys branch `$DEPLOY_BRANCH` (default `ccr-c2860558-hloo52`, the main branch), connects the Stripe webhook, schedules bots
3. `deploy/3-of-3-domain.sh` - success-domain.com + wildcard subdomains, HTTPS, backups, budget alerts (load balancer: about $18-25/month)
Builders #2-#5 projects: `deploy/make-builder-projects.sh` (Cloud Shell; puts all 5 in the folder "Instant Online Success Website Builders" if the account has an organization, else labels all 5 `ios-website-builders=yes`; makes 4 projects labeled `ios-builder=N`, links billing, copies shared Stripe/email keys without printing them; never overwrites).
Others: `deploy/owner-lock-all.sh`, `deploy/owner-signin-link.sh`, `deploy/rotate-bot-key.sh`.
Stripe keys: Randy approved live mode on 2026-11-30. The setup scripts accept test (`sk_test_`/`pk_test_`) or live
(`sk_live_`/`pk_live_`) keys; `2-of-3-deploy.sh` connects the webhook for whichever mode is saved (one per mode, no duplicates).
The automatic test payment (`npm run test:item20`) only ever runs with a TEST key. Don't change this handling without Randy.

## Keys (names only - values live in Secret Manager)
Secrets: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`,
`RESEND_API_KEY`, `GITHUB_TOKEN`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`, `BUSINESS_MAILING_ADDRESS`, `BOT_SHARED_KEY`.
Connected apps: plain setting `CONNECTED_APP_URLS` (comma-separated https links, optional `Name=https://...`); blank = the AI Website Builder at
`https://instant-online-success-ai-website-builder-1.ai.studio` and The Oracle Success Platform at `https://the-oracle-success-platform.ai.studio`, and the One Engine
Website Builder at `https://instant-online-success-one-engine-website-bu-zjns-328550544428.us-west1.run.app`, Quantum VR Theater at `https://quantum-vr-theater.ai.studio`,
Cloud Master Script at `https://cloud-master-script-328550544428.us-west1.run.app`,
One File AI Web Builder at `https://one-file-ai-web-builder.ai.studio`,
Untitled 7298 at `https://untitled-7298.ai.studio`, Untitled 6531 at `https://untitled-6531.ai.studio`,
Untitled 6648 at `https://untitled-6648.ai.studio`, Success Platform at `https://success-platform.ai.studio`,
Doom Content Engine at `https://doom-content-engin.com`, Untitled (Cloud Run) at
`https://untitled-328550544428.us-west1.run.app`, Master Bot Console at `https://masterbotcosld.ai.studio`,
Quantum Search AI at `https://quantum-search-ai.ai.studio`, Untitled 5305 at `https://untitled-5305.ai.studio`,
DataStream Bridge at `https://datastream-bridge.ai.studio`, Untitled 8991 at `https://untitled-8991.ai.studio`,
Master System Orchestrator at `https://master-system-orchestrator-328550544428.us-west1.run.app`,
AI Website Builder 2 at `https://instant-online-success-ai-website-builder-2-779254500181.us-west1.run.app`,
Advertising Company at `https://instant-online-success-advertising-company.ai.studio`,
AI Consulting Firm Hub at `https://ai-consulting-firm-hub-193720732377.us-west1.run.app`,
Instant Success Holodeck at `https://instant-success-holodeck.ai.studio`, Untitled 9385 at `https://untitled-9385.ai.studio`,
Instant Online Success 2 at `https://instant-online-success-2-328550544428.us-west1.run.app`,
Instant Site AI at `https://instant-site-ai.ai.studio`,
and Nexus Realm at `https://nexus-realm-328550544428.us-west1.run.app`. Owner console -> Connected apps shows each one live (up/down).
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
- Build on existing open-PR work. Never undo it. Don't merge or open PRs without the coordinator.
