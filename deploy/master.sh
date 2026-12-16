#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - MASTER SCRIPT for success-domain.com (Claude, 2026-12-16). One paste does it all, in order:
#  1. Google Cloud: signed in, right project, billing on.
#  2. GitHub: signs in once, downloads the site's code to ~/ios-app.
#  3. Governor check: runs every test (exact price, online cancel, privacy/terms, no income promises,
#     unsubscribe + mailing address in emails, bots say they're AI, the 100 business practices). Any FAIL = STOP.
#  4. Keys: uses the keys already in Google Cloud, under any name or project (asks before using one; never prints one).
#  5. Live: database, deploy, Stripe webhook, bots, health check (one-paste.sh).
#  6. Domain: success-domain.com + www + member subdomains + HTTPS; prints the DNS records to add (3-of-3-domain.sh).
#  7. Report: every page checked, key NAMES marked OK or missing.
# Deletes nothing. Never prints a key. Moves no money out. Stripe test payment runs only with a TEST key.
# Run in Cloud Shell (paste only this line; the " #" makes anything a phone adds harmless):
#   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/master.sh?ref=claude/amazing-fermi-55tkpi") #
P=studio-3817082963-bb722; R=us-central1; S=instant-online-success
BRANCH=${DEPLOY_BRANCH:-claude/amazing-fermi-55tkpi}
REPO=https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }
stop(){ printf '\n\033[1;31mSTOP: %s\033[0m\nNothing was deleted. Send Claude a screenshot.\n' "$*"; exit 1; }

say "MASTER 1 of 7. Google Cloud"
ACC=$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -1)
[ -n "$ACC" ] || stop "not signed in to Google Cloud. Run: gcloud auth login   then paste the master line again."
gcloud config set project $P >/dev/null 2>&1 || stop "can't open project $P with $ACC."
[ "$(gcloud billing projects describe $P --format='value(billingEnabled)' 2>/dev/null)" = "True" ] \
  || stop "billing is off. Turn it on: https://console.cloud.google.com/billing/linkedaccount?project=$P"
echo "Signed in as $ACC, project $P, billing on."

say "MASTER 2 of 7. GitHub code"
gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -p https -w || stop "GitHub sign-in didn't finish."
gh auth setup-git -h github.com >/dev/null 2>&1
if [ -d ~/ios-app/.git ]; then
  git -C ~/ios-app diff --quiet HEAD 2>/dev/null || { mv ~/ios-app ~/ios-app-before-$(date +%Y%m%d-%H%M%S); echo "Moved your old copy aside (it had local changes)."; }
fi
if [ -d ~/ios-app/.git ]; then git -C ~/ios-app fetch -q origin $BRANCH && git -C ~/ios-app checkout -q -B $BRANCH FETCH_HEAD
else git clone -q -b $BRANCH $REPO ~/ios-app; fi || stop "couldn't download the code from GitHub."
echo "Code: $(git -C ~/ios-app log --oneline -1)"

say "MASTER 3 of 7. Governor check (clean content + best business practices)"
(cd ~/ios-app && npm ci --silent >/dev/null 2>&1) || stop "couldn't install the site's parts (npm ci)."
OUT=$(cd ~/ios-app && env -u STRIPE_SECRET_KEY npm test 2>&1)
printf '%s\n' "$OUT" > ~/ios-governor.log
printf '%s\n' "$OUT" | grep -E '^=====|^FAIL|passed|failed|CRASHED' | cut -c1-110 | tail -20
if ! printf '%s\n' "$OUT" | grep -q 'All test files passed'; then
  echo "Details (full log saved in ~/ios-governor.log):"
  printf '%s\n' "$OUT" | grep -E -A6 'CRASHED|Error|^FAIL' | cut -c1-110 | head -25
  stop "the Governor check found a FAIL (shown above). The site was NOT changed."
fi
echo "Governor check passed."

say "MASTER 4 of 7. Secret vault (Secret Manager): connect the keys you already saved (names only)"
bash ~/ios-app/deploy/connect-vault.sh

say "MASTER 5 of 7. Putting the site live"
DEPLOY_BRANCH=$BRANCH bash ~/ios-app/deploy/one-paste.sh
gcloud run services describe $S --region $R >/dev/null 2>&1 || stop "the site isn't deployed."

say "MASTER 6 of 7. success-domain.com + HTTPS"
bash ~/ios-app/deploy/3-of-3-domain.sh || echo "The domain step stopped (see above). Send Claude a screenshot."

say "MASTER 7 of 7. Report"
URL=$(gcloud run services describe $S --region $R --format='value(status.url)')
H=$(curl -s -m 30 "$URL/api/health")
echo "Site: $URL"
for K in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET GEMINI_API_KEY RESEND_API_KEY GITHUB_TOKEN BUSINESS_MAILING_ADDRESS; do
  case "$H" in *"\"$K\""*) echo "  --  $K missing";; *) echo "  OK  $K";; esac
done
for p in / /standards /status /help /login /cancel /templates; do
  C=$(curl -s -m 30 -o /dev/null -w '%{http_code}' "$URL$p"); [ "$C" = 200 ] && echo "  OK  $p" || echo "  --  $p ($C)"
done
case "$(curl -s -m 20 https://success-domain.com/api/health)" in "{"*) echo "  OK  success-domain.com shows the site";;
  *) echo "  --  success-domain.com not showing the site yet (add the DNS records above; can take up to a day)";; esac
say "MASTER DONE. Send Claude a screenshot of this report."
