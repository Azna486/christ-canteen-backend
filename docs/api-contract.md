# CHRIST Canteen: Backend API Contract (v1 draft)

Owner: Azna (Backend Coordinator)
Status: DRAFT v1.1 (updated with Research preliminary requirements), for review by Frontend, UI/UX, Research and Testing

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

### Auth (Member B)
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | /auth/otp/request | Anyone | Send a login OTP to a verified CHRIST email |
| POST | /auth/otp/verify | Anyone | Check the OTP and log in (returns a token) |
| GET | /auth/sso/start | Anyone | Start university SSO login (only if IT gives access) |
| POST | /auth/login | Dev/test only | Test login with seed accounts (disabled in production) |
| POST | /auth/logout | Logged in | Log out |
| GET | /auth/me | Logged in | My profile, roles and canteens |

### Canteens & menu: student side (Member A)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /canteens | Student | List the 4 canteens with hours and open/closed status |
| GET | /canteens/{canteenId}/menu | Student | Published menu with price and stock status |

### Menu & inventory: admin side (Member A)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /admin/canteens/{canteenId}/menu-items | Canteen Admin | All items, including drafts |
| POST | /admin/canteens/{canteenId}/menu-items | Canteen Admin | Add an item |
| PATCH | /admin/canteens/{canteenId}/menu-items/{itemId} | Canteen Admin | Edit name, price, category, schedule |
| POST | /admin/canteens/{canteenId}/menu-items/{itemId}/publish | Canteen Admin | Publish or unpublish |
| PATCH | /admin/canteens/{canteenId}/inventory/{itemId} | Canteen Admin/Staff | Update stock, availability, pause |
| PATCH | /admin/canteens/{canteenId}/settings | Canteen Admin | Update operating hours and accepting-orders switch |
| POST | /admin/canteens/{canteenId}/images | Canteen Admin | Upload an item image |

### Checkout & orders: student side (Member A + Member B)
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | /orders | Student | Create an order from the cart (needs an Idempotency-Key header) |
| GET | /orders/{orderId} | Student (own) | Order details, status and token |
| GET | /orders?status=active | Student | My active orders |
| GET | /orders?status=history | Student | My past orders |

### Payments (Azna)
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | /orders/{orderId}/payment | Student (own) | Start payment and get the gateway checkout details |
| GET | /orders/{orderId}/payment-status | Student (own) | Poll after paying: PENDING, CONFIRMED or FAILED |
| POST | /payments/webhook | Gateway only | Gateway sends the payment result (signature checked) |
| POST | /orders/{orderId}/cancel | Student (own) | Request cancellation (only before Preparing) |
| POST | /admin/orders/{orderId}/refunds | Canteen Admin | Approve a refund (to the original payment method) |
| POST | /superadmin/refunds/{refundId}/resolve | Super Admin | Resolve a disputed refund |

### Order queue & tokens: canteen side (Member B + Member A)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /admin/canteens/{canteenId}/orders | Canteen Admin/Staff | Incoming orders (filter by status, search by token) |
| PATCH | /admin/orders/{orderId}/status | Canteen Admin/Staff | Preparing → Ready → Collected |
| POST | /admin/canteens/{canteenId}/tokens/validate | Canteen Admin/Staff | Check a token or QR before handing over food |
| POST | /admin/canteens/{canteenId}/tokens/collect | Canteen Admin/Staff | Mark collected (works once only) |

### Notifications (Member B)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /notifications | Logged in | My notifications (e.g. "Order ready") |

### Admin & reports (Member B)
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /admin/canteens/{canteenId}/dashboard | Canteen Admin | Today's counts and low-stock alerts |
| GET | /admin/canteens/{canteenId}/reports?period=daily | Canteen Admin | Sales summary |
| GET | /superadmin/overview | Super Admin | All 4 canteens summary |
| GET/POST/PATCH | /superadmin/users | Super Admin | Manage canteen accounts and roles |
| GET | /superadmin/audit-logs | Super Admin | Audit trail |

---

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
`GET /admin/canteens/1/orders?status=CONFIRMED,PREPARING,READY&search=SOU-0042&page=1&limit=20`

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
| READY | UNCOLLECTED | System after closing time, or when the category's holding time runs out. Reminder sent before closing. No automatic refund. |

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
