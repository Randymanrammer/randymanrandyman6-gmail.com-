# INSTANT ONLINE SUCCESS - Cloud Shell script 3 of 3 (success-domain.com + HTTPS + CDN + backups + budget)
# Run once to create everything and get your DNS records. Run again after adding them: it turns the domain on.
set -e
P=$(gcloud config get-value project 2>/dev/null)
# A fresh Cloud Shell has no project set: set the site's project (a different project still stops below).
[ -z "$P" ] && gcloud config set project studio-3817082963-bb722 >/dev/null 2>&1 && P=studio-3817082963-bb722
R=us-central1; S=instant-online-success; D=success-domain.com
# Never build a (paid) load balancer in the wrong project.
[ "$P" = studio-3817082963-bb722 ] || { echo "STOP: Cloud Shell is set to project '$P'. Run: gcloud config set project studio-3817082963-bb722   then run this again."; exit 1; }
gcloud run services describe $S --region $R >/dev/null 2>&1 || { echo "STOP: the site isn't deployed in $P yet. Run the keys one-liner first."; exit 1; }
gcloud services enable compute.googleapis.com certificatemanager.googleapis.com billingbudgets.googleapis.com >/dev/null
ok(){ "$@" >/dev/null 2>&1; }
ok gcloud compute addresses describe ios-ip --global || gcloud compute addresses create ios-ip --global
IP=$(gcloud compute addresses describe ios-ip --global --format='value(address)')
ok gcloud certificate-manager dns-authorizations describe ios-dns || gcloud certificate-manager dns-authorizations create ios-dns --domain=$D
ok gcloud certificate-manager certificates describe ios-cert || gcloud certificate-manager certificates create ios-cert --domains="$D,*.$D" --dns-authorizations=ios-dns
ok gcloud certificate-manager maps describe ios-map || gcloud certificate-manager maps create ios-map
ok gcloud certificate-manager maps entries describe ios-root --map=ios-map || gcloud certificate-manager maps entries create ios-root --map=ios-map --certificates=ios-cert --hostname=$D
ok gcloud certificate-manager maps entries describe ios-wild --map=ios-map || gcloud certificate-manager maps entries create ios-wild --map=ios-map --certificates=ios-cert --hostname="*.$D"
ok gcloud compute network-endpoint-groups describe ios-neg --region=$R || gcloud compute network-endpoint-groups create ios-neg --region=$R --network-endpoint-type=serverless --cloud-run-service=$S
if ! ok gcloud compute backend-services describe ios-be --global; then
  gcloud compute backend-services create ios-be --global --load-balancing-scheme=EXTERNAL_MANAGED --enable-cdn --cache-mode=USE_ORIGIN_HEADERS
  gcloud compute backend-services add-backend ios-be --global --network-endpoint-group=ios-neg --network-endpoint-group-region=$R
fi
ok gcloud compute url-maps describe ios-um --global || gcloud compute url-maps create ios-um --default-service=ios-be --global
ok gcloud compute target-https-proxies describe ios-hp --global || gcloud compute target-https-proxies create ios-hp --url-map=ios-um --certificate-map=ios-map --global
ok gcloud compute forwarding-rules describe ios-fr --global || gcloud compute forwarding-rules create ios-fr --global --load-balancing-scheme=EXTERNAL_MANAGED --address=ios-ip --target-https-proxy=ios-hp --ports=443
# http:// -> https:// redirect. Each piece is made only if it's missing, so a re-run finishes a half-made setup.
if ! ok gcloud compute url-maps describe ios-redir --global; then
  printf 'name: ios-redir\ndefaultUrlRedirect:\n  httpsRedirect: true\n  redirectResponseCode: MOVED_PERMANENTLY_DEFAULT\n' > /tmp/ios-redir.yaml
  gcloud compute url-maps import ios-redir --global --source=/tmp/ios-redir.yaml --quiet
fi
ok gcloud compute target-http-proxies describe ios-httpp --global || gcloud compute target-http-proxies create ios-httpp --url-map=ios-redir --global
ok gcloud compute forwarding-rules describe ios-fr80 --global || gcloud compute forwarding-rules create ios-fr80 --global --load-balancing-scheme=EXTERNAL_MANAGED --address=ios-ip --target-http-proxy=ios-httpp --ports=80
# Daily database backups (kept 4 weeks). Never stops the script.
DP=$(gcloud run services describe instant-online-success --region us-central1 --format=json 2>/dev/null | grep -A1 '"FIRESTORE_PROJECT_ID"' | grep -o '"value": *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/'); DP=${DP:-$(gcloud config get-value project 2>/dev/null)}
gcloud firestore backups schedules list --project="$DP" --database="(default)" --format='value(name)' 2>/dev/null | grep -q . \
  || gcloud firestore backups schedules create --project="$DP" --database="(default)" --recurrence=daily --retention=4w >/dev/null 2>&1 \
  || echo "Daily backups: not set (Google said no). Everything else keeps going."
# Budget email alerts. The Budgets API needs --billing-project in Cloud Shell. Never stops the script.
BA=$(gcloud billing projects describe $P --format='value(billingAccountName)' 2>/dev/null | sed 's|billingAccounts/||')
if [ -n "$BA" ] && ! gcloud billing budgets list --billing-account=$BA --billing-project=$P --format='value(displayName)' 2>/dev/null | grep -q '^ios-monthly$'; then
  read -rp "Monthly Google Cloud budget in USD for email alerts (Enter = 100): " BUD; BUD=$(printf '%s' "$BUD" | tr -cd '0-9'); BUD=${BUD:-100}
  gcloud billing budgets create --billing-account=$BA --billing-project=$P --display-name=ios-monthly --budget-amount=${BUD}USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 >/dev/null \
    && echo "Budget alert set: \$$BUD a month." \
    || echo "Budget alert: not set (Google said no). Add one later under Billing > Budgets & alerts. Everything else keeps going."
fi
gcloud run services update $S --region $R --update-env-vars LB_IP=$IP,CERT_MAP=ios-map --quiet >/dev/null
STATE=$(gcloud certificate-manager certificates describe ios-cert --format='value(managed.state)')
if [ "$STATE" = ACTIVE ]; then
  gcloud run services update $S --region $R --update-env-vars SUBDOMAINS_LIVE=yes,BASE_URL=https://$D --quiet >/dev/null
  echo "DONE 3 of 3. LIVE: https://$D and https://[site-name].$D  (custom domains now on)"
else
  echo "Add these 3 DNS records where you bought $D, then run this script again in an hour:"
  echo "  A      @   $IP"
  echo "  A      *   $IP"
  gcloud certificate-manager dns-authorizations describe ios-dns --format='value[separator="   "](dnsResourceRecord.type,dnsResourceRecord.name,dnsResourceRecord.data)' | sed 's/^/  /'
  echo "HTTPS certificate: $STATE (it turns ACTIVE after the records work)"
  # If the domain's DNS lives in Cloud DNS in this project, print the exact commands (nothing is changed here).
  Z=$(gcloud dns managed-zones list --filter="dnsName=$D." --format='value(name)' 2>/dev/null | head -1)
  if [ -n "$Z" ]; then
    echo
    echo "$D's DNS is in Cloud DNS (zone $Z), so add the records there. Paste these when you're ready to switch the domain:"
    echo "  gcloud dns record-sets update $D. --zone=$Z --type=A --ttl=300 --rrdatas=$IP || gcloud dns record-sets create $D. --zone=$Z --type=A --ttl=300 --rrdatas=$IP"
    echo "  gcloud dns record-sets update '*.$D.' --zone=$Z --type=A --ttl=300 --rrdatas=$IP || gcloud dns record-sets create '*.$D.' --zone=$Z --type=A --ttl=300 --rrdatas=$IP"
    gcloud certificate-manager dns-authorizations describe ios-dns --format='value[separator=" "](dnsResourceRecord.name,dnsResourceRecord.data)' | while read -r N V; do
      echo "  gcloud dns record-sets create $N --zone=$Z --type=CNAME --ttl=300 --rrdatas=$V"; done
    if gcloud dns record-sets describe $D. --zone=$Z --type=AAAA >/dev/null 2>&1; then
      echo "  gcloud dns record-sets delete $D. --zone=$Z --type=AAAA   # old IPv6 records point at the old setup"
    fi
  fi
fi
