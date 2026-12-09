# CHRIST Canteen Backend

Backend for the CHRIST Campus Smart Canteen Pre-Ordering System (South, North, KNS and MBA canteens, Kengeri Campus).

## Team

| Member | Tasks | Folders |
|---|---|---|
| Azna (Coordinator) | 1 Architecture & DB, 5 Payments, 9 Security & Deployment | `db/`, `docs/`, `src/modules/payments/` |
| Member A | 3 Menu & Inventory, 4 Cart & Checkout, 6 Tokens | `src/modules/menu/`, `orders/`, `tokens/` |
| Member B | 2 Auth, 7 Order lifecycle & Notifications, 8 Admin, Reports & Audit | `src/modules/auth/`, `lifecycle/`, `admin/` |

## Documents
- [Architecture](docs/architecture.md)
- [API contract](docs/api-contract.md)
- [Open questions for Research](docs/open-questions.md)
- [ER diagram](docs/er-diagram.png)

## Setup (first time, Mac)

```bash
git clone https://github.com/Azna486/christ-canteen-backend.git
cd christ-canteen-backend
npm install
brew install postgresql@16 && brew services start postgresql@16
createdb canteen_dev
psql -d canteen_dev -v ON_ERROR_STOP=1 -f db/migrations/001_schema.sql
psql -d canteen_dev -v ON_ERROR_STOP=1 -f db/migrations/002_seed_dev.sql
cp .env.example .env
```

## Team rules
1. Never push directly to `main`. Work on a branch from `dev`, e.g. `feature/task3-menu`, and open a Pull Request into `dev`.
2. Never commit `.env` (passwords, keys).
3. Never edit an old migration file. Add a new one (`003_...sql`).
4. Money is stored in paise (₹45.50 = 4550).
5. Every canteen-admin query must filter by `canteen_id` on the server.
6. Tokens are created only by `allocate_token()` after payment is verified.
