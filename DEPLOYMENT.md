# OTen Production Deployment Guide

Architecture:
- **Frontend (Web + PWA)**: Cloudflare Pages (`dist/`, configured via `wrangler.toml`, `public/_headers`, `public/_redirects`, `public/robots.txt`)
- **Backend API & OAuth/Streaming**: Google Cloud Run (`Dockerfile`, `cloudrun.service.yaml`, `server.ts`)
- **Relational Database**: Google Cloud SQL for PostgreSQL 16 (Auth Proxy Unix socket `/cloudsql/...`; see `MIGRATION_PLAN.md`)
- **Object Storage (Uploads & Backups ONLY)**: Google Cloud Storage (`<YOUR_GCS_UPLOADS_BUCKET>` at `/mnt/uploads`, `<YOUR_GCS_BACKUPS_BUCKET>` at `/mnt/backups`) — **NEVER mount SQLite on GCS FUSE**
- **Auth & Cloud Sync**: Firebase Authentication + Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`)
- **Desktop App**: Electron (`electron/`, `electron-builder.yml`, `scripts/write-electron-config.mjs`)

---

## 1. Prerequisites & Secrets (Keep Out of Git)

Create secrets in **Google Cloud Secret Manager** (do not commit `.env` or plaintext keys):
- `OTEN_API_KEY` (required for OTen AI / OTEX Code)
- `SQL_USER`, `SQL_PASSWORD` (Cloud SQL PostgreSQL runtime credentials)
- Optional email verification: `SMTP_USER`, `SMTP_PASS` (or Gmail App Password / Brevo SMTP)
- Optional 3P login & plugins: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `CANVA_CLIENT_ID`, `CANVA_CLIENT_SECRET`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`
- Optional billing webhooks: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `LEMONSQUEEZY_WEBHOOK_SECRET`

---

## 2. Database Migration & Google Cloud Storage Setup

> **CRITICAL ARCHITECTURE RULE**: Never mount SQLite (`oten_web.db` / `-wal` / `-shm`) on GCS FUSE. Runtime startup enforces `assertSqliteNotOnGcsFuse()` and refuses to open SQLite on `gcsfuse`.

1. **Create GCS buckets strictly for uploaded user files and database backups**:
   ```bash
   gcloud storage buckets create gs://<YOUR_GCS_UPLOADS_BUCKET> --location=europe-west1 --uniform-bucket-level-access
   gcloud storage buckets create gs://<YOUR_GCS_BACKUPS_BUCKET> --location=europe-west1 --uniform-bucket-level-access
   gcloud storage buckets update gs://<YOUR_GCS_BACKUPS_BUCKET> --versioning
   ```
   Grant the Cloud Run runtime service account `roles/storage.objectAdmin` on both buckets.
2. **Provision Cloud SQL for PostgreSQL 16 & migrate SQLite data** (full step-by-step guide in `MIGRATION_PLAN.md`):
   - Back up local SQLite (`npx tsx scripts/db-migrate.ts backup --label pre-cloudsql`) and upload the verified backup to `gs://<YOUR_GCS_BACKUPS_BUCKET>`.
   - Export the PostgreSQL bundle (`npx tsx scripts/db-migrate.ts export-postgres`) and verify checksums (`npx tsx scripts/db-migrate.ts verify-bundle ...`).
   - Provision Cloud SQL PostgreSQL (enable automated daily backups + point-in-time recovery), wire the `pg` / Drizzle Postgres runtime layer in `server.ts`, load `schema.postgres.sql` + data + `sequences.postgres.sql`, and verify row counts.

---

## 3. Deploy Backend to Google Cloud Run

```bash
# Build & push container image to Artifact Registry
gcloud builds submit --tag <REGION>-docker.pkg.dev/<PROJECT_ID>/oten/oten-backend:latest .

# Deploy using the declarative template (after completing Cloud SQL wiring & placeholders in cloudrun.service.yaml)
gcloud run services replace cloudrun.service.yaml --region <REGION>
```

Verify live backend health:
```bash
curl -sS https://<YOUR_CLOUD_RUN_URL>/api/health
```
Confirm `status: "ok"`, `ai_online: true`, `persistence.cloud_sql_configured: true`, `persistence.cloud_run_sqlite_blocker: false`, and `persistence.gcs_fuse_blocked_for_db: true`.

---

## 4. Deploy Frontend to Cloudflare Pages

In the **Cloudflare Dashboard → Workers & Pages → Create → Pages** (or via Wrangler CLI):
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Environment variable (Production & Preview)**:
  - `VITE_API_BASE_URL=https://<YOUR_CLOUD_RUN_URL>`

After Cloudflare Pages assigns `https://<YOUR_CLOUDFLARE_PAGES_URL>`:
1. Update `FRONTEND_URL` and `OTEN_ALLOWED_ORIGINS` on Cloud Run to include `https://<YOUR_CLOUDFLARE_PAGES_URL>` (and custom domain if attached) plus `app://oten`.
2. Set `APP_URL=https://<YOUR_CLOUD_RUN_URL>` on Cloud Run.
3. Set `OTEN_FRAME_ANCESTORS='self'` on Cloud Run if you do not need third-party iframe embedding.

---

## 5. Firebase & OAuth Provider Domain Checklist

1. **Firebase Console → Authentication → Settings → Authorized domains**:
   - Add `<YOUR_CLOUDFLARE_PAGES_URL>` (and any custom domain)
   - Add `<YOUR_CLOUD_RUN_URL>` (needed for the Desktop Google Sign-In relay `/api/auth/desktop/start`)
2. **Firestore Security Rules**:
   ```bash
   npx eslint firestore.rules
   firebase deploy --only firestore:rules
   ```
3. **OAuth Callback URLs** (register on GitHub / Discord / Canva / Spotify):
   - Auth & GitHub Plugin: `https://<YOUR_CLOUD_RUN_URL>/auth/callback`
   - Canva & Spotify Plugins: `https://<YOUR_CLOUD_RUN_URL>/api/plugins/oauth/callback`

---

## 6. Electron Desktop Production Build

Bake the production Cloud Run URL into the packaged desktop binary:
```bash
OTEN_BACKEND_URL=https://<YOUR_CLOUD_RUN_URL> npm run desktop:dist
```
Installers are written to `release/`. Code signing requires setting `CSC_LINK` / `CSC_KEY_PASSWORD` (Windows Authenticode) or Apple Developer ID credentials (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) in CI before public distribution.

---

## 7. Expected Monthly Cost Estimate (Launch / Low-to-Moderate Traffic)

| Component | Free Tier | Estimated Cost After Free Tier |
|---|---|---|
| **Cloudflare Pages** (Frontend + CDN) | Unlimited static requests & bandwidth | **$0 / mo** |
| **Firebase Auth & Firestore** (Spark / Blaze free quota) | 50K MAU, 50K reads/day, 20K writes/day, 1 GiB | **$0 / mo** (usage-based above quota) |
| **Google Cloud SQL (PostgreSQL)** | Developer / Enterprise Micro or scale-to-zero dev tier | **~$10–$30 / mo** (db-f1-micro / lightweight HA higher) |
| **Google Cloud Run** (Backend API) | 2M requests, 360K vCPU-sec, 180K GiB-sec/mo (`minScale: 0`) | **$0–$10 / mo** (higher if `minScale: 1` for zero cold start ~$15–$25/mo) |
| **Google Cloud Storage** (Uploads + Backups + versioning) | 5 GB Always Free (`us` regions; small regional fees elsewhere) | **~$0.05–$2 / mo** |
| **OTen AI / Gemini API** | Tier-dependent free/pay-as-you-go tokens | **Variable ($5–$50+/mo by user volume)** |
| **Code Signing (Desktop, optional)** | GitHub Actions Linux/macOS/Windows runners free for public repos | **$0** (OS warnings) or **$70–$300/yr** (Apple Dev $99/yr + Windows cert) |
