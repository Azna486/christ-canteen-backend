# Backend: Open Questions for Research

Owner: Azna (Backend Coordinator)
Date: 1 Dec 2026

Until Research answers, Backend builds with the **Current assumption** column. Nothing here is final.

| # | Question | Current assumption | Answer | Status |
|---|----------|--------------------|--------|--------|
| 1 | How will students log in? University SSO, or verified university email + OTP/password? | University SSO (test login during development) | | Open |
| 2 | Which payment gateway has the university approved (Razorpay, PayU, other)? | Razorpay (sandbox) | | Open |
| 3 | Does each canteen track exact quantities, or only Available/Unavailable? | Can be set per item | | Open |
| 4 | How long should stock be held while a student pays? | 5 minutes | | Open |
| 5 | Can students cancel? Up to which stage? Who approves refunds? | Only before Preparing; canteen admin approves | | Open |
| 6 | What happens to orders not collected by closing time? | Marked UNCOLLECTED, no refund | | Open |
| 7 | Should token numbers restart every day for each canteen? | Yes, daily reset (e.g. SOU-0001) | | Open |
| 8 | What are the opening and closing hours of each canteen? | 8:00 AM to 6:00 PM for all four | | Open |
| 9 | Is there a maximum quantity per item per order? | 20 | | Open |
| 10 | Are Favourites, Feedback and Announcements in Version 1? | Not yet decided | | Open |

## Change log
- 1 Dec 2026: First version of schema and assumptions created.
