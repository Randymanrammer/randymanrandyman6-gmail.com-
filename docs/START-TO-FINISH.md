# INSTANT ONLINE SUCCESS - start to finish (as of December 16, 2026)

Owner: Randy Lee Edwards, INSTANT ONLINE SUCCESS LLC. The only website: **https://success-domain.com**.
This is the plain-English record of everything built for the website, taken from the code history
(98 saved changes, Nov 26 - Dec 16, 2026). The parts and addresses are listed in `docs/ARCHITECTURE.md`.

---

## Part 1. What was built, day by day

**Nov 26 - the base.** Signup, Stripe billing, the 3-site plan limit with $25/month extra sites,
the Oracle log (a record of everything that happens), and the first Cloud Shell deploy script.

**Nov 27 - the whole product (items 21-100).** The chat + live-preview website builder, templates,
hosting for member sites, Gemini AI helpers, member dashboard, leads inbox, bots (uptime, backups,
security), the Governor content check, and the owner console. Same day: security fixes so nobody
can take over an account through Stripe, and sign-in links that only work once.

**Nov 28 - owner lock.** The owner console only opens for Randy's Google sign-in, checked on the server.

**Nov 29 - price fixed and health check.** Checkout charges exactly $4.99 today and $100/month after
30 days. `/api/health` added. Marketing emails are blocked unless they carry an unsubscribe link.
`CLAUDE.md` (the rule book) and the one-line Cloud Shell deploy (`one-paste.sh`) were added.

**Nov 30 - go-live approvals.** Randy approved live Stripe keys. Signup now needs an email and an
"I am 18 or older" box. About 25 other apps were linked to the owner console (later cut to 2).

**Dec 2 - master fix.** Exact price wording, LLC business details, policy links.

**Dec 3-4.** Paste sheet for Antigravity; one-time Google Cloud permissions script.

**Dec 11-12 - safer signup.** Date of birth and phone required; the Join button stays off until the
form is complete; no payment link can skip the form. Mailing address comes from Secret Manager only.
The old us-west1 site was turned into a "gate" that only forwards to the main site (no checkout there).

**Dec 13 - Randy's big decisions.**
- success-domain.com is the ONLY website. AI Studio projects are builders, not websites.
- Randy DOES host member sites: "built and hosted for you", "Hosting included".
- Refund Option B: the $4.99 is refundable only before building starts; cancelling then ends the
  plan right away and the $100/month never starts; the refund waits for Randy's Approve tap.
- Company name always in capitals: INSTANT ONLINE SUCCESS LLC. Owner: Randy Lee Edwards (no "Esq.").
- Connected apps cut to the 2 Randy still has; the Oracle is built in.

**Dec 14.** Sign-in limits count the visitor's real address. Rule: Randy only runs scripts Claude
checked. One-page architecture written (`docs/ARCHITECTURE.md`).

**Dec 15 - builder moved in.** The AI Studio builder's features now live inside success-domain.com:
multi-page or one-page (landing) sites, WhatsApp / Messenger / X chat buttons, and Download ZIP.
Google's database limit was hit (AI Studio made many databases), so the deploy script can put the
site database in its own data project. `connect-all.sh` added.

**Dec 16 (today).**
- The site was deployed and checked: all pages OK, real Firestore database, exact price on the home page.
- New Privacy, Terms and Refund pages served by the main site (the old ones said "cancel by email or
  phone" and "the $4.99 is never refunded", which broke the Dec 13 rules). Pull request #27.
- Deploy script waits and retries when Google says "too many requests this minute".
- Site check scripts in Node.js and Python, and Firestore lock-down rules (Part 3).

---

## Part 2. How the whole thing works, in plain English

**The front door.** People type success-domain.com. Google's load balancer answers, adds the HTTPS
padlock, and passes them to the website. Member sites like joes-pizza.success-domain.com come in
the same door.

**The website.** One program (Node.js, in `src/`) running on Google Cloud Run, a service called
`instant-online-success`. It shows the pages, runs the builder, takes signups and serves every
member's published site. Google starts more copies when it's busy and stops them when it's quiet.

**The vault.** Google Secret Manager holds every key (Stripe, Resend, Gemini, GitHub and others).
The website reads them when it starts. No key is ever in the code. A missing key only turns its own
feature to "Not connected"; the rest keeps working.

**The filing cabinet.** Firestore (a Firebase database) keeps members, sites, signups, leads,
approvals and the Oracle log. Daily backups are kept for 4 weeks. Only the website can open it.

**Money in.** A visitor fills the signup form (18+ box, email, date of birth, phone, "I agree").
The site saves the signup first, then sends them to Stripe's own checkout page. They pay $4.99; the
$100/month starts 30 days later. Stripe then calls the site's webhook with a signed message, and
ONLY that turns the membership on. Money out (refunds) never happens automatically: it waits in the
Owner Approval Queue for Randy's tap.

**Signing in.** Members sign in with a one-time link emailed by Resend. Randy signs in to the owner
console with Google (Firebase Authentication), checked on the server.

**Building.** Members chat with the builder ("add a menu page", "whatsapp +1 555..."), watch a live
preview, and publish. The Governor checks each site for things like income promises before it goes
live. Gemini writes text when asked, and the AI says it's AI.

**The robots.** Google Cloud Scheduler wakes the bots on a timer: uptime every 5 minutes, security
hourly, backups and the owner digest daily, and more. Each run is written to the Oracle log.

**The old address.** The us-west1 site only forwards people to the main site. Nothing was deleted.

---

## Part 3. The scripts

| File | Language | What it does |
|---|---|---|
| `deploy/one-paste.sh` | Bash (Cloud Shell's own language) | Everything except the domain: keys, database, deploy, Stripe webhook, bots, health check |
| `deploy/3-of-3-domain.sh` | Bash | success-domain.com, HTTPS, load balancer, backups, budget alert |
| `tools/check-site.js` | Node.js (the site's own language) | Read-only live check: health, missing keys, every page, exact price, refund wording |
| `tools/check_site.py` | Python | The same check in Python |
| `firebase/firestore.rules` + `firebase.json` | Firebase | Locks the database so only the website can use it |

Run a check from Cloud Shell: `node ~/ios-app/tools/check-site.js #` or `python3 ~/ios-app/tools/check_site.py #`
(both use success-domain.com; add the Cloud Run address after the name to check that instead).

---

## Part 4. ONLY RANDY CAN DO

1. **Keys:** put `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` and `RESEND_API_KEY` in Secret Manager
   by running `one-paste.sh` (it asks for them). `STRIPE_WEBHOOK_SECRET` then fills in by itself.
2. **Merge pull request #27** (or deploy with `DEPLOY_BRANCH=claude/modest-bell-idpuy6`) so the new
   policy pages and the retry fix go live.
3. **Domain:** `bash ~/ios-app/deploy/3-of-3-domain.sh #`, add the 3 DNS records, run it again an hour later.
4. **Owner console sign-in (found today):** the owner console needs Google sign-in through Firebase,
   and `FIREBASE_API_KEY` / `FIREBASE_PROJECT_ID` aren't set, so `/owner` can't be opened yet.
   In the Firebase console (console.firebase.google.com) open project `studio-3817082963-bb722`:
   Authentication -> Get started -> Google -> Enable; then Project settings -> Your apps -> Add a web
   app, and copy its `apiKey`. Then in Cloud Shell:
   `gcloud run services update instant-online-success --region us-central1 --update-env-vars FIREBASE_API_KEY=PASTE_APIKEY,FIREBASE_PROJECT_ID=studio-3817082963-bb722 #`
   (The Firebase web apiKey is a public name tag, not a secret, so it goes in as a plain setting.)
   Also add `success-domain.com` under Authentication -> Settings -> Authorized domains.
5. **Database rules:** `cd ~/ios-app/firebase && firebase deploy --only firestore:rules --project studio-3817082963-bb722 #`
6. **Telling Google about your projects:** see Part 5. Claude can't contact Google for you.

---

## Part 5. Your other Google Cloud projects (sunsetting)

Nobody at Google needs to be told which project is "the one". Google only cares when you ask for
something, like more projects or more databases. If you want to ask for that, use the form
https://support.google.com/code/contact/project_quota_increase and paste this (edit it so it's true):

> I'm the owner of INSTANT ONLINE SUCCESS LLC. I'm consolidating everything into one Google Cloud
> project, studio-3817082963-bb722, which runs my website success-domain.com on Cloud Run with
> Firestore. My other projects are being shut down. Please [raise my project allowance by 1 /
> confirm the shut-down projects no longer count against my allowance].

**Before you shut anything down, keep these two:**
- `studio-3817082963-bb722` - the website itself.
- The database project, if the deploy made one: `ios-data-3817082963`, or the name saved in
  `~/.ios-data-project` in Cloud Shell. Check with:
  `gcloud run services describe instant-online-success --region us-central1 --format=json | grep -A1 FIRESTORE_PROJECT_ID #`
  If that shows a project name, the members' data lives there. Shutting it down would take the site's data offline.

Shutting down a project is your decision and only you do it (Claude never deletes or shuts off projects).
Google keeps a shut-down project for 30 days, and you can restore it in that time.
