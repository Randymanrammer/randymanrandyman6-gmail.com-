# INSTANT ONLINE SUCCESS - the whole setup on one page

Owner: Randy Lee Edwards, INSTANT ONLINE SUCCESS LLC. Only website: **https://success-domain.com**
Google Cloud project: `studio-3817082963-bb722` - region `us-central1`.
Code: GitHub `Randymanrammer/randymanrandyman6-gmail.com-`, branch `ccr-c2860558-hloo52`.

Note for any cloud helper (Gemini in Cloud, etc.): **everything below already has a script in `deploy/`**.
Run those scripts. Don't write new ones. Randy runs only scripts Claude wrote (rule, 2026-12-14).

## The web addresses (URLs)

| Address | What it is |
|---|---|
| `https://success-domain.com` | Main site: home, sign up (`/#enroll`), dashboard, builder |
| `https://[site].success-domain.com` | Each member's published site |
| `https://success-domain.com/s/[site]` | Backup address for a member site |
| `https://success-domain.com/owner` | Owner console (only randymanrandyman6@gmail.com) |
| `https://success-domain.com/status` | Public status page |
| `https://success-domain.com/api/health` | Health check (JSON, lists MISSING key names only) |
| `https://success-domain.com/cancel` | Cancel my plan -> sign in -> Dashboard -> Membership |
| `https://success-domain.com/webhooks/stripe` | Stripe calls this after a payment (signature checked) |
| `https://instant-online-success-....us-central1.run.app` | Cloud Run's own address (works before the domain is set up) |
| `instant-online-success-site-pifn4x2yia-uw.a.run.app` | OLD us-west1 site: only forwards to the main site |
| `https://success-platform.ai.studio` | Connected app (shown up/down in Owner console) |

## The pieces (Google Cloud)

| # | Piece | Name in Google Cloud | Job |
|---|---|---|---|
| 1 | Cloud Run service | `instant-online-success` | The website + API (Node.js, `src/server.js`, port 8080) |
| 2 | Service account | `ios-app@studio-3817082963-bb722.iam.gserviceaccount.com` | The identity the site runs as |
| 3 | Firestore database | `(default)`, Native mode, `nam5` | Members, sites, enrollments, leads, `oracle` log |
| 4 | Secret Manager | 10 secrets (list below) | Holds every key; Cloud Run reads them |
| 5 | Cloud Scheduler | `ios-daily` + 11 bot jobs | Runs the bots on a timer |
| 6 | Cloud Build + Artifact Registry | automatic | Builds the code into the Cloud Run app |
| 7 | Static IP | `ios-ip` (global) | The one IP address for the domain |
| 8 | Certificate Manager | `ios-dns`, `ios-cert`, `ios-map` | HTTPS for `success-domain.com` and `*.success-domain.com` |
| 9 | Load balancer | `ios-neg` -> `ios-be` (CDN on) -> `ios-um` -> `ios-hp` -> `ios-fr` (443) | Sends the domain to Cloud Run |
| 10 | HTTP->HTTPS redirect | `ios-redir` -> `ios-httpp` -> `ios-fr80` (80) | Forces https |
| 11 | Firestore backups | daily, keep 4 weeks | Data safety |
| 12 | Budget alert | `ios-monthly` | Email when spending climbs |

APIs turned on: run, cloudbuild, artifactregistry, secretmanager, firestore, cloudscheduler,
compute, certificatemanager, billingbudgets.

## Outside services

| Service | Used for | Key |
|---|---|---|
| Stripe | $4.99 today, then $100/month after 30 days (+$25/month per site after 3) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
| Google Gemini | AI helpers in the builder | `GEMINI_API_KEY` |
| Resend | Sign-in link emails, notices | `RESEND_API_KEY` |
| GitHub | Build records | `GITHUB_TOKEN` |
| Domain registrar (where success-domain.com was bought) | DNS records | none (Randy types 3 records) |

## Secrets (names only, values go in Secret Manager, never in code)

`STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `RESEND_API_KEY`,
`GITHUB_TOKEN`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`, `BUSINESS_MAILING_ADDRESS`, `BOT_SHARED_KEY`.
`CRON_SECRET`, `TOKEN_ENCRYPTION_KEY` and `BOT_SHARED_KEY` are made automatically by the scripts.
Plain settings (not secret) are listed in `.env.example`.

## How it connects (the flow)

```
Visitor's browser
   |  https://success-domain.com  or  https://joes-pizza.success-domain.com
   v
DNS (registrar):  A @ -> ios-ip    A * -> ios-ip    CNAME (cert check)
   v
Load balancer (ios-fr :443, HTTPS cert ios-cert, CDN)   [port 80 -> redirects to https]
   v
Cloud Run "instant-online-success" (runs as ios-app)
   |-- reads keys ........ Secret Manager
   |-- saves data ........ Firestore (default)  -> daily backups
   |-- AI ................ Gemini
   |-- emails ............ Resend
   |-- payments .......... Stripe Checkout
   ^
   |-- Stripe -> POST /webhooks/stripe (signed) -> membership turns ON
   |-- Cloud Scheduler -> POST /cron/daily and /cron/bot/<name> (header X-Cron-Secret)
```

Signing up, step by step:
1. Visitor fills `/#enroll` (18+ box, email, date of birth, phone) and checks "I agree".
2. Server saves an `enrollments` record in Firestore, then opens Stripe Checkout.
3. Visitor pays $4.99. The $100/month starts 30 days later.
4. Stripe calls `/webhooks/stripe`. The server checks the signature, marks the enrollment paid and turns the membership on.
5. Member signs in by emailed link (Resend), builds up to 3 sites and publishes them at `[site].success-domain.com`.

Bot timers (Cloud Scheduler -> `/cron/bot/<name>`): uptime every 5 min, supervisor every 15 min,
security and indexer hourly, backup, payments, meta, cost and owner_digest daily,
newsletter on Tuesdays, links on Sundays, plus `ios-daily`.

## The order to put it in the cloud (all scripts exist)

0. Sign in (one line at a time):
   `gcloud auth login --update-adc #`
   `gcloud config set project studio-3817082963-bb722 #`
1. Everything except the domain (keys, database, deploy, Stripe webhook, bots, health check):
   `gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/one-paste.sh?ref=ccr-c2860558-hloo52") #`
2. Domain + HTTPS + load balancer + backups + budget:
   `bash ~/ios-app/deploy/3-of-3-domain.sh #`
   It prints 3 DNS records. Add them where success-domain.com was bought.
3. About an hour later, run step 2 again. It prints `DONE 3 of 3. LIVE: https://success-domain.com`.
4. Check: open `https://success-domain.com/api/health`. It should say ok. Any missing key NAMES are listed.

Cost: the load balancer is about $18-25/month. Cloud Run, Firestore and Scheduler cost little at low traffic.
