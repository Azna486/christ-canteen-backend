# System Architecture

```mermaid
flowchart LR
    S[Student - phone browser] --> FE[React Frontend]
    A[Canteen Admin / Staff] --> FE
    SA[Super Admin] --> FE

    FE -- HTTPS / REST API --> BE

    subgraph BE[Backend - Node.js + Express]
        AUTH[Auth and Roles - Member B]
        MENU[Menu and Inventory - Member A]
        ORD[Cart and Checkout - Member A]
        PAY[Payments and Webhooks - Azna]
        TOK[Tokens - Member A]
        LIFE[Order Lifecycle and Notifications - Member B]
        ADM[Admin, Reports and Audit - Member B]
    end

    BE --> DB[(PostgreSQL Database)]
    PAY <--> GW[Payment Gateway - Razorpay sandbox]
```

## How an order flows
1. Student logs in (Auth) and picks a canteen.
2. Frontend loads the live menu (Menu and Inventory).
3. Student checks out: the backend checks prices and stock, creates the order and holds the stock (Checkout).
4. Student pays: the backend creates the payment with the gateway (Payments).
5. The gateway sends a webhook: the backend verifies it, confirms the order and issues a unique token (Payments → Checkout → Tokens).
6. Canteen staff update the status: Preparing → Ready → Collected (Lifecycle).
7. The student shows the token, and staff mark it collected once.

## Key rules
- The backend is the source of truth for prices, stock, payments and tokens.
- The frontend never creates tokens or confirms payments.
- Each canteen admin can only access their own canteen's data.

## Database
See the ER diagram: ![ER Diagram](er-diagram.png)
