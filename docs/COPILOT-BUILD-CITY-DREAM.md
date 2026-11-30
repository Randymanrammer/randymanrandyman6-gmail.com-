# Copilot build package - City Square + AI Guide + Dream gateway + 100 optimizations

Open the repo `Randymanrammer/randymanrandyman6-gmail.com-` in GitHub Copilot (agent mode), on a new
branch. Paste Script 1, let it finish, then 2, 3, 4, 5.

## Script 1 of 5 - Rules, keys, Dream gateway

```
SCRIPT 1 OF 5 - Instant Online Success (success-domain.com). Read CLAUDE.md first and follow every rule in it.

=== CONFIG (names only - values live in Google Cloud Secret Manager, never in code) ===
STRIPE_SECRET_KEY        = "PASTE_FROM_SECRET_MANAGER"   (TEST mode sk_test_ only)
STRIPE_PUBLISHABLE_KEY   = "PASTE_FROM_SECRET_MANAGER"
STRIPE_WEBHOOK_SECRET    = "PASTE_FROM_SECRET_MANAGER"
GEMINI_API_KEY           = "PASTE_FROM_SECRET_MANAGER"
RESEND_API_KEY           = "PASTE_FROM_SECRET_MANAGER"
BUSINESS_MAILING_ADDRESS = "PASTE_FROM_SECRET_MANAGER"
CRON_SECRET, TOKEN_ENCRYPTION_KEY, BOT_SHARED_KEY, GITHUB_TOKEN = "PASTE_FROM_SECRET_MANAGER"
Owner (only approver): randymanrandyman6@gmail.com  - already pinned in src/config.js ownerEmailSha256. Do not change it.
Stripe account: the one on randymanrandyman6@gmail.com.

=== GROUND RULES ===
- Build ON the existing Node/Express app (src/server.js, src/views.js, src/governor.js, src/routes/owner.js, src/store.js, src/email.js, src/ai.js, src/auth.js). Do not start fresh. Do not delete or rename anything that exists. Do not edit the deploy/ scripts.
- Every key is read with config.secret(NAME). A missing key makes only that feature say "Not connected". Never log, print or commit a key value.
- Stripe TEST mode only. Never switch to live keys.
- Nothing moves money out automatically (refunds, payouts, transfers). Those stay in the existing owner approval queue.
- No fake reviews, fake numbers, fake "connected" checkmarks, or earnings/results promises. Anything not built says "Coming soon."
- After every script: run `npm test`. Fix until it prints "All test files passed".

=== BUILD: the Dream gateway (src/dream.js) ===
Dream is the single door every change goes through before it is live.
1. Create src/dream.js exporting: propose({kind, target, before, after, actor}), check(change), approve(id, ownerEmail), deny(id, ownerEmail, reason), live(kind, target).
   - kind is one of: "page" (homepage/building page text), "setting" (a plain Cloud Run setting name from config.OPTIONAL_SETTINGS), "key" (a secret NAME only - value is never stored or shown; Dream records only "key NAME needs updating in Secret Manager" and the exact gcloud command for Randy), "guide" (AI guide facts/FAQ).
   - propose() saves to store collection "dream" with status "pending", then runs check() and saves the result on the record.
2. check(change) returns {ok, issues[]} and must catch:
   - Completeness: required fields empty (page title, body, meta description <=160 chars, building name); links that point to routes that don't exist; images with no alt text.
   - Correctness: any price text must exactly equal config.disclosure or the numbers $4.99 / $100.00 / $25; any other dollar amount on a sales page is an issue.
   - Clean content / FTC: reuse require('./governor').BANNED and its checks; also flag "guarantee", "risk-free", "get rich", "passive income", "make $", "#1", "best in", invented reviews/testimonials/star ratings, fake scarcity ("only N left", countdowns), and hidden paid endorsements.
   - Keys: reject any value that looks like a secret (sk_, rk_, pk_live, whsec_, re_, AIza, ghp_, github_pat_) anywhere in a change - store only the NAME.
3. Add the type "dream" to the existing approvals flow in src/routes/owner.js: Approve -> dream.approve() marks it live (for "page"/"guide"/"setting" the live version is what the site renders; for "key" it only marks done). Deny -> keeps the old live version. Changes that fail check() can't be approved - the Approve button shows the issues instead.
4. Owner page /owner/dream (behind the existing requireOwner, checked on the server): list pending changes with a before/after view, check results, Approve / Deny. Every action goes to the Oracle (require('./oracle').oracle).
5. Live content is read with dream.live(kind, target) and falls back to the current built-in text when nothing is approved yet, so the site never breaks.
6. Tests in test/dream-test.js (add to test/run-all.js): non-owner gets 404 on /owner/dream; a change with "guaranteed income" fails; a change containing "sk_test_abc" is refused and never saved; a wrong price fails; an approved page change shows on the site; a denied one doesn't.
Run npm test until it passes.
```

## Script 2 of 5 - The city square homepage

```
SCRIPT 2 OF 5 - City square homepage. Keep all rules from Script 1.

Replace the homepage at GET / (src/server.js -> views.home) with a "city square" you walk into. Keep the existing signup/checkout form, referral code handling and price disclosure exactly as they are - just move them into the Pricing building page.

1. src/city.js renders the square as inline SVG + CSS (no game engine, no external images, no WebGL). A glowing night-time plaza seen from slightly above, with six buildings, each a real <a> link with a sign:
   Services -> /services, Pricing -> /pricing, About -> /about, Blog -> /blog, Contact -> /contact, Member Lounge -> /lounge.
   - Hover/focus: the building lights up and its sign grows. Tap/click/Enter opens the full page (a short zoom-in transition, under 300 ms).
   - prefers-reduced-motion: no animation at all. Works with keyboard (Tab order follows the buildings), and each building has aria-label="Open Services" etc.
   - Light and dark theme from prefers-color-scheme.
   - No people figures in the art. If any are added later they must use the 1-3-6-9-18 proportion grid (head top 1, nose 2, chin 3, chest 6, groin 9, feet 18).
2. A plain menu sits alongside the square on every page (top bar on phones, side list on wide screens): the same six links + Sign in. It is normal HTML so phones, screen readers and search engines find everything. Below 600 px the square shrinks to fit with no sideways scroll; the menu stays first in reading order.
3. Building pages, each a full page using views.page and text read through dream.live('page', name):
   - /services: what the membership does (build up to 3 sites with chat + live preview, hosting at [site].success-domain.com or your own domain, leads inbox, AI helpers). Facts only.
   - /pricing: the exact sentence from config.disclosure, the existing unchecked "I agree" box and the existing POST /checkout form. Nothing else about price.
   - /about: Instant Online Success LLC, what it does, contact. No invented history, team, numbers or awards.
   - /blog: list approved posts from Dream; if none, show "Coming soon."
   - /contact: the existing contact/lead form + business support email + BUSINESS_MAILING_ADDRESS if set.
   - /lounge: signed-in members -> redirect to /dashboard; others -> sign in link.
4. Each page: one <h1>, unique <title> and meta description, canonical URL, Open Graph tags, and a footer with Privacy, Terms, Refund & cancel links.
5. Tests: every building link returns 200; the homepage still contains config.disclosure only on /pricing and the "I agree" box is unchecked; no horizontal scroll at 360/768/1280 px (reuse the Chromium check in test/items21-100-test.js); reduced-motion turns animation off.
Run npm test until it passes.
```

## Script 3 of 5 - AI guide + leads + welcome email

```
SCRIPT 3 OF 5 - AI guide. Keep all rules from Script 1.

1. A small "Ask the guide" button floats in the corner of every public page (not inside /owner). It opens a chat panel.
   - First line, always: "Hi, I'm an AI guide for Instant Online Success. I can make mistakes." (bots must disclose they're AI).
   - Answers come from src/ai.js text() using ONLY the approved guide facts (dream.live('guide')) + the building page text + config.disclosure. Keep ai.js RULES: never invent facts, prices, reviews, results or promises. If it doesn't know: "I don't know that one - leave your email and Randy will answer."
   - Never says a visitor will earn money or get results. Price questions get config.disclosure word for word plus a link to /pricing.
   - No GEMINI_API_KEY -> the button shows "Guide: Not connected" and links to /contact.
   - Rate limit with require('./security').rateLimit; spamCheck on every message; max 500 chars.
2. Lead capture inside the chat: name (optional), email (required), message, and an UNCHECKED box "Email me a welcome note and occasional updates". Save to the existing store 'leads' collection with source "guide" and consent true/false + timestamp.
3. Welcome email: sent with src/email.js sendEmail ONLY if the box was ticked. It is marketing=true so the existing blocks apply (must have the unsubscribe link and BUSINESS_MAILING_ADDRESS, else it isn't sent and the lead is still saved). The welcome text is a "guide" item that goes through Dream and needs Randy's approval before the first one is sent; until approved, no welcome emails go out.
4. Every lead, chat start and email goes to the Oracle. The owner digest email counts new guide leads.
5. Tests: guide's first message contains "AI"; a price question returns config.disclosure; no consent -> no email; consent + no mailing address -> email blocked, lead saved; consent + address -> email has an unsubscribe link; unapproved welcome text -> nothing sent.
Run npm test until it passes.
```

## Script 4 of 5 - Stripe checkout from the square

```
SCRIPT 4 OF 5 - Stripe checkout. Keep all rules from Script 1. Do NOT rewrite src/billing.js.

1. The Pricing building and the AI guide's "Ready to join?" button both go to /pricing, which uses the EXISTING POST /checkout (mode=subscription, $100/month with trial_period_days=30, plus one-time $4.99). Amount due today stays $4.99. No $25 items at signup.
2. The exact sentence "$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online." shows right above the button, with the unchecked "I agree" box. The button stays disabled until it's ticked, and the server still refuses without it.
3. Membership turns on only from the signature-checked webhook /webhooks/stripe - never from the success page. Don't change that.
4. If Stripe isn't connected, the Pricing page says "Checkout: Not connected" and the button is off.
5. Run `npm test` (the checkout mock test must still show 29/29). If a test key is available: `STRIPE_SECRET_KEY=sk_test_... npm run test:item20`. Never use a live key.
```

## Script 5 of 5 - 100 optimizations, tested until clean

```
SCRIPT 5 OF 5 - 100 optimizations. Keep all rules from Script 1. Many already exist - check first, only add what's missing, never remove working code. Write test/optimize-100-test.js (add to run-all.js) with one PASS/FAIL line per item, and docs/OPTIMIZE-100.md listing each as Done / Coming soon / Needs Randy.

SPEED (1-17): 1 gzip/brotli compression 2 Cache-Control for static files (1 year + file hash) 3 no-cache for HTML 4 inline critical CSS 5 defer all scripts 6 no render-blocking fonts (system fonts or font-display:swap) 7 SVG square under 40 KB 8 lazy-load images below the fold 9 width/height on every image 10 WebP for uploads 11 preconnect only to hosts actually used 12 HTTP keep-alive 13 ETag on pages 14 no unused JS on public pages 15 homepage HTML under 100 KB 16 server response under 300 ms locally 17 Lighthouse performance >= 90 on mobile (via PAGESPEED_API_KEY, else "Not connected").
SEO (18-34): 18 unique <title> per page 19 meta description <=160 chars 20 one <h1> per page 21 canonical links 22 /sitemap.xml with all six buildings + approved blog posts 23 /robots.txt (block /owner, /dashboard, /api) 24 Open Graph + Twitter card tags 25 JSON-LD Organization (real facts only, no ratings) 26 JSON-LD Product/Offer with exactly $4.99 + $100/month 27 clean URLs 28 301 from old URLs 29 404 page with the menu 30 alt text everywhere 31 lang="en" 32 internal links from every building 33 blog posts get their own URL + date 34 noindex on thank-you and login pages.
MOBILE (35-47): 35 viewport meta 36 no sideways scroll at 360/768/1280 37 tap targets >= 44 px 38 base font >= 16 px 39 menu reachable with one thumb 40 square scales to screen 41 guide panel full-screen on phones 42 forms use the right keyboard (type=email/tel) 43 autocomplete attributes 44 dark mode 45 reduced motion 46 works with no JavaScript (menu + pages + checkout form) 47 landscape works.
SECURITY (48-66): 48 HTTPS-only redirect + HSTS 49 Content-Security-Policy 50 X-Content-Type-Options 51 frame-ancestors none (except preview) 52 Referrer-Policy 53 Permissions-Policy 54 secure, HttpOnly, SameSite cookies 55 CSRF/same-origin check on every POST (auth.sameOrigin) 56 rate limits on guide, forms, login, checkout 57 input length limits 58 HTML escaping everywhere (views.esc) 59 owner pages checked on the server (requireOwner) 60 Dream refuses key-looking values 61 no secrets in logs (test greps logs for sk_, whsec_, re_, AIza) 62 npm audit with no high/critical 63 dependency versions pinned in package-lock 64 webhook signature required 65 bot routes need CRON_SECRET 66 /api/health lists missing key NAMES only.
SALES (67-83): 67 exact price sentence before checkout 68 unchecked "I agree" 69 one clear "Join" button per page 70 price never hidden or split 71 online cancel explained on /pricing 72 FAQ from approved guide facts 73 guide hands ready buyers to /pricing 74 lead form on /contact and in the guide 75 thank-you page after a lead 76 referral code kept through checkout 77 no fake urgency or scarcity 78 no fake reviews or counters 79 no earnings or results promises 80 Privacy, Terms, Refund links in every footer 81 business mailing address shown where set 82 support email shown 83 Governor + Dream check every sales page before it's live.
AUTOMATION (84-100): 84 welcome email only with consent 85 unsubscribe works right away 86 7-day reminder before first $100 charge (exists - keep) 87 failed-payment emails (exists - keep) 88 owner daily digest includes Dream queue + new leads 89 Dream queue count on /owner 90 uptime bot checks all six buildings 91 link bot checks every menu link 92 backup bot includes 'dream' and 'leads' 93 security bot alerts on repeated failed owner logins 94 Oracle logs every Dream decision 95 governor re-check of live content weekly 96 cost bot includes guide AI spend (AI_BUDGET_USD) 97 guide stops when AI budget is reached and says so 98 status page shows each feature Live / Not connected / Coming soon 99 refunds/payouts still wait for Randy's tap 100 `npm test` green before every deploy.

Then: run `npm test`. For each FAIL: fix, rerun. Repeat until "All test files passed". Start the app with `npm start` and check `curl localhost:8080/api/health` returns ok. Commit to your branch. Do not merge, do not deploy, do not open a PR - Randy does that.
```

## After it loads, check
1. `npm test` says **All test files passed**.
2. Open `/` - six buildings show, the menu works, and every building opens its page.
3. Open `/owner/dream`: try a change with "guaranteed income". Dream should block it.

## ONLY RANDY CAN DO
- Approve the first guide facts and the welcome email text in `/owner/dream`.
- Deploy after the tests pass: `bash ~/ios-app/deploy/2-of-3-deploy.sh #` (set `DEPLOY_BRANCH` to the Copilot branch first).
