---
version: alpha
name: The Same Block (sample 5, booking assistant)
description: The time a customer taps in the chat is the same coloured block that lands in the staff diary. Deep red ground, one pastel for each stylist. Look and stylists' colours chosen on 2026-12-22.
colors:
  light:
    ground: "#FFFFFF"
    ink: "#5A0F16"
    soft: "#7B4552"
    field: "#F7EBE8"
    line: "#ECD8D4"
    focus: "#B3264B"
    site: "#5A0F16"
    on-site: "#FFE9E4"
    rose: "#EEB3BF"
    honey: "#EFD18B"
    lilac: "#CFC0EE"
    away: "#D9D2D0"
    phone: "#15181A"
    on-phone: "#FFFFFF"
    wall: "#E9E9E6"
    said: "#FFFFFF"
    sent: "#CFD4D1"
    chat-ink: "#15181A"
  dark:
    ground: "#270A0B"
    ink: "#FFE9E4"
    soft: "#D9AEB2"
    field: "#431817"
    line: "#572523"
    focus: "#FFB59B"
    site: "#5A0F16"
    on-site: "#FFE9E4"
    rose: "#A43A59"
    honey: "#836307"
    lilac: "#6A4E9C"
    away: "#5A4A4A"
    phone: "#15181A"
    on-phone: "#FFFFFF"
    wall: "#232624"
    said: "#363A38"
    sent: "#53605A"
    chat-ink: "#F1F3F2"
typography:
  text-font:
    fontFamily: '"Anek Latin", "Anek Devanagari", "Anek Tamil", "Alexandria", sans-serif'
    narrowWidth: 84%
  scale:
    micro: 0.8125rem
    small: 0.875rem
    body: 1rem
    lead: 1.125rem
    title: 1.375rem
    time: 2.125rem
    display: 2.375rem
    hero: "clamp(2.75rem, 1.5rem + 3vw, 4.5rem)"
rounded:
  block: 4px
  control: 6px
  window: 12px
  phone: 34px
  round: 99px
motion:
  drop:
    duration: 500ms
    timingFunction: cubic-bezier(0.2, 0.9, 0.3, 1)
components:
  page:
    backgroundColor: "{colors.light.ground}"
    textColor: "{colors.light.ink}"
  page-soft:
    backgroundColor: "{colors.light.ground}"
    textColor: "{colors.light.soft}"
  field:
    backgroundColor: "{colors.light.field}"
    textColor: "{colors.light.ink}"
  field-soft:
    backgroundColor: "{colors.light.field}"
    textColor: "{colors.light.soft}"
  button-primary:
    backgroundColor: "{colors.light.ink}"
    textColor: "{colors.light.ground}"
    height: 44px
  salon-site:
    backgroundColor: "{colors.light.site}"
    textColor: "{colors.light.on-site}"
  block-rose:
    backgroundColor: "{colors.light.rose}"
    textColor: "{colors.light.ink}"
  block-honey:
    backgroundColor: "{colors.light.honey}"
    textColor: "{colors.light.ink}"
  block-lilac:
    backgroundColor: "{colors.light.lilac}"
    textColor: "{colors.light.ink}"
  block-away:
    backgroundColor: "{colors.light.away}"
    textColor: "{colors.light.ink}"
  phone-said:
    backgroundColor: "{colors.light.said}"
    textColor: "{colors.light.chat-ink}"
  phone-sent:
    backgroundColor: "{colors.light.sent}"
    textColor: "{colors.light.chat-ink}"
  page-dark:
    backgroundColor: "{colors.dark.ground}"
    textColor: "{colors.dark.ink}"
  page-soft-dark:
    backgroundColor: "{colors.dark.ground}"
    textColor: "{colors.dark.soft}"
  field-dark:
    backgroundColor: "{colors.dark.field}"
    textColor: "{colors.dark.ink}"
  field-soft-dark:
    backgroundColor: "{colors.dark.field}"
    textColor: "{colors.dark.soft}"
  button-primary-dark:
    backgroundColor: "{colors.dark.ink}"
    textColor: "{colors.dark.ground}"
    height: 44px
  salon-site-dark:
    backgroundColor: "{colors.dark.site}"
    textColor: "{colors.dark.on-site}"
  block-rose-dark:
    backgroundColor: "{colors.dark.rose}"
    textColor: "{colors.dark.ink}"
  block-honey-dark:
    backgroundColor: "{colors.dark.honey}"
    textColor: "{colors.dark.ink}"
  block-lilac-dark:
    backgroundColor: "{colors.dark.lilac}"
    textColor: "{colors.dark.ink}"
  block-away-dark:
    backgroundColor: "{colors.dark.away}"
    textColor: "{colors.dark.ink}"
  phone-said-dark:
    backgroundColor: "{colors.dark.said}"
    textColor: "{colors.dark.chat-ink}"
  phone-sent-dark:
    backgroundColor: "{colors.dark.sent}"
    textColor: "{colors.dark.chat-ink}"
---

# The Same Block: design rules for sample 5

This file is the source of the look. `node --test test/design-tokens.test.ts` fails when `design/looks/salon.css`, or later the app's styles, use a colour, font, text size, corner or animation time not listed above. A review finding about the look changes this file the same turn. How it was chosen: `design/DIRECTIONS.md`.

**Stylists' colours** are rose, honey and lilac, picked 2026-12-22 with the salon page and its three additions to the spec.

## Overview

**Idea.** The time a customer taps is the coloured block that appears in the diary. Each stylist has one colour everywhere: on the salon's page, in the chat, on the card, in the diary.

**Who judges it.** A client on a laptop for a minute or two, often not technical; then their engineer. The first seconds must say: this books for real, and my staff stay in charge.

**Must not look like:** Fresha, Square Appointments or Booksy; samples 1 to 4, sample 4's espresso and apricot most of all; the portfolio site's sky and navy.

## Colors

| Name | What it is | Used for |
|---|---|---|
| ground, ink, soft | The page and its writing | Everything outside the salon's own site |
| field, line | Quiet fills and rules | Message boxes, the customer's words, hour lines |
| site, on-site | The salon's own website | The deep red half; the same in both themes |
| rose, honey, lilac | One stylist each: Dana, Mei, Arjun | Only that stylist's times, card, bookings and replies |
| away | A stylist who is off | Sofia's key in the staff diary and the day-off hatch. She is not on the salon's page, which lists none of her services |
| phone, on-phone, wall, said, sent, chat-ink | The drawn phone | Only the WhatsApp view |
| focus | The keyboard ring | 3 px; `on-site` on the deep red. Round the whole message box, not only its text; inside the edge on the drawn phone |

- **A stylist's colour never means anything else,** and the name is always written with it. No colour marks a state.
- **A new booking keeps its stylist's colour** and gains a 4 px `ink` outline (3 px where the diary is narrow), the word "new" and its time. A free time is `ground` with a dashed outline.
- **No red, amber or green for states.** Words say it: With assistant, Waiting for staff, With staff, Closed.
- Text is 4.5:1 or better in both themes; the test recomputes it.

## Typography

- One family across scripts: Anek Latin, Anek Devanagari, Anek Tamil; Alexandria for Arabic, which Anek does not cover. Names and times are set narrower (84%) and bold.
- Sizes are in `rem`. micro 13 px (phone diary), small 14, body 16, lead 18, title 22, time 34 (the time on the card), display 38, hero 44 to 72 (salon page, chat closed).
- Times and prices use figures of equal width.

## Layout

- **Laptop:** what customers see on the left (46%), what staff see on the right. The chat floats over the salon's own page, 380 px wide, 24 px from the right edge and 20 px from the bottom.
- **Up to 1240 px:** the chat fills the salon half. **Up to 900 px:** one side at a time, with Customer and Staff on top.
- **Chat closed:** the salon page takes its whole half, shows one free time for each stylist who does what the page lists, in their colour, and one button, "Book or ask", stays bottom right, under the page and never over it. In a laptop window up to 832 px high the heading and gaps shrink, so the free times are in sight without scrolling.
- **A free time on the salon's page is a button and says "Book".** Pressing it opens the chat with that stylist's times. With the chat open beside it the row keeps the name and "Book".
- "Talk to a person" is the chat's top bar, so it is always on screen. "Sample project with made-up data" is always on the salon's page.
- **Headings say who sees what:** "Your customer Nina sees" (up to 1535 px "Nina sees") and "Your staff see". A heading keeps at least 14 px from the buttons beside it. One line over the diary joins the halves: "Bookings land here as they are made. Staff can take over any chat."
- The diary is a day grid, one column per stylist, 10 am to 7 pm. Two free times that overlap are drawn one after the other.
- **Left edges line up:** text, buttons and boxes on one side start on the same line (24 px in, 16 px up to 1240 px), and headings stay at the same height from one staff screen to the next.
- **The page is never taller than the window** on a laptop; the chat, the inbox messages and the diary scroll inside their own places.

## Elevation & Depth

No shadows. The chat stands out because it is light on deep red (dark on deep red at night). Nothing is blurred.

## Shapes

Diary blocks 4 px, buttons and fields 6 px, the chat window 12 px. Counts are round. Only the drawn phone has 34 px corners.

## Motion & Micro-interaction

One movement in the product: at Confirm the booking slides from the chat's side into its place in the diary (`drop`), once. With reduced motion on, it simply appears.

## Voice & Content Strategy

- Fixed names: Appointment, Diary, Activity; Take over, Return to assistant, Close.
- US English on every screen (the salon is in Chicago): "color", "Friday, January 15". Our own documents keep British spelling.
- Sentence case, short plain sentences. Errors say what happened and what to do next.
- "Nothing is saved until you press Confirm." stays beside every Confirm on the web.
- Before the first message the phone says what to do: "On WhatsApp the customer writes first. Press the arrow to send this message." The salon's name is on the phone only.
- WhatsApp is drawn as a plain phone, never as WhatsApp's own screen or logo, with "Runs through the WhatsApp adapter, not on WhatsApp" under it.

## Components

- **Time button.** Stylist's colour, time on the left, "with Dana" on the right, 52 px high.
- **Card.** Stylist's colour; service and price, the time large, day and zone, person and length, then the reference once booked.
- **Diary block.** Customer's first name in bold, then the service. The new block says "Nina, new" and the time, with the service where there is room.
- **Diary emphasis.** The customer's name is bold; a free time and a new booking are bold throughout, because they are what changes.
- **Buttons.** At least 44 px high. One filled in `ink` per step; the rest outlined. Cancelling is the exception: "Yes, cancel" and "Keep it" have one width and neither is filled, so the page does not push (agreed 2026-12-23).
- **The one you are on** is filled in `ink`: Website or WhatsApp, the staff screens, the chat that is open, the day. Only the page names in the top line are outlined, because they are links and not a switch.
- **Start again** is an arrow with its words. From 901 to 1240 px only the arrow fits; up to 900 px it sits in the page menu, in words. It asks nothing first: the data is made up.
- **Double-click.** In a chat, the second press of a double-click never answers the next question, wherever the first press was. Day buttons are free of this, since they only show times.
- **High contrast (Windows).** Fills disappear there, so the one you are on and every filled button get an outline.
- **Room inside (a strict rule since 2026-12-23).** Words, icons and arrows never crowd the edge of their box. `e2e/room.ts` measures it on the screenshot in every state, width and theme; the least room for each kind of control is listed in `e2e/measure.ts`.
- **Dropdown.** Never the browser's own arrow. Ours has 12 px or more to its right, like the words to their left (`dropdown()` in `src/screens/js/dom.js`).
- **Hover and press.** Quiet buttons get a `line` fill, then `soft` when pressed. Coloured blocks get a 2 px ring, then 4 px, so their words keep their contrast. Buttons filled in `ink` fade a little. Links get a thicker underline.
- **Pop-up message.** On the staff side, at the right of the line under the headings; at the foot when that would cover a button, and on the customer's side. It appears once the screen behind it shows the change.
- **Inbox.** Chats as a row of buttons with their state in words; once staff take over, the reply box with Return to assistant and Close under it, always in sight while the messages scroll above; on a phone, why staff were asked comes first. English first, the customer's own words under it; why staff were asked, a summary and appointments beside it.
- **Day off.** A light diagonal hatch, the only pattern in the product. On a day the salon is closed it says "Closed".

**Remaining screens, in `design/looks/salon.html`, agreed 2026-12-23:**

- **Page's top line.** Name of the sample, "Sample project with made-up data", then Demo, Test report, How it works, Case study and light or dark. On a phone these five sit in a menu. Case study is a link to this sample's page on its maker's site and looks like the three beside it; it opens in the same tab, and Back returns to the same bookings.
- **Answer.** One or two sentences in the customer's language, then the salon's own words in a `field` box with the page's name. When the pages don't say, that is said, with "Talk to a person" as the only button.
- **More times.** Four days in one row of buttons, the weekday over the date, then the nearest times in the stylists' colours. On WhatsApp the rows open from one button, "See times", because Meta puts list rows behind a button (interactive list messages, read 2026-12-23).
- **Move.** The old and the new time side by side, "Now" and "New", then Confirm. Cancel shows the appointment and "Yes, cancel" beside "Keep it".
- **Color with its patch test.** Two cards, one Confirm.
- **Change to approve.** An outlined box first in the inbox: one sentence, Now and New, Approve and Decline. On a phone it comes before why staff were asked.
- **Appointment opened from the diary.** A `field` box over the diary with Move and Cancel appointment; for a patch test also Clear and Reaction.
- **Inbox messages.** The customer's words in a `field` box, the assistant's without one, staff replies in Dana's colour.
- **Open card.** Times, a card and its Confirm keep working while staff are asked, take over or send a reminder. Staff changing that same booking closes it.
- **Diary's top line.** What day it is now, then the line over the diary; "Send reminders now" beside the date. A color waiting for its patch test says "Needs patch test result".
- **Activity.** One line per step, newest first: time, who, what, which chat.
- **Test report, How it works.** The same two halves as the demo: the main point on the deep red, the details on white. No tick, colour or bar marks a result; the figures do. Before a test has run it says "Not run yet", never a zero. Each miss is the customer's own words in bold, their meaning in `soft`, then what should have happened and why it did not; every line starts at the left, Arabic too. Score tables keep 16 px or more between the words of two columns, and a score never breaks onto a second line; with very large text on a phone the row names split instead.
- **Waiting, failed, paused.** An icon and one sentence; a failed message has "Try again" under it, and the paused line says in how many hours typing is back and sits over the message box while the buttons keep working.

- **Privacy, `/privacy`.** The same two halves as How it works: what matters most on the deep red, the details on white. What is kept stands in three columns (what, why, how long), stacked up to 900 px. Its top line has only "Open the demo", so it reads the same for someone who comes from WhatsApp.
- **Deleting data on the phone.** The question names every appointment that goes. "Delete it all" and "Keep my data" look the same. Afterwards the phone still shows the chat, as a real one does, with no button left in it.

**The salon's own staff page, `/staff`** (its styles are in `src/screens/staff.css`, on top of the demo's):

- **Three columns above 1240 px:** chats (272 px), the open chat, the diary. From 901 to 1240 px the diary is its own screen; up to 900 px one thing at a time, with an arrow back to the list.
- **Top line in deep red,** as on the salon's own site: its name, the screens with the number waiting, then who you are, light or dark, and Sign out in words. On a phone the last three sit in a menu under your name.
- **Chats by who must act:** Waiting for staff, With staff, With the assistant, Closed. A waiting chat has a `field` fill; the open one is filled in `ink`. Under the name is why it waits or who has it, else the last words.
- **An appointment in the chat** is a block in its stylist's colour. Pressed, it opens in the diary.
- **What just happened is said where it happened,** in the chat or over the day, in one sentence with no pop-up. A failure has the warning icon and stays until the next press.
- **Out of reach, signed out.** One line under the top line, with the time things were last read. Signed out in an open chat, the box over the reply says so and holds the one filled button; what was typed stays in sight.
- **The time now** is a line across the free part of the day and its time in the hours' column. It never crosses an appointment's words.
- **A long name in the diary** ends in "..."; it is whole when the appointment is opened. "new" after a name is never cut.
- **Staff replies are outlined in `ink`,** not filled: more than one person answers here, and a stylist's colour means their column.
- **Canceling takes two presses:** "Cancel appointment", then "Yes, cancel" or "Keep it" of one width, with who will be told, or that nobody will. The keyboard starts on "Keep it".
- **Closing a chat takes two presses** in the same way: "Close", then "Yes, close" or "Keep it open", under a line that says if the customer is told. The two take the place of "Return to assistant" and "Close", and the keyboard starts on "Keep it open".
- **The reply box** grows from one line to four, then scrolls. Enter sends, Shift and Enter starts a line; on a touch screen Enter starts a line and the arrow sends. A short chat sits at the bottom, by the box, but under a request it stays by the request. As the box grows, the last message stays in sight.
- **After every press the keyboard stays near:** on the same button, or on the heading of the side that changed.
- **A 20-minute appointment on a phone** is about 29 px high, less than the 44 px of every other button, so that a day stays in proportion. The same appointment opens from its chat by a full-size button.

## Do's and Don'ts

Do
- Write the stylist's name wherever their colour appears.
- Try each screen in Tamil and Arabic, in both themes.

Don't
- No gradient, shadow, photo of a person, or logo.
- No all-capitals labels, dots between words, arrows on links, or emoji.
- No colour, font, size, corner or time that is not in this file.
