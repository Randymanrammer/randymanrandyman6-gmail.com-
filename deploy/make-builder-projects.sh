# INSTANT ONLINE SUCCESS - put all 5 Website Builders together in one new folder
# Builder #1 already has its project (studio-3817082963-bb722, success-domain.com); this makes #2-#5.
# Folder: Google Cloud folders need an organization (Google Workspace / Cloud Identity). If the account
# has one, all 5 projects go into the folder "Instant Online Success Website Builders". If not (plain
# Gmail), all 5 get the label ios-website-builders=yes instead, so one command lists them together.
# Run in Google Cloud Shell, signed in as Randy. Safe to run again: it finds projects it
# already made (label ios-builder=N) and never overwrites, deletes or shuts off anything.
# Secret VALUES are copied project-to-project inside Google Cloud and never printed.
# GEMINI_API_KEY is NOT copied (kept separate from Stripe, Randy 2026-12-11).
# STRIPE_WEBHOOK_SECRET and CRON_SECRET are NOT copied: each builder gets its own from the deploy scripts.
set -u
SRC=studio-3817082963-bb722
SHARED="STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY RESEND_API_KEY BUSINESS_MAILING_ADDRESS"
BA=$(gcloud billing projects describe $SRC --format='value(billingAccountName)' 2>/dev/null)
[ -z "$BA" ] && BA=$(gcloud billing accounts list --filter=open=true --format='value(name)' --limit=1 2>/dev/null)
[ -z "$BA" ] && { echo "STOP: no open billing account found. Open console.cloud.google.com/billing and check it."; exit 1; }
FNAME="Instant Online Success Website Builders"; PARENT=""; FOLDER=""
ORG=$(gcloud organizations list --format='value(ID)' --limit=1 2>/dev/null)
if [ -n "$ORG" ]; then
  FOLDER=$(gcloud resource-manager folders list --organization=$ORG --filter="displayName=\"$FNAME\"" --format='value(name)' --limit=1 2>/dev/null)
  [ -z "$FOLDER" ] && FOLDER=$(gcloud resource-manager folders create --display-name="$FNAME" --organization=$ORG --format='value(name)' 2>/dev/null)
  FOLDER=${FOLDER#folders/}
fi
if [ -n "$FOLDER" ]; then PARENT="--folder=$FOLDER"; echo "Folder: $FNAME ($FOLDER)"
else echo "No organization on this account, so Google Cloud has no folders. Grouping all 5 with the label ios-website-builders=yes instead."; fi
# Builder #1 joins the group too (adding a label / moving into a folder deletes nothing).
gcloud projects update $SRC --update-labels=ios-builder=1,ios-website-builders=yes --quiet >/dev/null 2>&1 && echo "Builder #1 ($SRC) labeled"
[ -n "$FOLDER" ] && { gcloud beta projects move $SRC --folder=$FOLDER --quiet >/dev/null 2>&1 && echo "Builder #1 moved into the folder" || echo "Builder #1 NOT moved (it may belong to no organization). Move it in the console: IAM & Admin > Manage resources"; }
SUMMARY="\n#1  $SRC  (success-domain.com)"
for N in 2 3 4 5; do
  echo; echo "== Website Builder #$N =="
  ID=$(gcloud projects list --filter="labels.ios-builder=$N AND lifecycleState=ACTIVE" --format='value(projectId)' --limit=1 2>/dev/null)
  if [ -n "$ID" ]; then echo "Already made: $ID"
  else
    for TRY in "ios-builder-$N" "ios-builder-$N-$(openssl rand -hex 2)" "ios-builder-$N-$(openssl rand -hex 3)"; do
      if gcloud projects create "$TRY" --name="IOS Website Builder $N" --labels=ios-builder=$N,ios-website-builders=yes $PARENT --quiet >/dev/null 2>&1; then ID=$TRY; break; fi
    done
    [ -z "$ID" ] && { echo "NOT made: Google refused a new project (project limit?). Ask for more at console.cloud.google.com/iam-admin/quotas"; SUMMARY="$SUMMARY\n#$N  NOT MADE (project limit)"; continue; }
    echo "Made project: $ID"
  fi
  if [ "$(gcloud billing projects describe $ID --format='value(billingEnabled)' 2>/dev/null)" != True ]; then
    if gcloud billing projects link $ID --billing-account="${BA#billingAccounts/}" --quiet >/dev/null 2>&1; then echo "Billing linked"
    else echo "Billing NOT linked (billing account project limit?). Link it at console.cloud.google.com/billing/linkedaccount?project=$ID"; SUMMARY="$SUMMARY\n#$N  $ID  billing NOT linked"; continue; fi
  else echo "Billing already linked"; fi
  gcloud services enable secretmanager.googleapis.com --project=$ID --quiet >/dev/null 2>&1
  for S in $SHARED; do
    if gcloud secrets describe $S --project=$ID >/dev/null 2>&1; then echo "  kept $S (already there)"
    elif V=$(gcloud secrets versions access latest --secret=$S --project=$SRC 2>/dev/null) && [ -n "$V" ]; then
      printf %s "$V" | gcloud secrets create $S --data-file=- --replication-policy=automatic --project=$ID --quiet >/dev/null && echo "  copied $S"
    else echo "  skipped $S (not in Builder #1's project)"; fi
    V=""
  done
  SUMMARY="$SUMMARY\n#$N  $ID  ready"
done
echo; echo "== All 5 Website Builders${FOLDER:+ (folder: $FNAME)} =="; printf "$SUMMARY\n"
echo "See them together any time: gcloud projects list --filter=labels.ios-website-builders=yes"
echo
echo "Next, ONE builder at a time (example for #2 - use that builder's project ID, name, color, domain):"
echo "  gcloud config set project <project-id-for-#2>"
echo "  bash ~/ios-app/deploy/1-of-3-setup.sh            # press Enter to keep the copied keys"
echo "  BUILDER_ID=builder-2 BRAND_NAME=\"Builder Name\" BRAND_COLOR=\"#7a1fa2\" SITE_DOMAIN=its-domain.com bash ~/ios-app/deploy/2-of-3-deploy.sh"
echo "Check Builder #2 live before starting #3."
