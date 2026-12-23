# OHGS Hardware

Release **v51-notification-fix**. The artwork appears directly on Home, Offers, Gallery and the relevant product pages, without an update announcement or extra promotional labels. The build rejects older announcement text. HTML revalidates when opened and shared assets use a new release URL.

The existing English/Kiswahili content, saved light/dark modes, responsive pictures, seven Home video placements and all media are preserved.

## Deploy this repository

This repository is the source of truth. In Vercel, import it or connect the intended project to `scbernard004-del/OhgsHardwareDec2026`, production branch `main`. Use Framework **Other**, root `./`, build `npm run build`, output `dist`, default install command. After deployment, `/version-check.txt` must show **v51-notification-fix**. `/deploy-test` checks 33 video/poster files and 23 artwork/product files.

For a separate GitHub repository, copy or import this current repository, including `api`, all root files and the complete `media` tree. Do not use an older downloaded ZIP or flatten media folders. See `START_HERE.txt`.

## Owner alerts

The existing SMTP email handler validates form enquiries and records WhatsApp/call button clicks as enquiries, never completed purchases. It sends to the fixed server-side `NOTIFY_TO_EMAIL` address. The form preserves customer details on failure and offers a prefilled WhatsApp alternative. Duplicate clicks and retry requests are suppressed on a best-effort basis; this is not a durable order ledger.

**Email delivery still requires real SMTP credentials in the intended Vercel project and an inbox test. Automatic SMS and WhatsApp alerts are not implemented or active yet.** The owner needs a provisioned messaging account and approved senders/templates before that integration can be connected. Existing customer WhatsApp and telephone links continue to use **+255 689 528 193**.

Read `NOTIFICATIONS_SETUP.md` for account setup and verification. Keep credentials in Vercel Environment Variables, never GitHub or chat.

## Check locally

```sh
npm ci
npm run qa
npm run build
npm run dev
```

QA covers all 46 pages, responsive media references, bilingual content, theme persistence, the Tanzania day rotation, notification validation/deduplication/failures, and rejection of stale artwork announcements. Test doubles are used for SMTP tests; those tests do not verify real inbox delivery. Earlier named QA reports are historical.
