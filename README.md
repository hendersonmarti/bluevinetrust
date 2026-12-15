# Bluevine Trust

Crypto investment platform: public website, customer dashboard and admin dashboard.

| Folder | What it is | Runs on |
|---|---|---|
| `frontend/` | Next.js and Tailwind CSS | Vercel |
| `backend/` | Express API, business rules, database migrations | Render |
| | PostgreSQL | Neon |

## Run it on your computer

You need Node.js 20.12 or newer. No database setup is needed: without a `DATABASE_URL`, the API uses an embedded PostgreSQL stored in `backend/.data`.

Terminal 1:

```
cd backend
npm install
npm run seed:demo
npm run dev
```

Terminal 2:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:3200. The sample accounts all use the password `demo-password-1`:

- `admin@demo.local` (super admin)
- `finance@demo.local` (finance role)
- `customer@demo.local` (customer)

Emails are printed in terminal 1 until SMTP is set up. To start again with fresh sample data, stop the API, delete `backend/.data` and run `npm run seed:demo`.

Run the tests with `npm test` in `backend`. Set `TEST_DATABASE_URL` to an empty throwaway database to run them on a real PostgreSQL server.

## Put it online

1. **Neon:** create a project and copy its connection string.
2. **File storage (optional):** without an S3-compatible bucket, uploads are kept in the database. That suits a demo. For real use, set up a private bucket (Cloudflare R2, AWS S3 or similar).
3. **Email:** create a Brevo account, verify a sender address, and create an API key for `BREVO_API_KEY`. Render's free plan blocks SMTP, but Brevo's API works. Customers cannot confirm their address without email.
4. **Render:** create a Blueprint from `render.yaml` and fill in the variables explained in `backend/.env.example`. Tables are created on first start.
5. **Vercel:** import the repository with the root directory set to `frontend`. Set `BACKEND_URL` to the Render address before building. Changing it later needs a redeploy.
6. Set `APP_URL` on Render to the final website address.
7. **First admin:** on your computer, put the production `DATABASE_URL` in the environment, set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then run `npm run create-admin` in `backend`.
8. Log in, add payment methods and plans, fill in Settings, and review the Website pages.

A new production database does **not** accept deposits or investments. Turn this on under Admin > Settings once the business is cleared to take customer money.

On Render's free plan the API sleeps after 15 minutes without visitors. To keep it awake, have an uptime monitor open `https://YOUR-API.onrender.com/health` every 10 minutes. That address does not touch the database, so Neon can still sleep. Maturity checks run every hour.

## Rules the system enforces

- Balances are never stored. They are added up from a double-entry ledger, and the database rejects edits, deletions, unbalanced entries and overdrafts.
- A deposit is credited once, after staff approve it. A transaction hash or bank reference cannot be used twice.
- Crypto deposits need a clean blockchain check, or a written reason that is kept in the activity log. Bitcoin is checked out of the box. Ethereum and BNB Smart Chain need an RPC address. Other networks are checked by hand.
- An investment keeps a copy of the terms the customer accepted. Later plan edits do not change it.
- On variable plans, staff record real gains and losses with a reason the customer can see. On fixed plans, the system calculates the rate.
- A withdrawal sets the money aside at once. If it is declined, the customer sees why and the money returns.
- Unusual deposits and withdrawals are flagged and cannot be approved until compliance clears them.
- Mistaken deposits are corrected with a reversing entry by a super admin.

## Where to change things

- Brand colour and fonts: `frontend/app/globals.css` and `frontend/app/layout.tsx`
- Staff roles: `backend/src/permissions.js`
- Money workflows: `backend/src/funds.js` and `backend/src/ledger.js`
- Database changes: add a new numbered file in `backend/migrations`
