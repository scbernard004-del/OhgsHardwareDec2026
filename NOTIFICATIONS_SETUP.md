# OHGS notification setup

Owner inbox: **scbernard004@gmail.com**. Receiving phone: **+255 689 528 193**.

The current release maintains the existing SMTP email integration. **Automatic email delivery is unverified until the intended Vercel project has real credentials and a test arrives. Automatic SMS and WhatsApp alerts are not yet connected.** Clicking the customer's WhatsApp link opens a conversation; the customer still has to send the message.

## 1. Activate email in the correct Vercel project

1. Open the Vercel project whose Settings > Domains contains the live OHGS domain. Confirm Settings > Git points to the current repository and branch.
2. In the owner's Google Account, enable 2-Step Verification. If App Passwords is available, create an app password named `OHGS website`. This existing SMTP implementation does not have a Google OAuth sign-in flow. App passwords are unavailable for some accounts; if unavailable, use an existing SMTP provider rather than the normal Google password.
3. In Vercel > Project > Settings > Environment Variables, set the following for Production, and Preview only if you want preview forms to send real alerts:

| Variable | Value |
| --- | --- |
| `NOTIFY_TO_EMAIL` | `scbernard004@gmail.com` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | `scbernard004@gmail.com` |
| `SMTP_FROM` | `scbernard004@gmail.com` |
| `SMTP_PASS` | The generated Google app password, entered directly in Vercel as a sensitive value |

4. Deploy the latest main commit after setting the variables. Never commit the app password or paste it into chat.
5. On the deployed address open `/api/notify`. `channels.email.configured: true` means settings are present; it does not prove inbox delivery. The phone channels should still say `configured: false` in this release.
6. Submit a clearly labelled test enquiry from Contact. Confirm the email reaches the inbox, then select a WhatsApp and call button once each and check their separate enquiry alerts. Check Spam too. A click alert must not say an order was completed.
7. If the request fails, the form keeps the typed details and offers WhatsApp/calling. The browser's local `file://` preview cannot run this server function.

Google instructions: https://support.google.com/accounts/answer/185833
Vercel variables: https://vercel.com/docs/environment-variables

## 2. Create a messaging account for WhatsApp and SMS

Twilio can provide both channels. Start at https://www.twilio.com/try-twilio and create an account in your own name/business, using your own email and verification codes. Production messaging requires a paid account and approvals; review the provider's current charges in its console.

Keep **+255 689 528 193 as the receiving number** for owner alerts and customer contact. Use a separate approved sender for automated WhatsApp messages. This avoids moving the existing customer WhatsApp account just to receive website alerts.

For WhatsApp:

1. In Twilio Console, open the WhatsApp Senders area and choose Create new sender. Follow WhatsApp Self Sign-up with your Meta Business Portfolio.
2. Register the separate sending number and complete the business verification steps shown. Use the legal business details that match your documents.
3. Create a transactional notification template, such as: `OHGS website enquiry received. Product: {{1}}. Page: {{2}}. Check the OHGS notification email for customer details. No sale is confirmed.` Submit it for approval. This wording is a proposal, not an approved template.
4. Record the actual approved sender and template identifiers in the provider account. Approval is needed before connecting unattended production alerts outside the customer-service window.

For SMS:

1. Request registration of an alphanumeric Sender ID such as `OHGS` for Tanzania in Twilio's sender registration controls.
2. Supply the business information and documents requested by the provider. Major Tanzanian networks block unregistered Sender IDs; wait until the relevant registration is approved.
3. Keep test messages short. A proposed owner alert is: `OHGS: Website enquiry received. Product: pump. Check your notification email. No sale confirmed.`

After the account and senders are provisioned, the website still needs the real provider integration, secret configuration, delivery-status handling and delivered-message tests for both channels. The current API deliberately reports those channels as inactive. Account creation alone does not switch them on.

Official setup guides:
- https://www.twilio.com/docs/whatsapp/self-sign-up
- https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates
- https://www.twilio.com/en-us/guidelines/tz/sms

## 3. What triggers an alert

- A valid Contact product enquiry.
- A WhatsApp or call button click, clearly labelled as an enquiry/contact action.
- Ordinary page browsing, scrolling and theme/language controls do not send alerts.

The website does not collect payment and does not know whether an external WhatsApp message was sent or a call completed. A click is never recorded as a confirmed purchase. Per-instance rate limits and retry/click deduplication reduce duplicate emails; they do not provide a durable order history. Delivery to real inboxes/phones must be checked after credentials and providers are active.
