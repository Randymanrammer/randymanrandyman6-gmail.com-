#!/usr/bin/env python3
"""INSTANT ONLINE SUCCESS - live site check (Python version of tools/check-site.js).
Read-only: it only opens pages. It never changes anything and needs no keys.
Run:  python3 tools/check_site.py                (checks success-domain.com)
      python3 tools/check_site.py https://instant-online-success-328550544428.us-central1.run.app
"""
import json, sys, urllib.request, urllib.error

BASE = (sys.argv[1] if len(sys.argv) > 1 else "https://success-domain.com").rstrip("/")
PRICE = ("$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, "
         "plus $25/month for each site after 3. Cancel anytime online.")
PAGES = ["/", "/status", "/help", "/login", "/templates", "/standards", "/privacy", "/terms", "/refund"]
bad = 0

def line(ok, what):
    global bad
    if not ok:
        bad += 1
    print(("OK  " if ok else "--  ") + what)

def get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "site-check"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""

print("Site: " + BASE)
try:
    _, body = get("/api/health")
    h = json.loads(body)
    line(h.get("ok") is True, "health: %s (database: %s)" % ("up" if h.get("ok") else "NOT ok", h.get("store", "?")))
    for k in h.get("missingKeys", []):
        line(False, k + " missing (put it in Secret Manager)")
    for k in h.get("missingOptionalSettings", []):
        print("..  " + k + " not set (optional)")
except Exception as e:
    line(False, "health check failed: %s" % e)

for p in PAGES:
    try:
        status, t = get(p)
        line(status == 200, "%s (%s)" % (p, status))
        if p == "/":
            line(PRICE in t, "home shows the exact price")
            line("Hosting included" in t, 'home says "Hosting included"')
            line("buy.stripe.com" not in t and "checkout.stripe.com" not in t, "no bare Stripe payment link")
        if p == "/refund":
            line("refundable only before you start building" in t, "refund page: $4.99 refundable before building")
    except Exception as e:
        line(False, "%s failed: %s" % (p, e))

print("\n%d thing(s) need attention." % bad if bad else "\nAll good.")
sys.exit(1 if bad else 0)
