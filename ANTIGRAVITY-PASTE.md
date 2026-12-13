# Instant Online Success Platform v1 + Bots v1: paste into Antigravity

The code is on GitHub: repo `Randymanrammer/randymanrandyman6-gmail.com-`, branch `ccr-f92c5f5e-sslrb1`, folder `platform-v1`.
Google Cloud project `studio-6940633442-14aec`, region `us-west1`, Cloud Run service `instant-online-success-platform`.

---

## STEP 1: Paste this into the Antigravity terminal (loads the code)

```
git clone -b ccr-f92c5f5e-sslrb1 --depth 1 https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git ios-platform && cd ios-platform/platform-v1 && npm install && npm test && STORE=memory npm start
```

If it asks you to sign in to GitHub, sign in with your GitHub account and paste it again.
Then use File -> Open Folder -> `ios-platform/platform-v1`.
When it says it is running, open http://localhost:8080 to see the site.

---

## STEP 2: Paste this into the Antigravity agent chat

```
You are working on Instant Online Success Platform v1 + Bots v1, in the folder platform-v1
(repo Randymanrammer/randymanrandyman6-gmail.com-, branch ccr-f92c5f5e-sslrb1).
Owner: Randy Lee Edwards, Instant Online Success LLC. Owner login: randymanrandyman6@gmail.com, checked on the server.
Google Cloud project studio-6940633442-14aec, region us-west1, Cloud Run service instant-online-success-platform.

Read platform-v1/CLAUDE.md first and follow every rule in it.

Run it:  cd platform-v1 && npm install && npm test && STORE=memory npm start   (port 8080)
All 19 tests must pass before you change or deploy anything.

Price text, exactly, before every payment button, with unchecked "I agree" and "I am 18 or older" boxes:
"$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online."

Rules:
- Read every key from environment variables (Secret Manager on Cloud Run). Never put keys in code, logs or commits.
  A missing key only makes that feature say "Not connected"; the site still starts.
- Key names: STRIPE_LIVE_API_KEY, STRIPE_WEBHOOK_SECRET, AES_256_KEY_SECRET, AUTH_SIGNING_SECRET, GEMINI_API_KEY,
  RESEND_API_KEY, BUSINESS_MAILING_ADDRESS (optional ORACLE_USER_SECRET, ORACLE_PASSWORD_SECRET, ORACLE_DSN_SECRET).
- /health shows the app name, ok, and the NAMES of missing keys, never values.
- /owner and /owner/bots are owner-only, checked on the server.
- Membership turns on only from the signature-checked Stripe webhook (/webhooks/stripe).
- No refunds, payouts or transfers in code. No fake reviews, customer counts or earnings promises.
  Anything not built says "Coming soon." Bots say they are AI.
- Never delete or shut off a site, repo, project, branch or data. Never force-push.
```

---

## STEP 3: Put it live (Google Cloud Shell, not Antigravity)

Open https://shell.cloud.google.com and paste:

```
gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/platform-v1/deploy/deploy.sh?ref=ccr-f92c5f5e-sslrb1") #
```

It turns on the services, makes the database, asks you for any missing keys (it hides what you type,
press Enter to skip one), deploys, connects the Stripe webhook, sets up the bot schedule and checks /health.
At the end it prints your app link, your owner page (/owner) and your bots page (/owner/bots).
