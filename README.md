# UPSC Syllabus Tracker

A minimalist, monochromatic UPSC Civil Services syllabus tracker built for **Cloudflare Workers (Static Assets) + D1** on the free tier.

## What's Inside
- **1,359 Core GS Microtopics** from the uploaded GS Score 2026–27 JSON (`History`, `Geography`, `Indian Society`, `Polity`, `Governance & Social Justice`, `International Relations`, `Economy`, `Science & Tech`, `Environment & Ecology`, `Internal Security`, `Disaster Management`, `Ethics`).
  - **Data cleanup:** Fixed 23 colliding IDs (`INTERN-001`–`023` collided between International Relations and Internal Security → re-keyed to `IR-*` and `IS-*`).
  - **Tag verification:** Cross-verified 21 `P` / `M` / `P+M` tags against official UPSC Prelims/Mains overlap (documented in `src/data/tag_audit_report.json` and viewable inside **Admin → Verified Audit Report**).
- **20 Mains Extra Items:** Essay Paper (Sections A & B) + Qualifying Paper A (Indian Language) & Paper B (English).
- **All 48 Official UPSC Optional Subjects** (25 core subjects + 23 literature optionals, Paper I & Paper II). Each aspirant can select **strictly 1** optional subject.
- **Per-user Auth (No OTP):** Name + 10-digit Phone Number + Password signup, Phone + Password login. Passwords are salted & hashed with **PBKDF2-SHA256** (Web Crypto API) and sessions are stored hashed in D1.
- **Tracking Features:** Checkbox, Revision counter (`R0`, `R1`, `R2`…), Last Visited Date, Short Notes drawer, `"Due"` / Needs Revision highlight (configurable 7/14/30/60 days), instant search, `P` / `M` / `P+M` filter, JSON & CSV export.
- **Leaderboard:** Shows display **name** (never phone numbers), Core GS %, Prelims %, Mains %, Overall %, chosen optional, total revisions, and quickest completion time / daily pace.
- **Admin Controls (`7615834311`):** Only the admin account (configured via `ADMIN_PHONE` env var, defaulting to `7615834311`) can re-tag topics between **`P`**, **`M`**, and **`P+M`** (single or bulk), with full D1 change logging.
- **Theme:** Minimalist monochromatic light & dark toggle.

---

## One-Time Free Setup on Cloudflare Workers + D1

1. **Create a D1 Database:**
   - Open **Cloudflare Dashboard → Storage & Databases → D1 SQL Database → Create**
   - Name it: `upsc-tracker-db`
   - Copy the **Database ID** and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.jsonc`.

2. **Initialize the Schema (only ~60 lines):**
   - In the D1 dashboard, open **Console**, paste the contents of `migrations/0001_init.sql`, and click **Execute**.
   - *(Or via CLI: `npx wrangler d1 execute upsc-tracker-db --remote --file=./migrations/0001_init.sql`)*

3. **Connect GitHub Repo to Cloudflare Workers Builds:**
   - Open **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**
   - Select `yogeshrawatanalyst-rgb/upsc-syllabus-tracker`
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Under **Settings → Bindings**, confirm D1 binding name **`DB`** points to **`upsc-tracker-db`**.
   - Under **Settings → Variables & Secrets**, optionally set `ADMIN_PHONE` = `7615834311`.

4. **Claim your Admin account:**
   - Open your live `*.workers.dev` URL → **Create Account** → register with phone number **`7615834311`** and a strong password. You'll automatically receive the **Admin** badge and unlock the Admin Panel.

---

## Local Development

```bash
npm install
npm run build
npm run d1:init:local
npm run dev:worker
```
Open `http://127.0.0.1:8787`.
