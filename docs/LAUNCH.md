# START HERE - get the website builder live and taking money

Checked 2026-12-10 on branch `ccr-c2860558-hloo52` (the main branch).

## What already works (tested)
- All 136 automatic tests pass (`npm test`).
- A full customer run in a real browser worked from start to finish, with a stand-in for Stripe:
  1. Home page shows the exact price, an unchecked "I am 18 or older" box and an unchecked "I agree" box.
  2. "Get Started" sends the customer to Stripe Checkout: $4.99 today, then $100.00/month 30 days later.
  3. The signed Stripe webhook turns the membership on and the customer lands on their dashboard.
  4. Customer fills in their business details and picks a template, and the builder opens.
  5. Chat edits work ("add faq", "change heading to ...") and the live preview updates.
  6. "Publish" puts the site live at `/s/[site-name]/` (and `[site-name].success-domain.com` once the domain step is done).
  7. No errors in the browser.
- The "$4.99 payment link" buttons also create a member account, as long as that Stripe link is a
  subscription ($100/month with a 30-day trial plus $4.99 one-time).

The builder needs no code changes before launch. What's left is turning it on in Google Cloud and Stripe.

## ONLY RANDY CAN DO (in this order)
1. **Open Google Cloud Shell** (shell.cloud.google.com), signed in as the owner account.
2. **Paste this one line** and follow its prompts (paste your Stripe keys when asked: `sk_live_` + `pk_live_` for real money):
   ```
   gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w; bash <(gh api -H "Accept: application/vnd.github.raw" "repos/Randymanrammer/randymanrandyman6-gmail.com-/contents/deploy/one-paste.sh?ref=ccr-c2860558-hloo52") #
   ```
   It saves the keys in Secret Manager, creates the database, deploys, connects the Stripe webhook and checks health.
3. **Connect the domain:** `bash ~/ios-app/deploy/3-of-3-domain.sh #` (load balancer costs about $18-25/month).
4. **Check it:** open `https://success-domain.com/api/health`. `stripeMode` should say `live` and
   `missingKeys` should be empty (or list only features you chose to skip).
5. **Stripe dashboard:** make sure payment link `buy.stripe.com/fZu9AU6Jd1wS3tJgOseEo01` is the
   subscription ($100/month, 30-day trial) plus the $4.99 one-time charge. If it's only a one-time $4.99 charge,
   the buyer pays but gets no builder account. Note: that link skips the on-site 18+ box. To require 18+ for
   everyone, remove the link buttons and keep only the email sign-up form (say the word and Claude will make that change).
6. **Email key (Resend):** without `RESEND_API_KEY`, members can't get their sign-in link by email.
   Members who pay through the on-site form still get signed in automatically right after paying.
7. **Get the first customers:** share `https://success-domain.com` (members get referral links in their dashboard).

## Keys (names only)
`STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` (the deploy makes this one),
`RESEND_API_KEY`, `GEMINI_API_KEY` (AI helpers, optional), `BUSINESS_MAILING_ADDRESS`, `GITHUB_TOKEN` (optional),
`CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`, `BOT_SHARED_KEY` (the deploy makes these).
