# Open questions and assessment limitations

No AWS implementation starts until the owner answers the decision items.

## Decisions required

| ID | Question | Why it matters | Recommendation |
|----|----------|----------------|----------------|
| OQ-1 | Is the AWS target the Vercel 2026-12-30 working tree, including Bulk College Registration follow-up and migrations 131/132, or GitHub `fafb41e`? | GitHub is behind Vercel | Use the Vercel tree so AWS matches the current demo host |
| OQ-2 | Should Bulk College Registration be included in the first AWS catch-up, or deferred? | Adds tables, `xlsx`, and a mail-sending Super Admin tool | Include schema with the pack; do not run a bulk send during cutover |
| OQ-3 | Should AI features be enabled on AWS in the same pack? | Needs `DEEPSEEK_API_KEY` and notice versions | Ship code with AI off until the owner sets the names |
| OQ-4 | Approve BF-HELP (`is_active = false` on 10 developer help rows) as part of the AWS pack? | Confirmed leak | Yes |
| OQ-5 | Approve BF-124 gender rewrite after the code swap? | Mandatory for the CHECK | Yes, after a fresh preview |
| OQ-6 | Which genuine AWS account may be used for signed-in verification? | Core accounts must stay unused | Owner names one genuine account |
| OQ-7 | Is a short write pause acceptable at cutover? | 53 users were created after 23 December | Prefer a short pause or a dump immediately before schema work |
| OQ-8 | Where should the isolated rehearsal database run? | Need PostgreSQL 18 and no production writes | Isolated copy, not the live RDS |
| OQ-9 | May old AWS rollback folders be pruned if disk is tight? | 10G free; two PH rollbacks remain | Ask at push time; keep the newest rollback |
| OQ-10 | After upgrade, should the 54 pending college registrations be reviewed for failed verification mail? | They cannot sign in until verified | Review later with the normal resend path; do not auto-verify |

## Limitations

Verified in this assessment:

- AWS host process, Node version, disk, env **names**, migration files on disk, live schema, account-state counts, gender values, help-row activity, InternSafar user count
- Shared-database schema and account-state counts
- Signed-out HTTP on AWS and Vercel
- Local git identity and working-tree split from GitHub

Not verified:

- Signed-in AWS or Vercel sessions
- Password-reset mail path
- S3 object inventory beyond one AWS CV URL shape
- RDS backup retention and PITR
- Nginx certificate expiry
- Full contents of the Placement Hub cron wrapper. This assessment confirmed the file exists and that it mentions `CRON_SECRET`, `semester-rollover` and `curl`; it did not print the script
- Full file-hash comparison of every live AWS source file
- Vercel environment values
- Whether the 54 pending AWS college registrations received their verification messages
- Live Help Chat answers (not queried, to avoid treating production Help Chat as a test harness)

The assessment is complete enough to plan. It is not a claim that production cutover has been rehearsed.
