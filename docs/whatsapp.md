# Connect WhatsApp

Sample project, made-up data. This guide is for the engineer who connects a real number.

**Where it stands:** the connection is built, and tested with messages in the shape Meta's pages describe. It has never sent a message through Meta. The demo's phone view uses the same code, with a stand-in where Meta would be.

Meta's rules and prices below were read on December 22, 2026. Check them again before you start.

## Before real customers use it

| Missing | What happens without it |
| --- | --- |
| Staff sign-in | Staff can't open the number's chats, so nobody sees a customer who asks for a person. Meta requires a clear way to reach one |
| A schedule for reminders | No reminder is sent. See the end of this page |
| A retry after a crash | Meta is answered first and the work follows. If the work fails, that message is lost and the customer has to write again |

You can try a Meta test number without these.

## Set it up

Put the app on your own Cloudflare account first: [Settings](settings.md#put-it-on-your-own-cloudflare-account), last section.

1. In Meta's developer site, create an app with the use case "Connect with customers through WhatsApp". A test number comes with it. Your own number also needs a business portfolio, a display name, a payment method and a published app.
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

3. In Meta's webhook settings, enter `https://<your address>/webhook/whatsapp` and your verify token, then subscribe to `messages`.
4. Write to the number. The assistant should greet you.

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

## How it behaves

| Case | What the app does |
| --- | --- |
| Wrong or missing signature | Answers 401 and writes nothing |
| The same delivery twice | Handles it once |
| Several messages in one delivery | Handles one and answers 503, so Meta sends the rest again |
| No phone number in the message | Uses Meta's own id for the customer, which works without one |
| Buttons and lists | Up to 3 buttons, or a list of up to 10 rows, as Meta allows |
| Photos and voice notes | Says it can't read them and offers a person |
| More than 24 hours since the customer wrote | Free text is not allowed. Appointment notices go as approved templates; a staff reply is not sent, and staff are told |
| Past the day's limit | Tells the customer once and marks the chat for staff |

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

`test/worker/whatsapp.test.ts` and `test/unit/whatsapp.test.ts` hold the example deliveries. `src/wa/incoming.ts` reads what Meta sends, `src/wa/render.ts` writes the messages, and `src/wa/send.ts` sends them.
