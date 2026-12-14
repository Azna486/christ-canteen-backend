# Backend: Open Questions for Research

Owner: Azna (Backend Coordinator)
Asked: 1 Dec 2026 · Preliminary answers received: 14 Dec 2026

| # | Question | Research answer (14 Dec) | What Backend does | Status |
|---|----------|--------------------------|-------------------|--------|
| 1 | Student login method | College SSO if university IT gives access; otherwise verified CHRIST email + OTP. Register number alone is not allowed. | Build email + OTP now (table `email_otps`, migration 003). Add SSO later if IT agrees. Test login stays for development only. | Answered |
| 2 | Payment gateway | "Google Pay" recommended; final choice needs university approval. | Keep Razorpay sandbox for development. Google Pay is a UPI app, not a gateway with a merchant API for verification, webhooks and refunds. Gateways like Razorpay, PayU or Cashfree accept Google Pay UPI. Asked Research to confirm. | Needs clarification |
| 3 | Canteen opening/closing hours | Pending for all 4 canteens. Must be editable by each canteen admin. | Keep 8 AM–6 PM placeholder. Add admin endpoint to edit hours (`canteens.opens_at/closes_at` already exist). | Partly answered |
| 4 | Stock model | Support both exact quantity and available/unavailable. Admins update manually. No overselling. | Already supported (`stock_mode`, `inventory` checks). No change. | Answered, matches |
| 5 | Payment hold time | 5 minutes; release on failure or expiry. Preparation only after verified payment. | Matches current design. No change. | Answered, matches |
| 6 | Cancellation and refunds | Students can cancel before preparation starts. Canteen admin approves refunds, Super Admin handles disputes. Refund to original payment method. | Matches. Added `DISPUTED` refund status (migration 003) and dispute endpoint. | Answered |
| 7 | Uncollected orders | Reminder before closing. Mark uncollected after closing. No automatic refund. Holding time depends on food category. | Added `max_hold_minutes` per category (migration 003). Reminder notification job (Member B). | Answered |
| 8 | Token number reset | Not answered. | Keep daily reset per canteen (SOU-0001). | Open |
| 9 | Max quantity per item | Default 5; canteen admin can set per item. | Added `max_per_order` per item, default 5, max 20 (migration 003). | Answered |
| 10 | Favourites, Feedback, Announcements in V1 | Not answered. | Not building yet. | Open |

## Still waiting on Research
- Canteen hours for South, North, KNS and MBA
- Clarify payment gateway (Google Pay vs a gateway such as Razorpay/PayU/Cashfree)
- Token reset rule (#8)
- Favourites / Feedback / Announcements scope (#10)
- Holding time per food category (#7), once food safety requirements are known
- Whether university IT will give SSO access (#1)

## Change log
- 1 Dec 2026: Questions and assumptions created.
- 14 Dec 2026: Research preliminary answers recorded. Migration 003 added.
