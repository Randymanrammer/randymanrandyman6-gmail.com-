#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - connect the site to Randy's secret vault (Google Cloud Secret Manager) (Claude, 2026-12-16).
# 1. Shows the vault for the site's project: each key NAME and whether it holds a real key (never the key itself).
# 2. For Stripe / Resend keys the site can't see, finds them wherever Randy keeps them in Secret Manager
#    (another name, an older version, or another of his projects) by what they look like (sk_/rk_, pk_, re_).
# 3. After Randy says yes, connects the site DIRECTLY to that vault entry (nothing copied): gives the site's
#    service account read access to that one secret and points the site at it. Remembered in ~/.ios-secret-map,
#    which 2-of-3-deploy.sh uses on every later deploy.
# Deletes nothing. Never prints a key (only its kind and last 4 characters). Moves no money.
# Run in Cloud Shell:  bash ~/ios-app/deploy/connect-vault.sh #
P=studio-3817082963-bb722; R=us-central1; S=instant-online-success; SA=ios-app@$P.iam.gserviceaccount.com
MAP=~/.ios-secret-map; touch "$MAP"; chmod 600 "$MAP"
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }
gcloud config set project $P >/dev/null 2>&1 || { echo "STOP: can't open project $P."; exit 1; }
real(){ [ -n "$1" ] && [ "$1" != "not-set" ]; }
ref(){ grep "^$1=" "$MAP" | tail -1 | cut -d= -f2-; }   # projects/PR/secrets/SN:VN
val(){ local R0; R0=$(ref "$1")
  if [ -n "$R0" ]; then local PR SN VN; PR=$(echo "$R0" | cut -d/ -f2); SN=$(echo "$R0" | cut -d/ -f4 | cut -d: -f1); VN=${R0##*:}
    gcloud secrets versions access "$VN" --secret="$SN" --project="$PR" --quiet 2>/dev/null
  else gcloud secrets versions access latest --secret="$1" --project=$P --quiet 2>/dev/null; fi; }
kind(){ case "$1" in sk_live_*|rk_live_*) echo STRIPE_SECRET_KEY:live;; sk_test_*|rk_test_*) echo STRIPE_SECRET_KEY:test;;
  pk_live_*) echo STRIPE_PUBLISHABLE_KEY:live;; pk_test_*) echo STRIPE_PUBLISHABLE_KEY:test;; re_*) echo RESEND_API_KEY:;; esac; }

say "1. Your vault (Secret Manager in $P) - names only"
NEED=""
for N in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET GEMINI_API_KEY RESEND_API_KEY GITHUB_TOKEN CRON_SECRET TOKEN_ENCRYPTION_KEY BUSINESS_MAILING_ADDRESS BOT_SHARED_KEY; do
  V=$(val $N | tr -d '[:space:]')
  if real "$V"; then echo "  OK  $N$( [ -n "$(ref $N)" ] && echo "  (connected to $(ref $N | cut -d: -f1))")"
  elif gcloud secrets describe $N --project=$P >/dev/null 2>&1; then echo "  --  $N (in the vault, but empty or a placeholder)"; NEED="$NEED $N"
  else echo "  --  $N (not in the vault)"; NEED="$NEED $N"; fi
  V=""
done
LOOK=""; for N in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY RESEND_API_KEY; do case "$NEED" in *"$N"*) LOOK="$LOOK $N";; esac; done
if [ -n "$LOOK" ]; then
  say "2. Looking for:$LOOK in every vault you own (reads only)"
  FOUND=$(mktemp); chmod 600 "$FOUND"; trap 'rm -f "$FOUND"' EXIT
  for PR in $P $(gcloud projects list --filter="lifecycleState=ACTIVE AND NOT projectId=$P" --format='value(projectId)' 2>/dev/null); do
    printf "  checking %s\n" "$PR"
    for SN in $(gcloud secrets list --project="$PR" --quiet --format='value(name.basename())' 2>/dev/null); do
      LATEST=$(gcloud secrets versions list "$SN" --project="$PR" --quiet --filter=state:ENABLED --limit=1 --format='value(name.basename())' 2>/dev/null)
      for VN in $(gcloud secrets versions list "$SN" --project="$PR" --quiet --filter=state:ENABLED --limit=5 --format='value(name.basename())' 2>/dev/null); do
        V=$(gcloud secrets versions access "$VN" --secret="$SN" --project="$PR" --quiet 2>/dev/null | tr -d '[:space:]')
        K=$(kind "$V"); [ "$VN" = "$LATEST" ] && USE=latest || USE=$VN
        [ -n "$K" ] && case "$LOOK" in *"${K%%:*}"*) echo "$PR|$SN|$USE|$K|${V: -4}" >> "$FOUND";; esac
        V=""
      done
    done
  done
  MODE=""; case "$(val STRIPE_SECRET_KEY)" in sk_live_*|rk_live_*) MODE=live;; sk_test_*|rk_test_*) MODE=test;; esac
  for N in $LOOK; do
    L=$(grep "|$N:" "$FOUND" | awk -F'|' -v p=$P '{print ($4 ~ /live$/ ? 0 : 1) ($1==p ? 0 : 1) "|" $0}' | sort -u | cut -d'|' -f2-)
    [ -n "$MODE" ] && [ "$N" = STRIPE_PUBLISHABLE_KEY ] && L=$(printf '%s\n' "$L" | grep ":$MODE|")
    [ -z "$L" ] && { echo "  --  $N: not in any of your vaults"; continue; }
    while IFS='|' read -r PR SN VN K LAST; do
      M=${K#*:}
      read -rp "  $N: ${M:+$M }key ending ...$LAST in $PR / $SN. Connect the site to it? [Y/n] " A < /dev/tty
      case "$A" in n|N|no|No) continue;; esac
      gcloud secrets add-iam-policy-binding "$SN" --project="$PR" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --condition=None --quiet >/dev/null 2>&1 \
        || { echo "  NOT connected: Google refused read access to $PR / $SN"; continue; }
      grep -v "^$N=" "$MAP" > "$MAP.t"; echo "$N=projects/$PR/secrets/$SN:$VN" >> "$MAP.t"; mv "$MAP.t" "$MAP"; chmod 600 "$MAP"
      echo "  connected $N -> $PR / $SN"; [ "$N" = STRIPE_SECRET_KEY ] && MODE=$M; break
    done <<< "$L"
  done
fi

say "3. Pointing the site at the vault"
if [ -s "$MAP" ] && gcloud run services describe $S --region $R >/dev/null 2>&1; then
  UPD=$(paste -sd, "$MAP")
  gcloud run services update $S --region $R --update-secrets "$UPD" --quiet >/dev/null 2>&1 && echo "Site updated to read:" && cut -d= -f1 "$MAP" | sed 's/^/  /' \
    || echo "NOT updated: Google Cloud refused the change. Send Claude a screenshot."
  echo "Next: the master script (or 2-of-3-deploy.sh) connects the Stripe webhook using these keys."
else echo "Nothing new to connect."; fi
URL=$(gcloud run services describe $S --region $R --format='value(status.url)' 2>/dev/null)
[ -n "$URL" ] && { echo "Health (key NAMES only):"; curl -s -m 30 "$URL/api/health" | grep -o '"missingKeys":\[[^]]*\]'; }
say "VAULT DONE. Send Claude a screenshot."
