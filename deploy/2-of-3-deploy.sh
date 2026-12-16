# INSTANT ONLINE SUCCESS - Cloud Shell script 2 of 3 (deploy + webhook + bots)
set -e
P=$(gcloud config get-value project 2>/dev/null); R=us-central1; S=instant-online-success; SA=ios-app@$P.iam.gserviceaccount.com; B=${DEPLOY_BRANCH:-ccr-c2860558-hloo52}
OWNER=$(gcloud config get-value account 2>/dev/null | tr 'A-Z' 'a-z')  # owner alerts go to the Google account running this script
gcloud iam service-accounts describe $SA >/dev/null 2>&1 || gcloud iam service-accounts create ios-app --display-name="INSTANT ONLINE SUCCESS app"
# Where the site's database lives: FIRESTORE_PROJECT (from one-paste.sh), else what the service already uses, else this project.
DP=${FIRESTORE_PROJECT:-$(gcloud run services describe $S --region $R --format=json 2>/dev/null | grep -A1 '"FIRESTORE_PROJECT_ID"' | grep -o '"value": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')}; DP=${DP:-$P}
[ "$DP" != "$P" ] && gcloud projects add-iam-policy-binding $DP --member=serviceAccount:$SA --role=roles/datastore.user --condition=None >/dev/null
for ROLE in roles/secretmanager.secretAccessor roles/datastore.user roles/certificatemanager.editor; do gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=$ROLE --condition=None >/dev/null; done
# GitHub sign-in for private repos: does nothing if the repo can already be read; otherwise signs in once with
# the GitHub CLI (built into Cloud Shell) and lets git use that sign-in. Stores nothing in this repo.
gh_ready(){ GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 && return 0
  command -v gh >/dev/null 2>&1 || { echo "STOP: GitHub sign-in is needed, but the 'gh' tool isn't installed here. Use Google Cloud Shell."; return 1; }
  gh auth status -h github.com >/dev/null 2>&1 || { echo "GitHub sign-in needed (one time): follow the code + link below."; gh auth login -h github.com -p https -w || return 1; }
  gh auth setup-git -h github.com >/dev/null 2>&1
  GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 || { echo "STOP: your GitHub sign-in can't open $1. Sign in as Randymanrammer: gh auth login -h github.com -p https -w"; return 1; }; }
gh_ready https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
if [ -d ~/ios-app/.git ]; then git -C ~/ios-app fetch -q origin $B && git -C ~/ios-app checkout -q -B $B FETCH_HEAD; else git clone -q -b $B https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git ~/ios-app; fi
cd ~/ios-app
# Shared signing key for the Master Bot Console link. Made once, lives only in Secret Manager.
gcloud secrets describe BOT_SHARED_KEY >/dev/null 2>&1 || openssl rand -hex 32 | tr -d '\n' | gcloud secrets create BOT_SHARED_KEY --data-file=- --quiet >/dev/null
# Vault connections made by connect-vault.sh (~/.ios-secret-map: NAME=projects/PR/secrets/SN:VERSION) win over NAME:latest.
MAP=~/.ios-secret-map; mref(){ [ -f "$MAP" ] && grep "^$1=" "$MAP" | tail -1 | cut -d= -f2-; }
sval(){ local R0; R0=$(mref "$1"); if [ -n "$R0" ]; then gcloud secrets versions access "${R0##*:}" --secret="$(echo "$R0" | cut -d/ -f4 | cut -d: -f1)" --project="$(echo "$R0" | cut -d/ -f2)" 2>/dev/null
  else gcloud secrets versions access latest --secret="$1" 2>/dev/null; fi; }
SEC=""; for N in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET GEMINI_API_KEY RESEND_API_KEY GITHUB_TOKEN CRON_SECRET TOKEN_ENCRYPTION_KEY BUSINESS_MAILING_ADDRESS BOT_SHARED_KEY; do SEC="$SEC,$N=$(mref $N || true)"; [ -n "$(mref $N)" ] || SEC="$SEC$N:latest"; done
gcloud run deploy $S --source . --region $R --service-account $SA --allow-unauthenticated --set-secrets "${SEC#,}" \
  --update-env-vars STORE=firestore,DOMAIN=success-domain.com,GOOGLE_CLOUD_PROJECT=$P,FIRESTORE_PROJECT_ID=$DP,OWNER_EMAIL=$OWNER,BUILD_RECORDS_REPO=Randymanrammer/ios-build-records --quiet
URL=$(gcloud run services describe $S --region $R --format='value(status.url)')
CUR=$(gcloud run services describe $S --region $R --format=json | python3 -c 'import sys,json;e=json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env",[]);print(next((x.get("value","") for x in e if x["name"]=="BASE_URL"),""))')
[[ $CUR == https://success-domain.com ]] || gcloud run services update $S --region $R --update-env-vars BASE_URL=$URL --quiet
[[ $CUR == https://success-domain.com ]] && URL=$CUR
SK=$(sval STRIPE_SECRET_KEY)
WH=$(gcloud secrets versions access latest --secret=STRIPE_WEBHOOK_SECRET)
# Connect the Stripe webhook in whichever mode the saved key is (test or live). Test and live each need their own
# webhook; it is only created when this Stripe mode has none for this site yet, so re-running never makes duplicates.
if [[ $SK == sk_test_* || $SK == rk_test_* || $SK == sk_live_* || $SK == rk_live_* ]]; then
  HAS=$(curl -s "https://api.stripe.com/v1/webhook_endpoints?limit=100" -u "$SK:" | U="$URL/webhooks/stripe" python3 -c 'import os,sys,json;print(any(e.get("url")==os.environ["U"] for e in json.load(sys.stdin).get("data",[])))' 2>/dev/null)
  if [ "$HAS" = True ] && [ "$WH" != not-set ]; then echo "Stripe webhook already connected"
  elif [ "$HAS" = True ]; then echo "Stripe webhook exists but its signing secret isn't saved: in Stripe, open Developers > Webhooks > this site's endpoint > Reveal signing secret, then run: read -rsp 'whsec: ' V; printf %s \"\$V\" | gcloud secrets versions add STRIPE_WEBHOOK_SECRET --data-file=-; V="
  else
    W=$(curl -s https://api.stripe.com/v1/webhook_endpoints -u "$SK:" -d url="$URL/webhooks/stripe" -d description="INSTANT ONLINE SUCCESS" \
      -d "enabled_events[]=checkout.session.completed" -d "enabled_events[]=customer.subscription.created" -d "enabled_events[]=customer.subscription.updated" \
      -d "enabled_events[]=customer.subscription.deleted" -d "enabled_events[]=invoice.paid" -d "enabled_events[]=invoice.payment_failed" \
      | python3 -c 'import sys,json;print(json.load(sys.stdin).get("secret",""))')
    if [ -n "$W" ]; then printf %s "$W" | gcloud secrets versions add STRIPE_WEBHOOK_SECRET --data-file=- >/dev/null; echo "Stripe webhook connected"; else echo "Stripe webhook NOT created"; fi
    gcloud run services update $S --region $R --update-labels=refreshed=$(date +%s) --quiet
  fi
  case "$SK" in ?k_live_*) echo "Stripe mode: LIVE (real payments)";; *) echo "Stripe mode: TEST (no real money)";; esac
fi
SK=""; W=""; WH=""; HAS=""
CS=$(gcloud secrets versions access latest --secret=CRON_SECRET)
job(){ if gcloud scheduler jobs describe $1 --location $R >/dev/null 2>&1; then gcloud scheduler jobs update http $1 --location $R --schedule="$2" --uri="$3" --http-method=POST --update-headers="X-Cron-Secret=$CS" --quiet >/dev/null
  else gcloud scheduler jobs create http $1 --location $R --schedule="$2" --uri="$3" --http-method=POST --headers="X-Cron-Secret=$CS" --quiet >/dev/null; fi; echo "bot $1: $2"; }
job ios-daily "17 14 * * *" "$URL/cron/daily"
while read -r N C; do job ios-$N "$C" "$URL/cron/bot/$N"; done <<'J'
uptime */5 * * * *
backup 7 3 * * *
security 13 * * * *
payments 23 4 * * *
meta 37 5 * * *
links 41 6 * * 0
indexer 29 * * * *
cost 47 7 * * *
owner_digest 3 12 * * *
newsletter 11 15 * * 2
supervisor */15 * * * *
J
CS=""
echo "DONE 2 of 3. Your site: $URL  (script 3 = your own domain + HTTPS)"
