// All settings come from environment variables (Secret Manager on Cloud Run).
// A missing key only turns off its own feature ("Not connected").
const env = (k, d = '') => (process.env[k] ?? '').trim() || d;

const OWNER_EMAIL = 'randymanrandyman6@gmail.com';
const SECRET_NAMES = [
  'STRIPE_LIVE_API_KEY', 'STRIPE_WEBHOOK_SECRET', 'AES_256_KEY_SECRET', 'AUTH_SIGNING_SECRET',
  'GEMINI_API_KEY', 'RESEND_API_KEY', 'BUSINESS_MAILING_ADDRESS',
];
const ORACLE_NAMES = ['ORACLE_USER_SECRET', 'ORACLE_PASSWORD_SECRET', 'ORACLE_DSN_SECRET'];

const PRICE_TEXT = '$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online.';

module.exports = {
  env,
  OWNER_EMAIL,
  SECRET_NAMES,
  ORACLE_NAMES,
  PRICE_TEXT,
  SITE_LIMIT: 3,
  BUILDS_PER_HOUR: 10,
  get entity() { return env('ENTITY_NAME', 'Instant Online Success LLC'); },
  get paymentLink() { return env('STRIPE_PAYMENT_LINK', 'https://buy.stripe.com/fZu9AU6Jd1wS3tJgOseEo01'); },
  get appUrl() { return env('APP_URL').replace(/\/+$/, ''); },
  get emailFrom() { return env('EMAIL_FROM', 'Instant Online Success <onboarding@resend.dev>'); },
  get geminiModel() { return env('GEMINI_MODEL', 'gemini-2.5-flash'); },
  get geminiBackupModel() { return env('GEMINI_BACKUP_MODEL', 'gemini-2.5-flash-lite'); },
  get geminiBase() { return env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com'); },
  settings() {
    return {
      ENTITY_NAME: this.entity,
      PRICING_INITIAL_USD: Number(env('PRICING_INITIAL_USD', '4.99')),
      PRICING_INITIAL_DAYS: Number(env('PRICING_INITIAL_DAYS', '30')),
      PRICING_RECURRING_USD: Number(env('PRICING_RECURRING_USD', '100')),
      AIRGAP_MODE: env('AIRGAP_MODE', '707-UX'),
      SECURITY_GRID: env('SECURITY_GRID', '777'),
      HARMONIC_CONSTANT: Number(env('HARMONIC_CONSTANT', '1.369118')),
    };
  },
  has: (k) => !!env(k),
  missingSecrets() { return SECRET_NAMES.filter((k) => !env(k)); },
  oracleConfigured() { return ORACLE_NAMES.every((k) => env(k)); },
  isOwner: (email) => String(email || '').toLowerCase() === OWNER_EMAIL,
};
