// A customer has their data deleted from their own WhatsApp chat (SPEC 4.12): one question, everything of theirs at once, nothing of anyone else's.
import { describe, expect, it } from "vitest";
import { contextOf } from "../../src/booking/diary.ts";
import { receive } from "../../src/chat/engine.ts";
import { deps } from "../../src/context.ts";
import { phrasesFor, SETS } from "../../src/words/phrases.ts";
import { db, raw } from "../shared/helpers.ts";
import { browser, chi, HOUR, NOW, opened, step } from "./app.ts";
import { from, ids, press, salon, staffMember, text, writes, type Salon } from "./sign-in.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const en = phrasesFor("en").leaving, bodyOf = (p: Any): string => p?.text?.body ?? p?.interactive?.body.text ?? "", said = (sent: Any[]) => sent.map(bodyOf).join("\n---\n");
const idFor = (sent: Any[], prefix: string) => { const id = ids(sent).find((i) => i.startsWith(prefix)); expect(id, JSON.stringify(sent)).toBeDefined(); return id!; };
/** A customer books the first free time of a day. */
async function books(s: Salon, who = from(), name = "Priya", day = "2027-01-19", service = "haircut") {
  await writes(s, who, press(`book|${service}`), name);
  const card = await writes(s, who, press(idFor(await writes(s, who, press(`day|${day}`), name), "time|")), name);
  await writes(s, who, press(idFor(card, "confirm|")), name);
  return who;
}
const TABLES = ["records", "changes", "change_writes", "change_checks", "log", "tasks", "messages", "chats", "chat_requests", "chat_notices", "customers", "wa_seen", "wa_sent", "reminders", "counters", "leaving"];
/** Every row in the database that holds this text anywhere. */
async function rowsWith(what: string): Promise<string[]> {
  const found: string[] = [];
  for (const t of TABLES) for (const r of (await db.prepare(`SELECT * FROM ${t}`).all()).results) if (JSON.stringify(r).includes(what)) found.push(`${t} ${JSON.stringify(r)}`);
  return found;
}
const holds = async (desk: string) => Object.fromEntries(await Promise.all(["records", "changes", "log", "tasks", "messages", "chats", "customers", "wa_sent"].map(async (t) => [t, JSON.stringify((await db.prepare(`SELECT * FROM ${t} WHERE desk = ? ORDER BY rowid`).bind(desk).all()).results)])));
const appointments = async (s: Salon, who: string) => (await db.prepare("SELECT rec FROM records WHERE desk = ? AND kind = 'booking' AND field = 'customer' AND value = ?").bind(s.desk, `wa:${who}`).all<{ rec: string }>()).results.map((r) => r.rec);
/** Time goes on after a deletion: what is written in that very second counts as written before it. */
const later = <T>(s: Salon, x: T): T => { s.app.now += 2; return x; };
const erase = async (s: Salon, who: string) => later(s, await writes(s, who, press(idFor(await writes(s, who, text("Delete my data")), "erase|"))));

describe("deleting, from the customer's side", () => {
  it("says what goes and which appointment is canceled, asks once, and does it", async () => {
    const s = salon(), who = await books(s), asked = await writes(s, who, text("Delete my data"));
    expect(asked).toHaveLength(1); expect(asked[0].interactive.action.buttons.map((b: Any) => b.reply.title)).toEqual(["Delete it all", "Keep my data"]);
    expect(bodyOf(asked[0])).toBe(`Delete your data?\n\n${en.what}\n\nThis will be canceled:\nHaircut with Dana, Tuesday, January 19, 10:00 am`);
    const done = await writes(s, who, press(idFor(asked, "erase|")));
    expect(done.map(bodyOf)).toEqual(["Your data is deleted and your appointment is canceled.\n\nIf you write again, a new chat starts."]);
    expect(s.asked).toHaveLength(0); // no model took part
    expect(await rowsWith(who)).toEqual([]); expect(await rowsWith("Priya\"")).toEqual([]);
  });
  it("names no appointment when there is none, and keeps everything on Keep my data", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine"));
    const asked = await writes(s, who, text("please delete all my data")); expect(bodyOf(asked[0])).toBe(`${en.question}\n\n${en.what}`);
    expect((await writes(s, who, press(idFor(asked, "keep_data")))).map(bodyOf)).toEqual(["Nothing was deleted."]);
    expect((await rowsWith(who)).length).toBeGreaterThan(0);
    // The question that was answered with Keep is over: its other button asks again.
    expect(bodyOf((await writes(s, who, press(idFor(asked, "erase|"))))[0])).toContain(en.question);
  });
  it("cancels one less than 24 hours away too, a late request that waits, and a color with its test", async () => {
    const s = salon(), who = from();
    await writes(s, who, press("book|full_color"));
    const card = await writes(s, who, press(idFor(await writes(s, who, press("day|2027-01-19")), "time|"))); await writes(s, who, press(idFor(card, "confirm|")));
    const [test] = (await db.prepare("SELECT rec FROM records WHERE desk = ? AND field = 'service' AND value = 'patch_test'").bind(s.desk).all<{ rec: string }>()).results;
    const start = Number((await db.prepare("SELECT value FROM records WHERE desk = ? AND rec = ? AND field = 'start'").bind(s.desk, test!.rec).first<{ value: string }>())!.value);
    s.app.now = start - 3 * HOUR;
    const dana = await staffMember(s, "dana@example.com");
    await writes(s, who, press(idFor(await writes(s, who, press(`cancel|${test!.rec}`)), "send"))); expect((await dana.get("inbox")).body.requests).toHaveLength(1);
    const asked = await writes(s, who, text("Delete my data")); expect(bodyOf(asked[0]).split("canceled:\n")[1]!.split("\n")).toHaveLength(2);
    expect(said(await writes(s, who, press(idFor(asked, "erase|"))))).toContain("your appointments are canceled");
    expect((await dana.get("inbox")).body).toMatchObject({ chats: [], requests: [] }); expect(await rowsWith(who)).toEqual([]);
  });
  it("takes a noted reaction with it", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from(); await writes(s, who, press("book|full_color"));
    await writes(s, who, press(idFor(await writes(s, who, press(idFor(await writes(s, who, press("day|2027-01-19")), "time|"))), "confirm|")));
    const [test] = (await db.prepare("SELECT rec FROM records WHERE desk = ? AND field = 'service' AND value = 'patch_test'").bind(s.desk).all<{ rec: string }>()).results;
    expect((await dana.post("change", { tool: "record_patch_test", args: { ref: test!.rec, result: "reaction" } })).body.ok).toBe(true);
    await erase(s, who); expect((await db.prepare("SELECT * FROM records WHERE desk = ? AND value IN ('reaction', 'yes')").bind(s.desk).all()).results).toEqual([]);
  });
  it("starts afresh when they write again, and says once more that an AI answers", async () => {
    const s = salon(), who = await books(s); await erase(s, who);
    const again = await writes(s, who, press("mine")); expect(bodyOf(again[0])).toContain("An AI answers here"); expect(said(again)).toContain("You have no appointments yet.");
  });
  it("asks in the language it was asked in, and in the chat's own once that is known", async () => {
    const ta = phrasesFor("ta").leaving, latin = phrasesFor("ta-latin").leaving, s = salon();
    const someone = async () => { const who = from(); await writes(s, who, press("mine")); return who; };
    expect(said(await writes(s, await someone(), text("என் தரவை நீக்கு")))).toContain(ta.question);
    expect(said(await writes(s, await someone(), text("En data delete pannunga")))).toContain(latin.question);
    const spanish = from(); await writes(s, spanish, press("language|es")); expect(said(await writes(s, spanish, text("என் தரவை நீக்கு")))).toContain(ta.question);
    const who = from(); await writes(s, who, press("language|ta")); const asked = await writes(s, who, text("Delete my data")); expect(said(asked)).toContain(ta.question);
    expect(said(await writes(s, who, press(idFor(asked, "erase|"))))).toContain(ta.done);
  });
  it("takes the button's own words, or a yes, typed right after the question", async () => {
    for (const [words, gone] of [["Delete it all", true], ["yes", true], ["keep my data", false]] as const) {
      const s = salon(), who = from(); await writes(s, who, press("mine")); await writes(s, who, text("Delete my data")); s.app.now += 5;
      const r = await writes(s, who, text(words)); expect([words, said(r).includes("Your data is deleted."), (await rowsWith(who)).length === 0]).toEqual([words, gone, gone]);
    }
  });
  it("never takes a yes for a deletion once something else was said", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine")); await writes(s, who, text("Delete my data")); await writes(s, who, press("mine")); s.app.now += 5;
    s.replies = [step({ step: "other" })]; await writes(s, who, text("yes")); expect((await rowsWith(who)).length).toBeGreaterThan(0);
  });
});

describe("when it is asked", () => {
  it("works while staff have the chat, and leaves the chat theirs until it goes", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from(); await writes(s, who, text("person"));
    const [chat] = (await dana.get("inbox")).body.chats; await dana.post("take", { chat: chat.id });
    const asked = await writes(s, who, text("Delete my data")); expect(said(asked)).toContain(en.question); expect((await dana.get("inbox")).body.chats[0].status).toBe("staff");
    await writes(s, who, press(idFor(asked, "erase|"))); expect((await dana.get("inbox")).body.chats).toEqual([]);
    expect((await dana.get(`chat?id=${chat.id}`)).status).toBe(404); expect((await dana.post("reply", { chat: chat.id, text: "Hello?", id: "r1" })).status).toBe(404);
  });
  it("works past every daily limit, and with no budget for the model", async () => {
    const s = salon({ WA_SENDER_DAILY: "1", WA_DAILY: "1", VISITOR_TYPED: "0", DEMO_DAILY_NEURONS: "200" }), who = from();
    await db.prepare("DELETE FROM counters WHERE who = 'whatsapp'").run();
    for (let i = 0; i < 4; i++) await writes(s, who, press("mine"));
    expect(said(await erase(s, who))).toContain("Your data is deleted"); expect(await rowsWith(who)).toEqual([]);
  });
  it("works after the messages were cleared, with only an appointment left", async () => {
    const s = salon(), who = await books(s);
    await db.batch(["messages", "wa_sent", "chats", "customers"].map((t) => db.prepare(`DELETE FROM ${t} WHERE desk = ?`).bind(s.desk)));
    expect(said(await erase(s, who))).toContain("your appointment is canceled"); expect(await rowsWith(who)).toEqual([]);
  });
  it("answers someone it knows nothing about without keeping anything", async () => {
    const s = salon(), who = from(), r = await writes(s, who, text("Delete my data"));
    expect(r.map(bodyOf)).toEqual(["Your data is deleted.\n\nIf you write again, a new chat starts."]); expect(await rowsWith(who)).toEqual([]);
    expect((await holds(s.desk)).chats).toBe("[]");
  });
  it("asks at most 20 times a day", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine")); let n = 0;
    for (let i = 0; i < 23; i++) n += (await writes(s, who, text("Delete my data"))).length;
    expect(n).toBe(20);
  });
});

describe("an old button", () => {
  it("asks again after 15 minutes", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"); s.app.now += 16 * 60;
    expect(said(await writes(s, who, press(id)))).toContain(en.question); expect(await appointments(s, who)).toHaveLength(1);
  });
  it("never cancels an appointment that wasn't named", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine")); const id = idFor(await writes(s, who, text("Delete my data")), "erase|");
    await books(s, who); const again = await writes(s, who, press(id));
    expect(said(again)).toContain("This will be canceled:\nHaircut with"); expect(await appointments(s, who)).toHaveLength(1);
    expect(said(await writes(s, who, press(idFor(again, "erase|"))))).toContain("your appointment is canceled");
  });
  it("nor one that staff moved since", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"), [ref] = await appointments(s, who);
    const { slots } = (await dana.get(`times?ref=${ref}`)).body; expect((await dana.post("change", { tool: "staff_move", args: { moves: [{ ref, ...slots[0] }] } })).body.ok).toBe(true);
    expect(said(await writes(s, who, press(id)))).toContain(en.question); expect(await appointments(s, who)).toHaveLength(1);
  });
  it("pressed twice, or at the same moment, deletes once and never brings them back", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|");
    await Promise.all([writes(s, who, press(id)), writes(s, who, press(id))]); s.app.now += 2; expect(said(await writes(s, who, press(id)))).toContain("Your data is deleted.");
    expect(await rowsWith(who)).toEqual([]); expect((await db.prepare("SELECT COUNT(*) AS n FROM log WHERE desk = ? AND sentence LIKE 'Deleted their data%'").bind(s.desk).first<{ n: number }>())!.n).toBe(1);
  });
  it("from another customer does nothing to this one", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"), other = from();
    await writes(s, other, press("mine")); await writes(s, other, press(id)); expect(await appointments(s, who)).toHaveLength(1);
  });
});

describe("what is left behind", () => {
  it("leaves everyone else's rows exactly as they were", async () => {
    const s = salon(), owen = await books(s, from(), "Owen", "2027-01-20"), before = await holds(s.desk), who = await books(s, from(), "Priya", "2027-01-20");
    await erase(s, who); const after = await holds(s.desk);
    const line = JSON.parse(after.log!).at(-1); after.log = JSON.stringify(JSON.parse(after.log!).slice(0, -1)); expect(after).toEqual(before); expect(line).toMatchObject({ task: "", record: "", change_id: null, detail: "{}" });
    expect(await appointments(s, owen)).toHaveLength(1);
  });
  it("tells staff which time is free again, with no name", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = await books(s); await erase(s, who);
    const [top, ...rest] = (await dana.get("activity")).body.rows; expect(top).toMatchObject({ who: "Customer", what: "Deleted their data. Tue, January 19, 10:00 am with Dana is free again", chat: "" }); expect(rest.map((r: Any) => r.what)).toEqual(["Signed in for the first time"]);
  });
  it("lets someone else book the freed time", async () => {
    const s = salon(), who = await books(s); await erase(s, who); const next = await books(s, from(), "Owen");
    const start = async (w: string) => (await db.prepare("SELECT s.value FROM records c JOIN records s ON s.desk = c.desk AND s.rec = c.rec AND s.field = 'start' WHERE c.desk = ? AND c.field = 'customer' AND c.value = ?").bind(s.desk, `wa:${w}`).first<{ value: string }>())?.value;
    expect(Number(await start(next))).toBe(chi(19, "10:00"));
  });
  it("frees a time that a ready-made appointment had left, and not one it still holds", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"); await writes(s, from(), press("mine"));
    const c = await contextOf(db, s.app.business, s.desk, "", NOW), ready = c.refs.map((r) => ({ r, start: Number(c.records.value("booking", r, "start")), staff: c.records.value("booking", r, "staff")!, service: c.records.value("booking", r, "service")! })).find((x) => x.service === "haircut" && x.start > NOW + 2 * 86_400)!;
    const block = c.records.changed().length ? "" : (await import("../../src/booking/rules.ts")).blocksOf(s.app.business, ready)[0]!, holder = async () => (await contextOf(db, s.app.business, s.desk, "", NOW)).records.value("block", block, "holder");
    expect(await holder()).toBe(ready.r); expect((await dana.post("change", { tool: "staff_cancel", args: { ref: ready.r } })).body.ok).toBe(true); expect(await holder()).toBe("free");
    const who = from(); await writes(s, who, press("book|haircut")); const card = await writes(s, who, press(`time|${ready.staff}|${ready.start}`)); await writes(s, who, press(idFor(card, "confirm|"))); expect(await holder()).not.toBe("free");
    await erase(s, who); expect(await holder()).toBe("free");
  });
  it("is not brought back by a reply the model was still working on", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine")); const asked = await writes(s, who, text("Delete my data"));
    const chat = (await db.prepare("SELECT id FROM chats WHERE desk = ?").bind(s.desk).first<{ id: string }>())!.id, d = deps(s.app, { visitor: "slow", address: "" });
    const model = { ...d.model, chat: async () => { await writes(s, who, press(idFor(asked, "erase|"))); return { text: step({ step: "person" }), usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 }; } } as typeof d.model;
    expect(await receive({ ...d, model }, { desk: s.desk, chat }, { kind: "text", text: "I would like to see someone about my hair" }, s.app.now)).toEqual([]);
    expect(await rowsWith(who)).toEqual([]); expect(await rowsWith(chat)).toEqual([]); expect(await rowsWith("about my hair")).toEqual([]);
  });
  it("says so again if WhatsApp did not take the last message", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"), meta = s.outside;
    s.outside = (url) => (url.includes("graph.facebook.com") ? Response.json({ error: {} }, { status: 500 }) : meta(url)); await writes(s, who, press(id)); expect(await rowsWith(who)).toEqual([]);
    s.outside = meta; s.app.now += 2; expect(said(await writes(s, who, press(id)))).toContain("Your data is deleted.");
  });
});

describe("the ids that stay are codes", () => {
  it("holds no message id and no user id among the seen messages and the day's counts", async () => {
    const s = salon(), who = await books(s); await writes(s, who, text("person")); await writes(s, "", null, "", { statuses: [{ id: "wamid.never-sent-here", status: "failed" }] });
    const kept = JSON.stringify([(await db.prepare("SELECT id FROM wa_seen WHERE desk = ?").bind(s.desk).all()).results, (await db.prepare("SELECT who, what FROM counters").all()).results]);
    expect(kept).toContain("failed:"); for (const x of ["wamid.", who, "US."]) expect(kept).not.toContain(x);
  });
  it("still holds the day's limit after a deletion", async () => {
    const s = salon({ WA_SENDER_DAILY: "3" }), who = from(); await db.prepare("DELETE FROM counters WHERE who = 'whatsapp'").run();
    for (let i = 0; i < 3; i++) await writes(s, who, press("mine")); await erase(s, who);
    expect(said(await writes(s, who, press("mine")))).toContain("I can't reply to any more messages today");
  });
});

describe("work under way while someone leaves", () => {
  /** Something else happens just before the first query that matches, once. */
  const before = (s: Salon, what: RegExp, then: () => Promise<unknown>) => {
    const real = s.app.db, inner = new WeakMap<object, [string, D1PreparedStatement]>(); let done = false;
    const now = async (sql: string) => { if (done || !what.test(sql)) return; done = true; const own = s.app.db; s.app.db = real; await then(); s.app.db = own; };
    const wrap = (sql: string, st: D1PreparedStatement): Any => { const w = { bind: (...v: unknown[]) => wrap(sql, st.bind(...v)), first: async (c?: string) => (await now(sql), c === undefined ? st.first() : st.first(c)), run: async () => (await now(sql), st.run()), all: async () => (await now(sql), st.all()) }; inner.set(w, [sql, st]); return w; };
    s.app.db = { prepare: (sql: string) => wrap(sql.trim(), real.prepare(sql)), batch: async (l: Any[]) => { for (const x of l) await now(inner.get(x)![0]); return real.batch(l.map((x) => inner.get(x)![1])); } } as Any;
    return { stop: () => { s.app.db = real; }, happened: () => done };
  };
  /** They leave in the middle of `act`: nothing of them is there afterwards. */
  const cleanly = async (s: Salon, who: string, what: RegExp, act: () => Promise<unknown>) => {
    const id = idFor(await writes(s, who, text("Delete my data")), "erase|"), b = before(s, what, () => writes(s, who, press(id)));
    await act().catch(() => {}); b.stop();
    expect([String(what), b.happened(), await rowsWith(who)]).toEqual([String(what), true, []]);
  };
  it("a second press and a tap on a time bring nothing back", async () => {
    for (const what of [/^INSERT INTO leaving/, /FROM messages WHERE/, /^SELECT .* AS known/]) { const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"); await cleanly(s, who, what, () => writes(s, who, press(id))); }
    for (const what of [/^INSERT INTO customers/, /^INSERT INTO tasks/, /^INSERT INTO changes/]) {
      const s = salon(), who = await books(s); await writes(s, who, press("book|haircut")); const time = idFor(await writes(s, who, press("day|2027-01-20")), "time|");
      await cleanly(s, who, what, () => writes(s, who, press(time)));
    }
  });
  it("a chat that was about to open does not", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"), status = (x: string) => db.prepare("UPDATE chats SET status = ? WHERE desk = ? AND customer = ?").bind(x, s.desk, `wa:${who}`).run();
    await status("closed"); const b = before(s, /^INSERT OR IGNORE INTO chats/, async () => { await status("assistant"); await writes(s, who, press(id)); });
    await writes(s, who, press("mine")); b.stop(); expect([b.happened(), await rowsWith(who)]).toEqual([true, []]);
  });
  it("staff moving the appointment bring nothing back", async () => {
    for (const what of [/^INSERT INTO tasks/, /^INSERT INTO changes/]) {
      const s = salon(), who = await books(s), dana = await staffMember(s, "dana@example.com"), [ref] = await appointments(s, who);
      const { byHand } = await import("../../src/channels/staff.ts");
      void dana; await cleanly(s, who, what, () => byHand(s.app.db, s.app.business, { desk: s.desk, tool: "staff_move", args: { moves: [{ ref: ref!, staff: "mei", start: chi(20, "17:00") }] } }, s.app.now));
    }
  });
  it("a reminder brings nothing back, also when the chat was closed", async () => {
    const { remind } = await import("../../src/reminders.ts"), s = salon(), who = await books(s);
    const id = idFor(await writes(s, who, text("Delete my data")), "erase|"), status = (x: string) => db.prepare("UPDATE chats SET status = ? WHERE desk = ? AND customer = ?").bind(x, s.desk, `wa:${who}`).run();
    await status("closed"); const b = before(s, /^INSERT INTO chats/, async () => { await status("assistant"); await writes(s, who, press(id)); });
    await remind(s.app, s.desk, { all: true }); b.stop(); expect([b.happened(), await rowsWith(who)]).toEqual([true, []]);
  });
  it("a message written before it and brought late is not answered; one written after it starts a new chat", async () => {
    const s = salon(), who = await books(s); await erase(s, who); const at = s.app.now;
    s.app.now = at - 60; const { inbound } = await import("../../src/wa/inbound.ts"), late = (id: string, input: Any) => ({ id, from: who, phone: "", address: who, name: "Priya", at: at - 30, input }); s.app.now = at;
    const sent = s.sent.length; for (const input of [{ kind: "text", text: "hi" }, { kind: "text", text: "Delete my data" }, { kind: "tap", action: "mine", value: "" }]) await inbound(s.app, s.desk, late(crypto.randomUUID(), input) as Any);
    expect(s.sent.length).toBe(sent); expect(await rowsWith(who)).toEqual([]);
    expect(said(await writes(s, who, press("mine")))).toContain("An AI answers here");
  });
});

describe("an old request that comes late", () => {
  it("is not answered once they are back, and leaves their new appointment alone", async () => {
    const s = salon(), who = await books(s); await erase(s, who); const wrote = s.app.now - 60; await books(s, who, "Priya", "2027-01-20");
    const { inbound } = await import("../../src/wa/inbound.ts"), sent = s.sent.length;
    await inbound(s.app, s.desk, { id: crypto.randomUUID(), from: who, phone: "", name: "Priya", at: wrote, input: { kind: "text", text: "Delete my data" } } as Any); await s.flush();
    expect(s.sent.length).toBe(sent); expect(await appointments(s, who)).toHaveLength(1);
  });
});

describe("other customers", () => {
  it("a friend's chat saved a moment later does not bring the id back", async () => {
    const s = salon(), who = await books(s), friend = from(), { openChatOf, saveState } = await import("../../src/chat/store.ts"); await writes(s, friend, press("mine"), "Owen");
    const chat = (await openChatOf(db, s.desk, `wa:${friend}`, "wa"))!; chat.state.proven = { ABCD2345: `wa:${who}` };
    await saveState(db, chat, s.app.now).run(); expect((await openChatOf(db, s.desk, `wa:${friend}`, "wa"))!.state.proven).toEqual({ ABCD2345: `wa:${who}` });
    await erase(s, who); await saveState(db, chat, s.app.now).run(); expect(await rowsWith(who)).toEqual([]);
    expect((await openChatOf(db, s.desk, `wa:${friend}`, "wa"))!.state.proven).toEqual({ ABCD2345: "" });
  });
  it("someone who proved the appointment no longer holds the customer's id", async () => {
    const s = salon(), who = await books(s), [ref] = await appointments(s, who), friend = from();
    await db.prepare("UPDATE customers SET phone = '13125550148' WHERE desk = ? AND id = ?").bind(s.desk, `wa:${who}`).run();
    for (const phone of ["13125550199", "13125550148"]) { s.replies = [step({ step: "cancel", reference: ref! })]; await writes(s, friend, text(`please cancel ${ref} for me`), "Owen"); await writes(s, friend, text(phone), "Owen"); }
    expect((await rowsWith(who)).filter((r) => r.startsWith("chats"))).toHaveLength(2); // the friend's own chat holds it too
    await erase(s, who); expect(await rowsWith(who)).toEqual([]); expect((await db.prepare("SELECT COUNT(*) AS n FROM counters WHERE what = ?").bind(`miss:${ref}`).first<{ n: number }>())!.n).toBe(0);
    expect((await writes(s, friend, press("mine"), "Owen")).length).toBeGreaterThan(0);
  });
  it("one move by staff is about one customer", async () => {
    const s = salon(), a = await books(s), b = await books(s, from(), "Owen", "2027-01-20"), [x] = await appointments(s, a), [y] = await appointments(s, b), { byHand } = await import("../../src/channels/staff.ts");
    expect(await byHand(db, s.app.business, { desk: s.desk, tool: "staff_move", args: { moves: [{ ref: x!, staff: "dana", start: chi(19, "14:00") }, { ref: y!, staff: "dana", start: chi(20, "14:00") }] } }, s.app.now)).toMatchObject({ ok: false, why: "not_found" });
  });
});

describe("the question", () => {
  it("names an appointment that has begun and is not over", async () => {
    const s = salon(), who = await books(s); s.app.now = chi(19, "10:10");
    expect(said(await writes(s, who, text("Delete my data")))).toContain("This will be canceled:\nHaircut with Dana"); s.app.now = chi(19, "12:10");
    expect(said(await writes(s, who, text("Delete my data")))).not.toContain("canceled:");
  });
  it("answers an old Keep button in its own language", async () => {
    const s = salon(), who = from(); await writes(s, who, press("mine")); const asked = await writes(s, who, text("என் தரவை நீக்கு")), keep = idFor(asked, "keep_data");
    later(s, await writes(s, who, press(idFor(asked, "erase|")))); expect(said(await writes(s, who, press(keep)))).toContain(phrasesFor("ta").leaving.done);
  });
});

describe("the database", () => {
  it("still refuses to delete anything of a live desk, and a customer on their way out opens only their own rows", async () => {
    const s = salon(), who = await books(s), other = await books(s, from(), "Owen", "2027-01-20");
    for (const t of ["records", "changes", "log"]) expect([t, await raw(`DELETE FROM ${t} WHERE desk = ?`, s.desk)]).toEqual([t, false]);
    for (const t of ["change_writes", "change_checks"]) expect([t, await raw(`DELETE FROM ${t} WHERE change_id IN (SELECT id FROM changes WHERE desk = ?)`, s.desk)]).toEqual([t, false]);
    await db.prepare("INSERT INTO leaving (desk, customer) VALUES (?, ?)").bind(s.desk, `wa:${who}`).run();
    const of = (w: string) => `(SELECT c.id FROM changes c JOIN tasks t ON t.id = c.task WHERE t.scope = 'wa:${w}')`;
    for (const t of ["change_checks", "change_writes", "records"]) { expect([t, await raw(`DELETE FROM ${t} WHERE change_id IN ${of(other)}`)]).toEqual([t, false]); expect([t, await raw(`DELETE FROM ${t} WHERE change_id IN ${of(who)}`)]).toEqual([t, true]); }
    for (const w of [other, who]) expect(await raw("DELETE FROM log WHERE task IN (SELECT id FROM tasks WHERE scope = ?)", `wa:${w}`)).toBe(w === who);
    await db.prepare("DELETE FROM leaving WHERE desk = ?").bind(s.desk).run();
  });
  it("costs few enough queries for the free plan", async () => {
    const s = salon(), who = await books(s), id = idFor(await writes(s, who, text("Delete my data")), "erase|"), { metered } = await import("../../src/shared/limits.ts"), m = metered(db);
    s.app.db = m.db; await writes(s, who, press(id)); expect(m.queries()).toBeLessThan(25);
  });
});

describe("the first message on WhatsApp", () => {
  it("says once per chat that an AI answers and where the privacy page is, in every language", async () => {
    const s = salon(), who = from(), first = await writes(s, who, press("mine"));
    expect(bodyOf(first[0])).toBe("An AI answers here, and our staff can read this chat.\n\nPrivacy:\nbooking.test/privacy"); expect(said(await writes(s, who, press("mine")))).not.toContain("An AI answers");
    for (const set of SETS) expect(phrasesFor(set).leaving.notice, set).toMatch(/AI|IA|ذكاء/);
  });
  it("is not on the website", async () => {
    const w = salon(), b = await opened(w); expect(JSON.stringify((await b.get("/api/chat")).body.messages)).not.toContain("notice");
  });
});

describe("the demo's phone", () => {
  it("shows the last message, which the server does not keep", async () => {
    const w = salon(), b = await opened(w); let r = (await b.post("/api/phone", { text: "Delete my data" })).body;
    expect(r.left.map(bodyOf)).toEqual([expect.stringContaining("Your data is deleted.")]);
    await b.post("/api/phone", { reply: "book|haircut" }); r = (await b.post("/api/phone", { text: "Delete my data" })).body; expect(r.left).toBeUndefined();
    const id = ids(r.messages.map((m: Any) => m.sent)).find((x) => x.startsWith("erase|"))!; r = (await b.post("/api/phone", { reply: id })).body;
    expect(r).toMatchObject({ messages: [], chat: null }); expect(r.left.map(bodyOf)).toEqual([expect.stringContaining("Your data is deleted.")]);
    expect((await b.get("/api/chat")).body.messages.length).toBeGreaterThan(0); // the website chat of the same visitor is another customer's
  });
  it("has no such buttons on the website", async () => { const w = salon(), b = await opened(w); expect((await b.post("/api/chat", { action: "erase", value: "x" })).status).toBe(400); });
});

describe("/privacy", () => {
  it("is a public page of plain HTML", async () => {
    const w = salon(), b = browser(w);
    for (const path of ["/privacy", "/privacy/"]) { const r = await b.get(path); expect([path, r.status]).toEqual([path, 200]); expect(r.body).toContain("Hariharan Mohan"); expect(r.headers.get("content-security-policy")).toContain("style-src 'self'"); }
    expect((await b.get("/privacy.css")).status).toBe(200);
  });
});
