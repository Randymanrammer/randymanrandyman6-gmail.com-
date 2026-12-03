# Instant Online Success Platform v1 + Bots v1 (`platform-v1/`)

Owner: Randy Edwards, Instant Online Success LLC. Owner login: randymanrandyman6@gmail.com (checked on the server).
Google Cloud project: studio-6940633442-14aec. Region: us-west1. Cloud Run service: `instant-online-success-platform`.
Separate app from the main site in the repo root (that one is project studio-3817082963-bb722).

## What it does
Home -> Get started (email, exact price, unchecked "I agree to the price and Terms" and "I am 18 or older" boxes;
button stays off until both are checked, then opens the $4.99 Stripe link with the email prefilled) -> Login by
6-digit email code -> Dashboard (up to 3 sites, status, "Readiness score n/10", Builder, AES-256-GCM private notes,
Membership with Cancel membership = Stripe customer portal, or a prefilled email to the owner if not connected,
AI help chat) -> sites published at `/s/<site-name>` (sandboxed, no scripts). Owner page `/owner` (members, sites,
retention + formula, missing secrets, Mark active, approval queue) and `/owner/bots`.

Price text (exact, before every payment button):
"$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online."

## Endpoints (JSON; unknown route = JSON 404)
`POST /auth/email/request-code`, `POST /auth/email/verify`, `POST /websites/track` (login), `GET /websites/status`
(login; owner sees all), `POST /quality/audit` ({site} or {html}), `GET /seo/robots.txt`, `GET /seo/sitemap.xml`
(real published sites only), `GET /health` (+ `/api/health`), `GET /platform/summary` (owner only),
`POST /webhooks/stripe` (signature checked first), `POST /bots/run?set=hourly|daily` (Cloud Scheduler only).

## Bots
Cloud Scheduler calls `/bots/run` with a Google-signed ID token (audience = the app URL, email = the project's default
compute service account, `SCHEDULER_SA_EMAIL`); anyone else gets 401. Hourly: uptime, billing. Daily: governor,
security, backup, retention, money summary (read-only, "Estimate - not tax advice"), owner report (+ weekly on Mondays).
Every run writes one line to `ios_bot_log`. On/Off + Run now on `/owner/bots`. Serious Governor problems go to the
approval queue ("Pause this site?"); nothing happens until the owner taps Approve. Bots never delete, never move money
out, and email each person at most once a day (down/up alerts excepted). Security problems and failed payments are
reported to the owner inside the daily owner report (so the owner gets one email a day).

## Data
Firestore collections (prefix `ios_`): members, signups, sites, notes, login_codes, stripe_events, bot_log,
bot_settings, approval_queue, email_log, security_events, backups, client_retention, website_tracker.
If all `ORACLE_*` secrets are set, `ios_client_retention` and `ios_website_tracker` go to the Oracle database instead
(tables created if missing: id, doc JSON, updated_at). Starts empty. Memory store is for tests only (`STORE=memory`).
Engagement score = 5 x logins + 10 x builds + 3 x edits in the last 30 days (max 100).

## Run / test / deploy
```
cd platform-v1 && npm install
npm test                              # 19 end-to-end tests, no network, no real keys
STORE=memory npm start                # local try-out on :8080
```
Deploy (Google Cloud Shell): `bash ~/ios-platform/platform-v1/deploy/deploy.sh` (or fetch it with
`bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/platform-v1/deploy/deploy.sh?ref=ccr-f92c5f5e-sslrb1") #`).
It turns on services, creates Firestore, asks for missing secrets (generates AUTH_SIGNING_SECRET and AES_256_KEY_SECRET),
deploys, creates the Stripe webhook if STRIPE_WEBHOOK_SECRET is missing, makes the two bot schedule jobs, checks /health.
`deploy/schedule-bots.sh` = only the bot schedule.

## Keys (names only)
Secrets: STRIPE_LIVE_API_KEY, STRIPE_WEBHOOK_SECRET, AES_256_KEY_SECRET, AUTH_SIGNING_SECRET, GEMINI_API_KEY,
RESEND_API_KEY, BUSINESS_MAILING_ADDRESS; optional ORACLE_USER_SECRET, ORACLE_PASSWORD_SECRET, ORACLE_DSN_SECRET.
Settings: see `.env.example`. A missing key only makes its feature say "Not connected".

## Rules
Same as the repo-root CLAUDE.md (Randy's rules): no keys in code/logs/commits; owner pages checked on the server;
no refunds, payouts, transfers or price changes in code; no PayPal; no secrets in browser code; no fake reviews,
ratings, customer counts or earnings promises; never delete or shut off a site, repo, project, branch or data.
