#!/usr/bin/env bash
# Just the bot schedule (deploy.sh already does this). Paste your live app link when asked.
P=studio-6940633442-14aec; R=us-west1
gcloud config set project $P >/dev/null && gcloud services enable cloudscheduler.googleapis.com --quiet || { echo "STOP: can't open project $P"; exit 1; }
read -rp "Paste your live app link (https://...): " URL; URL=${URL%/}
SA=$(gcloud projects describe $P --format='value(projectNumber)')-compute@developer.gserviceaccount.com
mk(){ gcloud scheduler jobs describe $1 --location $R >/dev/null 2>&1 && { echo "kept $1"; return; }
  gcloud scheduler jobs create http $1 --location $R --schedule "$2" --time-zone America/Los_Angeles --http-method POST --uri "$URL/bots/run?set=$3" --oidc-service-account-email $SA --oidc-token-audience "$URL" --quiet >/dev/null && echo "made $1" || echo "FAILED $1"; }
mk ios-bots-hourly "7 * * * *" hourly
mk ios-bots-daily "23 6 * * *" daily
echo "Done. Bots run every hour and every morning at 6:23am Pacific."
