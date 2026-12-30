# Consolidated migration register

Verification status is as of 2026-12-30. Nothing in this register has been applied to AWS.

| ID | Module | Change type | AWS current state | Target state | Migration/backfill required | Risk | Dependencies | Verification status |
|----|--------|-------------|-------------------|--------------|-----------------------------|------|--------------|---------------------|
| REG-01 | Platform | Application code change | 2026-12-23 tree; new APIs 404 | Vercel 2026-12-30 tree | Code pack after schema | High | Target decision OQ-1 | Verified HTTP + missing files |
| REG-02 | Database | Database schema migration | Through 119 | 120 drafts | SCH-120 + UUID rewrite | High if skipped | 119 | Verified absent |
| REG-03 | CV review | Database schema migration | No review table | 121 then 122 | SCH-121, SCH-122 | High if order wrong | UUID rewrite | Verified absent |
| REG-04 | CV review | Database schema migration | N/A | Drop `expires_at` | SCH-123 post-deploy | High if early | New code live | Verified not applicable yet |
| REG-05 | Student profile | Mandatory data backfill | 23 non-canonical genders | Canonical + CHECK | BF-124 then SCH-124 | High | Canonical-writing code | Verified counts |
| REG-06 | Certifications | Database schema migration | Table absent | Table present | SCH-125 + UUID rewrite | Medium | Code pack | Verified absent |
| REG-07 | Job preferences | Database schema migration | Four preference columns absent | Nullable columns | SCH-126, 128, 129 | Medium | Code uses hasColumn | Verified absent |
| REG-08 | Not interested | Database schema migration | Table absent | Table present | SCH-127 + UUID rewrite | Medium | Code pack | Verified absent |
| REG-09 | Bulk college registration | Database schema migration | Tables absent | 130–132 | SCH-130/131/132 | High if code first | 119; `xlsx` | Verified absent |
| REG-10 | Help Chat | Mandatory data backfill | 10 active developer rows | All developer rows inactive | BF-HELP | High | New help sources | Verified |
| REG-11 | Accounts | Compatibility issue | 97 users, hashes intact | Same identities | No identity rewrite | High if reset | Dump first | Verified counts |
| REG-12 | Registration | Compatibility issue | 54 unverified + 2 verified pending colleges | Same pending states | Preserve only | High if auto-approved | No mail | Verified |
| REG-13 | Auth | No change required | bcrypt + verified + active | Same gates | None | High if changed | Keep hashes | Source + hash shape |
| REG-14 | Approval timestamp | No change required | Active college/employer timestamps present | Same | None | Low | 119 already applied | Verified |
| REG-15 | Settings | No change required | Missing AI/catalogue namespaces | Built-in fallback | BF-SETTINGS optional | Low | None | Verified keys |
| REG-16 | Login support | Compatibility issue | Table present, 1 row | Keep table | Do not drop | Low | None | Verified AWS-only table |
| REG-17 | UUID | Compatibility issue | `gen_random_uuid()` | Keep | Rewrite 120/125/127 | High if skipped | Server copy | Verified |
| REG-18 | Env | Configuration change | Several target names unset; `CRON_SECRET` set | Approved names added | Config only | High for student create | Owner approval | Verified names |
| REG-19 | Cron | Configuration change | Crontab present; secret set | Keep secret + GET handler | Confirm script uses secret | Medium | New cron route | Script body unverified |
| REG-20 | Build | Infrastructure change | No `xlsx`; 10G disk | Install target lockfile | Network to SheetJS CDN | Medium | Disk check | Verified package.json gap |
| REG-21 | InternSafar | Compatibility issue | Shared RDS, 72 `ip_users` | Unchanged | PH-only dump | Critical | Never whole restore | Verified count |
| REG-22 | Help / security | Confirmed existing defect | PH-SEC-03 open on AWS | Rows inactive | BF-HELP | High | Owner OK to update rows | Verified |
| REG-23 | Developer notes | Configuration change | Password env unset | Set `DEVELOPER_NOTES_PASSWORD` | Config | Medium | New code | Verified unset |
| REG-24 | AI features | Configuration change | DeepSeek and notice names unset | Set if AI is wanted | Config | Low for login | Owner approval | Verified unset |
| REG-25 | Student create | Configuration change | Sandbox password env unset; live code still older | Set env with new code | Config | High after swap | New code | Verified unset; live hardcoded password not re-printed |
| REG-26 | Skill Insights | Application code change | Absent | Read-only pages | Code only | Low | Target pack | Verified 404 |
| REG-27 | Outcomes / alumni | Application code change | Older labels/scope | Current labels and alumni guards | Code only | Low on current AWS history | Target pack | Source |
| REG-28 | Gender writers | Application code change | Old forms may write `Male` | Canonical writes | Code before 124 | High | REG-05 | Source |
| REG-29 | Shared vs AWS data | Business decision required | Separate datasets | Keep separate | Do not copy Vercel rows | High if copied | Owner | Verified different counts |
| REG-30 | Target tree | Business decision required | AWS behind Vercel and GitHub | Choose Vercel follow-up or GitHub | Pack decision | High | OQ-1 | Verified GitHub/working-tree split |
| REG-31 | Rehearsal | Infrastructure change | No isolated AWS-copy environment recorded | Restore PH dump to isolated PG 18 | Later, with approval | High if skipped | Dump | Unverified environment |
| REG-32 | Signed-in AWS test | Regression risk | Not run | Genuine-account smoke after upgrade | Test plan | High if skipped | Genuine account | Unverified |
| REG-33 | `login_support` persist | No change required | AWS table present | Keep | None | Low | 061 already on AWS | Verified |
| REG-34 | Preference NULLs | No change required | Columns absent | NULL after add | No fill | Low | SCH-126/128/129 | Source |
| REG-35 | Core accounts | Compatibility issue | Present; not inspected by sign-in | Leave untouched | None | High if used in tests | Testing rules | Recorded rule |

Cross-references: schema IDs in [Schema Difference Register.md](Schema%20Difference%20Register.md); backfill IDs in [Backfill Register.md](Backfill%20Register.md); open questions in [Open Questions.md](Open%20Questions.md).
