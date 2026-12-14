declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    BREVO_API_KEY?: string;
    RESEND_API_KEY?: string;
    SIMPON_MAIL_FROM?: string;
    SIMPON_PUBLIC_ORIGIN?: string;
  }
}
