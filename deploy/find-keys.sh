#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - find keys Randy ALREADY saved in Google Cloud (Claude, 2026-12-16).
# The site reads exact names (STRIPE_SECRET_KEY, ...). If a key is missing under that name but Randy saved it
# before under another name, as an older version, or in another of his projects, this finds it by what it
# looks like (sk_live_/sk_test_, pk_live_/pk_test_, re_) and, after Randy says yes, adds it as a new version
# of the exact name in the site's project. Never prints a key: only its kind and last 4 characters.
# Deletes nothing, changes no other project. Run: bash ~/ios-app/deploy/find-keys.sh #
P=studio-3817082963-bb722
gcloud config set project $P >/dev/null 2>&1
real(){ [ -n "$1" ] && [ "$1" != "not-set" ]; }
cur(){ gcloud secrets versions access latest --secret="$1" --project=$P 2>/dev/null; }
kind(){ case "$1" in sk_live_*|rk_live_*) echo STRIPE_SECRET_KEY:live;; sk_test_*|rk_test_*) echo STRIPE_SECRET_KEY:test;;
  pk_live_*) echo STRIPE_PUBLISHABLE_KEY:live;; pk_test_*) echo STRIPE_PUBLISHABLE_KEY:test;; re_*) echo RESEND_API_KEY:;; esac; }
save(){ if gcloud secrets describe "$1" --project=$P >/dev/null 2>&1; then gcloud secrets versions add "$1" --project=$P --data-file=- >/dev/null
  else gcloud secrets create "$1" --project=$P --data-file=- --replication-policy=automatic >/dev/null; fi; }

NEED=""
for N in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY RESEND_API_KEY; do real "$(cur $N)" && echo "  OK  $N" || NEED="$NEED $N"; done
[ -z "$NEED" ] && { echo "Stripe and Resend keys are already in place."; exit 0; }
echo "Looking for these in your Google Cloud projects:$NEED"
echo "(reads only; shows the kind of key and its last 4 characters, never the key)"

# Collect every secret version that looks like one of the needed keys: project|secret|version|kind|mode
FOUND=$(mktemp); chmod 600 "$FOUND"; trap 'rm -f "$FOUND"' EXIT
for PR in $P $(gcloud projects list --filter="lifecycleState=ACTIVE AND NOT projectId=$P" --format='value(projectId)' 2>/dev/null); do
  printf "  checking %s\n" "$PR"
  for SN in $(gcloud secrets list --project="$PR" --quiet --format='value(name.basename())' 2>/dev/null); do
    for VN in $(gcloud secrets versions list "$SN" --project="$PR" --quiet --filter=state:ENABLED --limit=5 --format='value(name.basename())' 2>/dev/null); do
      V=$(gcloud secrets versions access "$VN" --secret="$SN" --project="$PR" --quiet 2>/dev/null | tr -d '[:space:]')
      K=$(kind "$V"); [ -n "$K" ] && case "$NEED" in *"${K%%:*}"*) echo "$PR|$SN|$VN|$K|${V: -4}" >> "$FOUND";; esac
      V=""
    done
  done
done
[ -s "$FOUND" ] || { echo "None found. They aren't saved anywhere in your Google Cloud projects, so they need pasting once."; exit 0; }

MODE=""   # the Stripe secret and publishable keys must be the same mode (live with live, test with test)
case "$(cur STRIPE_SECRET_KEY)" in sk_live_*|rk_live_*) MODE=live;; sk_test_*|rk_test_*) MODE=test;; esac
for N in $NEED; do
  # live before test; the site's own project first
  L=$(grep "|$N:" "$FOUND" | awk -F'|' -v p=$P '{print ($4 ~ /live$/ ? 0 : 1) ($1==p ? 0 : 1) "|" $0}' | sort | cut -d'|' -f2-)
  [ -n "$MODE" ] && [ "$N" = STRIPE_PUBLISHABLE_KEY ] && L=$(printf '%s\n' "$L" | grep ":$MODE|")
  [ -z "$L" ] && { echo "  --  $N: not found"; continue; }
  while IFS='|' read -r PR SN VN K LAST; do
    M=${K#*:}
    read -rp "  $N: found a ${M:+$M }key ending ...$LAST in $PR / $SN (version $VN). Use it? [Y/n] " A < /dev/tty
    case "$A" in n|N|no|No) continue;; esac
    gcloud secrets versions access "$VN" --secret="$SN" --project="$PR" --quiet 2>/dev/null | tr -d '[:space:]' | save "$N" \
      && { echo "  saved $N"; [ "$N" = STRIPE_SECRET_KEY ] && MODE=$M; break; } || echo "  NOT saved: $N (Google Cloud refused it)"
  done <<< "$L"
done
echo "Done. The next deploy uses these keys."
