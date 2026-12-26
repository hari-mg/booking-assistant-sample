# Connect WhatsApp

Sample project, made-up data. This guide is for the engineer who connects a real number.

**Where it stands:** the connection is built, tested, and has answered and booked on a Meta test number (December 26, 2026). Templates and a live business number have not been tried yet. The demo's phone view uses the same code, with a stand-in where Meta would be.

Meta's rules and prices below were read on December 22, 2026. Check them again before you start.

## Before real customers use it

| Missing | What happens without it |
| --- | --- |
| An alert to staff | Nothing tells staff that a customer waits. Someone has to keep the staff page open. Meta requires a clear way to reach a person |
| A schedule for reminders | No reminder is sent. See the end of this page |
| A retry after a crash | Meta is answered first and the work follows. If the work fails, that message is lost and the customer has to write again |

The [staff sign-in](#let-your-staff-in) works with Cloudflare's own, tried by one person with an emailed code. You can try a Meta test number without any of these.

## Set it up

Put the app on your own Cloudflare account first: [Settings](settings.md#put-it-on-your-own-cloudflare-account), last section.

1. In Meta's developer site, create an app with the use case "Connect with customers through WhatsApp". A test number comes with it. Your own number also needs a business portfolio, a display name and a payment method.
2. Give the Worker its secrets. Each command asks for the value:

```bash
npx wrangler secret put WA_APP_SECRET --env production
```

```bash
npx wrangler secret put WA_VERIFY_TOKEN --env production
```

```bash
npx wrangler secret put WA_TOKEN --env production
```

```bash
npx wrangler secret put WA_PHONE_NUMBER_ID --env production
```

   `WA_TOKEN` comes from a system user in Meta's business settings. Give it the app (**Manage app**), the WhatsApp account (**Messages**) and the messaging account. Meta lists these two separately in its business settings; the app's WhatsApp page shows the messaging account's id beside the phone number's. On the messaging account, sending is only part of **Everything**. With less, Meta refuses every reply with code 10. Note the day the token ends: replies stop then.
3. In Meta's webhook settings, enter `https://<your address>/webhook/whatsapp` and your verify token, then subscribe to `messages`.
4. Publish the app in Meta. An unpublished one gets no real messages. Meta asks for a privacy page's address first: `/privacy` is there for it.
5. Subscribe the messaging account to the app: a `POST` to `https://graph.facebook.com/v27.0/<messaging account id>/subscribed_apps` with the token. Without it Meta's "Test" button works and real messages never arrive.
6. Put your own words in `src/screens/privacy.html`. The first message of every chat links to that page, and it now names this sample's maker and what this sample keeps.
7. Write to the number. The assistant should say that an AI answers, then greet you.

**On Meta's test number:** add your phone to its list of recipients, then send Meta's sample message from the app's page. In our try, WhatsApp could not find the number until it had written first.

| Setting | What it is |
| --- | --- |
| `WA_APP_SECRET` | The app's secret. Every delivery's signature is checked with it |
| `WA_VERIFY_TOKEN` | Any long random text you choose. Meta repeats it once, when you save the webhook |
| `WA_TOKEN` | Lets the app send. Use a system user's token; the one on Meta's dashboard expires quickly |
| `WA_PHONE_NUMBER_ID` | Meta's id for the number, not the number itself |
| `WA_GRAPH_VERSION` | The version of Meta's API, now `v27.0` |
| `WA_SENDER_DAILY`, `WA_DAILY` | Messages answered in a day, for one customer (60) and for all (300). Of one customer's, at most 12 typed and 4 questions answered from the pages (`VISITOR_TYPED`, `VISITOR_DOCUMENT_QUESTIONS`). The day's AI budget applies too |
| `WA_KEEP_HOURS` | Chats are deleted this long after their last use (24). It happens when someone next opens the website chat |
| `WA_DESK` | The name of the diary this number writes to |

## Let your staff in

Staff answer the number's chats and see its diary at `https://<your address>/staff`. Cloudflare Access, Cloudflare's own sign-in, stands in front of it and sends each person a code by email. Its free plan covers fewer than 50 people. The app also checks the signed pass that Access adds to every request, so a request that came round the sign-in gets nothing.

1. In Cloudflare, open Zero Trust and add **One-time PIN** as a login method.
2. Add a self-hosted application for `<your address>/staff`, without `/*` at the end. Allow only your staff's email addresses, and keep the session at 24 hours.
3. In its cookie settings, turn on **HttpOnly** and set **SameSite** to Lax.
4. Add two settings under `vars` in `wrangler.jsonc`, then deploy:

| Setting | What it is |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | Your team's address, such as `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUD` | The application's audience tag, a long code on its overview page |

Without both, `/staff` answers "There is nothing here." When someone leaves, take their email off the list and revoke their session.

**To try it on your own computer,** with no account and no number:

```bash
node scripts/local-sign-in.mjs --customers
```

Open `http://127.0.0.1:8800/staff` and sign in with any address at example.com. Write as a customer at `http://127.0.0.1:8800/local`. Typed messages need a model, as in the README's steps. This stand-in is for your own computer only.

## How it behaves

| Case | What the app does |
| --- | --- |
| Wrong or missing signature | Answers 401 and writes nothing |
| The same delivery twice | Handles it once |
| Several messages in one delivery | Handles one and answers 503, so Meta sends the rest again |
| Where a reply goes | To the customer's phone number when Meta gives it, or else to Meta's id for them. A test number refuses the id (error 131030) |
| Buttons and lists | Up to 3 buttons, or a list of up to 10 rows, as Meta allows |
| The first message of a chat | Says that an AI answers and staff can read the chat, with a link to `/privacy` |
| "Delete my data", in any of the languages | Asks once, naming each coming appointment. On "Delete it all", everything of that customer goes at once and the times are free again, also less than 24 hours before. It works past the daily limits and while staff have the chat |
| A message that only asks for a language ("English please") | Switches at once, and shows what was open again or greets again. "Not Hindi" alone gets the list of languages |
| Photos and voice notes | Says it can't read them and offers a person |
| More than 24 hours since the customer wrote | Free text is not allowed. Appointment notices go as approved templates; a staff reply is not sent, and staff are told |
| Past the day's limit | Tells the customer once and marks the chat for staff |

## What stays after a customer deletes their data

- One line in Activity, "Deleted their data", with the times that are free again and no name.
- Codes made from the message and user ids, for up to 10 days, so that nothing is answered twice and daily limits hold. They are made with `VISITOR_SECRET`.
- Cloudflare's backup copies of the database, for as long as your plan keeps them (7 days on the free plan).
- What you copied out yourself, and the chat on the customer's phone.

- In someone else's chat, until that chat is cleared: an appointment they opened with its reference and phone number. It holds no name or id.

A customer can delete their data only from their own WhatsApp chat. Staff have no button for it. Someone who changes their phone number gets a new id from Meta, so data under the old one is out of their reach: write that case into your own privacy page.

## Templates to have approved

Meta must approve these four, in each language you use: `en`, `es`, `ar`, `hi`, `ta`. Hindi and Tamil in English letters use the English one.

| Template | Sent when |
| --- | --- |
| `appointment_reminder` | An appointment is near |
| `appointment_booked` | A booking is saved |
| `appointment_moved` | An appointment is moved |
| `appointment_cancelled` | An appointment is canceled |

Each has five values in its body, in this order: service, stylist, day, time, reference. Example: "Reminder: {{1}} with {{2}} on {{3}} at {{4}}. Reference {{5}}."

## What Meta charges

Incoming messages are free. Each number gets 1,000 free replies a month. After that, US$ per delivered message:

| Customer in | Reply | Reminder or other appointment template |
| --- | --- | --- |
| India | 0.0014 | 0.0014 |
| North America | 0.0034 | 0.0034 |
| Singapore | 0.0160 | 0.0160 |

Reminders have no free allowance. Meta has announced new rates from January 1, 2027, lower in US dollars for India.

## Meta's rules that matter here

- Write only to people who agreed to hear from the business on WhatsApp.
- Never ask for full card, bank or ID numbers.
- Meta says the platform is not HIPAA compliant. Check this first if you handle health data in the US.
- "WhatsApp" can't be part of your product's or service's name.

## Reminders on a schedule

`remind` in `src/reminders.ts` finds the appointments due 24 hours and 2 hours ahead, sends each reminder once, and at most five a run. Nothing calls it on its own. To run it, add a cron trigger in `wrangler.jsonc` and a `scheduled` handler in `src/index.ts` that calls `remind(app, desk, {})` with the desk named in `WA_DESK`. The handler is not written or tested.

## Tests to read

`test/worker/whatsapp.test.ts` and `test/unit/whatsapp.test.ts` hold the example deliveries. `test/worker/leaving.test.ts` covers deleting a customer's data. `test/worker/sign-in.test.ts` and `test/worker/staff-page.test.ts` cover the staff page. `src/wa/incoming.ts` reads what Meta sends, `src/wa/render.ts` writes the messages, and `src/wa/send.ts` sends them.
