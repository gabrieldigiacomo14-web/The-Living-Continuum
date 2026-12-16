// Conversation overlay. The player chooses a topic, or types something that
// a local interpreter maps to a topic (Intent → Interpretation). The engine
// validates and commits the outcome (Validation → Commitment → Receipt);
// only then may the optional card AI re-voice the line (Narration). The AI
// receives the committed outcome and cannot change it.

import type { Game } from "../sim/game";
import type { DialogueResult, DialogueLine } from "../sim/dialogue";
import { TOPIC_LABELS, availability } from "../sim/dialogue";
import type { TalkTopic } from "../sim/types";
import { NARRATOR_AI, type YuminaApi } from "../platform/host";
import { fullName, mood, moodWord } from "../sim/people";
import { Portrait } from "./parts";
import { C } from "./theme";
import { ageOn, dateTimeOf } from "../core/time";

/** A person's role in a few words, from their actual positions and status. */
export function roleOf(g: Game, p: { positionIds: string[]; student?: { school: string }; birth: { y: number; m: number; d: number } }): string {
  const pos = p.positionIds.map((id) => g.state.positions[id]).filter(Boolean);
  if (pos.length) return pos.map((x) => `${x!.title}, ${g.state.businesses[x!.businessId]?.name ?? ""}`).join("; ");
  if (p.student) return `Student at ${p.student.school}`;
  if (ageOn(p.birth as never, dateTimeOf(g.state.tick).day) >= 65) return "Retired";
  return "Not working";
}

const TOPIC_ORDER: TalkTopic[] = ["greet", "small_talk", "their_day", "neighbourhood", "compliment", "ask_job", "goodbye"];

const KEYWORDS: Array<[TalkTopic, RegExp]> = [
  ["goodbye", /\b(bye|goodbye|see (you|ya)|later|good ?night|take care)\b/i],
  ["ask_job", /\b(job|work|hiring|hire|shift|vacanc|employ|position)\b/i],
  ["neighbourhood", /\b(neighbou?rhood|street|maple|history|area|town|lived here|around here|park|used to)\b/i],
  ["compliment", /\b(nice|great|love|beautiful|lovely|like your|good at|kind|amazing|cool)\b/i],
  ["their_day", /\b(how (are|was|is)|your day|doing|feel|what'?s new|been up to|you ok)\b/i],
  ["greet", /\b(hi|hello|hey|my name|i'?m [a-z]+|nice to meet|introduce)\b/i],
];

/** Local interpreter: free text → one of the engine's conversation topics. */
export function interpretSay(text: string, known: boolean): { topic: TalkTopic; why: string } {
  for (const [topic, re] of KEYWORDS) {
    if (re.test(text)) {
      if (topic === "greet" && known) return { topic: "small_talk", why: "You already know each other, so this is small talk." };
      return { topic, why: `Understood as “${TOPIC_LABELS[topic]}”.` };
    }
  }
  return { topic: known ? "small_talk" : "greet", why: known ? "Understood as small talk." : "Understood as an introduction." };
}

export type TranscriptLine = DialogueLine & { voiced?: string; note?: string };
export interface Transcript {
  with: string;
  lines: TranscriptLine[];
}

export function DialogueOverlay({ g, api, tr, setTr, act, onClose }: {
  g: Game;
  api: YuminaApi | null;
  tr: Transcript;
  setTr: (t: Transcript) => void;
  act: (topic: TalkTopic, said?: string) => void;
  onClose: () => void;
}) {
  const o = g.state.people[tr.with];
  const p = g.player;
  const [say, setSay] = React.useState("");
  const endRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [tr.lines.length]);
  if (!o) return null;
  const r = p.relationships[o.id];
  const known = !!r && r.familiarity >= 5;
  const why = availability(g, p, o);
  const talking = p.activity?.kind === "talk";
  const topics = TOPIC_ORDER.filter((t) => (known ? t !== "greet" : true));
  const submitSay = () => {
    const text = say.trim();
    if (!text) return;
    setSay("");
    const it = interpretSay(text, known);
    setTr({ ...tr, lines: [...tr.lines, { speaker: p.id, text, note: it.why }] });
    act(it.topic, text);
  };
  return (
    <div className="dlg" role="dialog" aria-label={`Conversation with ${fullName(o)}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg-inner">
        <div className="dlg-head">
          <Portrait p={o} size={76} ring={C.people} />
          <button className="close" onClick={onClose} aria-label="Leave the conversation">✕</button>
        </div>
        <div className="dlg-card">
          <div className="serif" style={{ fontSize: 20, fontWeight: 600 }}>{fullName(o)}</div>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>{ageOn(o.birth, dateTimeOf(g.state.tick).day)} · {roleOf(g, o)} · seems {moodWord(mood(o, g.state.tick)).toLowerCase()}{r ? ` · friendship ${Math.round(r.friendship)}` : " · a stranger"}</div>
          <div className="lines">
            {tr.lines.length === 0 ? <div className="muted" style={{ fontSize: 13.5 }}>{why ?? (known ? `${o.first} looks up as you approach.` : `You haven't met ${o.first} before.`)}</div> : null}
            {tr.lines.map((l, i) => (
              <div key={i} className={l.speaker === p.id ? "line me" : "line them"}>
                {l.voiced ?? l.text}
                {l.note ? <div className="who" style={{ marginTop: 3, marginBottom: 0 }}>{l.note}</div> : null}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {why && tr.lines.length ? <div className="muted" style={{ fontSize: 13 }}>{why}</div> : null}
          <div className="topics">
            {topics.map((t) => (
              <button key={t} disabled={!!why || talking} onClick={() => act(t)}>{TOPIC_LABELS[t]}</button>
            ))}
          </div>
          <form className="say" onSubmit={(e) => { e.preventDefault(); submitSay(); }}>
            <input placeholder={`Say something to ${o.first}…`} value={say} onChange={(e) => setSay(e.target.value)} disabled={!!why || talking} maxLength={160} aria-label="Say something" />
            <button className="btn primary" type="submit" disabled={!say.trim() || !!why || talking}>Say</button>
          </form>
          <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>{talking ? "Talking… time passes while you talk." : api?.callAi ? "The card's Narrator AI may re-word lines; what happens is decided by the game." : "Lines are written by the game from what actually happened."}</div>
        </div>
      </div>
    </div>
  );
}

/** Ask the card's narrator to re-voice an NPC line. Returns null on any failure. */
export async function narrate(api: YuminaApi | null, g: Game, res: DialogueResult, said?: string): Promise<string | null> {
  if (!api?.callAi) return null;
  const o = g.state.people[res.with];
  const last = res.lines[res.lines.length - 1];
  if (!o || !last || last.speaker !== o.id) return null;
  try {
    const out = await api.callAi(NARRATOR_AI, {
      speaker: fullName(o),
      speaker_traits: o.traits,
      listener: fullName(g.player),
      topic: res.topic,
      player_said: said ?? TOPIC_LABELS[res.topic],
      outcome: res.success ? "went well" : "fell flat",
      facts_to_keep: [last.text, res.learned ?? "", res.hired ?? ""].filter(Boolean),
      line: last.text,
    });
    if (!out || out.fallback) return null;
    const text = String(out.fields?.line ?? out.text ?? "").trim();
    if (!text || text.length > 280) return null;
    return text.replace(/^["“]|["”]$/g, "");
  } catch {
    return null;
  }
}
