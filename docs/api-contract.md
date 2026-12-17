# CHRIST Canteen: Backend API Contract (v1 draft)

Owner: Azna (Backend Coordinator)
Status: v1.2. Matches the code as built (17 Dec 2026). Version 1 runs at South Canteen only.

## General rules
- Base URL (local): `http://localhost:4000/api/v1`
- All requests and responses are JSON.
- Logged-in requests send the header `Authorization: Bearer <token>`.
- Money is always in **paise** (integer). ₹45.50 = `4550`. Frontend divides by 100 to display.
- Times are ISO 8601 in UTC, e.g. `2026-12-09T04:30:00Z`. Frontend displays them in IST.
- IDs: orders use UUIDs; canteens and menu items use numbers.
- Lists support `?page=1&limit=20` and return `{ "data": [...], "page": 1, "limit": 20, "total": 134 }`.

## Standard error format
Every error looks like this:
```json
{
  "error": {
    "code": "ITEM_SOLD_OUT",
    "message": "Chicken Biryani is sold out",
    "fields": {}
  }
}
```

| HTTP | code | When |
|---|---|---|
| 400 | VALIDATION_ERROR | Missing or invalid input (details in `fields`) |
| 401 | UNAUTHENTICATED | Not logged in or session expired |
| 403 | FORBIDDEN | Logged in but not allowed (e.g. wrong canteen) |
| 404 | NOT_FOUND | Item, order or token doesn't exist |
| 409 | ITEM_SOLD_OUT | Not enough stock at checkout |
| 400 | QUANTITY_LIMIT_EXCEEDED | More than the item's per-order limit (default 5) |
| 429 | OTP_TOO_MANY_ATTEMPTS | Too many wrong OTP attempts |
| 409 | PRICE_CHANGED | Price changed since the item was added to the cart |
| 409 | ITEM_UNAVAILABLE | Item unpublished, paused or outside its time window |
| 409 | CANTEEN_CLOSED | Canteen is not accepting orders |
| 409 | INVALID_STATUS_CHANGE | e.g. Ready → Preparing |
| 409 | ALREADY_COLLECTED | Token was already collected |
| 429 | TOO_MANY_REQUESTS | Too many checkout attempts |
| 500 | INTERNAL_ERROR | Server problem |

## Endpoint list

✅ = built and tested · ⏳ = planned, not in Version 1

Two apps use this API: the **Student app** (`/`) and the **Canteen Portal** (`/canteen/`).

### Auth
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | POST | /auth/login | Dev/test only | Test login with a seed email (switched off when NODE_ENV=production) |
| ✅ | POST | /auth/logout | Logged in | Log out (ends the session) |
| ✅ | GET | /auth/me | Logged in | My profile, roles and canteens |
| ✅ | POST | /auth/otp/request | Anyone | `{ email }` CHRIST email only → 6-digit code sent (10 min, 30 s cooldown, 3 per 10 min) |
| ✅ | POST | /auth/otp/verify | Anyone | `{ email, code }` → `{ token, user }`; creates a student account on first login; 5 wrong tries locks the code (`OTP_INVALID`, `OTP_TOO_MANY_ATTEMPTS`) |
| ⏳ | GET | /auth/sso/start | Anyone | University SSO, if IT gives access |

### Canteens & menu (students)
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | GET | /canteens | Logged in | Active canteens with hours and open/closed status |
| ✅ | GET | /canteens/{canteenId}/menu | Logged in | Published menu with price, stock status and `maxPerOrder` |

### Orders (students)
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | POST | /orders | Student | Place an order (needs `Idempotency-Key` header); holds stock 5 minutes |
| ✅ | GET | /orders?status=active\|history | Student | My active / past orders |
| ✅ | GET | /orders/{orderId} | Student (own) | Order, items, payment, token, status history |
| ✅ | POST | /orders/{orderId}/cancel | Student (own) | Cancel while PENDING_PAYMENT (not under review) or CONFIRMED; paid → refund `APPROVED` (`CANNOT_CANCEL`, `PAYMENT_UNDER_REVIEW`) |

### Payments
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | POST | /orders/{orderId}/payment | Student (own) | Start payment. With `UPI_QR` returns the UPI link + QR details |
| ✅ | POST | /orders/{orderId}/payment/submitted | Student (own) | `{ utr }` UPI: the 12-digit transaction ID is required and can be used only once |
| ✅ | GET | /orders/{orderId}/payment-status | Student (own) | Poll payment and order status |
| ✅ | POST | /payments/webhook | Gateway only | Razorpay-format signed webhook (used with `RAZORPAY` / `FAKE`) |
| ✅ | POST | /dev/fake-gateway/pay | Student, dev only | Test gateway: simulate success or failure |

### Canteen Portal: orders, payments, tokens
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | GET | /admin/canteens/{canteenId}/orders?view=verify\|new\|preparing\|ready\|done | Canteen admin/staff | Order queue + counts per tab |
| ✅ | POST | /admin/payments/{paymentId}/verify | Canteen admin/staff | Confirm (`approve: true`) or reject a UPI payment |
| ✅ | PATCH | /admin/orders/{orderId}/status | Canteen admin/staff | CONFIRMED → PREPARING → READY |
| ✅ | POST | /admin/canteens/{canteenId}/tokens/validate | Canteen admin/staff | Check a token ("42", "SOU-0042") or QR value |
| ✅ | POST | /admin/canteens/{canteenId}/tokens/collect | Canteen admin/staff | Hand over: works exactly once |
| ✅ | POST | /admin/orders/{orderId}/cancel | Canteen admin | `{ reason }` cancel a CONFIRMED/PREPARING order; refund created; student notified |
| ✅ | GET | /admin/canteens/{canteenId}/refunds?status=open\|done | Canteen admin/staff | Refunds to send / sent |
| ✅ | POST | /admin/refunds/{refundId}/complete | Canteen admin | Mark a refund as sent back (UPI) |

### Canteen Portal: menu, stock, settings
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | GET | /admin/canteens/{canteenId}/menu-items | Canteen admin/staff | All items incl. drafts/archived, categories, canteen settings |
| ✅ | POST | /admin/canteens/{canteenId}/categories | Canteen admin | Add a category |
| ✅ | POST | /admin/canteens/{canteenId}/menu-items | Canteen admin | Add an item (with starting stock) |
| ✅ | PATCH | /admin/canteens/{canteenId}/menu-items/{itemId} | Canteen admin | Edit, publish/hide (`status`), archive |
| ✅ | PATCH | /admin/canteens/{canteenId}/inventory/{itemId} | Canteen admin/staff | Plates left, available/sold out, pause |
| ✅ | PATCH | /admin/canteens/{canteenId}/settings | Canteen admin | Opening hours, pause all orders, UPI ID |
| ✅ | PUT | /admin/canteens/{canteenId}/menu-items/{itemId}/image | Canteen admin | Upload photo (raw JPEG/PNG/WebP body, max 2 MB; browser shrinks to 800px). Served at `/uploads/menu/…` |
| ✅ | DELETE | /admin/canteens/{canteenId}/menu-items/{itemId}/image | Canteen admin | Remove photo |

### Canteen Portal: team and reports (admins)
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | GET | /admin/canteens/{canteenId}/team | Canteen admin | Team members with role and last login |
| ✅ | POST | /admin/canteens/{canteenId}/team | Canteen admin (staff) / Super Admin (admins) | `{ email, fullName, role }` add someone; they log in with an email code |
| ✅ | DELETE | /admin/canteens/{canteenId}/team/{userId} | Canteen admin / Super Admin | Remove from team and log them out |
| ✅ | GET | /admin/canteens/{canteenId}/reports?from=&to= | Canteen admin | Summary, by day, best sellers, busiest hours (verified payments only) |
| ✅ | GET | /admin/canteens/{canteenId}/reports/orders.csv?from=&to= | Canteen admin | Paid orders as CSV |

### Notifications (students)
| | Method | Path | Who | Purpose |
|---|---|---|---|---|
| ✅ | GET | /notifications | Logged in | Latest 30 + unread count |
| ✅ | GET | /notifications/unread-count | Logged in | For the bell badge |
| ✅ | POST | /notifications/read | Logged in | `{ all: true }` or `{ ids: [...] }` |

### Later (not in Version 1)
⏳ Favourites, feedback, announcements, other canteens.

Super Admin can use every Canteen Portal endpoint for any canteen.

### Rate limits
| Endpoint | Limit |
|---|---|
| POST /auth/login | 10 per minute per email + IP |
| POST /auth/otp/request | 10 per 10 minutes per email + IP (plus 30 s cooldown and 3 codes per 10 min per email) |
| POST /auth/otp/verify | 20 per minute per email + IP (plus 5 wrong tries per code) |
| POST /orders | 15 per minute per login |
| POST /orders/{id}/payment… | 20 per minute per login |
| Token validate/collect | 120 per minute per login |

Over the limit → `429 TOO_MANY_REQUESTS` with a `Retry-After` header.

## Detailed examples: main student flow

### 1. List canteens
`GET /canteens`

Response 200:
```json
{
  "data": [
    {
      "id": 1,
      "code": "SOU",
      "name": "South Canteen",
      "opensAt": "08:00",
      "closesAt": "18:00",
      "isOpenNow": true,
      "acceptingOrders": true,
      "uncollectedPolicy": "TBC by Research"
    }
  ]
}
```

### 2. Get a canteen's menu
`GET /canteens/1/menu`

Response 200:
```json
{
  "canteen": { "id": 1, "code": "SOU", "name": "South Canteen" },
  "categories": [
    {
      "id": 2,
      "name": "Meals",
      "items": [
        {
          "id": 4,
          "name": "Chicken Biryani",
          "description": "With raita",
          "imageUrl": null,
          "pricePaise": 13000,
          "isVeg": false,
          "stockStatus": "LOW_STOCK",
          "quantityLeft": 3,
          "maxPerOrder": 5
        }
      ]
    }
  ]
}
```
`stockStatus` is one of `AVAILABLE`, `LOW_STOCK` or `SOLD_OUT`.
`quantityLeft` is `null` for items that don't track quantity.
`maxPerOrder` is the most a student can order of this item in one order (default 5, set by the canteen admin).
Frontend should re-fetch the menu every 15 seconds while it's open.

### 3. Create an order (checkout)
`POST /orders`

Headers:
```
Authorization: Bearer <token>
Idempotency-Key: 3f1c9a2e-7b4d-4e8a-9c1f-2a6b5d8e0f11
```
Frontend creates a new random Idempotency-Key for each checkout attempt and **reuses the same key if the request is retried** (e.g. a double-click or network retry). The backend then returns the same order instead of creating a duplicate.

Request:
```json
{
  "canteenId": 1,
  "items": [
    { "menuItemId": 4, "quantity": 2, "expectedPricePaise": 13000 },
    { "menuItemId": 6, "quantity": 1, "expectedPricePaise": 2000 }
  ]
}
```
The backend ignores the frontend's prices for billing. It uses `expectedPricePaise` only to detect price changes.

Response 201:
```json
{
  "orderId": "8b0c2f4e-1a3d-4c5b-9e7f-0d2a6c8b4e1f",
  "status": "PENDING_PAYMENT",
  "canteen": { "id": 1, "code": "SOU", "name": "South Canteen" },
  "items": [
    { "menuItemId": 4, "name": "Chicken Biryani", "unitPricePaise": 13000, "quantity": 2, "lineTotalPaise": 26000 },
    { "menuItemId": 6, "name": "Filter Coffee", "unitPricePaise": 2000, "quantity": 1, "lineTotalPaise": 2000 }
  ],
  "totalPaise": 28000,
  "reservationExpiresAt": "2026-12-09T04:35:00Z"
}
```
Stock is held until `reservationExpiresAt` (5 minutes, pending Research confirmation).

Error 409 (sold out):
```json
{
  "error": {
    "code": "ITEM_SOLD_OUT",
    "message": "Only 1 Chicken Biryani left",
    "fields": { "items[0]": { "menuItemId": 4, "available": 1 } }
  }
}
```

Error 409 (price changed):
```json
{
  "error": {
    "code": "PRICE_CHANGED",
    "message": "Some prices have changed. Please review your cart.",
    "fields": { "items[1]": { "menuItemId": 6, "currentPricePaise": 2500 } }
  }
}
```
Rules: all items must be from the same canteen, and quantity must be between 1 and the item's `maxPerOrder` (default 5).

### 4. Start payment
`POST /orders/{orderId}/payment`

Response 200:
```json
{
  "gateway": "RAZORPAY",
  "gatewayOrderId": "order_sandbox_abc123",
  "amountPaise": 28000,
  "currency": "INR",
  "keyId": "rzp_test_xxxxx"
}
```
Frontend opens the gateway checkout with these values. `keyId` is the **public** key; the secret key never leaves the backend.

### 5. Check payment status (after paying)
`GET /orders/{orderId}/payment-status`

Frontend calls this every 2 seconds for up to 60 seconds after the gateway popup closes. **Never show success based on the gateway popup alone.**

Response 200 (still waiting for the webhook):
```json
{ "orderId": "8b0c2f4e-...", "paymentStatus": "PENDING", "orderStatus": "PENDING_PAYMENT" }
```

Response 200 (confirmed):
```json
{
  "orderId": "8b0c2f4e-...",
  "paymentStatus": "CAPTURED",
  "orderStatus": "CONFIRMED",
  "token": { "code": "SOU-0042", "businessDate": "2026-12-09", "qrValue": "c7d1e9..." }
}
```

Response 200 (failed or expired):
```json
{ "orderId": "8b0c2f4e-...", "paymentStatus": "FAILED", "orderStatus": "EXPIRED" }
```

If it's still PENDING after 60 seconds, show "Payment is being verified. Check My Orders." The order will appear there once confirmed.

### 5b. UPI QR payment (Version 1 method, `PAYMENT_GATEWAY=UPI_QR`)
No gateway fees: the student pays South Canteen's UPI ID directly. The order is confirmed **only** after canteen staff see the money in their UPI app.

`POST /orders/{orderId}/payment` response:
```json
{
  "orderId": "8b0c2f4e-...",
  "gateway": "UPI_QR",
  "amountPaise": 8000,
  "upi": {
    "payeeId": "southcanteen@okaxis",
    "payeeName": "South Canteen",
    "amount": "80.00",
    "reference": "CC-8B0C2F4E",
    "link": "upi://pay?pa=southcanteen@okaxis&pn=South%20Canteen&am=80.00&cu=INR&tn=CHRIST%20Canteen%20CC-8B0C2F4E"
  }
}
```
Frontend shows the QR of `link` (and an "Open UPI app" button on phones).

After paying, `POST /orders/{orderId}/payment/submitted` with `{ "utr": "412345678901" }` (required, 12 digits, each used once).
Order stays `PENDING_PAYMENT` with payment `SUBMITTED`; its stock stays held until staff decide.

Staff: `POST /admin/payments/{paymentId}/verify` with `{ "approve": true }` → order `CONFIRMED`, token issued.
Or `{ "approve": false, "reason": "Not received" }` → payment `FAILED`, the student sees the reason and can try again.

Errors: `PAYMENT_UNDER_REVIEW` (already submitted), `UTR_ALREADY_USED`, `PAYMENT_NOT_PENDING`, `ORDER_NOT_PAYABLE`.

### 6. View an order and its token
`GET /orders/{orderId}`

Response 200:
```json
{
  "orderId": "8b0c2f4e-...",
  "status": "READY",
  "canteen": { "id": 1, "code": "SOU", "name": "South Canteen" },
  "items": [
    { "name": "Chicken Biryani", "unitPricePaise": 13000, "quantity": 2, "lineTotalPaise": 26000 },
    { "name": "Filter Coffee", "unitPricePaise": 2000, "quantity": 1, "lineTotalPaise": 2000 }
  ],
  "totalPaise": 28000,
  "payment": { "status": "CAPTURED", "reference": "pay_sandbox_xyz789" },
  "token": { "code": "SOU-0042", "businessDate": "2026-12-09", "qrValue": "c7d1e9..." },
  "statusHistory": [
    { "status": "CONFIRMED", "at": "2026-12-09T04:31:10Z" },
    { "status": "PREPARING", "at": "2026-12-09T04:33:00Z" },
    { "status": "READY", "at": "2026-12-09T04:41:25Z" }
  ],
  "createdAt": "2026-12-09T04:30:00Z"
}
```
A student can only open their own orders; anyone else gets 404.

---

## Detailed examples: canteen side

### 7. Incoming order queue
`GET /admin/canteens/1/orders?view=new` (tabs: `verify`, `new`, `preparing`, `ready`, `done`) or `?search=SOU-0042`

All filters are optional. A Canteen Admin/Staff can only use their own `canteenId`; any other canteen returns 403.

Response 200:
```json
{
  "data": [
    {
      "orderId": "8b0c2f4e-...",
      "tokenCode": "SOU-0042",
      "status": "CONFIRMED",
      "studentName": "Test Student One",
      "items": [
        { "name": "Chicken Biryani", "quantity": 2 },
        { "name": "Filter Coffee", "quantity": 1 }
      ],
      "totalPaise": 28000,
      "paymentStatus": "CAPTURED",
      "createdAt": "2026-12-09T04:30:00Z"
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```
Only paid orders appear here. PENDING_PAYMENT orders are never shown to the canteen.
Frontend should re-fetch the queue every 10 seconds.

### 8. Update order status
`PATCH /admin/orders/{orderId}/status`

Request:
```json
{ "status": "READY", "note": "optional" }
```

Response 200:
```json
{ "orderId": "8b0c2f4e-...", "status": "READY", "updatedAt": "2026-12-09T04:41:25Z" }
```
Moving to READY sends the student an "Order ready" notification.

Error 409:
```json
{
  "error": {
    "code": "INVALID_STATUS_CHANGE",
    "message": "Cannot change status from READY to PREPARING",
    "fields": {}
  }
}
```

### 9. Validate a token (before handing over food)
`POST /admin/canteens/1/tokens/validate`

Request (staff type the token code, or scan the QR):
```json
{ "tokenCode": "SOU-0042" }
```
or
```json
{ "qrValue": "c7d1e9..." }
```

Response 200:
```json
{
  "valid": true,
  "orderId": "8b0c2f4e-...",
  "tokenCode": "SOU-0042",
  "businessDate": "2026-12-09",
  "status": "READY",
  "studentName": "Test Student One",
  "items": [
    { "name": "Chicken Biryani", "quantity": 2 },
    { "name": "Filter Coffee", "quantity": 1 }
  ],
  "canCollect": true
}
```
`canCollect` is false if the order isn't READY, belongs to another canteen or another day, or was already collected. In that case the response includes a `reason`, e.g. `"ALREADY_COLLECTED"`.
Token codes typed by hand are checked against **today's** tokens only.

### 10. Mark collected
`POST /admin/canteens/1/tokens/collect`

Request:
```json
{ "orderId": "8b0c2f4e-..." }
```

Response 200:
```json
{ "orderId": "8b0c2f4e-...", "status": "COLLECTED", "collectedAt": "2026-12-09T04:45:02Z" }
```

Error 409 (second attempt):
```json
{
  "error": {
    "code": "ALREADY_COLLECTED",
    "message": "This order was collected at 10:15 AM",
    "fields": {}
  }
}
```
Collection works exactly once, even if two staff press the button at the same moment.

---

## Payment webhook (backend only, not for Frontend)
`POST /payments/webhook`

- Called only by the payment gateway, never by the browser.
- The backend checks the gateway's signature header using the webhook secret. Invalid signature → 400, nothing processed.
- Each event is stored once using the gateway's event ID. A repeated event returns 200 and is ignored.
- On a successful payment the backend checks the amount, currency and gateway order ID against our order, then in **one transaction**: marks the payment CAPTURED → order CONFIRMED → reserved stock becomes sold → issues the token.
- On failure: payment FAILED → order EXPIRED → reserved stock released.
- Always responds 200 quickly once the event is safely recorded, so the gateway doesn't keep retrying.

---

## Order status rules

| From | Allowed next status | Who |
|---|---|---|
| PENDING_PAYMENT | CONFIRMED | System (verified payment) |
| PENDING_PAYMENT | EXPIRED | System (payment window ended or payment failed) |
| CONFIRMED | PREPARING | Canteen Admin/Staff |
| CONFIRMED | CANCELLED | Student request or Canteen Admin; refund approved by Canteen Admin |
| PREPARING | READY | Canteen Admin/Staff |
| READY | COLLECTED | Canteen Admin/Staff (token validation) |
| READY / PREPARING | UNCOLLECTED | System after closing time (or READY past the category's holding time). Reminder 30 min before closing. No automatic refund. |
| CONFIRMED | CANCELLED | System at closing if never started → refund |
| PREPARING | CANCELLED | Canteen admin with a reason → refund |

COLLECTED, CANCELLED, EXPIRED and UNCOLLECTED are final; no further changes are allowed.
Every change is saved in the order's status history with who made it and when.

---

## Test accounts (local / staging)

| Email | Role | Canteen |
|---|---|---|
| student1@test.christuniversity.in | Student | – |
| student2@test.christuniversity.in | Student | – |
| superadmin@test.christuniversity.in | Super Admin | All |
| admin.south@test.christuniversity.in | Canteen Admin | South |
| admin.north@test.christuniversity.in | Canteen Admin | North |
| admin.kns@test.christuniversity.in | Canteen Admin | KNS |
| admin.mba@test.christuniversity.in | Canteen Admin | MBA |
| staff.south@test.christuniversity.in | Canteen Staff | South |

---

## Change log
- 9 Dec 2026: v1 draft created (rules, endpoint list, student flow, canteen flow, webhook, status rules).
- 14 Dec 2026: v1.1 updated from Research: email OTP login endpoints, per-item limit (default 5), canteen hours editable by admin, cancellation and refund rules, uncollected-order rule, refund disputes to Super Admin.
- 17 Dec 2026: v1.2. Updated to match the built system: UPI QR payments with staff verification, Canteen Portal endpoints (queue views, verify, menu/stock/settings), rate limits, South Canteen only. Planned items marked ⏳.
- 17 Dec 2026: v1.3. Email OTP login, student and admin cancellation, refunds, end-of-day rules built.
- 17 Dec 2026: v1.4. Team management, reports + CSV, notifications, menu photos, busy-time (`queue` in menu and order responses: `ordersAhead`, `typicalMinutes`), token QR scanning.
- 17 Dec 2026: v1.4.1. UPI transaction ID (UTR) is required again when submitting a payment.
