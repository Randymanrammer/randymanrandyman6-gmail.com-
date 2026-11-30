# INSTANT ONLINE SUCCESS - owner lock for every bot panel (paste once into Cloud Shell)
# Redeploys: 1) website builder (owner lock + signed bot-status link)  2) Cotexcontent bot.
# Deletes nothing. Touches no payments. Run it while signed in to Cloud Shell as the owner.
set -e
P=$(gcloud config get-value project 2>/dev/null); R=us-central1
[ -n "$P" ] || { echo "Pick your project first: gcloud config set project YOUR_PROJECT_ID"; exit 1; }
echo "Project: $P"
# GitHub sign-in for private repos: does nothing if the repo can already be read; otherwise signs in once with
# the GitHub CLI (built into Cloud Shell) and lets git use that sign-in. Stores nothing in this repo.
gh_ready(){ GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 && return 0
  command -v gh >/dev/null 2>&1 || { echo "STOP: GitHub sign-in is needed, but the 'gh' tool isn't installed here. Use Google Cloud Shell."; return 1; }
  gh auth status -h github.com >/dev/null 2>&1 || { echo "GitHub sign-in needed (one time): follow the code + link below."; gh auth login -h github.com -p https -w || return 1; }
  gh auth setup-git -h github.com >/dev/null 2>&1
  GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 || { echo "STOP: your GitHub sign-in can't open $1. Sign in as Randymanrammer: gh auth login -h github.com -p https -w"; return 1; }; }

# ---- 1. Website builder ----
S=instant-online-success
if gcloud run services describe $S --region $R >/dev/null 2>&1; then
  FB=$(gcloud run services describe $S --region $R --format=json | jq -r '.spec.template.spec.containers[0].env[]? | select(.name=="FIREBASE_PROJECT_ID") | .value')
  if [ -z "$FB" ]; then
    echo "SKIPPED website builder: Google sign-in (FIREBASE_API_KEY, FIREBASE_PROJECT_ID) is not set,"
    echo "so the new lock would keep you out too. Nothing changed there."
  else
    gh_ready https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
    rm -rf ~/ios-lock && git clone -q -b ccr-4055601e-b8yt00 https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git ~/ios-lock
    # Signing key for the Master Bot Console link: made once, only in Secret Manager.
    gcloud secrets describe BOT_SHARED_KEY >/dev/null 2>&1 || openssl rand -hex 32 | tr -d '\n' | gcloud secrets create BOT_SHARED_KEY --data-file=- --quiet >/dev/null
    # Code + new key + alert address only. Keeps every other setting. No Stripe changes.
    (cd ~/ios-lock && gcloud run deploy $S --source . --region $R --quiet \
      --update-secrets BOT_SHARED_KEY=BOT_SHARED_KEY:latest \
      --update-env-vars OWNER_EMAIL=$(gcloud config get-value account 2>/dev/null | tr 'A-Z' 'a-z'))
    echo "Website builder: owner lock + bot status link are live at $(gcloud run services describe $S --region $R --format='value(status.url)')/link/v1/bots"
  fi
else
  echo "SKIPPED website builder: service '$S' not found in $P/$R."
fi

# ---- 2. Cotexcontent bot ----
if gcloud run services describe cotexcontent-bot --region $R >/dev/null 2>&1; then
  gh_ready https://github.com/Randymanrammer/Cotexcontent-bot.claud.git
  rm -rf ~/cotex-lock && git clone -q -b ccr-4055601e-b8yt00 https://github.com/Randymanrammer/Cotexcontent-bot.claud.git ~/cotex-lock
  (cd ~/cotex-lock && bash deploy.sh)
else
  echo "SKIPPED Cotexcontent bot: not found in $P/$R."
fi
echo "Finished. Open each console URL and sign in with Google."
