// The two pages beside the demo. Only what is built is claimed here, and every figure comes from scores.js.
import { html } from "./dom.js";
import { SCORES } from "./scores.js";

const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const of = ([passed, all]) => `${passed} of ${all}`;

export function report(config) {
  const { claude, demo } = SCORES;
  const table = (head, rows) => html`<table><thead><tr><th scope="col">${head}</th><th scope="col">Claude</th><th scope="col">Free demo model</th></tr></thead><tbody>${rows.map(([n, a, b]) => html`<tr><th scope="row">${n}</th><td class="num">${of(a)}</td><td class="num">${of(b)}</td></tr>`)}</tbody></table>`;
  return html`<section class="lead" data-scroll="report-lead"><h2>Test report</h2><p>Claude passed ${of(claude.all)} test conversations. The free demo model passed ${of(demo.all)}.</p>
      <p>Each one ran three times on ${day(SCORES.date)}, and passed only if all three runs passed. We kept them aside until that run.</p>
      <ul class="sure">${SCORES.guarantees.map((g) => html`<li><b>${g.name}</b><span class="num">${of([g.passed, g.of])} tests</span></li>`)}</ul><p>Code holds these three, not the AI. If one fails, nothing goes live.</p></section>
    <section class="body" data-scroll="report-body" tabindex="0" role="region" aria-label="Scores">${table("Conversations by what was asked", Object.keys(claude.kinds).map((k) => [k, claude.kinds[k], demo.kinds[k]]))}${table("By language", Object.keys(claude.languages).map((l) => [config.languageNames[l], claude.languages[l], demo.languages[l]]))}
      <div><h3>How to read this</h3><p>The customers followed a script, and there are only four conversations for each language besides English. The free demo model, Gemma 4 26B, ran on our own computer for this test.</p></div>
      <div><h3>What it missed</h3><p>Claude missed none, so this test can't show where Claude fails. The free demo model missed ${demo.missed.length}:</p>
        <ul class="missed">${demo.missed.map((m) => html`<li><b lang="${m.lang}" dir="auto">${m.said}</b>${m.lang === "en" ? "" : html`<span>${m.english}</span>`}<p>${m.note}</p></li>`)}</ul></div>
      <div><h3>What would raise the score</h3><p>A stronger model: Claude passed all ${demo.missed.length} on the same code.</p><p>Our own code: it now uses the day's name when the date is missing. With that, the same replies pass the Thursday and Saturday conversations. The scores here are from before that change.</p></div></section>`;
}

const WHO = [["The AI", "Reads the message, picks one step, and answers from the salon's own pages."], ["Code", "Finds free times, checks every change against the salon's rules, and saves it."], ["The customer", "Presses Confirm. Nothing is booked before that."], ["Your staff", "Agree to late changes, and can take over any chat."]];
const LANES = [["Book, move or cancel", ["The AI reads the message and picks one step", "Code finds free times in the diary", "The customer presses Confirm", "Code checks again and saves it"]], ["Ask a question", ["The AI looks in the salon's pages", "It answers in the customer's language", "Code checks that the quote is real"]], ["Health or complaints", ["The assistant asks staff", "Staff take over the chat", "They hand it back or close it"]]];
const STATES = [["With assistant", "The assistant answers."], ["Waiting for staff", "Staff have been asked. Buttons still book."], ["With staff", "A person is answering. The assistant is silent."], ["Closed", "Writing again opens a new chat."]];

export function how() {
  return html`<section class="lead" data-scroll="how-lead"><h2>How it works</h2><p>The AI reads and answers. It can never change your diary.</p>
      <ul class="sure who">${WHO.map(([n, t]) => html`<li><b>${n}</b><span>${t}</span></li>`)}</ul><p>Buttons use no AI, so booking by button works even when the day's AI budget is used up.</p></section>
    <section class="body" data-scroll="how-body" tabindex="0" role="region" aria-label="Details"><div class="lanes">${LANES.map(([n, steps]) => html`<div><h3>${n}</h3><ol>${steps.map((x) => html`<li>${x}</li>`)}</ol></div>`)}</div>
      <p>When the assistant is not sure what you mean, it asks again or offers a person. It does not call staff by itself.</p>
      <div><h3>Where a chat can be</h3><ul class="sure who">${STATES.map(([n, t]) => html`<li><b>${n}</b><span>${t}</span></li>`)}</ul></div>
      <div class="facts"><div><h3>Limits</h3><p>Each visitor can send a set number of typed messages a day. When the day's AI budget is used up, typed replies pause until 00:00 UTC. Booking by button still works.</p></div>
        <div><h3>Privacy</h3><p>Other visitors can't see your chats. An AI reads what you type. Your copy of the demo closes 24 hours after you last used it. We keep daily counts, with no words. Please don't type real names or numbers.</p><p class="onward"><a href="/privacy">Privacy and deleting your data</a></p></div>
        <div><h3>Running cost</h3><p>WhatsApp replies in North America: 1,000 a month free, then US$0.0034 each, as Meta's pages said on December 22, 2026. With Claude Sonnet, the AI cost of a conversation in our test was under 1 US cent, by estimate.</p></div>
        <div><h3>Not in this demo</h3><p>Alerts to a real team, staff sign-in, sending through WhatsApp itself, and reminders on a schedule.</p></div></div></section>`;
}
