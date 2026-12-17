# CHRIST Canteen: Smart Pre-Ordering System

Students pre-order from **South Canteen**, pay by UPI, get a token, and collect when convenient: no queue, no collection slot.

Version 1 runs at **South Canteen only** (the other canteens are in the database but switched off).

## Two apps, one backend

| App | Address (local) | For |
|---|---|---|
| **Student app** | http://localhost:5173/ | Students on their phones: menu → cart → pay → token → My orders |
| **Canteen Portal** | http://localhost:5173/canteen/ | Canteen admin & staff: verify payments, order queue, hand over by token, menu & stock, hours |
| **Backend API** | http://localhost:4000/api/v1 | Shared by both. Source of truth for prices, stock, payments and tokens |

## How an order works

1. Student opens the app and goes straight to South Canteen's live menu.
2. Adds items, places the order. The backend checks prices, stock and limits and **holds the stock for 5 minutes**.
3. Pays the canteen's UPI ID (QR, or "Open UPI app" on a phone) and taps **I've paid**.
4. Canteen staff see it under **To verify**, find the payment in their UPI app (amount + note like `CC-8B0C2F4E`) and tap **Received, confirm**.
5. The order is confirmed and the student gets a token like **SOU-0042**.
6. Staff: **Start preparing → Mark ready**. The student sees "Ready to collect".
7. Student shows the token; staff type it in and tap **Hand over** (works once only).

## Setup (first time, Mac)

Requirements: Node.js LTS, PostgreSQL 15+ (`brew install postgresql@16`), Git.

```bash
git clone https://github.com/Azna486/christ-canteen-backend.git
cd christ-canteen-backend
npm install
cp .env.example .env          # set DATABASE_URL to your own user, e.g. postgres://YOURNAME@localhost:5432/canteen_dev
createdb canteen_dev
npm run db:reset              # builds all tables + test data
cd frontend && npm install && cd ..
```

## Run it (two terminals)

```bash
npm run dev                   # terminal 1, in the main folder: backend on :4000
cd frontend && npm run dev    # terminal 2: both apps on :5173
```

## Test accounts (development only)

| Email | Use in | Role |
|---|---|---|
| student1@test.christuniversity.in | Student app | Student |
| student2@test.christuniversity.in | Student app | Student |
| admin.south@test.christuniversity.in | Canteen Portal | South Canteen admin (menu, prices, hours, everything) |
| staff.south@test.christuniversity.in | Canteen Portal | South Canteen staff (orders, payments, stock only) |
| superadmin@test.christuniversity.in | Canteen Portal | Super Admin |

Test login is switched off automatically when `NODE_ENV=production`.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the backend (restarts on save) |
| `npm test` | End-to-end test of the whole flow (backend must be running). Safe to rerun |
| `npm run db:reset` | Wipe the **development** database and rebuild it from `db/migrations` (refuses in production) |

## Payment method

Set in `.env` with `PAYMENT_GATEWAY`:

| Value | How it works | Cost |
|---|---|---|
| `UPI_QR` (default) | Student pays the canteen's UPI ID; staff confirm in the Portal | No fees |
| `RAZORPAY` | Automatic verification by webhook. Needs the university's merchant account and keys | ~2% + GST |
| `FAKE` | Test gateway for development | n/a |

Set South Canteen's real UPI ID in **Canteen Portal → Menu & stock → UPI ID** before going live.

## Project structure

```
db/migrations/     numbered SQL files (never edit an old one, add a new one)
docs/              API contract, architecture, open questions, ER diagram
scripts/           reset-db.js
src/
  server.js        app setup, security headers, rate limits, background jobs
  lib/             auth, errors, validation, audit log, rate limit, config checks
  modules/
    auth/          login, logout, me
    menu/          student menu (routes.js), admin menu/stock/settings (admin.js)
    orders/        checkout, stock holds, expiry, my orders
    payments/      UPI QR / Razorpay / fake gateway, webhook
    lifecycle/     canteen order queue, status changes, payment verification
    tokens/        token lookup and one-time hand-over
tests/e2e.test.js  end-to-end test
frontend/
  index.html          Student app
  canteen/index.html  Canteen Portal
  src/                shared code + pages; src/canteen/ = Portal shell
```

## Safety built in

- Prices, totals and stock are always decided by the backend, never the browser.
- Stock can't go negative or be oversold, even with many students ordering at once.
- Double taps / retries never create duplicate orders (idempotency key).
- Tokens are issued only after payment is verified, and each can be handed over once.
- Canteen admins and staff can only touch their own canteen. Staff can't change prices.
- Logins are sessions with hashed tokens; login, checkout and payment are rate-limited.
- Menu, price, stock, status, payment-verification and settings changes are written to a tamper-proof audit log.
- In production the server refuses to start with unsafe settings (e.g. the fake gateway).

## Before going live (checklist)

- [ ] University approval for the payment method; South Canteen's real UPI ID set
- [ ] Real login (university SSO or email + OTP) instead of test login
- [ ] Confirmed opening hours and uncollected-order policy shown to students
- [ ] Hosting with HTTPS, `NODE_ENV=production`, `TRUST_PROXY=1` behind a proxy
- [ ] A database user with only the permissions the app needs; daily backups
- [ ] Test data removed (don't run `002_seed_dev.sql` on the live database)
