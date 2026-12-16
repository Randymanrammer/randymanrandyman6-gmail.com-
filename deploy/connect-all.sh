#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - connect everything from Google Cloud Shell (Claude, 2026-12-15).
# 1. Google Cloud: signed in as the owner, project + billing on.
# 2. Keys: checks every key is in Secret Manager (prints NAMES only, never values). Nothing is replaced.
# 3. GitHub: signs in once, downloads the site's code to ~/ios-app (branch below).
# 4. Antigravity / editor: opens ~/ios-app in the Cloud Shell editor (sign in to Antigravity from its status bar).
# 5. Puts the site live with the keys already in the cloud (one-paste.sh: database + deploy + health check).
# Run in Cloud Shell:
#   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/connect-all.sh?ref=claude/amazing-fermi-55tkpi") #
# Deletes nothing. Never prints a key.
P=studio-3817082963-bb722
BRANCH=${DEPLOY_BRANCH:-claude/amazing-fermi-55tkpi}
REPO=https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }

say "1. Google Cloud"
ACC=$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -1)
[ -n "$ACC" ] || { echo "STOP: not signed in. Run: gcloud auth login   then run this again."; exit 1; }
echo "Signed in as $ACC"
gcloud config set project $P >/dev/null 2>&1 || { echo "STOP: can't open project $P with this account."; exit 1; }
[ "$(gcloud billing projects describe $P --format='value(billingEnabled)' 2>/dev/null)" = "True" ] && echo "Project $P, billing on." \
  || { echo "STOP: billing is off: https://console.cloud.google.com/billing/linkedaccount?project=$P"; exit 1; }

say "2. Keys in Secret Manager (names only)"
MISSING=""
for K in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET GEMINI_API_KEY RESEND_API_KEY GITHUB_TOKEN CRON_SECRET TOKEN_ENCRYPTION_KEY BUSINESS_MAILING_ADDRESS BOT_SHARED_KEY; do
  if [ -n "$(gcloud secrets versions list $K --filter=state:ENABLED --limit=1 --format='value(name)' 2>/dev/null)" ]; then
    V=$(gcloud secrets versions access latest --secret=$K 2>/dev/null)
    if [ -n "$V" ] && [ "$V" != "not-set" ]; then
      case "$K:$V" in STRIPE_SECRET_KEY:sk_live_*|STRIPE_SECRET_KEY:rk_live_*) echo "  OK  $K (live mode)";; STRIPE_SECRET_KEY:sk_test_*) echo "  OK  $K (test mode)";; *) echo "  OK  $K";; esac
    else echo "  --  $K (empty)"; MISSING="$MISSING $K"; fi
    V=""
  else echo "  --  $K (not in the cloud)"; MISSING="$MISSING $K"; fi
done
[ -z "$MISSING" ] && echo "Every key is in the cloud." || echo "Missing:$MISSING  (the deploy step below asks for these; Enter skips one)"

say "3. GitHub"
gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -p https -w || { echo "STOP: GitHub sign-in didn't finish."; exit 1; }
gh auth setup-git -h github.com >/dev/null 2>&1
if [ -d ~/ios-app/.git ]; then
  git -C ~/ios-app diff --quiet HEAD 2>/dev/null || { mv ~/ios-app ~/ios-app-before-$(date +%Y%m%d-%H%M%S); echo "Moved your old copy aside (it had local changes)."; }
fi
if [ -d ~/ios-app/.git ]; then git -C ~/ios-app fetch -q origin $BRANCH && git -C ~/ios-app checkout -q -B $BRANCH FETCH_HEAD
else git clone -q -b $BRANCH $REPO ~/ios-app; fi || { echo "STOP: couldn't download the code from GitHub."; exit 1; }
echo "Code ready in ~/ios-app (branch $BRANCH, $(git -C ~/ios-app log --oneline -1))."

say "4. Editor + Antigravity"
if command -v cloudshell >/dev/null 2>&1; then cloudshell open-workspace ~/ios-app >/dev/null 2>&1 && echo "Opened ~/ios-app in the editor above."; fi
echo "Antigravity: tap 'Antigravity: Sign in' at the bottom of the editor and sign in with your Google account."
echo "Then it works on the same code (~/ios-app) and the same project ($P)."

if [ -n "$MISSING" ] && [ -f ~/ios-app/deploy/find-keys.sh ]; then
  say "Looking for keys you already saved under other names or in your other projects"
  bash ~/ios-app/deploy/find-keys.sh
fi

say "5. Putting the site live with the keys from the cloud"
DEPLOY_BRANCH=$BRANCH bash ~/ios-app/deploy/one-paste.sh
