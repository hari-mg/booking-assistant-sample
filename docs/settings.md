# Settings, and a new business

Sample project, made-up data. This guide is for the engineer who changes the salon into another business, or changes the AI model or a limit.

**In short:** services, prices, staff, hours, rules and pages sit in one folder, and the booking code doesn't change with them. Some of the demo's words are still written for a salon elsewhere; they are listed below. For what isn't built, such as alerts to staff, see [the README](../README.md#what-a-real-business-still-needs).

## A new business

1. Copy `business/osterlea/` to a folder for your business and change what is in it:

| File | What it holds |
| --- | --- |
| `settings.ts` | Name, time zone, currency, opening hours, staff with their hours, breaks and days off, services with minutes, price and who does them, and the rules |
| `words.ts` | The names of your services in seven sets of words: English, Spanish, Arabic, Hindi and Tamil, plus Hindi and Tamil in English letters |
| `documents/` | Your pages, as plain text files with headings. The assistant answers only from these |
| `vectors.json` | Your pages prepared for search by meaning. Made by a command, never by hand |

2. In `src/index.ts`, point the imports at your folder, with the pages in the order of their file names. Do the same in `scripts/pages.ts` and `scripts/embed-pages.ts`.
3. After any change to a page, make `vectors.json` again. This uses Cloudflare's model on your account, so sign in with `npx wrangler login` first:

```bash
node scripts/embed-pages.ts
```

4. Change the words listed under "Salon words in other places".
5. Run `npm run typecheck && npm test`. Tests written for the salon will fail; change them to your services, days and prices.

The rules, in `settings.ts`:

| Rule | The salon's value |
| --- | --- |
| `gridMinutes` | 15: times start every quarter hour |
| `noticeHours` | 2: the soonest booking from now |
| `aheadDays` | 60: how far ahead customers can book |
| `freeChangeHours` | 24: later than this, a customer's change waits for staff |
| `patchTest` | A color needs a clear test at least 48 hours before, valid for 6 months. Leave it out if you have no such rule |
| `cleanUp`, on each service | 0: minutes kept free after the customer leaves |

`recordEarly` lets staff record a test result before the test. It is there for the demo. Take it out. Delete `readyMade` too: it fills the diary with made-up appointments, which would block real times.

A made-up dental practice, `test/business/dental.ts`, runs through the same rules in the tests, with its own time zone, lunch break and cut-off. It is used for bookings only, not for the chat or the screens.

### Salon words in other places

| Where | What |
| --- | --- |
| `src/chat/engine.ts` | The saved answer about patch tests |
| `src/words/phrases.ts` | The suggested questions, their saved translations, and "the salon" in some sentences |
| `src/wa/render.ts`, `src/screens/js/words.js` | Where those questions and the color booking are offered |
| `src/screens/js/main.js` | The demo's salon page: headline, opening hours and price list |
| `src/screens/js/staff.js`, `src/screens/js/chat.js` | "Dana" as the staff name on replies, "in Chicago", patch-test results |
| `src/screens/js/pages.js` | "The salon's pages", on the test report and How it works |
| `src/web/api.ts` | "A sample project with made-up data", in the calendar file customers download |
| `src/web/seed.ts`, `src/web/views.ts` | The two made-up chats and the made-up customer, Nina |

## Choose the AI model

The model is set in `wrangler.jsonc`: at the top for your own computer, under `env.production` for the live app.

| Setting | Claude | Your own server, or another service with OpenAI's format | Cloudflare |
| --- | --- | --- | --- |
| `CHAT_PROVIDER` | `anthropic` | `openai-compatible` | `workers-ai` |
| `CHAT_MODEL` | `claude-sonnet-5-6` | The model's name there | `@cf/google/gemma-4-26b-a4b-it` |
| `CHAT_BASE_URL` | Not used | Its address, ending in `/v1` | Not used |
| `CHAT_API_KEY` (a secret) | Needed | If it asks for one | Not used |
| `CHAT_EXTRA` | See below | Extra fields for each request, as JSON | Not used |

For Claude, set this. The inner quotes need their backslashes:

```json
"CHAT_EXTRA": "{\"max_tokens\":2000,\"output_config\":{\"effort\":\"low\"}}"
```

Claude's thinking counts toward the length of a reply, and our own cap leaves it too little room.

**Not tried:** the Claude setting has been tested against a stand-in, never with a real API key. The published scores used Claude through Claude Code, at low effort.

`CHAT_TIMEOUT_MS` is how long to wait for a reply: 25,000 unless set.

### Search in your pages

| `EMBED_PROVIDER` | What it does |
| --- | --- |
| `words` | Finds sections that share words with the question. Needs nothing else |
| `workers-ai` | Finds sections close in meaning, with Cloudflare's model in `EMBED_MODEL` |
| `openai-compatible` | The same, from the server in `EMBED_BASE_URL`, with `EMBED_API_KEY` if it asks for one |

The model that made `vectors.json` must be the one that searches. If the search by meaning fails, the app searches by words.

## Limits

| Setting | Value | Limits |
| --- | --- | --- |
| `DEMO_DAILY_NEURONS` | 1500 | The day's AI budget, in Neurons, Cloudflare's unit of AI use |
| `CHECK_RESERVE_NEURONS` | 200 | The part of it kept for the daily check |
| `VISITOR_TYPED` | 12 | Typed messages a day for one visitor |
| `VISITOR_DOCUMENT_QUESTIONS` | 4 | Questions a day answered from the pages |
| `VISITOR_TRANSLATIONS` | 10 | Staff translations a day |
| `MESSAGE_CHARS` | 300 | Length of a message |
| `VISITOR_SESSIONS` | 10 | New copies of the demo a day |
| `DESK_HOURS` | 24 | A copy closes this long after its last use |
| `DAILY_ROWS_WRITTEN`, `VISITOR_ROWS_WRITTEN`, `CHECK_ROWS_WRITTEN` | 20000, 1500, 4000 | Database rows written a day: in all, for one visitor, for the daily check |

If a limit is missing, the app stops and names it. Limits for WhatsApp are in [its guide](whatsapp.md).

**With another model, the daily budget undercounts.** A model that isn't in `config/prices.json` is counted at the demo model's price. Claude Sonnet costs about 20 to 33 times that. Set a spending limit with the provider too.

## Other settings

| Setting | What it is |
| --- | --- |
| `SITE` | The app's own address, with no path |
| `STAFF_PAGES` | `demo` opens the staff screens on each visitor's own copy. Anything else refuses them |
| `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | Staff sign-in for a connected WhatsApp number. Without both, the staff page doesn't exist. See [Let your staff in](whatsapp.md#let-your-staff-in) |
| `BOT_CHECK` | `turnstile` or `off`. Turnstile also needs `TURNSTILE_SITEKEY`, and `TURNSTILE_SECRET` as a secret |
| `ALLOWED_SITES` | Sites that may show the chat. See [Put the chat on a website](embed.md) |
| `VISITOR_SECRET` (a secret) | Any long random text. Internet addresses and WhatsApp ids are turned into codes with it before they are counted. If you change it, the day's counts start again |
| `CHECK_KEY` (a secret) | Opens the door for the daily check, `scripts/daily-check.mjs`. Without it, that door stays shut |

## Put it on your own Cloudflare account

1. In `wrangler.jsonc`, change `account_id`, and under `env.production` the `name`, the address in `routes`, `SITE` and the database's name and id. `test/unit/live-settings.test.ts` holds the demo's values, so change them there too.
2. Make the database, then its tables:

```bash
npx wrangler d1 create <name>
```

```bash
npx wrangler d1 migrations apply <name> --env production --remote
```

3. Set each secret, starting with this one:

```bash
npx wrangler secret put VISITOR_SECRET --env production
```

4. Set up the bot check: make a Turnstile widget for your address in Cloudflare's dashboard, put its site key in `TURNSTILE_SITEKEY` and its secret in `TURNSTILE_SECRET`, the same way as above. Or set `BOT_CHECK` to `off`. With neither, the app refuses every request.
5. Put it online:

```bash
npm run deploy
```
