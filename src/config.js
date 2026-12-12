// All secret values come from environment variables that Cloud Run fills
// from Google Cloud Secret Manager. Nothing secret lives in this file.
// Never log any value from SECRET_NAMES.
const SECRET_NAMES = [
  'STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'STRIPE_WEBHOOK_SECRET',
  'GEMINI_API_KEY', 'RESEND_API_KEY', 'GITHUB_TOKEN', 'CRON_SECRET',
  'TOKEN_ENCRYPTION_KEY', 'BUSINESS_MAILING_ADDRESS', 'BOT_SHARED_KEY',
];

// Plain (non-secret) Cloud Run settings. Missing ones only switch off their feature.
const OPTIONAL_SETTINGS = [
  'BASE_URL', 'OWNER_EMAIL', 'FIREBASE_API_KEY', 'FIREBASE_PROJECT_ID', 'SUBDOMAINS_LIVE', 'LB_IP', 'PAGESPEED_API_KEY',
];

function val(name) {
  const v = process.env[name];
  if (!v || !String(v).trim() || /^(placeholder|changeme|not-set)$/i.test(String(v).trim())) return '';
  return String(v).trim();
}

const config = {
  businessName: 'Instant Online Success LLC',
  brand: 'Instant Online Success',
  // Owner console lock. Only the Google account whose address hashes to this value is the owner.
  // Fixed in code on purpose: changing a setting can't hand the console to someone else.
  ownerEmailSha256: 'bd204da868f925fdc724ad76b0ba3cee681f17e3a7895dad9b2ead78d75d4b54',
  // Where owner alerts are sent. Set by the deploy script from the Cloud Shell login.
  ownerEmail: (process.env.OWNER_EMAIL || '').trim().toLowerCase(),
  domain: process.env.DOMAIN || 'success-domain.com',
  baseUrl: (process.env.BASE_URL || 'http://localhost:8080').replace(/\/$/, ''),
  emailFrom: process.env.EMAIL_FROM || 'Instant Online Success <hello@success-domain.com>',
  store: process.env.STORE || (process.env.K_SERVICE ? 'firestore' : 'memory'),
  port: Number(process.env.PORT || 8080),
  // Plan numbers (shown to members exactly as below)
  plan: {
    signupCents: 499,
    monthlyCents: 10000,
    extraSiteCents: 2500,
    includedSites: 3,
    trialDays: 30,
    graceDays: 7,
    reminderDaysBefore: 7,
  },
  secret: val,
  has: (name) => !!val(name),
  SECRET_NAMES,
  OPTIONAL_SETTINGS,
};

config.disclosure =
  '$4.99 to start, then $100 per month starting 30 days after sign-up, for up to 3 websites, plus $25 per month for each extra website. Cancel anytime.';

// Public business details, payment link and policy links (set by Randy, 2026-12-02).
config.paymentLink = 'https://buy.stripe.com/fZu9AU6Jd1wS3tJgOseEo01';
config.buyNote = "$4.99 to start, then $100 per month after 30 days. Cancel anytime. After you pay, we'll email you to get your website started.";
// Mailing address comes only from the BUSINESS_MAILING_ADDRESS secret (blank = not shown).
Object.defineProperty(config, 'businessAddress', { enumerable: true, get: () => val('BUSINESS_MAILING_ADDRESS') });
config.businessPhone = '702-526-1042';
config.contactEmail = 'randymanrandyman6@gmail.com';
config.description = 'Your business website, built for you. Instant Online Success builds websites for small businesses: up to 3 sites with a chat builder and live preview, then publish and manage them online.';
config.links = {
  terms: 'https://instant-online-success-site-pifn4x2yia-uw.a.run.app/terms',
  privacy: 'https://instant-online-success-site-pifn4x2yia-uw.a.run.app/privacy',
  refund: 'https://instant-online-success-site-pifn4x2yia-uw.a.run.app/refund',
  cancel: 'mailto:randymanrandyman6@gmail.com?subject=Cancel%20my%20Instant%20Online%20Success%20plan',
};

module.exports = config;
