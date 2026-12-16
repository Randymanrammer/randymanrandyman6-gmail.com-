#!/usr/bin/env bash
# INSTANT ONLINE SUCCESS - point success-domain.com at the site (Claude, 2026-12-16).
# Adds the 3 records 3-of-3-domain.sh printed (A @, A *, and the HTTPS check CNAME) to the Cloud DNS zone,
# then checks the domain's registrar really uses that zone. Asks once before changing anything.
# Deletes nothing (an old record with the same name and type is updated, not removed). Never prints a key.
# Run in Cloud Shell:  bash ~/ios-app/deploy/dns-connect.sh #
P=studio-3817082963-bb722; D=success-domain.com
say(){ printf '\n\033[1;36m%s\033[0m\n' "$*"; }
gcloud config set project $P >/dev/null 2>&1 || { echo "STOP: can't open project $P."; exit 1; }
IP=$(gcloud compute addresses describe ios-ip --global --format='value(address)' 2>/dev/null)
Z=$(gcloud dns managed-zones list --filter="dnsName=$D." --format='value(name)' 2>/dev/null | head -1)
CN=$(gcloud certificate-manager dns-authorizations describe ios-dns --format='value[separator=" "](dnsResourceRecord.name,dnsResourceRecord.data)' 2>/dev/null)
[ -n "$IP" ] || { echo "STOP: the site's address (ios-ip) isn't made yet. Run the master script first."; exit 1; }
[ -n "$Z" ] || { echo "STOP: no Cloud DNS zone for $D in $P. Add the 3 records at the company where you bought $D instead."; exit 1; }
say "1. Records for $D (zone $Z)"
echo "  A      $D.        $IP"
echo "  A      *.$D.      $IP"
echo "  CNAME  $CN"
read -rp "Add these to Cloud DNS now? [Y/n] " A < /dev/tty
case "$A" in n|N|no|No) echo "Nothing changed."; exit 0;; esac
rec(){ # name type value
  if gcloud dns record-sets describe "$1" --zone=$Z --type=$2 >/dev/null 2>&1; then
    gcloud dns record-sets update "$1" --zone=$Z --type=$2 --ttl=300 --rrdatas="$3" >/dev/null 2>&1 && echo "  updated $2 $1"
  else gcloud dns record-sets create "$1" --zone=$Z --type=$2 --ttl=300 --rrdatas="$3" >/dev/null 2>&1 && echo "  added $2 $1"; fi \
    || echo "  NOT saved: $2 $1 (Google Cloud refused it)"; }
rec "$D." A "$IP"
rec "*.$D." A "$IP"
[ -n "$CN" ] && rec "${CN%% *}" CNAME "${CN#* }"
gcloud dns record-sets describe "$D." --zone=$Z --type=AAAA >/dev/null 2>&1 && \
  echo "  Note: $D also has an old IPv6 (AAAA) record. It was left alone; if the site doesn't show after a day, tell Claude."

say "2. Is the domain using this zone?"
ZNS=$(gcloud dns managed-zones describe $Z --format='value(nameServers)' | tr ';,' '\n\n' | sed 's/\.$//' | sort)
LNS=$(dig +short NS $D @8.8.8.8 2>/dev/null | sed 's/\.$//' | sort)
if [ -n "$LNS" ] && [ "$ZNS" = "$LNS" ]; then echo "Yes. The site should show at https://$D within about an hour."
else
  echo "Not yet. The internet asks: ${LNS:-nobody (the domain has no name servers set)}"
  echo "It must ask Cloud DNS instead:"; printf '  %s\n' $ZNS
  if gcloud domains registrations describe $D --format='value(state)' >/dev/null 2>&1; then
    read -rp "$D is registered in Google Cloud Domains. Switch it to Cloud DNS zone $Z now? [Y/n] " A < /dev/tty
    case "$A" in n|N|no|No) echo "Not switched.";; *) gcloud domains registrations configure dns $D --cloud-dns-zone=$Z --quiet && echo "Switched.";; esac
  else
    echo "ONLY RANDY CAN DO: at the company where you bought $D, set its name servers to the 4 above."
  fi
fi
say "3. Next: in about an hour run  bash ~/ios-app/deploy/3-of-3-domain.sh #  - it turns HTTPS on when the records work."
say "DNS DONE. Send Claude a screenshot."
