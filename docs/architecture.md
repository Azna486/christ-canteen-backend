# System Architecture (Version 1)

```mermaid
flowchart LR
    S[Student: phone] --> SA[Student app /]
    C[Canteen admin & staff: counter tablet] --> CP[Canteen Portal /canteen/]

    SA -- HTTPS / REST --> BE
    CP -- HTTPS / REST --> BE

    subgraph BE[Backend: Node.js + Express]
        AUTH[Auth & roles]
        MENU[Menu, stock, settings]
        ORD[Orders & stock holds]
        PAY[Payments: UPI QR / Razorpay]
        LIFE[Order queue & status]
        TOK[Tokens & hand-over]
        JOBS[Background: expire unpaid orders]
    end

    BE --> DB[(PostgreSQL)]
    S -. pays by UPI app .-> UPI[South Canteen UPI account]
    C -. checks payments .-> UPI
```

## How an order flows (UPI QR, Version 1)
1. Student logs in and sees South Canteen's live menu.
2. Places an order: the backend checks prices, stock and limits, and holds the stock for 5 minutes.
3. Student pays the canteen's UPI ID and taps "I've paid". The hold continues while staff check.
4. Staff find the payment in the canteen's UPI app and confirm it in the Portal. The order is confirmed and a unique token (SOU-0001…) is issued.
5. Staff: Preparing → Ready. The student sees "Ready to collect".
6. Student shows the token; staff hand over. It works once only.
7. Unpaid orders expire after 5 minutes and their stock is released automatically.

## Key rules
- The backend is the source of truth for prices, stock, payments and tokens.
- Neither app creates tokens or confirms payments by itself.
- Each canteen admin/staff can only access their own canteen's data.
- Version 1 runs at South Canteen only; other canteens can be switched on later.

## Database
See the ER diagram: ![ER Diagram](er-diagram.png)
