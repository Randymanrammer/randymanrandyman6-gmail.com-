# INSTANT ONLINE SUCCESS - Step 1: close the checkout skip on the OLDER main address
#   https://instant-online-success-site-pifn4x2yia-uw.a.run.app  (service instant-online-success-site, us-west1)
# What it does (nothing is deleted):
#   1. Saves the old site's settings to ~/ and writes a one-line UNDO to ~/ios-old-site-undo.txt
#   2. Makes a PRIVATE copy of the old site (instant-online-success-site-legacy, no public access)
#   3. Puts the legacy gate (legacy-gate/ in this repo) on the old address: every page -> main site,
#      Privacy/Terms/Refund still shown (the main site links to them), Stripe links removed, no checkout.
#   4. Checks the old address live and prints PASS/FAIL.
# The old version stays saved as a Cloud Run revision; the UNDO line switches back in seconds.
set -euo pipefail
S=instant-online-success-site; R=us-west1; L=$S-legacy
MAIN=https://instant-online-success-328550544428.us-central1.run.app
REPO=https://github.com/Randymanrammer/randymanrandyman6-gmail.com-.git
B=${DEPLOY_BRANCH:-ccr-c2860558-hloo52}

gh_ready(){ GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 && return 0
  command -v gh >/dev/null 2>&1 || { echo "STOP: GitHub sign-in is needed, but 'gh' isn't installed here. Use Google Cloud Shell."; return 1; }
  gh auth status -h github.com >/dev/null 2>&1 || { echo "GitHub sign-in needed (one time): follow the code + link below."; gh auth login -h github.com -p https -w || return 1; }
  gh auth setup-git -h github.com >/dev/null 2>&1
  GIT_TERMINAL_PROMPT=0 git ls-remote "$1" >/dev/null 2>&1 || { echo "STOP: your GitHub sign-in can't open $1."; return 1; }; }

# Which project holds the old service (it may not be the main project).
P=""
for X in $(gcloud config get-value project 2>/dev/null) $(gcloud projects list --format='value(projectId)' 2>/dev/null); do
  if gcloud run services describe $S --region $R --project "$X" --format='value(metadata.name)' >/dev/null 2>&1; then P=$X; break; fi
done
[ -n "$P" ] || { echo "STOP: no Cloud Run service '$S' in $R in any project this Google account can see."; exit 1; }
echo "Old site found in project: $P"
URL=$(gcloud run services describe $S --region $R --project $P --format='value(status.url)')
NOW=$(gcloud run services describe $S --region $R --project $P --format=json)
GATED=$(printf %s "$NOW" | python3 -c 'import sys,json;e=json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env",[]);print(any(x["name"]=="LEGACY_GATE" for x in e))')

if [ "$GATED" != True ]; then
  TS=$(date +%Y%m%d-%H%M%S)
  printf %s "$NOW" > ~/ios-old-site-$TS.json
  TRAFFIC=$(printf %s "$NOW" | python3 -c 'import sys,json;t=json.load(sys.stdin)["status"]["traffic"];print(",".join("%s=%s" % (x["revisionName"], x["percent"]) for x in t if x.get("percent")))')
  UNDO="gcloud run services update-traffic $S --region $R --project $P --to-revisions=$TRAFFIC"
  echo "$UNDO" > ~/ios-old-site-undo.txt
  echo "Saved old settings: ~/ios-old-site-$TS.json"
  echo "UNDO (also in ~/ios-old-site-undo.txt): $UNDO"

  # Private copy of the old site, same image and settings, no public access.
  printf %s "$NOW" | L=$L python3 -c '
import sys,json,os
s=json.load(sys.stdin); m=s["metadata"]
keep={"run.googleapis.com/ingress","run.googleapis.com/launch-stage"}
s["metadata"]={"name":os.environ["L"],"labels":{k:v for k,v in m.get("labels",{}).items() if not k.startswith("cloud.googleapis.com")},
  "annotations":{k:v for k,v in m.get("annotations",{}).items() if k in keep}}
s["metadata"]["annotations"]["run.googleapis.com/ingress"]="all"
t=s["spec"]["template"]; t.setdefault("metadata",{}).pop("name",None)
s["spec"].pop("traffic",None); s.pop("status",None)
json.dump(s,open(os.path.expanduser("~/ios-old-site-legacy.json"),"w"))'
  gcloud run services replace ~/ios-old-site-legacy.json --region $R --project $P --quiet >/dev/null
else
  echo "Gate already on $URL - redeploying the gate only."
fi
LURL=$(gcloud run services describe $L --region $R --project $P --format='value(status.url)')
SA=$(gcloud run services describe $L --region $R --project $P --format='value(spec.template.spec.serviceAccountName)')
[ -n "$SA" ] || SA=$(gcloud projects describe $P --format='value(projectNumber)')-compute@developer.gserviceaccount.com
gcloud run services add-iam-policy-binding $L --region $R --project $P --member=serviceAccount:$SA --role=roles/run.invoker --quiet >/dev/null
echo "Private copy: $LURL (no public access; only the gate can read it)"

# Gate code from GitHub.
gh_ready $REPO
git ls-remote --exit-code $REPO "refs/heads/$B" >/dev/null 2>&1 || B=claude/lucid-allen-bt0odj
if [ -d ~/ios-gate/.git ]; then git -C ~/ios-gate fetch -q origin $B && git -C ~/ios-gate checkout -q -B $B FETCH_HEAD; else git clone -q -b $B $REPO ~/ios-gate; fi
if [ ! -f ~/ios-gate/legacy-gate/server.js ]; then B=claude/lucid-allen-bt0odj; git -C ~/ios-gate fetch -q origin $B && git -C ~/ios-gate checkout -q -B $B FETCH_HEAD; fi
echo "Gate code from branch: $B"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project $P --quiet
gcloud run deploy $S --source ~/ios-gate/legacy-gate --region $R --project $P --service-account $SA --allow-unauthenticated --port 8080 \
  --set-env-vars MAIN_URL=$MAIN,LEGACY_URL=$LURL,LEGACY_AUTH=1,LEGACY_GATE=1 --clear-secrets --command="" --args="" --quiet
gcloud run services update-traffic $S --region $R --project $P --to-latest --quiet >/dev/null

# Live check of the old address. Every check prints PASS or FAIL; a failed check or a dropped
# connection never stops the script, so the summary and the undo line always print.
# "Stripe payment link" = buy.stripe.com or checkout.stripe.com (the word Stripe in policy text is fine).
ok=1; chk(){ if [ "${1:-}" = 1 ]; then echo "PASS  ${2:-}"; else echo "FAIL  ${2:-}"; ok=0; fi; }
PAY='(buy|checkout)\.stripe\.com'
LOC=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$URL/" || true)
chk "$([ "$LOC" = "302 $MAIN/" ] && echo 1)" "$URL/ -> main site ($LOC)"
HOME_HTML=$(curl -sL "$URL/" || true)
chk "$([ -n "$HOME_HTML" ] && ! grep -qiE "$PAY" <<<"$HOME_HTML" && echo 1)" "no Stripe payment link reachable from the old home page"
chk "$([ -n "$HOME_HTML" ] && ! grep -qiE 'hosted for you|hosting included' <<<"$HOME_HTML" && echo 1)" "no hosting wording on the page the old address opens"
for p in privacy terms refund; do
  C=$(curl -s -o /tmp/ios-$p.html -w '%{http_code}' "$URL/$p" || true)
  chk "$([ "$C" = 200 ] && ! grep -qiE "$PAY|hosted for you|hosting included" /tmp/ios-$p.html && echo 1)" "$URL/$p shows (HTTP $C), no Stripe payment link, no hosting wording"
done
PUB=$(curl -s -o /dev/null -w '%{http_code}' "$LURL/" || true)
chk "$({ [ "$PUB" = 403 ] || [ "$PUB" = 401 ]; } && echo 1)" "private copy is not public (HTTP $PUB)"
echo; [ $ok = 1 ] && echo "STEP 1 DONE: old checkout skip closed." || echo "Some checks FAILED - send Claude the lines above. Undo: $(cat ~/ios-old-site-undo.txt 2>/dev/null)"
