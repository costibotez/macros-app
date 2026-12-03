# Macros on Vercel

Use Node.js 24 and the Vite preset. The frontend and its installable web app assets build into `dist`. Vercel routes `/api/*` to the Hono function.

Connect a dedicated Neon database and set `DATABASE_URL` for Production. Set a strong `SIGNUP_CODE` in Vercel and share it only with people allowed to create an account. Apply the schema to the same database with `npm run db:migrate` before using the app.

Optional server settings for Stripe and label scanning are described in the upstream README. Scheduled push reminders require separate scheduler setup. The PostgreSQL migration initializes a fresh database and does not import data from Cloudflare D1.

Open the production URL in Safari on iPhone, tap Share and choose Add to Home Screen.
