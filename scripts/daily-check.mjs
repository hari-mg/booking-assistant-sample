// The daily check (SPEC 9), run by .github/workflows/daily-check.yml against the demo online: the pages open, the bot check stands and its secret is right, a haircut is booked
// at least 3 days ahead and seen in the staff diary, one question is answered from the salon's pages, the haircut is cancelled, and closed desks go.
// Exit 0 only when all of it is right. Any problem exits 1 with the reasons, which makes GitHub email the owner.
// It needs DEMO_URL and CHECK_KEY, installs nothing, and never prints a key. --fail-on-purpose proves that the email arrives.
const SITE = (process.env.DEMO_URL ?? "").replace(/\/+$/, ""), KEY = process.env.CHECK_KEY ?? "", RETRY_MS = Number(process.env.RETRY_MS ?? 5000);
const problems = [], notes = [], wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const wrong = (what) => { if (!problems.includes(what)) problems.push(what); };
class Stop extends Error {}
const stop = (what) => { wrong(what); throw new Stop(); };
/** The pages say "You can return an unopened product". */
const QUESTION = "Can I return a shampoo I have not opened?", QUOTE = /unopened/i;

let token = "";
/** Asks once more after a hiccup. A request that Cloudflare cut off (error 1102, too much computing time) is always reported. */
async function ask(path, { method = "GET", body, key = true } = {}, again = true) {
  let r, text;
  try {
    r = await fetch(SITE + path, { method, redirect: "manual", signal: AbortSignal.timeout(60_000), body: body && JSON.stringify(body), headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(method === "POST" ? { origin: SITE, "content-type": "application/json", ...(key ? { "x-check-key": KEY } : {}) } : {}) } });
    text = await r.text();
  } catch (e) {
    if (!again) stop(`could not reach ${path} (${e?.cause?.code ?? e?.name ?? "error"}).`);
    notes.push(`${path} did not answer, so it was tried again`); await wait(RETRY_MS); return ask(path, { method, body, key }, false);
  }
  let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
  const cut = !json && /\b1102\b/.test(text);
  if (cut) wrong(`Cloudflare cut off a request for using too much computing time: ${path}.`);
  if (r.status >= 500 && !json?.error && again) { if (!cut) notes.push(`${path} answered ${r.status}, so it was tried again`); await wait(RETRY_MS); return ask(path, { method, body, key }, false); }
  return { status: r.status, json, text, said: json?.error ? `${r.status}: ${String(json.error).slice(0, 200)}` : String(r.status) };
}
const post = (path, body = {}, more = {}) => ask(path, { method: "POST", body, ...more });
const must = (r, what) => { if (r.status !== 200) stop(`${what} (${r.said}).`); return r.json; };
/** What the chat said to this tap or message, of the kind that should come next. */
async function chat(body, kind, what) {
  const outs = must(await post("/api/chat", body), what).messages.flatMap((m) => (m.out ? [m.out] : [])), out = outs.findLast((o) => o.kind === kind);
  if (!out) stop(`${what} (it said ${outs.map((o) => o.key ?? o.kind).join(", ") || "nothing"}).`);
  return out;
}

async function pages() {
  for (const [path, has] of [["/", 'id="app"'], ["/widget", 'id="app"'], ["/js/main.js", "import"], ["/salon.css", "@font-face"]]) {
    const r = await ask(path); if (r.status !== 200 || !r.text.includes(has)) wrong(`${path} didn't open as it should (${r.said}).`);
  }
  if (!must(await ask("/api/config"), "the demo's settings didn't open").botCheck) wrong("the bot check is off.");
  const bare = await post("/api/open", {}, { key: false });
  if (bare.status === 200) wrong("A CHAT OPENED WITHOUT THE BOT CHECK.");
  else if (bare.status === 429) notes.push("visitors have used up today's limit, so the bot check itself couldn't be tried from outside");
  else if (bare.status !== 403) wrong(`opening a chat without the bot check should be refused, and answered ${bare.said}.`);
}

async function booking() {
  token = must(await post("/api/open", { language: "en" }), "no chat could be opened").token ?? stop("a new chat came without its key.");
  await chat({ action: "book", value: "haircut" }, "times", "a haircut offered no times");
  const from = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10), day = await chat({ action: "day", value: from }, "days", "no day had room");
  const slot = day.slots[0] ?? stop("no time was free at least 3 days ahead."), card = await chat({ action: "time", value: `${slot.staff}|${slot.start}` }, "card", "a free time gave no card");
  const booked = (await chat({ action: "confirm", value: card.changeId }, "done", "Confirm didn't book")).items[0];
  const inDiary = async () => must(await ask(`/api/staff/diary?date=${day.date}`), "the staff diary didn't open").staff.some((s) => s.bookings.some((b) => b.ref === booked.ref));
  if (!(await inDiary())) wrong("a booked haircut is not in the staff diary.");

  const t0 = Date.now(); let answer = null, said = "";
  for (let i = 0; i < 2 && !answer; i++) { // the model may slip once; twice is a fault
    const outs = must(await post("/api/chat", { text: QUESTION }), "a question got no reply").messages.flatMap((m) => (m.out ? [m.out] : []));
    answer = outs.find((o) => o.kind === "answer" && o.parts.some((p) => QUOTE.test(p.quote))); said = outs.map((o) => o.key ?? o.kind).join(", ");
    if (!answer && !i) notes.push(`the question was asked again, after: ${said}`);
  }
  if (!answer) wrong(`a question the salon's pages answer was not answered from them (it said ${said || "nothing"}).`);
  const ms = Date.now() - t0;

  const cancel = await chat({ action: "cancel", value: booked.ref }, "cancel_card", "Cancel gave no card");
  await chat({ action: "confirm", value: cancel.changeId }, "done", "the appointment couldn't be cancelled");
  if (await inDiary()) wrong("a cancelled haircut is still in the staff diary.");
  return ms;
}

async function cleanUp() {
  let deleted = 0, c;
  for (let i = 0; i < 30; i++) {
    const r = await post("/api/check"); if (r.status === 403) stop("the check key was refused: the one in GitHub and the one in Cloudflare differ.");
    c = must(r, "the clean-up didn't answer"); deleted += c.deleted; if (!c.more) break;
  }
  if (c.closed_over_a_day_ago !== 0) wrong(`${c.closed_over_a_day_ago} visitors' desks are still there more than a day after they closed.`);
  if (c.bot_secret !== "ok" && !c.bot_secret.includes("invalid-input-secret")) { // Cloudflare may slip once; only a refused secret is certain at once
    notes.push(`the bot check's secret was asked about again, after: ${c.bot_secret}`); await wait(RETRY_MS); c = { ...must(await post("/api/check"), "the clean-up didn't answer") };
  }
  if (c.bot_secret !== "ok") wrong(`NO VISITOR CAN OPEN A CHAT, or anyone can: Cloudflare doesn't accept the bot check's secret (${c.bot_secret}).`);
  // One slip is a note. Twice in two days for this check alone, or five for visitors, means search by meaning is down and answers are worse.
  const { check, visitors } = c.search_failed;
  if (check >= 2 || visitors >= 5) wrong(`search by meaning keeps failing (${check} times for this check, ${visitors} for visitors, since yesterday), so word search answers instead, which finds much less.`);
  else if (check + visitors) notes.push(`search by meaning failed ${check + visitors} time(s) since yesterday and word search answered`);
  if (token && (await ask("/api/chat")).status !== 410) wrong("this check's own desk is still open after it was closed.");
  return { ...c, deleted };
}

const part = async (run) => { try { return await run(); } catch (e) { if (!(e instanceof Stop)) wrong(`the check itself broke: ${String(e).slice(0, 200)}`); return null; } };
if (process.argv.includes("--fail-on-purpose")) wrong("failing on purpose, to prove that the email arrives. Nothing is wrong.");
else if (!SITE || !KEY) wrong("DEMO_URL or CHECK_KEY is not set, so nothing was checked.");
else {
  await part(pages);
  const ms = await part(booking);
  if (token) await part(() => post("/api/reset")); // closed first, so the clean-up deletes it
  const c = await part(cleanUp);
  for (const n of notes) console.log(`daily check: note: ${n}.`);
  if (!problems.length) console.log(`daily check: ok. Booked, seen in the diary, answered in ${ms} ms and cancelled; ${c.deleted} closed desks deleted; ${Math.round(c.check_neurons)} Neurons used by checks today, ${Math.round(c.visitor_neurons)} by visitors, ${c.rows_written} rows written.`);
}
for (const p of problems) console.error(`daily check: ${p}`);
process.exitCode = problems.length ? 1 : 0;
