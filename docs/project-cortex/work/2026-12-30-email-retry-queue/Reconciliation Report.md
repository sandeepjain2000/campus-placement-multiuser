# Missed email reconciliation report

Generated read-only on 2026-12-30 08:52 UTC. **Nothing in this report was sent or queued.**

## Shared database (local + Vercel)

No earlier important emails were missed.

## AWS

33 important emails were missed (33 attempts), all registration verification emails skipped on 2026-12-29 because the daily limit was reached.

| Outcome | Count |
|---|---|
| Still needed | 33 |
| Needs review | 0 |
| Already completed | 0 |
| No longer needed | 0 |

No password reset, approval, enrollment key or welcome emails were missed. Also skipped that day: 33 `registration_received` and 33 `registration_pending_superadmin`. These are low-priority notices.

## Suggested action

Use **Resend verification email** in **Onboard colleges & employers**. It issues a fresh 48-hour link. The daily limit is still 30, so resending all 33 on one day queues the overflow. Raise `SMTP_DAILY_SEND_LIMIT` first or spread them over two days.

Recipient addresses are left out of this file. The live list, with addresses, is under **Email Logs → Previously missed emails** on AWS, or `node scripts/mail-reconciliation-report.js`. Check it again before acting.

## Colleges

| # | College | Missed (UTC) | Outcome |
|---|---|---|---|
| 1 | Madhab Choudhury College | 2026-12-29 07:10 | Still needed |
| 2 | Mangaldai College | 2026-12-29 07:09 | Still needed |
| 3 | Mayang Anchalik College | 2026-12-29 07:09 | Still needed |
| 4 | Mazbat College | 2026-12-29 07:08 | Still needed |
| 5 | NEF College | 2026-12-29 07:07 | Still needed |
| 6 | Nilachal College of Allied Health Sciences | 2026-12-29 07:07 | Still needed |
| 7 | Nalbari Law College | 2026-12-29 07:06 | Still needed |
| 8 | Pandit Deendayal Upadhyaya Adarsha Mahavidyalaya, Tulungia | 2026-12-29 07:04 | Still needed |
| 9 | Pratiksha Institute of Allied Health Sciences | 2026-12-29 07:03 | Still needed |
| 10 | Pandit Deendayal Upadhyaya Adarsha Mahavidyalaya, Amjonga | 2026-12-29 07:01 | Still needed |
| 11 | Pub-Kamrup College | 2026-12-29 07:00 | Still needed |
| 12 | R.K. Nagar College | 2026-12-29 06:59 | Still needed |
| 13 | St. Ann's College | 2026-12-29 06:56 | Still needed |
| 14 | South Salmara College | 2026-12-29 06:55 | Still needed |
| 15 | Swahid Smriti Mahavidyalaya | 2026-12-29 06:54 | Still needed |
| 16 | APSAM College of Education | 2026-12-29 06:51 | Still needed |
| 17 | Aryaman College of Higher Studies | 2026-12-29 06:50 | Still needed |
| 18 | Amaltas College of Education | 2026-12-29 06:49 | Still needed |
| 19 | Bradford International Business School | 2026-12-29 06:48 | Still needed |
| 20 | Bihar College of Pharmacy | 2026-12-29 06:48 | Still needed |
| 21 | Chanakya Foundation | 2026-12-29 06:46 | Still needed |
| 22 | Chaitanya College of Management and Technology | 2026-12-29 06:43 | Still needed |
| 23 | Pimpri Chinchwad University | 2026-12-29 05:53 | Still needed |
| 24 | Adamas University | 2026-12-29 05:52 | Still needed |
| 25 | Muffakham Jah College of Engineering and Technology (MJ College) | 2026-12-29 05:51 | Still needed |
| 26 | Galgotias University | 2026-12-29 05:50 | Still needed |
| 27 | Babu Banarasi Das University | 2026-12-29 05:49 | Still needed |
| 28 | Central University of Jharkhand | 2026-12-29 05:48 | Still needed |
| 29 | NIT Mizoram | 2026-12-29 05:47 | Still needed |
| 30 | IIIT Bhopal | 2026-12-29 05:47 | Still needed |
| 31 | JB Institute of Technology | 2026-12-29 05:46 | Still needed |
| 32 | KLE BBA, Gokak | 2026-12-29 05:45 | Still needed |
| 33 | IMI Bhubaneswar | 2026-12-29 05:43 | Still needed |
