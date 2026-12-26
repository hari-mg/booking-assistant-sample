# Booking assistant that hands over to your staff: a sample project

Sample project, made-up data. Osterlea Hair & Beauty is a fictional salon in Chicago. This is a working sample, not client work. The code was built with Claude Code.

Customers book, move and cancel appointments in a chat, and ask questions in five languages. Bookings land in the staff diary. Staff can take over any chat. The chat runs on a web page and is ready for WhatsApp.

Live demo: https://booking-assistant.hariharanmohan.com (made-up data, a daily limit, and a small free AI model).

![The demo: a customer's chat with a haircut just booked, beside the salon's diary with the same appointment in it](docs/shots/hero.png)

## How a booking happens

```mermaid
flowchart TD
  M["Customer types or taps"] -->|typed| A["AI picks one step"]
  M -->|tapped| T["Code finds free times"]
  A --> T
  T --> C["Card with Confirm"]
  C -->|customer presses| R["Rules run again"]
  R -->|one transaction| D["Diary and log line"]
```

The AI has no tool that books, moves or cancels. It picks a step, and code does the work. Nothing is saved until the customer presses Confirm or types a clear yes to the card. If two customers confirm the same time at once, the database lets one through.

Start with these files:

| To see | Open |
| --- | --- |
| Thirty customers confirming overlapping times at once | `test/worker/double-booking.test.ts` |
| The database rule that holds each time once | `migrations/0005_blocks.sql` |
| The booking rules | `src/booking/rules.ts` |
| What the AI is asked, and how its reply is checked | `src/chat/understand.ts` |
| One chat turn, from message to answer | `src/chat/engine.ts` |
| The WhatsApp connection | `src/wa/` and [docs/whatsapp.md](docs/whatsapp.md) |

## How well it works

30 conversations kept aside until the test. Each ran 3 times on each model, and one counts only if all three runs are right.

| | Claude Sonnet 5.6, through Claude Code | Gemma 4 26B, a local copy of the demo's model |
| --- | --- | --- |
| Conversations right | 30 of 30 | 24 of 30 |
| English | 14 of 14 | 14 of 14 |
| Spanish | 4 of 4 | 3 of 4 |
| Arabic | 4 of 4 | 2 of 4 |
| Hindi | 4 of 4 | 3 of 4 |
| Tamil | 4 of 4 | 2 of 4 |

Three things don't depend on the model, because code holds them: no double bookings, nothing booked without the customer's yes, and no one can open another customer's booking. All 20 of their tests pass.

The customers followed a script, and four conversations a language is few. Each miss is explained in [the case study](docs/case-study.md).

## What a real business still needs

This is a demo, not a product to install. [Staff sign-in](docs/whatsapp.md#let-your-staff-in) for a connected WhatsApp number works with Cloudflare's own sign-in, tried by one person. It is not in the demo, where a visitor plays both sides. These parts are not built:

| Missing | Today |
| --- | --- |
| One shared diary for the website chat | Each web visitor gets a private copy of the salon, deleted after 24 hours without use. Only a connected WhatsApp number writes to one lasting diary |
| A name and contact details from website customers | Not asked for. Changes and reminders reach them only in the chat, when they have it open |
| Alerts to staff | Nothing tells staff that a customer waits, so someone has to keep the staff page open |
| Reminders on a schedule | Written and tested, but only a button sends them |
| A link to your own calendar system | The diary here is the only one. Customers can download a calendar file |

## What is in here

| Folder | What it is |
| --- | --- |
| `src/` | The app: one Cloudflare Worker, in TypeScript |
| `src/booking/`, `src/shared/` | Rules, diary, approvals, limits and log. No AI in here |
| `src/chat/` | The chat: the AI's step, answers with quotes, hand-over |
| `src/wa/`, `src/web/` | WhatsApp and the website |
| `src/screens/` | The screens, in plain HTML, CSS and JavaScript |
| `business/osterlea/` | The made-up salon: services, staff, hours, rules, pages |
| `migrations/`, `config/` | The database and its rules; model prices |
| `eval/`, `results/` | The test conversations, the scoring and the results |
| `test/`, `e2e/` | Tests of the code, and of the screens in a browser |
| `docs/` | The guides below, the feature list and the pictures |
| `DESIGN.md` | Colors, type and sizes. A test fails on any that isn't in it |

| Guide | For |
| --- | --- |
| [Connect WhatsApp](docs/whatsapp.md) | Your engineer |
| [Put the chat on a website](docs/embed.md) | Your engineer |
| [Settings, and a new business](docs/settings.md) | Your engineer |
| [Staff guide](docs/staff-guide.md) | Your staff |
| [Case study](docs/case-study.md) | You |

## Run it

Needs Node (built with version 26). The tests need no account and no AI key: they use a local database and a stand-in model.

```bash
npm ci
```

```bash
npm run typecheck && npm test
```

The browser tests need Playwright's browsers once:

```bash
npx playwright install chromium webkit
```

```bash
npm run test:e2e
```

To use the demo on your own computer, make a secret and the local database once:

```bash
echo "VISITOR_SECRET=$(openssl rand -hex 32)" > .dev.vars
```

```bash
npx wrangler d1 migrations apply booking-assistant-local --local
```

Then start it and open http://localhost:8787:

```bash
npx wrangler dev --port 8787
```

Booking by button works straight away. Typed messages need a model: the local settings expect [Ollama](https://ollama.com) with `gemma4:26b`. [Settings](docs/settings.md) shows how to use another.

## Licence

No licence is granted. You can read and run the code to see how it works; all rights are reserved. To use it in your own business, ask. The fonts, Anek and Alexandria, are under their own licence, in `src/screens/fonts/OFL.txt`.
