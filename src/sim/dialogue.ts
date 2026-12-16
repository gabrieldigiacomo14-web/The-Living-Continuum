// Conversations. The engine decides what a conversation topic achieves
// (relationship change, facts learned, a job offer) from the people's real
// circumstances; lines of dialogue are generated from that outcome. An AI
// narrator may later re-voice a line, but cannot change the outcome.

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, ageOn } from "../core/time";
import { formatMoney } from "../economy/money";
import type { Game } from "./game";
import { clamp, fullName, mood, practice, skillLevel } from "./people";
import type { Person, Relationship, TalkTopic } from "./types";
import { remember, shiftText, daysText } from "./actions";

export interface DialogueLine {
  speaker: string;
  text: string;
}

export interface DialogueResult {
  with: string;
  topic: TalkTopic;
  success: boolean;
  lines: DialogueLine[];
  friendship: number;
  learned?: string;
  hired?: string;
}

export const TOPIC_LABELS: Record<TalkTopic, string> = {
  greet: "Introduce yourself", small_talk: "Small talk", their_day: "Ask how their day is going", neighbourhood: "Ask about the neighbourhood",
  compliment: "Pay a compliment", ask_job: "Ask about work", goodbye: "Say goodbye",
};

function rel(a: Person, b: Person): Relationship {
  return (a.relationships[b.id] ??= { friendship: 0, familiarity: 0, lastTalk: -1, tags: [] });
}

function adjust(g: Game, a: Person, b: Person, friendship: number, familiarity: number): void {
  const t = g.state.tick;
  const ra = rel(a, b);
  const rb = rel(b, a);
  ra.friendship = clamp(ra.friendship + friendship, -100, 100);
  rb.friendship = clamp(rb.friendship + friendship * (0.8 + 0.4 * b.traits.warmth), -100, 100);
  ra.familiarity = clamp(ra.familiarity + familiarity, 0, 100);
  rb.familiarity = clamp(rb.familiarity + familiarity, 0, 100);
  ra.lastTalk = rb.lastTalk = t;
}

function firstPerson(text: string): string {
  return "I " + text.charAt(0).toLowerCase() + text.slice(1);
}

function pick<T>(g: Game, xs: T[]): T {
  return xs[Math.floor(g.rng.next() * xs.length)]!;
}

/** Whether the target can talk right now, and if not why. */
export function availability(g: Game, p: Person, o: Person): string | null {
  if (o.away) return `${o.first} isn't here.`;
  if (Math.hypot(o.pos.x - p.pos.x, o.pos.y - p.pos.y) > 2.4) return `You need to be closer to ${o.first}.`;
  const k = o.activity?.kind;
  if (k === "sleep") return `${o.first} is asleep.`;
  if (k === "shower" || k === "toilet") return `${o.first} needs some privacy right now.`;
  return null;
}

export function resolveTalk(g: Game, p: Person, targetId: string, topic: TalkTopic): { ok: true; text: string } | { ok: false; text: string } {
  const s = g.state;
  const o = s.people[targetId];
  if (!o || o.id === p.id) return { ok: false, text: "There's nobody to talk to." };
  const why = availability(g, p, o);
  if (why) return { ok: false, text: why };
  const t = s.tick;
  if (!p.isPlayer) {
    // NPCs never take control of the player: they wave and offer to talk.
    if (o.isPlayer) {
      const line = o.relationships[p.id] && (o.relationships[p.id]!.friendship > 20) ? `Hey ${o.first}! Got a minute?` : `Hi, ${o.first}.`;
      p.say = { text: line, until: t + 180 };
      p.facing = Math.atan2(o.pos.y - p.pos.y, o.pos.x - p.pos.x);
      rel(p, o).lastTalk = t;
      g.emit({ kind: "toast", text: `${p.first} says hello.`, tone: "info", data: { talkTo: p.id } });
      return { ok: true, text: "Greeted the player." };
    }
    if (rel(p, o).familiarity < 3) return { ok: false, text: "Strangers." };
    npcChat(g, p, o);
    return { ok: true, text: `Chatting with ${o.first}.` };
  }
  const r = rel(p, o);
  if (topic !== "greet" && topic !== "goodbye" && r.familiarity < 3) return { ok: false, text: `You haven't introduced yourself to ${o.first} yet.` };

  const lastKey = `topic:${o.id}:${topic}`;
  const repeated = t - (p.counters[lastKey] ?? -1e9) < 6 * TICKS_PER_HOUR;
  p.counters[lastKey] = t;
  const lvl = skillLevel(p.skills.social);
  const oMood = mood(o, t);
  let chance = 0.5 + 0.25 * o.traits.warmth + r.friendship / 200 + 0.04 * lvl - (oMood < -20 ? 0.2 : 0) - (repeated ? 0.3 : 0);
  if (o.activity?.kind === "work") chance -= 0.1;
  chance = clamp(chance, 0.08, 0.95);
  const roll = g.rng.next();
  const success = roll < chance;
  const res: DialogueResult = { with: o.id, topic, success, lines: [], friendship: 0 };
  const P = (text: string) => res.lines.push({ speaker: p.id, text });
  const O = (text: string) => res.lines.push({ speaker: o.id, text });
  const warm = o.traits.warmth > 0.15;

  switch (topic) {
    case "greet": {
      if (r.familiarity >= 3) {
        P(pick(g, [`Hi ${o.first}!`, `Hey, ${o.first}.`, `Morning, ${o.first}.`]));
        O(warm ? pick(g, [`Oh, hello again, ${p.first}!`, `${p.first}! Good to see you.`]) : pick(g, [`Hi.`, `Hello, ${p.first}.`]));
        adjust(g, p, o, 1, 1);
        res.friendship = 1;
        break;
      }
      const isNeighbour = !!o.homeId && o.homeId.startsWith("home");
      P(`Hi — I'm ${p.first}. I just moved into number 12${isNeighbour ? ", so I guess we're neighbours" : ""}.`);
      O(warm ? `${o.first} ${o.last}. Welcome to Maple Street! ${o.homeId ? `I'm over at ${o.homeName}.` : "I don't live on the street, but I'm around a lot."}` : `${o.first}. ${o.homeId ? `I live at ${o.homeName}.` : "Nice to meet you."}`);
      adjust(g, p, o, warm ? 6 : 3, 12);
      if (o.homeId) {
        if (!r.tags.includes("neighbour")) r.tags.push("neighbour");
        const back = rel(o, p);
        if (!back.tags.includes("neighbour")) back.tags.push("neighbour");
      }
      res.friendship = warm ? 6 : 3;
      remember(o, t, `Met ${p.first} ${p.last}, the new neighbour at number 12.`, 1, p.id);
      remember(p, t, `Met ${o.first} ${o.last}.`, 1, o.id);
      break;
    }
    case "small_talk": {
      const dt = dateTimeOf(t);
      const openers = [
        dt.hour < 11 ? "Busy morning?" : dt.hour < 17 ? "How's the afternoon treating you?" : "Long day?",
        "Have you been to the park lately? The pond looks nice this time of year.",
        "Did you hear the trucks this morning? The depot was busy.",
        "I'm still figuring out where everything is around here.",
      ];
      P(pick(g, openers));
      if (success) {
        const d = repeated ? 1 : Math.round(3 + 3 * g.rng.next());
        O(pick(g, warm ? ["Ha, isn't it always? It's nice to have someone new to chat with.", "Not bad at all. You're settling in, then?", "You'll get the hang of it. Everyone knows everyone here."] : ["It's been all right.", "Can't complain.", "Mm. Same as ever."]));
        adjust(g, p, o, d, 3);
        res.friendship = d;
      } else {
        O(pick(g, ["Sorry, I'm a bit distracted right now.", "Mm-hm.", repeated ? "You asked me that earlier." : "Right. Well."]));
        adjust(g, p, o, -1, 1);
        res.friendship = -1;
      }
      break;
    }
    case "their_day": {
      P(`How's your day going, ${o.first}?`);
      const recent = [...o.memories].reverse().find((m) => m.tick > t - 30 * TICKS_PER_HOUR && !m.about?.startsWith(p.id) && m.tick > 0);
      const doing = o.activity?.kind === "work" ? `Busy — I'm on shift until ${shiftText(s.positions[o.activity.position!]!.shift.start, s.positions[o.activity.position!]!.shift.end).split("–")[1]}.` : null;
      if (recent) O(`${doing ? doing + " " : ""}${firstPerson(recent.text)}${recent.tone < 0 ? " Not my best day." : ""}`);
      else O(doing ?? pick(g, ["Quiet so far. Just pottering around.", "Nothing much to report, honestly.", "Oh, the usual."]));
      const d = success ? 3 : 1;
      adjust(g, p, o, d, 4);
      res.friendship = d;
      break;
    }
    case "neighbourhood": {
      P("How long have you been around here? What's the story of this street?");
      const known = s.facts.map((f, i) => ({ f, i })).filter(({ f, i }) => (f.about.includes(o.id) || (o.homeId && f.year <= dateTimeOf(t).y - 1)) && !p.counters[`fact:${i}`] && !f.about.includes(p.id));
      if (!known.length) {
        O("I think I've told you everything I know!");
        adjust(g, p, o, 1, 2);
        res.friendship = 1;
        break;
      }
      const own = known.find(({ f }) => f.about.includes(o.id));
      const { f, i } = own ?? known[0]!;
      p.counters[`fact:${i}`] = 1;
      res.learned = `${f.year}: ${f.text}`;
      O(`${f.about.includes(o.id) ? "Well, " : "From what I remember, "}back in ${f.year}: ${f.text}`);
      remember(p, t, `Learned from ${o.first}: ${f.text}`, 1, o.id);
      adjust(g, p, o, 2, 5);
      res.friendship = 2;
      break;
    }
    case "compliment": {
      P(pick(g, ["You always seem to have things under control.", "I like your style.", "You're really good at what you do."]));
      if (success && r.familiarity >= 15) {
        O(pick(g, ["Oh! Thank you — that's kind of you.", "Ha, you're sweet. Thanks.", "That made my day, honestly."]));
        adjust(g, p, o, 6, 2);
        res.friendship = 6;
      } else {
        O(pick(g, ["…Thanks, I guess.", "That's a bit forward.", "Uh, okay."]));
        adjust(g, p, o, -3, 1);
        res.friendship = -3;
      }
      break;
    }
    case "ask_job": {
      P("Are you looking for any help? I could use more hours.");
      const owns = Object.values(s.businesses).find((b) => b.ownerId === o.id);
      const manages = o.positionIds.map((id) => s.positions[id]!).find((x) => x.title === "Shift manager");
      if (owns) {
        const open = owns.positions.map((id) => s.positions[id]!).find((x) => !x.holderId);
        const age = ageOn(p.birth, dateTimeOf(t).day);
        if (!open) O("Not right now, sorry — every shift is covered.");
        else if (age < open.minAge) O(`You need to be at least ${open.minAge} for that one.`);
        else if (p.positionIds.some((id) => overlaps(s.positions[id]!.shift, open.shift))) O(`I need someone ${daysText(open.shift.days)} ${shiftText(open.shift.start, open.shift.end)}, but that clashes with your other job.`);
        else if (r.familiarity < 20 || r.friendship < 10) O(`I do need someone for ${daysText(open.shift.days)} mornings, but I like to know who I'm hiring. Stop by and chat some more.`);
        else {
          open.holderId = p.id;
          p.positionIds.push(open.id);
          res.hired = open.id;
          O(`Actually, yes. ${open.title}, ${shiftText(open.shift.start, open.shift.end)} on ${daysText(open.shift.days)}, ${formatMoney(open.wage, s.currency)} an hour. Can you start this week?`);
          remember(p, t, `Was hired by ${o.first} as ${open.title} at ${owns.name}.`, 4, owns.id);
          remember(o, t, `Hired ${p.first} ${p.last} for the ${open.title} shift.`, 2, p.id);
          g.log(`New job: ${open.title} at ${owns.name} (${formatMoney(open.wage, s.currency)}/h).`, "work");
          adjust(g, p, o, 3, 4);
        }
      } else if (manages) {
        const mine = p.positionIds.some((id) => s.positions[id]!.businessId === manages.businessId);
        O(mine ? "We're fully staffed. Keep showing up on time and I'll remember you when something opens." : "The depot isn't hiring right now.");
      } else O(pick(g, ["I don't hire anybody, I'm afraid.", "You could ask at Maple Market — I think they need someone on Sundays."]));
      break;
    }
    case "goodbye": {
      P(pick(g, ["Anyway, I should get going.", "See you around!", "Take care."]));
      O(pick(g, warm ? ["See you, " + p.first + "!", "Bye now — come by anytime."] : ["Bye.", "See you."]));
      break;
    }
  }
  // Both stop for a moment to talk; time passes.
  const minutes = topic === "goodbye" ? 0 : topic === "neighbourhood" || topic === "their_day" ? 4 : 2;
  if (minutes > 0) {
    const end = t + minutes * TICKS_PER_MINUTE;
    if (p.activity?.kind !== "talk") p.activity = { kind: "talk", label: `Talking with ${o.first}`, with: o.id, start: t, end };
    else p.activity.end = end;
    if (o.activity?.kind !== "work" && o.activity?.kind !== "talk") {
      if (o.activity) o.activity = null;
      o.plan = null;
      o.path = null;
      o.activity = { kind: "talk", label: `Talking with ${p.first}`, with: p.id, start: t, end: end + TICKS_PER_MINUTE * 2 };
    } else if (o.activity?.kind === "talk") o.activity.end = end + TICKS_PER_MINUTE * 2;
    o.facing = Math.atan2(p.pos.y - o.pos.y, p.pos.x - o.pos.x);
    p.facing = Math.atan2(o.pos.y - p.pos.y, o.pos.x - p.pos.x);
    practice(p, "social", minutes, t);
  } else if (p.activity?.kind === "talk") {
    p.activity = null;
    if (o.activity?.kind === "talk" && o.activity.with === p.id) o.activity = null;
  }
  p.needs.social = clamp(p.needs.social + (success ? 6 : 2), 0, 100);
  o.needs.social = clamp(o.needs.social + 3, 0, 100);
  const last = res.lines[res.lines.length - 1];
  if (last) o.say = { text: last.text.length > 70 ? last.text.slice(0, 67) + "…" : last.text, until: t + 150 };
  if (p.isPlayer) g.emit({ kind: "dialogue", text: last?.text ?? "", data: res });
  const summary = res.hired ? `${o.first} hired you.` : res.learned ? `${o.first} told you about the street's past.` : `${res.friendship >= 0 ? "+" : ""}${res.friendship} with ${o.first}.`;
  return { ok: true, text: summary };
}

function overlaps(a: { days: number[]; start: number; end: number }, b: { days: number[]; start: number; end: number }): boolean {
  return a.days.some((d) => b.days.includes(d)) && a.start < b.end && b.start < a.end;
}

/** A short NPC-to-NPC chat with speech bubbles. */
export function npcChat(g: Game, a: Person, b: Person): void {
  const t = g.state.tick;
  const lines = [
    ["Lovely day, isn't it?", "It really is."],
    ["How's work treating you?", "Busy, as always."],
    ["Did you see the new neighbour?", "At number 12? Seems nice."],
    ["Are you going to the market later?", "I need milk, so probably."],
    ["How's the family?", "Everyone's well, thanks."],
  ];
  const [la, lb] = lines[Math.floor(g.rng.next() * lines.length)]!;
  const end = t + 8 * TICKS_PER_MINUTE;
  for (const [x, y, line, delay] of [[a, b, la, 0], [b, a, lb, 80]] as Array<[Person, Person, string, number]>) {
    x.activity = { kind: "talk", label: `Chatting with ${y.first}`, with: y.id, start: t, end };
    x.plan = null;
    x.path = null;
    x.facing = Math.atan2(y.pos.y - x.pos.y, y.pos.x - x.pos.x);
    x.say = { text: line, until: t + 160 + delay };
    x.needs.social = clamp(x.needs.social + 18, 0, 100);
    const r = rel(x, y);
    r.friendship = clamp(r.friendship + 1.5, -100, 100);
    r.familiarity = clamp(r.familiarity + 2, 0, 100);
    r.lastTalk = t;
  }
  remember(a, t, `Chatted with ${fullName(b)}.`, 1, b.id);
  remember(b, t, `Chatted with ${fullName(a)}.`, 1, a.id);
}
