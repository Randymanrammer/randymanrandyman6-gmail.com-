#!/usr/bin/env bash
# Instant Online Success - one Cloud Shell run (v3, Nov 29 2026)
# Run it in Cloud Shell with (the " #" at the end makes anything a phone adds to the paste harmless):
#   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/one-paste.sh?ref=ccr-c2860558-hloo52") #
# (Works while the repo is public or private: the first part signs GitHub in once, the second downloads this script.)
# Saves only MISSING keys. Never replaces a key that is already set.
# Stripe: LIVE or TEST keys (Randy's call, Nov 30 2026: the site runs live, for profit). A key that is already
# saved is never replaced, so this never switches a site between test and live by itself.
P=studio-3817082963-bb722
OWNER=randymanrandyman6@gmail.com
BRANCH=ccr-c2860558-hloo52
# GitHub sign-in for private repos: does nothing if the repo can already be read; otherwise signs in once with
# the GitHub CLI (built into Cloud Shell) and lets git use that sign-in. Stores nothing in this repo.
gh_ready(){ GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 && return 0
  command -v gh >/dev/null 2>&1 || { echo "STOP: GitHub sign-in is needed, but the 'gh' tool isn't installed here. Use Google Cloud Shell."; return 1; }
  gh auth status -h github.com >/dev/null 2>&1 || { echo "GitHub sign-in needed (one time): follow the code + link below."; gh auth login -h github.com -p https -w || return 1; }
  gh auth setup-git -h github.com >/dev/null 2>&1
  GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 || { echo "STOP: your GitHub sign-in can't open $1. Sign in as Randymanrammer: gh auth login -h github.com -p https -w"; return 1; }; }
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }

say "1. Checking you're signed in and billing is on"
ACC=$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -1 | tr 'A-Z' 'a-z')
if [ -z "$ACC" ]; then echo "STOP: you're not signed in. Run: gcloud auth login   then run this again."; exit 1; fi
if [ "$ACC" = "$OWNER" ]; then echo "Signed in as $ACC"; else echo "STOP: you're signed in as $ACC. Run: gcloud auth login $OWNER   then run this again."; exit 1; fi
gcloud projects describe $P --format='value(projectId)' >/dev/null 2>&1 || { echo "STOP: can't open project $P with $ACC."; exit 1; }
gcloud config set project $P >/dev/null 2>&1
BILL=$(gcloud billing projects describe $P --format='value(billingEnabled)' --quiet 2>/dev/null)
if [ "$BILL" = "True" ]; then echo "Billing is on."; else
  echo "STOP: billing is OFF for $P. Nothing was saved."
  echo "Turn it on here, then run this again:"
  echo "  https://console.cloud.google.com/billing/linkedaccount?project=$P"
  exit 1; fi
gcloud services enable secretmanager.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com cloudscheduler.googleapis.com --quiet || { echo "STOP: Google Cloud wouldn't turn on the services the site needs."; exit 1; }
# The site keeps members in the project's "(default)" Firestore database. Without it, signups can't be saved.
if gcloud firestore databases describe --database="(default)" >/dev/null 2>&1; then echo "Database is ready."
elif gcloud firestore databases create --database="(default)" --location=nam5 --type=firestore-native --quiet >/dev/null 2>&1; then echo "Database created."
elif gcloud firestore databases describe --database="(default)" >/dev/null 2>&1; then echo "Database is ready."
else echo "STOP: Google Cloud wouldn't create the site's database. Nothing was saved. Send Claude a screenshot."; exit 1; fi

exists(){ gcloud secrets describe "$1" >/dev/null 2>&1; }
missing(){ exists "$1" || return 0
  if V=$(gcloud secrets versions access latest --secret="$1" 2>/dev/null); then [ -z "$V" ] || [ "$V" = "not-set" ]; return; fi
  [ -z "$(gcloud secrets versions list "$1" --filter=state:ENABLED --limit=1 --format='value(name)' 2>/dev/null)" ]; }
save(){ if exists "$1"; then gcloud secrets versions add "$1" --data-file=- >/dev/null; else gcloud secrets create "$1" --data-file=- --replication-policy=automatic >/dev/null; fi && echo "saved $1" || echo "NOT saved: $1 (Google Cloud refused it)"; }
placeholder(){ exists "$1" || printf 'not-set' | save "$1" >/dev/null; }
make(){ if missing "$1"; then openssl rand -hex 32 | tr -d '\n' | save "$1"; else echo "kept $1 (already set)"; fi; }
drain(){ while read -r -t 0.2 _j; do :; done; }
ask(){ N=$1; NOTE=$2; PREFIX=$3
  if missing "$N"; then
    drain; read -rsp "Paste $N ($NOTE), or just press Enter to skip: " V; echo
    V=$(printf '%s' "$V" | tr -d '[:space:]'); V=${V#:}
    if [ -n "$V" ] && [ -n "$PREFIX" ]; then OKP=""; for X in $PREFIX; do case "$V" in "$X"*) OKP=1;; esac; done
      [ -n "$OKP" ] || { echo "NOT saved: $N must start with one of: $PREFIX"; V=""; }; fi
    if [ -n "$V" ]; then printf '%s' "$V" | save "$N"; else placeholder "$N"; echo "skipped $N"; fi
    V=""
  else echo "kept $N (already set)"; fi; }
askline(){ N=$1; NOTE=$2
  if missing "$N"; then
    drain; read -rp "Type $N ($NOTE), or just press Enter to skip: " V
    V=$(printf '%s' "$V" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
    if [ -n "$V" ]; then printf '%s' "$V" | save "$N"; else placeholder "$N"; echo "skipped $N"; fi
    V=""
  else echo "kept $N (already set)"; fi; }

say "2. Main site keys (success-domain.com)"
make CRON_SECRET
make TOKEN_ENCRYPTION_KEY
make BOT_SHARED_KEY
ask STRIPE_SECRET_KEY "Stripe secret key, starts with sk_live_ (or sk_test_)" "sk_live_ rk_live_ sk_test_ rk_test_"
ask STRIPE_PUBLISHABLE_KEY "Stripe publishable key, starts with pk_live_ (or pk_test_)" "pk_live_ pk_test_"
# Both keys must be from the same Stripe mode, or checkout breaks.
SKM=$(gcloud secrets versions access latest --secret=STRIPE_SECRET_KEY 2>/dev/null | cut -d_ -f2); PKM=$(gcloud secrets versions access latest --secret=STRIPE_PUBLISHABLE_KEY 2>/dev/null | cut -d_ -f2)
case "$SKM" in live|test) ;; *) SKM="";; esac; case "$PKM" in live|test) ;; *) PKM="";; esac
case "$SKM$PKM" in livelive) echo "Stripe: LIVE mode (real money).";; testtest) echo "Stripe: TEST mode (not real money).";; livetest|testlive) echo "WARNING: the Stripe secret key is $SKM mode but the publishable key is $PKM mode. Checkout will fail until both match. Send Claude a screenshot.";; esac
SKM=""; PKM=""
placeholder STRIPE_WEBHOOK_SECRET
ask GEMINI_API_KEY "Google AI Studio key" ""
ask RESEND_API_KEY "Resend email key, starts with re_" re_
ask GITHUB_TOKEN "GitHub token for site publishing" ""
askline BUSINESS_MAILING_ADDRESS "your business mailing address, on one line"

say "3. Putting the fixed site live (about 5 minutes)"
rm -rf ~/ios-app-new
gh_ready https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git || exit 1
git clone -q -b $BRANCH https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git ~/ios-app-new || { echo "STOP: couldn't download the site from GitHub."; exit 1; }
[ -f ~/ios-app-new/test/checkout-mock-test.js ] || { echo "STOP: the checkout fix isn't on GitHub yet."; exit 1; }
if [ -d ~/ios-app/.git ]; then git -C ~/ios-app diff --quiet HEAD 2>/dev/null || { mv ~/ios-app ~/ios-app-before-$(date +%Y%m%d-%H%M%S); echo "Moved your old copy aside because it had local changes."; }; fi
if DEPLOY_BRANCH=$BRANCH bash ~/ios-app-new/deploy/2-of-3-deploy.sh; then
  say "4. Stripe check (a test payment runs only with TEST keys, never with live ones)"
  SK=$(gcloud secrets versions access latest --secret=STRIPE_SECRET_KEY 2>/dev/null)
  case "$SK" in
    sk_test_*) (cd ~/ios-app && npm ci --silent >/dev/null 2>&1 && STRIPE_SECRET_KEY="$SK" npm run --silent test:item20) || echo "The test payment had a FAIL. Send Claude a screenshot." ;;
    sk_live_*|rk_live_*) echo "LIVE keys: no test payment (it would charge a real card). Make one real \$4.99 signup yourself to check, then cancel it from the dashboard." ;;
    *) echo "Skipped: no Stripe key saved yet." ;;
  esac
  SK=""
  say "5. Health check (shows the NAMES of any missing keys, never the keys)"
  URL=$(gcloud run services describe instant-online-success --region us-central1 --format='value(status.url)')
  curl -s "$URL/api/health"; echo
  D=$(curl -s https://success-domain.com/api/health)
  case "$D" in "{"*) echo "success-domain.com shows this site." ;; *) echo "Heads up: success-domain.com is not showing this site yet." ;; esac
else
  echo "STOP: the deploy failed. Send Claude a screenshot of the error above."
fi
say "ALL DONE. Send Claude a screenshot of anything that says STOP, NOT saved, FAIL or failed."
