#!/usr/bin/env bash
# Instant Online Success Platform v1 + Bots v1 -> Cloud Run. Run in Google Cloud Shell.
# Project studio-6940633442-14aec, region us-west1, service instant-online-success-platform.
# Safe to run again: keeps existing secrets, database and scheduler jobs. Never deletes anything.
set -uo pipefail
P=studio-6940633442-14aec; R=us-west1; SVC=instant-online-success-platform
REPO=Randymanrammer/randymanrandyman6-gmail.com-; BRANCH=${DEPLOY_BRANCH:-ccr-f92c5f5e-sslrb1}
say(){ printf '\n== %s\n' "$*"; }

gcloud config set project $P >/dev/null || { echo "STOP: can't open project $P"; exit 1; }
say "Turning on services"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com firestore.googleapis.com cloudscheduler.googleapis.com --quiet || exit 1
SA=$(gcloud projects describe $P --format='value(projectNumber)')-compute@developer.gserviceaccount.com

say "Database (Firestore)"
gcloud firestore databases describe --database='(default)' >/dev/null 2>&1 && echo "kept Firestore" \
  || gcloud firestore databases create --database='(default)' --location=$R --quiet
for role in roles/datastore.user roles/secretmanager.secretAccessor; do
  gcloud projects add-iam-policy-binding $P --member="serviceAccount:$SA" --role=$role --condition=None --quiet >/dev/null
done

say "Secrets (values are typed by you, never shown; press Enter to skip one)"
has(){ gcloud secrets describe "$1" >/dev/null 2>&1; }
put(){ printf '%s' "$2" | gcloud secrets create "$1" --data-file=- --replication-policy=automatic --quiet >/dev/null && echo "saved $1"; }
for k in AUTH_SIGNING_SECRET AES_256_KEY_SECRET; do
  has $k && echo "kept $k" || put $k "$(openssl rand -base64 32)"
done
for k in STRIPE_LIVE_API_KEY GEMINI_API_KEY RESEND_API_KEY BUSINESS_MAILING_ADDRESS ORACLE_USER_SECRET ORACLE_PASSWORD_SECRET ORACLE_DSN_SECRET; do
  has $k && { echo "kept $k"; continue; }
  read -rsp "Paste $k (Enter = skip): " v; echo
  [ -n "$v" ] && put $k "$v" || echo "skipped $k (that feature will say Not connected)"
done

say "Getting the code"
gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w
rm -rf ~/ios-platform && gh repo clone $REPO ~/ios-platform -- -b "$BRANCH" --depth 1 || { echo "STOP: can't download the code"; exit 1; }

deploy(){
  local S=""
  for k in STRIPE_LIVE_API_KEY STRIPE_WEBHOOK_SECRET AES_256_KEY_SECRET AUTH_SIGNING_SECRET GEMINI_API_KEY RESEND_API_KEY \
           BUSINESS_MAILING_ADDRESS ORACLE_USER_SECRET ORACLE_PASSWORD_SECRET ORACLE_DSN_SECRET; do
    has $k && S="$S${S:+,}$k=$k:latest"
  done
  gcloud run deploy $SVC --source ~/ios-platform/platform-v1 --region $R --allow-unauthenticated --quiet \
    --service-account "$SA" --memory 512Mi \
    --set-env-vars "SCHEDULER_SA_EMAIL=$SA,ENTITY_NAME=Instant Online Success LLC,PRICING_INITIAL_USD=4.99,PRICING_INITIAL_DAYS=30,PRICING_RECURRING_USD=100,AIRGAP_MODE=707-UX,SECURITY_GRID=777,HARMONIC_CONSTANT=1.369118" \
    ${S:+--set-secrets "$S"}
}
say "Deploying (3-6 minutes)"
deploy || { echo "STOP: deploy failed (see above)"; exit 1; }
URL=$(gcloud run services describe $SVC --region $R --format='value(status.url)')

say "Stripe webhook"
if has STRIPE_WEBHOOK_SECRET; then echo "kept STRIPE_WEBHOOK_SECRET"
elif has STRIPE_LIVE_API_KEY; then
  SK=$(gcloud secrets versions access latest --secret=STRIPE_LIVE_API_KEY)
  OUT=$(curl -s https://api.stripe.com/v1/webhook_endpoints -u "$SK:" -d url="$URL/webhooks/stripe" \
    -d "enabled_events[]=checkout.session.completed" -d "enabled_events[]=customer.subscription.created" \
    -d "enabled_events[]=customer.subscription.updated" -d "enabled_events[]=customer.subscription.deleted" \
    -d "enabled_events[]=invoice.payment_failed" -d description="Instant Online Success Platform")
  unset SK
  WH=$(printf '%s' "$OUT" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("secret",""))' 2>/dev/null)
  if [ -n "$WH" ]; then put STRIPE_WEBHOOK_SECRET "$WH"; unset WH; say "Redeploying with the webhook secret"; deploy
  else echo "Could not create the Stripe webhook. Stripe said: $(printf '%s' "$OUT" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("error",{}).get("message","?"))' 2>/dev/null)"; fi
else echo "skipped (no STRIPE_LIVE_API_KEY yet)"; fi

say "Bot schedule"
mk(){ gcloud scheduler jobs describe $1 --location $R >/dev/null 2>&1 && { echo "kept $1"; return; }
  gcloud scheduler jobs create http $1 --location $R --schedule "$2" --time-zone America/Los_Angeles --http-method POST \
    --uri "$URL/bots/run?set=$3" --oidc-service-account-email $SA --oidc-token-audience "$URL" --quiet >/dev/null && echo "made $1" || echo "FAILED $1"; }
mk ios-bots-hourly "7 * * * *" hourly
mk ios-bots-daily "23 6 * * *" daily

say "Health check"
curl -s "$URL/health"; echo
echo; echo "Bots without a Google token (should say 401):"; curl -s -o /dev/null -w '%{http_code}\n' -X POST "$URL/bots/run?set=hourly"
echo; echo "DONE. Your app: $URL   Owner page: $URL/owner   Bots: $URL/owner/bots"
