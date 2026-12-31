# Namecheap DNS: add one public hostname

General steps for PlacementHub, InternSafar, CMS4PH, or another name on these domains.

This file stores no passwords, keys, or server addresses. Copy the address from an existing working record, or from the private server notes. Do not paste secrets into chat or git.

Written 31 December 2026 from the CMS `competitions.placementhub.online` setup.

## What this does

Namecheap only publishes the name. After the DNS record exists:

1. The name must resolve to the existing server
2. Nginx on that server must have a site for that name
3. HTTPS must be issued for that name only

This file covers the Namecheap part. Nginx and HTTPS are separate server steps.

## Which domain to open

| App | Namecheap domain to Manage | Typical Host field | Leave these alone |
|-----|----------------------------|--------------------|-------------------|
| PlacementHub app | `placementhub.online` | `app` | `@`, `www`, mail records, any other subdomain |
| CMS / competitions | `placementhub.online` | `competitions` | `@`, `www`, `app`, mail records |
| InternSafar | `internSafar.com` | usually `@` for the main site, or `www` if adding that name | mail records, unrelated hosts |
| PlacementHub homepage | `placementhub.online` | `@` and `www` | Do not point these at the EC2 address. They stay on the GitHub Pages homepage |

CMS and PlacementHub share `placementhub.online`. InternSafar is a different Namecheap domain. Opening the wrong domain is the most common mistake.

## Click-path

1. Sign in to Namecheap.
2. Left menu: **Domain List**.
3. Find the correct domain from the table above.
4. Click **MANAGE** on that domain row.
5. Open the **Advanced DNS** tab.
6. Read the existing records before adding anything.
   - For a PlacementHub or CMS subdomain, find the existing **A Record** for `app`. The new subdomain should use that same Value.
   - For InternSafar, find the existing record that already serves the live site.
7. If the Host you need already exists, stop. Do not create a duplicate.
8. Click **Add New Record**.
9. Fill the new row:
   - Type: **A Record**
   - Host: the label only  
     Examples: `app`, `competitions`, `www`  
     Do **not** type the full name such as `app.placementhub.online` or `competitions.placementhub.online`.
   - Value: the existing server address used by the working app record
   - TTL: **Automatic**
10. Click the **green tick** to save. The red X cancels the unsaved row.
11. Confirm every old record is still present and unchanged.

## After save

DNS can take a minute. The first lookup may still say the name does not exist.

From a terminal:

```text
nslookup <full-hostname>
nslookup <a-known-working-name-on-the-same-domain>
```

Examples:

```text
nslookup competitions.placementhub.online
nslookup app.placementhub.online
nslookup placementhub.online
nslookup www.placementhub.online
nslookup internsafar.com
```

Expected:

- The new name answers with the same address as the working app name
- Names you were told not to change still answer as before

If `placementhub.online` or `www.placementhub.online` starts answering with the EC2 address, stop and restore those records. The public homepage must stay on GitHub Pages.

## Isolation rules

- Add one record for the new name only
- Do not edit `@`, `www`, or mail records unless that is the asked task
- Do not change nameservers
- Do not add the same name in a second DNS service
- Do not delete InternSafar, PlacementHub, or CMS records to make room
- After DNS works, add a **new** Nginx site for that name only. Do not edit the other apps' Nginx files
- Certbot must name only the new hostname

## Current public names (31 December 2026)

| Name | Role |
|------|------|
| `placementhub.online` and `www.placementhub.online` | PlacementHub homepage |
| `app.placementhub.online` | PlacementHub app |
| `competitions.placementhub.online` | CMS4PH |
| `internsafar.com` | InternSafar |

## If you are adding a new subdomain later

Use the same click-path. Change only the Host label. Copy the Value from the existing `app` record on `placementhub.online`, or from the existing InternSafar record if the new name belongs on `internSafar.com`.
