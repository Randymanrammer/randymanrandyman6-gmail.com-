#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - go live (Dec 18 2026). One Cloud Shell paste does all of it, in this order:
#   1. success-domain.com: load balancer, HTTPS certificate, DNS check (prints the exact DNS records to add)
#   2. Keys: checks the 10 secret NAMES in Secret Manager (never prints a value), shows Stripe TEST or LIVE
#   3. Deploy: database check, asks ONLY for missing keys, deploys, connects the Stripe webhook, schedules bots
#   4. The 10 checks (curl) on success-domain.com and on the Cloud Run address, with a PASS/FAIL list
# Run it in Cloud Shell (the " #" at the end makes anything a phone adds to the paste harmless):
#   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/go-live.sh?ref=claude/lucid-brahmagupta-77ds6k") #
# Safe to run again: it never deletes anything, never replaces a key that is set, never switches Stripe test <-> live.
P=studio-3817082963-bb722
OWNER=randymanrandyman6@gmail.com
R=us-central1; S=instant-online-success; D=success-domain.com
BRANCH=${DEPLOY_BRANCH:-claude/lucid-brahmagupta-77ds6k}
REPO=https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }
good(){ printf '  \033[1;32mPASS\033[0m  %s\n' "$*"; }
bad(){ printf '  \033[1;31mFAIL\033[0m  %s\n' "$*"; FAILS=$((FAILS+1)); }
FAILS=0

say "0. Sign-in and project"
ACC=$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -1 | tr 'A-Z' 'a-z')
[ "$ACC" = "$OWNER" ] || { echo "STOP: signed in as '${ACC:-nobody}'. Run: gcloud auth login $OWNER   then paste the same line again."; exit 1; }
gcloud config set project $P >/dev/null 2>&1 || { echo "STOP: can't open project $P."; exit 1; }
echo "Signed in as $ACC, project $P."
gh_ready(){ GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 && return 0
  gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -p https -w || return 1
  gh auth setup-git -h github.com >/dev/null 2>&1; GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1; }
gh_ready $REPO || { echo "STOP: GitHub sign-in can't open the site's repo. Run: gh auth login -h github.com -p https -w"; exit 1; }
rm -rf ~/ios-golive
git clone -q -b "$BRANCH" $REPO ~/ios-golive || { echo "STOP: couldn't download branch $BRANCH from GitHub."; exit 1; }
echo "Downloaded branch $BRANCH ($(git -C ~/ios-golive log -1 --format='%h %s'))."

say "1. success-domain.com (domain, HTTPS, backups, budget alert)"
if gcloud run services describe $S --region $R >/dev/null 2>&1; then
  bash ~/ios-golive/deploy/3-of-3-domain.sh || echo "Domain step stopped early (see the message above). The rest keeps going."
else
  echo "The site isn't deployed yet, so the domain step runs after the deploy. Paste this same line again when it finishes."
fi
LBIP=$(gcloud compute addresses describe ios-ip --global --format='value(address)' 2>/dev/null)
NOW=$(dig +short $D A 2>/dev/null | tail -1); NOWW=$(dig +short www.$D A 2>/dev/null | tail -1)
echo "Load balancer IP (what $D must point to): ${LBIP:-not made yet}"
echo "$D points to right now: ${NOW:-nothing (no DNS record)}"
echo "www.$D points to right now: ${NOWW:-nothing (no DNS record)}"
[ -n "$LBIP" ] && [ "$NOW" = "$LBIP" ] && echo "DNS is correct." || echo "DNS is NOT pointing at the site yet: add the records listed above where you bought $D."

say "2. Keys in Secret Manager (names only, never values)"
# state: SET / EMPTY (placeholder "not-set") / MISSING
st(){ gcloud secrets describe "$1" >/dev/null 2>&1 || { echo MISSING; return; }
  local v; v=$(gcloud secrets versions access latest --secret="$1" 2>/dev/null)
  if [ -z "$v" ] || [ "$v" = not-set ]; then echo EMPTY; v=""; return; fi
  # Wrong-value check (shows only the problem, never the value): an email or wrong start where a key belongs.
  local w=""
  case "$1" in
    STRIPE_SECRET_KEY) case "$v" in sk_*|rk_*) ;; *) w="should start with sk_";; esac;;
    STRIPE_PUBLISHABLE_KEY) case "$v" in pk_*) ;; *) w="should start with pk_";; esac;;
    STRIPE_WEBHOOK_SECRET) case "$v" in whsec_*) ;; *) w="should start with whsec_";; esac;;
    RESEND_API_KEY) case "$v" in re_*) ;; *) w="should start with re_";; esac;;
  esac
  [ "$1" != BUSINESS_MAILING_ADDRESS ] && case "$v" in *@*) w="looks like an EMAIL, not a key";; esac
  case "$v" in *" "*) [ "$1" != BUSINESS_MAILING_ADDRESS ] && w="${w:-has a space in it}";; esac
  if [ -n "$w" ]; then echo "WRONG VALUE ($w)"; else echo SET; fi; v=""; }
for N in STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET GEMINI_API_KEY RESEND_API_KEY GITHUB_TOKEN CRON_SECRET TOKEN_ENCRYPTION_KEY BUSINESS_MAILING_ADDRESS BOT_SHARED_KEY; do
  printf '  %-26s %s\n' "$N" "$(st $N)"; done
SK=$(gcloud secrets versions access latest --secret=STRIPE_SECRET_KEY 2>/dev/null)
case "$SK" in sk_live_*|rk_live_*) echo "  Stripe mode: LIVE (real payments)";; sk_test_*|rk_test_*) echo "  Stripe mode: TEST (no real money)";; *) echo "  Stripe mode: not connected";; esac; SK=""
echo "  WRONG VALUE: fix it with this line (it hides what you paste), then paste the go-live line again:"
echo "    read -rsp 'Paste the right value: ' V; printf %s \"\$V\" | gcloud secrets versions add NAME --data-file=-; V=   (put the key's name where it says NAME)"
echo "  EMPTY or MISSING keys are asked for in step 3. Keys saved under other names (for example in AI Studio) are NOT seen by the site."

say "3. Deploy (keys check, database, deploy, Stripe webhook, bots) - about 5 minutes"
DEPLOY_BRANCH=$BRANCH bash ~/ios-golive/deploy/one-paste.sh || echo "Deploy step reported a problem (see above)."

say "4. The 10 checks"
RUN=$(gcloud run services describe $S --region $R --format='value(status.url)' 2>/dev/null)
check10(){ local B=$1 H; H=${B#https://}; echo; echo "  On $B"
  for PG in /api/health / /status /terms /privacy /refund /cancel /templates /help /login; do
    local OUT CODE END
    OUT=$(curl -sL -m 25 -o /tmp/ios-pg.html -w '%{http_code} %{url_effective}' "$B$PG" 2>/dev/null); CODE=${OUT%% *}; END=${OUT#* }
    if [ "$CODE" != 200 ]; then bad "$PG -> HTTP ${CODE:-no answer}"; continue; fi
    case "$END" in https://$H*|https://*.$D*) ;; *) bad "$PG -> sent away to $END"; continue;; esac
    case "$PG" in
      /api/health) grep -q '"ok":true' /tmp/ios-pg.html && good "$PG  $(grep -o '"missingKeys":\[[^]]*\]' /tmp/ios-pg.html) $(grep -o '"stripeMode":"[^"]*"' /tmp/ios-pg.html)" || bad "$PG not ok: $(head -c 300 /tmp/ios-pg.html)";;
      /) if grep -q 'id="go"' /tmp/ios-pg.html; then good "/  home page, sign-up form ON"; else bad "/  home page loads but sign-up says Not connected (Stripe keys)"; fi
         grep -q 'class="hero"' /tmp/ios-pg.html || echo "        note: new home page design isn't live on this address yet";;
      /terms|/privacy|/refund) grep -qi 'cancel anytime online\|privacy' /tmp/ios-pg.html && good "$PG  served by the main site" || bad "$PG  wrong text";;
      *) good "$PG";;
    esac
  done
  local W; W=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -X POST "$B/webhooks/stripe" -d '{}')
  [ "$W" = 400 ] && good "(extra) Stripe webhook refuses unsigned messages" || echo "        (extra) Stripe webhook unsigned test: HTTP $W (400 expected once Stripe is connected)"; }
check10 "https://$D"
check10 "$RUN"
OLD=$(curl -s -m 20 -o /dev/null -w '%{redirect_url}' https://instant-online-success-site-pifn4x2yia-uw.a.run.app/)
case "$OLD" in "$RUN"*|https://$D*) good "(extra) old us-west1 address forwards to the main site";; *) echo "        (extra) old address forwards to: ${OLD:-nowhere}";; esac
rm -f /tmp/ios-pg.html

say "DONE. FAIL count: $FAILS"
echo "Send Claude a screenshot of steps 1, 2 and 4 (it never shows any key)."
