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
  businessName: 'INSTANT ONLINE SUCCESS LLC',
  brand: 'INSTANT ONLINE SUCCESS',
  // Owner console lock. Only the Google account whose address hashes to this value is the owner.
  // Fixed in code on purpose: changing a setting can't hand the console to someone else.
  ownerEmailSha256: 'bd204da868f925fdc724ad76b0ba3cee681f17e3a7895dad9b2ead78d75d4b54',
  // Where owner alerts are sent. Set by the deploy script from the Cloud Shell login.
  ownerEmail: (process.env.OWNER_EMAIL || '').trim().toLowerCase(),
  // Main address (Randy, 2026-12-24): www.success-domains.com. Set BASE_URL=https://www.success-domains.com when it points here.
  domain: process.env.DOMAIN || 'success-domains.com',
  // Older addresses that forward to the main one (comma-separated).
  oldDomains: (process.env.OLD_DOMAINS ?? 'success-domain.com').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean),
  baseUrl: (process.env.BASE_URL || 'http://localhost:8080').replace(/\/$/, ''),
  // Sender stays on the first domain until the new one is verified with Resend; changing it early would break sign-in emails.
  emailFrom: process.env.EMAIL_FROM || 'INSTANT ONLINE SUCCESS <hello@success-domain.com>',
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

// Exact price terms, shown before checkout and on the Stripe pay button (Randy, 2026-12-13).
config.disclosure =
  '$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online.';
// Randy hosts every member site (Randy, 2026-12-13: "Randy DOES host").
config.hostingNote =
  'Hosting included: we host every site you publish at your-site.success-domains.com or your own domain.';
// Refund Option B (Randy, 2026-12-13).
config.refundNote =
  'The $4.99 is refundable only before you start building (before you create your first site), never after. Cancel before you start building and your plan ends right away, the $100.00/month never starts, and your $4.99 refund is sent for approval.';
config.noGuarantee = 'We build and host websites. We do not promise any income, sales or results.';

// Public business details and policy links (set by Randy, 2026-12-02).
// No bare payment link: every signup goes through the enrollment form at /#enroll.
config.buyNote = "$4.99 today, then $100.00/month starting 30 days later. Hosting included. Cancel anytime online.";
// Mailing address comes only from the BUSINESS_MAILING_ADDRESS secret (blank = not shown).
Object.defineProperty(config, 'businessAddress', { enumerable: true, get: () => val('BUSINESS_MAILING_ADDRESS') });
config.businessPhone = '702-526-1042';
config.contactEmail = 'randymanrandyman6@gmail.com';
config.description = 'INSTANT ONLINE SUCCESS builds and hosts websites for small businesses: build up to 3 sites with a chat builder and live preview, publish them, and manage them online.';
// 2026-12-16: policy pages are served by this site (src/routes/legal.js); the older
// copies on the us-west1 address are kept but no longer linked (they were out of date).
config.links = {
  terms: config.baseUrl + '/terms',
  privacy: config.baseUrl + '/privacy',
  refund: config.baseUrl + '/refund',
  // Cancel online: /cancel signs the member in and opens Dashboard -> Membership -> Cancel.
  cancel: config.baseUrl + '/cancel',
};

module.exports = config;
