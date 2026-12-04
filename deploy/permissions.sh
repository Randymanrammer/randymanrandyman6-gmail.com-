#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - one-time permissions (run in Google Cloud Shell). Safe to run again; deletes nothing.
set -euo pipefail

PROJECT_ID="studio-3817082963-bb722"

echo "Setting active project to ${PROJECT_ID}..."
gcloud config set project "${PROJECT_ID}"

echo "Enabling required Google Cloud APIs (can take a minute)..."
gcloud services enable \
  iam.googleapis.com \
  cloudresourcemanager.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  cloudscheduler.googleapis.com \
  compute.googleapis.com \
  certificatemanager.googleapis.com \
  billingbudgets.googleapis.com

SA_NAME="ios-app"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

echo "Checking / creating service account: ${SA_EMAIL}..."
if ! gcloud iam service-accounts describe "${SA_EMAIL}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" --display-name="Instant Online Success app"
  sleep 10
fi

FAILED=0
grant() { # grant <member> <role> <label>
  if gcloud projects add-iam-policy-binding "${PROJECT_ID}" --member="$1" --role="$2" --condition=None >/dev/null; then
    echo "  [OK] $3: $2"
  else
    echo "  [FAILED] $3: $2"; FAILED=1
  fi
}

echo "Giving the website its permissions..."
for ROLE in roles/secretmanager.secretAccessor roles/datastore.user roles/certificatemanager.editor; do
  grant "serviceAccount:${SA_EMAIL}" "${ROLE}" app
done

echo "Fetching project number..."
PROJECT_NUM=$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')
COMPUTE_SA="${PROJECT_NUM}-compute@developer.gserviceaccount.com"

echo "Waiting for Google's builder account (${COMPUTE_SA})..."
for i in {1..20}; do
  gcloud iam service-accounts describe "${COMPUTE_SA}" >/dev/null 2>&1 && break
  sleep 3
done

echo "Giving the builder its permissions..."
for ROLE in roles/cloudbuild.builds.builder roles/run.builder; do
  grant "serviceAccount:${COMPUTE_SA}" "${ROLE}" builder
done

if [ "${FAILED}" = 0 ]; then echo "DONE: all 5 permissions set."; else echo "Some permissions FAILED - send Claude a screenshot."; fi
