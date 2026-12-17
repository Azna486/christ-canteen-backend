# Demo script (about 3–4 minutes)

## Before the demo (5 minutes earlier)
1. Start PostgreSQL: `brew services start postgresql@16`
2. Fresh data: `npm run db:reset` (in `CanteenBackend`)
3. Terminal 1: `npm run dev` · Terminal 2: `cd frontend` then `npm run dev`
4. Browser window 1 (narrow, like a phone; or use Chrome's phone view with Cmd + Option + I, then the phone icon): http://localhost:5173/
5. Browser window 2 (normal size, or an incognito window): http://localhost:5173/canteen/
6. Optional proof: terminal 3 ready with `npm test`

## The demo

**1. The problem (15 sec)**
"Students lose their break standing in the canteen queue. This lets them pre-order from South Canteen, pay by UPI, and just collect with a token."

**2. Student orders (45 sec), window 1**
- Log in as **Student** → lands straight on South Canteen's live menu.
- Point out: veg/non-veg marks, "Only 3 left" on Chicken Biryani, Lime Soda "Sold out".
- Add 2 Masala Dosa + 1 Filter Coffee → **View cart** → **Place order**.
- "The backend checked prices and stock and is now holding these plates for 5 minutes." (Point at the countdown.)

**3. Student pays (30 sec)**
- **Pay** → UPI QR with the exact amount and order note; on a phone it's an "Open UPI app" button.
- Tap **I've paid** → "Payment submitted. The canteen is checking it."
- "There are no gateway fees: money goes straight to the canteen's UPI ID."

**4. Canteen confirms (45 sec), window 2**
- Log in as **South Canteen admin** → **To verify** shows the order with the amount and note to find in the UPI app.
- **Received, confirm** → it moves to **New** with token **SOU-0001**.
- Switch to window 1: the student now sees the token.
- Window 2: **Start preparing** → **Mark ready**. Window 1 shows "Ready to collect".

**5. Collection (20 sec), window 2**
- Type **1** in the token box → **Check** → **Hand over**.
- Check again → "Already collected. Do not hand over again."

**6. Menu & stock (20 sec), window 2**
- **Menu & stock**: tap **+5** on a dish, flip Samosa to **Sold out** → refresh the student menu to show it.
- "Staff can update stock; only the admin can change prices and hours."

**7. Why it's reliable (20 sec)**
- Run `npm test` (or just say it): "14 automatic checks, including 2 students racing for the last plate (only one gets it), double-taps not creating duplicate orders, and a token being handed over only once."

## Likely questions
- **What if two students order the last item at the same time?** The database locks the stock row; exactly one succeeds. This is tested.
- **What if a student taps "I've paid" without paying?** Nothing happens until staff see the money. No token is issued before that.
- **What if a student doesn't pay?** After 5 minutes the order expires and the plates go back on the menu automatically.
- **Why not Razorpay?** It costs about 2% + GST per order and needs a merchant account in the university's name. The code supports it; switching is one setting.
- **Other canteens?** Built in; switched off for Version 1. Turning one on is a single database update.
- **What's left before real use?** University approval for payments, South Canteen's real UPI ID, real student login (SSO or email OTP), and hosting with HTTPS. See the checklist in the README.
