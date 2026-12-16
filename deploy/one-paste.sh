#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - one Cloud Shell run (v3, Nov 29 2026)
# Run it in Cloud Shell with (the " #" at the end makes anything a phone adds to the paste harmless):
#   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/one-paste.sh?ref=ccr-c2860558-hloo52") #
# (Works while the repo is public or private: the first part signs GitHub in once, the second downloads this script.)
# Saves only MISSING keys. Never replaces a key that is already set.
# Stripe: test (sk_test_/pk_test_) or live (sk_live_/pk_live_) keys; Randy approved live on 2026-11-30.
# DEPLOY_BRANCH=<branch> in front of the command deploys that branch instead of the main one.
P=studio-3817082963-bb722
OWNER=randymanrandyman6@gmail.com
BRANCH=${DEPLOY_BRANCH:-ccr-c2860558-hloo52}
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
# Turn on only the services that are off (usually all are on already). If Google says "too many
# requests this minute" (RATE_LIMIT_EXCEEDED, 120/minute per project), wait and try again.
need_on(){ local on; on=$(gcloud services list --enabled --format="value(config.name)" 2>/dev/null) || { echo "$@"; return; }
  for x in "$@"; do grep -qx "$x" <<<"$on" || echo "$x"; done; }
enable_services(){ local todo t out
  for t in 1 2 3 4 5; do
    todo=$(need_on "$@"); [ -z "$todo" ] && { echo "Services are on."; return 0; }
    if out=$(gcloud services enable $todo --quiet 2>&1); then echo "Services are on."; return 0; fi
    if grep -qiE "RATE_LIMIT_EXCEEDED|Quota exceeded|RESOURCE_EXHAUSTED" <<<"$out"; then
      echo "Google says too many requests this minute. Waiting 70 seconds, then trying again ($t of 5)..."; sleep 70
    else echo "$out" | tail -5; return 1; fi
  done; return 1; }
enable_services secretmanager.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com cloudscheduler.googleapis.com || { echo "STOP: Google Cloud wouldn't turn on the services the site needs. Wait 2 minutes and paste the same line again."; exit 1; }
# The site keeps members in the project's "(default)" Firestore database. Without it, signups can't be saved.
# The site's database is "(default)" in this project, or, when this project is full (AI Studio made
# many "ai-studio-..." databases; Google allows only so many), "(default)" in its own data project.
# Nothing is ever deleted.
DP=$(gcloud run services describe instant-online-success --region us-central1 --format=json 2>/dev/null | grep -A1 '"FIRESTORE_PROJECT_ID"' | grep -o '"value": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')
DP=${DP:-$P}
dbtype(){ gcloud firestore databases describe --database="(default)" --project="$1" --format='value(type)' 2>/dev/null; }
mkdb(){ # $1 = project. Tries the usual locations, 3 rounds. Sets WHY on failure.
  local L TRY ERR M
  for TRY in 1 2 3; do
    for L in $(gcloud app describe --project="$1" --format='value(locationId)' 2>/dev/null) nam5 us-central1 us-east1; do
      ERR=$(gcloud firestore databases create --database="(default)" --project="$1" --location="$L" --type=firestore-native --quiet 2>&1) && { echo "Database created ($1, $L)."; return 0; }
      case "$ERR" in *ALREADY_EXISTS*|*"already exists"*) return 0;; *"maximum number of databases"*) WHY="FULL"; return 1;; esac
      M=$(printf '%s\n' "$ERR" | grep -oE '"message": *"[^"]*"|ERROR: .*' | head -2 | tr '\n' ' ')
      case "$WHY" in *"$L:"*) ;; *) WHY="$WHY$L: ${M:-$(printf '%s' "$ERR" | tr '\n' ' ' | cut -c1-200)}
";; esac
    done
    [ -n "$(dbtype "$1")" ] && return 0
    echo "Database not ready yet, trying again in 20 seconds ($TRY of 3)..."; sleep 20
  done
  return 1; }
WHY=""; T=$(dbtype "$DP")
if [ -z "$T" ] && [ "$DP" = "$P" ]; then mkdb "$P"; T=$(dbtype "$P"); fi
if [ -z "$T" ] && [ "$WHY" = "FULL" ]; then
  WHY=""; PERR=""
  echo "This project already has the most databases Google allows. Nothing will be deleted:"
  echo "the site's database goes in its own data project, linked to the same billing account."
  # Where the data goes, in order: 1) the data project chosen on an earlier run (~/.ios-data-project),
  # 2) one named "IOS site data", 3) a new one, 4) when Google won't make a new project (account's project
  # allowance used up, 2026-12-15): a project Randy ALREADY owns that has no "(default)" database yet.
  # That project's own apps and data are not touched; only a new "(default)" database is added. Nothing is deleted.
  DP=$(cat ~/.ios-data-project 2>/dev/null)
  [ -n "$DP" ] && [ "$(gcloud projects describe "$DP" --format='value(lifecycleState)' 2>/dev/null)" = "ACTIVE" ] || DP=""
  [ -n "$DP" ] || DP=$(gcloud projects list --filter="name='IOS site data' AND lifecycleState=ACTIVE" --format='value(projectId)' 2>/dev/null | head -1)
  if [ -z "$DP" ]; then
    for TRYID in ios-data-3817082963 ios-data-3817082963-$(openssl rand -hex 2); do
      PERR=$(gcloud projects create "$TRYID" --name="IOS site data" --quiet 2>&1) && { DP=$TRYID; echo "Created project $DP."; break; }
      case "$PERR" in *quota*|*QUOTA*) break;; esac
    done
  fi
  BA=$(gcloud billing projects describe "$P" --format='value(billingAccountName)' 2>/dev/null)
  ready_dp(){ # $1 = project. Billing (if Google allows), database service, "(default)" database. Sets T.
    [ "$(gcloud billing projects describe "$1" --format='value(billingEnabled)' 2>/dev/null)" = "True" ] || \
      gcloud billing projects link "$1" --billing-account="${BA#billingAccounts/}" --quiet >/dev/null 2>&1 || \
      echo "Note: billing couldn't be linked to $1; the database still runs on Google's free daily allowance."
    gcloud services enable firestore.googleapis.com --project="$1" --quiet >/dev/null 2>&1 || return 1
    WHY=""; T=$(dbtype "$1"); [ -z "$T" ] && { mkdb "$1"; T=$(dbtype "$1"); }
    [ "$T" = FIRESTORE_NATIVE ]; }
  if [ -n "$DP" ]; then ready_dp "$DP"
  else
    echo "Google won't make a new project (your account's project allowance is used up). Google's reason:"
    printf '%s\n' "$PERR" | grep -v '^ *$' | head -2
    echo "Using a project you already own instead. Its apps and data are left alone; only the site's database is added."
    for C in $(gcloud projects list --filter="lifecycleState=ACTIVE AND NOT projectId=$P" --sort-by=createTime --format='value(projectId)' 2>/dev/null); do
      [ -n "$(dbtype "$C")" ] && continue   # already has a "(default)" database: it belongs to something else, skip it
      echo "Trying $C ..."
      if ready_dp "$C"; then DP=$C; break; fi
      T=""
    done
    if [ -z "$DP" ]; then
      echo "STOP: none of your projects could hold the site's database, and Google won't make a new one. Nothing was deleted."
      echo "ONLY RANDY CAN DO: ask Google for more projects (1 more project, reason: website database):"
      echo "  https://support.google.com/code/contact/project_quota_increase"
      echo "When Google says yes, run the same command again. Send Claude a screenshot of this."; exit 1
    fi
  fi
  echo "$DP" > ~/.ios-data-project
  echo "Data project: $DP"
fi
case "$T" in
  FIRESTORE_NATIVE) echo "Database is ready ($DP)." ;;
  DATASTORE_MODE) echo "STOP: the database in $DP is in Datastore mode; this site needs Firestore Native mode. Nothing was saved. Send Claude a screenshot."; exit 1 ;;
  *) echo "STOP: Google Cloud wouldn't create the site's database. Nothing was saved. Google's reason:"
     printf '%s' "$WHY"
     echo "Send Claude a screenshot of this."; exit 1 ;;
esac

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
    if [ -n "$V" ] && [ -n "$PREFIX" ]; then case "$V" in $PREFIX*) ;; *) echo "NOT saved: $N must start with $PREFIX"; V="";; esac; fi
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
ask STRIPE_SECRET_KEY "Stripe secret key: sk_test_ for test mode, sk_live_ for real payments" sk_
ask STRIPE_PUBLISHABLE_KEY "Stripe publishable key, same mode as the secret key: pk_test_ or pk_live_" pk_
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
if FIRESTORE_PROJECT=$DP DEPLOY_BRANCH=$BRANCH bash ~/ios-app-new/deploy/2-of-3-deploy.sh; then
  say "4. Stripe TEST payment"
  SK=$(gcloud secrets versions access latest --secret=STRIPE_SECRET_KEY 2>/dev/null)
  case "$SK" in
    sk_test_*) (cd ~/ios-app && npm ci --silent >/dev/null 2>&1 && STRIPE_SECRET_KEY="$SK" npm run --silent test:item20) || echo "The test payment had a FAIL. Send Claude a screenshot." ;;
    sk_live_*|rk_live_*) echo "Skipped: Stripe is in LIVE mode. The automatic test payment only runs with a TEST key, so it never charges a real card." ;;
    *) echo "Skipped: no Stripe TEST key saved, so there's nothing safe to test." ;;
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
