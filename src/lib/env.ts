export type Env = {
  KV: KVNamespace;
  SESSION_SECRET: string;      // HMAC key for session cookies + AES key derivation for stored OAuth tokens
  CRON_SECRET?: string;        // bearer for /api/cron/tick (external free scheduler, e.g. GitHub Actions)
  GOOGLE_CLIENT_ID?: string;   // Search Console OAuth (optional)
  GOOGLE_CLIENT_SECRET?: string;
  INDEXNOW_KEY?: string;
  DEV_ALLOW_LOCAL?: string;    // local tests only: lets the crawler fetch 127.0.0.1. Never set in production.
};
