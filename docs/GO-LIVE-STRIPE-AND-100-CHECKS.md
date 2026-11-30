# Stripe go-live + 100 business-practice checks (2026-11-30)

Site: success-domain.com (Cloud Run `instant-online-success`, us-central1, project studio-3817082963-bb722)

How to read the marks:
- ✅ **Done in code.** Checked in the code and/or covered by `npm test` (all files pass, no network).
- 🔧 **Fixed today.**
- ☐ **ONLY RANDY CAN DO.** Accounts, money, legal and Google Cloud steps.

---

## Part 1 - Switching Stripe to live keys (ONLY RANDY CAN DO)

The code is ready for live mode. It checks every live price against $4.99 / $100 / $25 and refuses
any that don't match. On the first checkout it creates the live products and prices and the Customer
Portal settings itself. Membership only turns on from the signature-checked webhook.

The deploy scripts **block live keys on purpose** (`1-of-3-setup.sh` and `one-paste.sh` only take
`sk_test_`). So going live is the manual steps below, done by you in Google Cloud Shell. Nobody else
should do them.

**Never paste a live key into a chat, a GitHub page, a screenshot or a text message.** Paste it only
at the hidden prompt in Cloud Shell, as shown below.

### A. Get Stripe ready (in the Stripe Dashboard, live mode)
1. Finish **Activate payments**: legal business name (Instant Online Success LLC), EIN, business
   address, bank account for payouts, and your ID check.
2. **Settings → Public details**: business name, support email, support phone, website
   `https://success-domain.com`, and a recognizable statement descriptor (for example
   `SUCCESS-DOMAIN.COM`). A descriptor customers recognize cuts down on "I don't know this charge"
   chargebacks.
3. **Settings → Team/Security**: turn on two-step login for every Stripe user.
4. **Developers → API keys** (live): copy the **publishable key** (`pk_live_...`). For the secret key,
   prefer a **restricted key** (`rk_live_...`) with write access to: Checkout Sessions, Customers,
   Subscriptions, Invoices, Products, Prices, Customer Portal, and Refunds. Refunds are needed for the
   owner-approved refunds only. Read access is enough for everything else. If anything says "permission
   denied" later, add that permission. A full `sk_live_` key also works, but it can do more if it ever leaks.
5. **Developers → Webhooks** (live) → **Add endpoint**:
   - URL: `https://success-domain.com/webhooks/stripe` (until the domain is live, use the Cloud Run URL
     + `/webhooks/stripe`)
   - Events: `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
     `invoice.payment_failed`
   - Copy its **signing secret** (`whsec_...`). The live secret is **different** from the test one.
     The deploy script only makes a webhook automatically for test keys, so you must add this one yourself.

### B. Save the 3 live values in Secret Manager (Cloud Shell)
Run each command. It waits for you to paste, without showing what you paste. Press Enter after each.
```
read -rsp "Paste live secret key: " V; echo; printf %s "$V" | gcloud secrets versions add STRIPE_SECRET_KEY --data-file=-; V=""
read -rsp "Paste live publishable key: " V; echo; printf %s "$V" | gcloud secrets versions add STRIPE_PUBLISHABLE_KEY --data-file=-; V=""
read -rsp "Paste live webhook signing secret: " V; echo; printf %s "$V" | gcloud secrets versions add STRIPE_WEBHOOK_SECRET --data-file=-; V=""
```
Save **all three** before step C. If you switch the key but not the webhook secret, live webhooks fail
the signature check and new members never turn on.

### C. Restart the site so it picks up the new keys
```
gcloud run services update instant-online-success --region us-central1 --update-labels=refreshed=$(date +%s) --quiet
curl -s https://success-domain.com/api/health
```
`/api/health` should now say `"stripeMode":"live"`.

### D. One real test with your own card
1. Sign up on the site with a second email of yours and pay the **$4.99**.
2. Stripe → Webhooks → your live endpoint: the events should show **200 OK**.
3. Your dashboard should show the membership as active, and a receipt should arrive.
4. Cancel from Dashboard → Membership → Cancel membership. If you want the $4.99 back, request the
   refund from Billing, then approve it yourself in `/owner`. Refunds only run after your tap.

### E. Things to watch out for
- **Don't run `npm run test:item20` or `test:items21-100` with a live key.** They refuse live keys anyway.
  Keep using a test key for those tests.
- **Don't re-run `deploy/1-of-3-setup.sh` and paste a test key**, or it will replace the live key.
  `one-paste.sh` keeps keys that are already set, and `2-of-3-deploy.sh` is safe to re-run.
- **Test members won't carry over.** Members made while testing have test-mode Stripe customer IDs
  that don't exist in live mode, so their billing pages will show errors. Their data is kept; nothing
  needs deleting. Before launch, make sure the only test members are your own accounts.
- **To switch back**, add your test key and test webhook secret as new versions, the same way as step B,
  then do step C. Old versions stay in Secret Manager. Don't delete or destroy them.

---

## Part 2 - 100 business-practice and clean-content checks

### Pricing and checkout (1-12)
1. ✅ Exact price terms shown before checkout: "$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online."
2. ✅ "I agree" box starts unchecked, and the server refuses checkout without it.
3. ✅ Checkout charges exactly $4.99 today; the $100/month starts after a 30-day trial.
4. ✅ No $25 extra-site charge at signup.
5. ✅ Any Stripe price that doesn't match $4.99/$100/$25 is refused, so a typo in Stripe can't overcharge.
6. ✅ The same price sentence is repeated on Stripe's own pay page (`custom_text`).
7. ✅ The terms version is recorded on each subscription (`terms: v2-2026-11-29`), as proof of what the customer agreed to.
8. ✅ A 4th site asks "$25/month" for confirmation before it's added.
9. ✅ Membership turns on only from the signed webhook, never from the success page.
10. ✅ Forged, missing or tampered webhook signatures are rejected.
11. ✅ Promo codes are off, so no surprise discounts.
12. ☐ Turn on **Stripe Radar** rules (block if the CVC check fails or the ZIP code doesn't match) to cut fraud and card testing.

### Renewals, cancel and refunds (13-24)
13. ✅ Cancel online in 2 taps: Dashboard → Membership → Cancel membership.
14. ✅ Access is kept until the end of the paid period, with no further charges.
15. ✅ Reminder email 7 days before the first $100 charge.
16. ✅ Failed payment: Stripe retries, the member gets an email, and there's a 7-day grace period before sites pause.
17. ✅ Ended memberships take sites offline but **keep** them; rejoining brings them back.
18. ✅ A refund & cancel policy page is linked from the terms.
19. ✅ Refunds never run automatically. Each one waits in the owner approval queue.
20. ✅ Removing an extra site stops its $25 from the next bill.
21. ☐ Decide and **write down your refund rule** (for example, "the $4.99 is refundable within 7 days" or "no refunds for past months"). The page currently says each request is reviewed, which is honest but vague.
22. ☐ Answer refund requests within 2 business days. Slow answers turn into chargebacks.
23. ☐ Respond to every Stripe dispute with the evidence: the terms version, the signup time, the reminder email, and login activity.
24. ☐ Consider a yearly "your membership renews" reminder as well. Several states (California, for example) require renewal notices and online cancel; ask a lawyer which apply to you.

### Legal pages and company basics (25-40)
25. ✅ Privacy policy page.
26. ✅ Terms of service page.
27. ✅ Cookie note: one essential cookie, no tracking.
28. ✅ "We don't sell your data."
29. 🔧 "Last updated" now shows the date the terms actually took effect (2026-11-29). It used to show today's date on every visit.
30. ☐ **Use a business support address** (for example support@success-domain.com) on the legal pages instead of your personal Gmail. It currently comes from `OWNER_EMAIL`. Tell Claude which address and it can be wired in.
31. ☐ Set `BUSINESS_MAILING_ADDRESS` (a real address or a PO box/virtual mailbox, not invented). It's shown on the legal pages and required in newsletters.
32. ☐ Add to the terms, with a lawyer's review: a minimum age of 18, governing law (your state), a limitation of liability, and that you can change the terms with notice.
33. ☐ **Register a DMCA agent** with the U.S. Copyright Office (copyright.gov/dmca-directory, $6) and add a "copyright complaints" contact to the terms. You host other people's content, and this registration protects you.
34. ☐ Keep the LLC in good standing: annual report, registered agent, and any local business license.
35. ☐ Use a separate business bank account for Stripe payouts. Don't mix in personal money.
36. ☐ **Sales tax**: website hosting/SaaS is taxable in some states. Look at Stripe Tax or ask an accountant before you get many members.
37. ☐ Expect a 1099-K from Stripe. The tax bot shows what to set aside, but an accountant files.
38. ☐ Consider business insurance (general liability + cyber/E&O).
39. ☐ Check that "Instant Online Success" isn't already a trademark someone else holds before spending on ads (search tmsearch.uspto.gov).
40. ☐ Keep a copy of each terms version you publish, with the date.

### Honest marketing / clean content (41-58)
41. ✅ No earnings or results promises found in the site's text (searched for "guarantee", "make money", "income", "#1", "risk-free" and similar).
42. ✅ No fake reviews, testimonials, badges or "trusted by" counts.
43. ✅ The AI is told never to invent facts, prices, reviews, awards or credentials.
44. ✅ Sample templates are marked "SAMPLE - demo template with sample text".
45. ✅ Unfinished features say "Coming soon"; missing keys say "Not connected". No fake checkmarks.
46. ✅ The Governor checks every member site before it publishes and can hold it.
47. ✅ Terms forbid members' fake reviews, undisclosed paid endorsements, and adult, hateful, scam or illegal content.
48. ✅ AI-made images are labeled as AI-made.
49. ✅ The site AI assistant says "This is an AI assistant… can make mistakes."
50. ☐ The brand name says "Success". Never pair it with outcome claims in ads or posts (for example "get customers instantly" or "guaranteed sales"). Say what it does instead: "Build and host up to 3 business sites."
51. ☐ In every ad and social post, show the full price, not just "$4.99". Leaving out the $100/month is a top reason for complaints and chargebacks.
52. ☐ Only post real reviews from real members, with their permission. Never pay for or write reviews.
53. ☐ If you pay anyone to promote the site (influencers, affiliates, referrals), they must say so (#ad or "paid partner").
54. ☐ Don't use stock photos of "customers" as if they were real members.
55. ☐ Don't use countdown timers or "only 3 spots left" unless it's true.
56. ☐ Use before/after screenshots only from real sites, with the owner's OK.
57. ☐ Review Governor holds weekly in `/owner` and reply to the member with the reason.
58. ☐ Keep the Facebook bio and about page in line with the site: same price, same promise, no results claims.

### Email (59-66)
59. ✅ Marketing emails are blocked unless they have an unsubscribe link.
60. ✅ Marketing emails are blocked unless the business mailing address is set.
61. ✅ One-click unsubscribe (List-Unsubscribe header) takes effect immediately.
62. ✅ Receipts and account emails are kept separate from newsletters.
63. ☐ In Resend, verify success-domain.com and set up SPF, DKIM and DMARC, so emails don't land in spam.
64. ☐ Send newsletters only to members and people who asked for them. Never to bought lists.
65. ☐ Use honest subject lines that match what's in the email.
66. ☐ Watch bounce and complaint rates in Resend. Pause sending if complaints rise.

### Security and keys (67-80)
67. ✅ Every key is read from environment variables and Secret Manager; none are in the code.
68. ✅ `/api/health` lists missing key NAMES only, never values.
69. ✅ A missing key turns only its feature to "Not connected". The site doesn't crash.
70. ✅ The owner console is locked on the server to your Google account (by a fingerprint fixed in the code). Changing a setting can't hand it to someone else.
71. ✅ Bots only run with the cron secret.
72. ✅ Saved tokens are encrypted (`TOKEN_ENCRYPTION_KEY`).
73. ✅ Live keys are refused by the setup scripts and the tests.
74. ☐ Turn on two-step login for Google, Stripe, GitHub, Resend, your domain registrar and your email.
75. ☐ Use a password manager. Don't reuse passwords across those accounts.
76. ☐ Rotate keys if a phone or laptop is lost, or if a key was ever pasted anywhere public. `deploy/rotate-bot-key.sh` does the bot key.
77. ☐ Give each helper/builder tool its own limited key, and remove access when you stop using it.
78. ☐ Turn on GitHub secret scanning and push protection for the repo.
79. ☐ Keep the Google Cloud budget alerts that script 3 sets up, and read them.
80. ☐ Review who has access to the Google Cloud project once a quarter. Only you should be Owner.

### Customer care (81-90)
81. ✅ A leads inbox delivers visitors' form messages to members.
82. ✅ Members can download their data and request deletion from the dashboard.
83. ✅ Deletion is done by a person and confirmed by email. Nothing is deleted automatically.
84. ✅ The owner gets a daily email about members, cancellations, failed payments and site problems.
85. ✅ A public status page.
86. ☐ Put a visible support email (and hours) on the homepage and in every receipt.
87. ☐ Reply to support within 1 business day. Saved replies help (the customer-replies skill can draft them).
88. ☐ Send a welcome email that tells new members, step by step, how to publish their first site. (One exists; read it once in live mode.)
89. ☐ Handle data deletion requests within 30 days, and keep a short log of when each was done.
90. ☐ Ask members who cancel why, and keep it optional and one question long.

### Operations and records (91-100)
91. ✅ The Oracle log records every plan change, payment and bot action.
92. ✅ A backup bot runs daily.
93. ✅ Uptime and security bots are scheduled.
94. ✅ Payment-check bot flags mismatches between Stripe and the site.
95. ✅ Tests run with no network: `npm test`. All pass as of 2026-11-30.
96. ☐ Once a month, check that a backup can actually be restored (to a test copy, never over live data).
97. ☐ Reconcile Stripe payouts against your bank once a month.
98. ☐ Keep records: invoices, refunds, disputes and expenses, for at least 7 years for taxes.
99. ☐ Do a short monthly review: signups, cancellations, refunds, disputes and complaints. Fix the top reason.
100. ☐ Have a lawyer read the terms, privacy and refund pages once before you spend on ads. One hour of review is cheap compared to one complaint.

---

## ONLY RANDY CAN DO (short list)
- Part 1, steps A-D: activate Stripe, create the live restricted key and live webhook, save the 3 secrets, restart, do one real test.
  Secrets: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`.
- Set `BUSINESS_MAILING_ADDRESS` if it isn't set yet.
- Pick a support email for the legal pages (item 30).
- Write down your refund rule (item 21).
- Register a DMCA agent (item 33); check sales tax (item 36); get a lawyer review (items 32, 100).
- Set up Resend domain email records (item 63); turn on Stripe Radar rules (item 12) and two-step login everywhere (item 74).
