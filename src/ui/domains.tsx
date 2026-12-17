// The five domain screens. They only read simulation state, except for a
// few explicit actions that go through the same intent pipeline.

import { TICKS_PER_DAY, TICKS_PER_HOUR, ageOn, dateTimeOf, formatDate } from "../core/time";
import { bmi, bmiWord, lifestyleWord, sleepDebtWord, tempWord, weightKg } from "../sim/body";
import { CONDITIONS, MEDS, bodyMods, conditionLabel, felt, stageOf } from "../sim/health";
import { formatTemp } from "../world/weather";
import { formatMoney } from "../economy/money";
import { ITEMS, itemName } from "../items/defs";
import { totalKcal, usedVolume } from "../items/inventory";
import { carrierOf, carryLimits, encumbrance, handsId, possessionsValue, wornId } from "../sim/possessions";
import type { Game } from "../sim/game";
import { NEED_LABELS, PROFS, SKILL_LABELS, fullName, hasProf, meters, mood, moodWord, skillLevel, skillProgress, theoryLevel } from "../sim/people";
import type { NeedKey, Person, SkillKey } from "../sim/types";
import { daysText, fmtTime, shiftText, cap } from "../sim/actions";
import { FIXTURES } from "../sim/craft";
import { buildingAt } from "../world/map";
import { roleOf } from "./dialogue";
import { Meter, Portrait, Sheet } from "./parts";
import { PossessionRow, groupStacks, type Domain, type Ui } from "./sheets";
import { C } from "./theme";

export const DOMAINS: Array<{ id: Domain; label: string; color: string; icon: string }> = [
  { id: "life", label: "Life", color: C.life, icon: "♥" },
  { id: "people", label: "People", color: C.people, icon: "☺" },
  { id: "occupation", label: "Work", color: C.occupation, icon: "⚒" },
  { id: "assets", label: "Assets", color: C.assets, icon: "$" },
  { id: "world", label: "World", color: C.world, icon: "◎" },
];

const NEED_COLOR: Record<NeedKey, string> = { hunger: C.occupation, thirst: C.learning, energy: C.life, hygiene: C.world, bladder: C.development, fun: C.opportunity, social: C.people };

function when(g: Game, tick: number): string {
  const now = dateTimeOf(g.state.tick);
  const d = dateTimeOf(tick);
  if (d.day === now.day) return `today ${fmtTime(tick)}`;
  if (d.day === now.day - 1) return `yesterday ${fmtTime(tick)}`;
  if (now.day - d.day < 7) return `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d.dow]} ${fmtTime(tick)}`;
  return formatDate(dateTimeOf(tick));
}

export function DomainSheet({ ui, tab, setTab, inspect, setInspect, saveInfo }: {
  ui: Ui;
  tab: Domain;
  setTab: (d: Domain) => void;
  inspect: string | null;
  setInspect: (id: string | null) => void;
  saveInfo: string;
}) {
  const d = DOMAINS.find((x) => x.id === tab)!;
  const title = { life: "Life", people: "People", occupation: "Occupation", assets: "Assets", world: "World" }[tab];
  return (
    <Sheet title={title} sub={sub(ui.g, tab)} onClose={() => ui.open(null)} accent={d.color}>
      <div className="seg" style={{ marginBottom: 12 }}>
        {DOMAINS.map((x) => <button key={x.id} className={x.id === tab ? "on" : ""} onClick={() => setTab(x.id)}>{x.label}</button>)}
      </div>
      {tab === "life" ? <LifeTab ui={ui} /> : null}
      {tab === "people" ? <PeopleTab ui={ui} inspect={inspect} setInspect={setInspect} /> : null}
      {tab === "occupation" ? <WorkTab ui={ui} /> : null}
      {tab === "assets" ? <AssetsTab ui={ui} /> : null}
      {tab === "world" ? <WorldTab ui={ui} saveInfo={saveInfo} /> : null}
    </Sheet>
  );
}

function sub(g: Game, tab: Domain): string {
  const p = g.player;
  if (tab === "life") return `${fullName(p)}, ${g.playerAge()}`;
  if (tab === "people") return `${Object.keys(p.relationships).length} people you know`;
  if (tab === "occupation") return roleOf(g, p);
  if (tab === "assets") return `${formatMoney(g.ledger.balance(p.accountId), g.state.currency)} in checking`;
  return `${g.state.worldName} · ${formatDate(dateTimeOf(g.state.tick))}`;
}

function LifeTab({ ui }: { ui: Ui }) {
  const g = ui.g;
  const p = g.player;
  const m = meters(p);
  const md = mood(p, g.state.tick);
  const nextB = g.nextBirthdayTick();
  return (
    <>
      <div className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Portrait p={p} size={60} ring={C.life} />
        <div style={{ flex: 1 }}>
          <div className="serif" style={{ fontSize: 19, fontWeight: 600 }}>{fullName(p)}</div>
          <div className="muted" style={{ fontSize: 13 }}>Age {g.playerAge()} · born {p.birth.d} {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.birth.m - 1]} {p.birth.y} · next birthday in {Math.ceil((nextB - g.state.tick) / TICKS_PER_DAY)} days</div>
          <div style={{ fontSize: 13.5, marginTop: 4 }}>Feeling <b>{moodWord(md).toLowerCase()}</b> ({md >= 0 ? "+" : ""}{Math.round(md)})</div>
        </div>
      </div>
      <div className="card">
        <h3>Needs</h3>
        {(Object.keys(NEED_LABELS) as NeedKey[]).map((k) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
            <div style={{ width: 74, fontSize: 13.5, fontWeight: 600 }}>{NEED_LABELS[k]}</div>
            <div style={{ flex: 1 }}><Meter value={k === "bladder" ? m[k] : m[k]} color={m[k] < 25 ? C.negative : NEED_COLOR[k]} /></div>
            <div style={{ width: 34, textAlign: "right", fontSize: 12.5 }} className="muted">{Math.round(m[k])}</div>
          </div>
        ))}
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Awake {Math.floor(p.needs.awakeMinutes / 60)} h {Math.round(p.needs.awakeMinutes % 60)} min</div>
      </div>
      <BodyCard ui={ui} />
      {p.moodlets.length || bodyMods(p, g.state.tick).feelings.length ? (
        <div className="card">
          <h3>On your mind</h3>
          {p.moodlets.map((x) => <div className="row" key={x.key}><div className="grow">{x.label}</div><span className={x.value >= 0 ? "tag good" : "tag bad"}>{x.value >= 0 ? "+" : ""}{x.value}</span></div>)}
          {bodyMods(p, g.state.tick).feelings.map((x) => <div className="row" key={x.label}><div className="grow">{x.label}</div><span className={x.value >= 0 ? "tag good" : "tag bad"}>{x.value >= 0 ? "+" : ""}{x.value}</span></div>)}
        </div>
      ) : null}
      <div className="card">
        <h3>Skills</h3>
        {(Object.keys(SKILL_LABELS) as SkillKey[]).filter((k) => (p.skills[k] ?? 0) > 0 || (p.theory[k] ?? 0) > 0).map((k) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
            <div style={{ width: 86, fontSize: 13.5, fontWeight: 600 }}>{SKILL_LABELS[k]}</div>
            <div style={{ fontSize: 13, width: 40 }}>Lv {skillLevel(p.skills[k])}</div>
            <div style={{ flex: 1 }}><Meter value={skillProgress(p.skills[k]) * 100} color={C.learning} /></div>
            {theoryLevel(p, k) > skillLevel(p.skills[k]) ? <span className="tag" title="What you know from books, ahead of what your hands can do">theory {theoryLevel(p, k)}</span> : null}
          </div>
        ))}
        {(() => {
          const never = (Object.keys(SKILL_LABELS) as SkillKey[]).filter((k) => !((p.skills[k] ?? 0) > 0 || (p.theory[k] ?? 0) > 0)).map((k) => SKILL_LABELS[k].toLowerCase());
          return never.length ? <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Never tried: {never.join(", ")}.</div> : null;
        })()}
      </div>
      {Object.keys(p.profs).length ? (
        <div className="card">
          <h3>Techniques</h3>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 4 }}>Learned only by doing. Once you have one, the work it belongs to is quicker and surer.</div>
          {Object.entries(p.profs).filter(([id]) => PROFS[id]).map(([id, min]) => (
            <div key={id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
              <div style={{ width: 150, fontSize: 13.5, fontWeight: 600 }}>{PROFS[id]!.name}</div>
              {hasProf(p, id) ? <span className="tag good">learned</span> : <div style={{ flex: 1 }}><Meter value={(100 * min) / PROFS[id]!.minutes} color={C.learning} /></div>}
            </div>
          ))}
        </div>
      ) : null}
      <div className="card">
        <h3>Recent memories</h3>
        {p.memories.length === 0 ? <div className="muted">Nothing memorable yet.</div> : null}
        {p.memories.slice(-8).reverse().map((x, i) => <div className="row" key={i}><div className="grow"><div className="t1" style={{ fontWeight: 500 }}>{x.text}</div><div className="t2">{when(g, x.tick)}</div></div></div>)}
      </div>
    </>
  );
}

/** The slow side of the body: weight, sleep debt, fitness, what ails you and what to do about it. */
function BodyCard({ ui }: { ui: Ui }) {
  const g = ui.g;
  const p = g.player;
  const b = p.body;
  const us = g.state.country === "US";
  const kg = weightKg(b);
  const v = bmi(b);
  const first = b.weightLog[0];
  const trend = first ? kg - first[1] : 0;
  const mods = bodyMods(p, g.state.tick);
  const w = g.weather();
  const meds = Object.entries(b.meds).filter(([, until]) => until > g.state.tick);
  const debts = g.state.debts.filter((d) => d.debtor === p.id);
  return (
    <div className="card">
      <h3>Body and health</h3>
      {felt(p).map((c) => {
        const d = CONDITIONS[c.def]!;
        const st = stageOf(c);
        return (
          <div className="row" key={c.id}>
            <div className="emoji">{d.kind === "injury" ? "🩹" : "🤒"}</div>
            <div className="grow">
              <div className="t1">{conditionLabel(c)}{st.severe ? <span className="tag bad" style={{ marginLeft: 6 }}>see a doctor</span> : null}</div>
              <div className="t2">{c.known ? d.care : "You're not sure what it is yet. Rest, and see how it develops — or ask a doctor."}</div>
              {c.known && Object.keys(c.care).length ? <div className="t2">Care given: {Object.keys(c.care).join(", ")}</div> : null}
            </div>
          </div>
        );
      })}
      {mods.pain >= 4 ? <div className="row"><div className="grow">Pain</div><span className="tag bad">{mods.pain >= 20 ? "severe" : mods.pain >= 10 ? "moderate" : "mild"}</span></div> : null}
      {meds.map(([k, until]) => <div className="row" key={k}><div className="grow">{MEDS[k]?.label ?? k}</div><span className="tag">wears off in {Math.max(1, Math.round((until - g.state.tick) / TICKS_PER_HOUR))} h</span></div>)}
      <div className="row"><div className="grow"><div className="t1">Weight</div><div className="t2">{bmiWord(v)} · {us ? `${Math.floor(b.heightCm / 30.48)}′${Math.round((b.heightCm / 2.54) % 12)}″` : `${b.heightCm} cm`}{first && Math.abs(trend) >= 0.3 ? ` · ${trend > 0 ? "up" : "down"} ${us ? `${Math.abs(trend * 2.205).toFixed(1)} lb` : `${Math.abs(trend).toFixed(1)} kg`} since you started tracking` : ""}</div></div><b>{us ? `${Math.round(kg * 2.205)} lb` : `${kg.toFixed(1)} kg`}</b></div>
      <div className="row"><div className="grow"><div className="t1">Sleep</div><div className="t2">{b.sleepDebt >= 3 ? `About ${Math.round(b.sleepDebt)} hours behind` : "No sleep debt"}</div></div><span className={b.sleepDebt >= 8 ? "tag bad" : "tag"}>{sleepDebtWord(b.sleepDebt)}</span></div>
      <div className="row"><div className="grow"><div className="t1">Stamina</div><div style={{ marginTop: 4 }}><Meter value={b.stamina} color={C.life} /></div></div></div>
      <div className="row"><div className="grow"><div className="t1">General health</div><div className="t2">Follows what you eat, how you sleep and how much you move, over weeks.</div></div><span className={b.lifestyle <= -12 ? "tag bad" : b.lifestyle >= 12 ? "tag good" : "tag"}>{lifestyleWord(b.lifestyle)}</span></div>
      <div className="row"><div className="grow"><div className="t1">{tempWord(b.temp)}{b.wet >= 35 ? " and wet" : ""}</div><div className="t2">Wearing {p.outfit.name.toLowerCase()} · outside {formatTemp(w.tempC, us)}, {w.label.toLowerCase()}</div></div><div className="emoji">{w.icon}</div></div>
      {debts.map((d) => <div className="row" key={d.id}><div className="grow"><div className="t1">Owed to {d.creditorName}</div><div className="t2">{d.memo} · collected on the 15th</div></div><b>{formatMoney(d.amount, g.state.currency)}</b></div>)}
    </div>
  );
}

function PeopleTab({ ui, inspect, setInspect }: { ui: Ui; inspect: string | null; setInspect: (id: string | null) => void }) {
  const g = ui.g;
  const p = g.player;
  const day = dateTimeOf(g.state.tick).day;
  const people = Object.values(g.state.people).filter((o) => !o.isPlayer);
  const known = people.filter((o) => (p.relationships[o.id]?.familiarity ?? 0) > 0);
  const strangers = people.filter((o) => !known.includes(o));
  const o = inspect ? g.state.people[inspect] : null;
  if (o) {
    const r = p.relationships[o.id];
    const where = o.away ? `Away (${o.away})` : buildingAt(g.map, o.pos.x, o.pos.y)?.name ?? "Outside";
    const knowsWell = (r?.familiarity ?? 0) >= 15;
    return (
      <>
        <button className="btn small ghost" onClick={() => setInspect(null)} style={{ marginBottom: 8 }}>‹ Everyone</button>
        <div className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Portrait p={o} size={60} ring={C.people} />
          <div style={{ flex: 1 }}>
            <div className="serif" style={{ fontSize: 19, fontWeight: 600 }}>{fullName(o)}</div>
            <div className="muted" style={{ fontSize: 13 }}>{ageOn(o.birth, day)} · {roleOf(g, o)} · {o.homeName}</div>
            <div style={{ fontSize: 13, marginTop: 3 }}>{where} · {o.activity?.label ?? o.plan?.label ?? "Idle"}</div>
          </div>
        </div>
        <div className="card">
          <h3>You and {o.first}</h3>
          {r ? (
            <>
              <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "4px 0" }}><div style={{ width: 90, fontSize: 13 }}>Friendship</div><div style={{ flex: 1 }}><Meter value={(r.friendship + 100) / 2} color={r.friendship >= 0 ? C.people : C.negative} /></div><div style={{ width: 30, fontSize: 12.5 }}>{Math.round(r.friendship)}</div></div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "4px 0" }}><div style={{ width: 90, fontSize: 13 }}>Familiarity</div><div style={{ flex: 1 }}><Meter value={r.familiarity} color={C.world} /></div><div style={{ width: 30, fontSize: 12.5 }}>{Math.round(r.familiarity)}</div></div>
              {r.tags.length ? <div style={{ marginTop: 6 }}>{r.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div> : null}
              {r.lastTalk >= 0 ? <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Last spoke {when(g, r.lastTalk)}</div> : null}
            </>
          ) : <div className="muted">You haven't met.</div>}
        </div>
        {knowsWell ? (
          <div className="card">
            <h3>What you know</h3>
            <div style={{ fontSize: 13.5 }}>{traitText(o)}</div>
            {o.plan?.reason ? <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Right now: {o.plan.label.toLowerCase()} — {o.plan.reason.toLowerCase()}.</div> : null}
          </div>
        ) : <div className="muted" style={{ fontSize: 13 }}>Get to know {o.first} better to learn more about them.</div>}
        {!o.away ? <button className="btn primary" style={{ width: "100%" }} onClick={() => { ui.open(null); ui.talkTo(o.id); }}>Go and talk to {o.first}</button> : null}
      </>
    );
  }
  const row = (x: Person) => {
    const r = p.relationships[x.id];
    return (
      <button className="row" key={x.id} style={{ width: "100%", textAlign: "left" }} onClick={() => setInspect(x.id)}>
        <Portrait p={x} size={40} />
        <div className="grow">
          <div className="t1">{r && r.familiarity >= 5 ? fullName(x) : `${x.first} ${x.last}`}</div>
          <div className="t2">{r ? (r.tags.join(", ") || "acquaintance") : roleOf(g, x)}{x.away ? " · away" : ""}</div>
        </div>
        {r ? <span className={r.friendship >= 0 ? "tag good" : "tag bad"}>{Math.round(r.friendship)}</span> : null}
      </button>
    );
  };
  return (
    <>
      <div className="card"><h3>People you know</h3>{known.length ? known.map(row) : <div className="muted">Nobody yet.</div>}</div>
      {strangers.length ? <div className="card"><h3>Around the neighbourhood</h3>{strangers.map(row)}</div> : null}
    </>
  );
}

function traitText(o: Person): string {
  const t = o.traits;
  const bits: string[] = [];
  bits.push(t.warmth > 0.3 ? "warm" : t.warmth < -0.3 ? "reserved" : "polite");
  bits.push(t.outgoing > 0.3 ? "chatty" : t.outgoing < -0.3 ? "quiet" : "easy-going");
  if (t.diligence > 0.3) bits.push("hard-working");
  if (t.curiosity > 0.3) bits.push("curious");
  if (t.thrift > 0.3) bits.push("careful with money");
  return `${cap(o.pronoun === "they" ? "they seem" : o.pronoun === "she" ? "she seems" : "he seems")} ${bits.slice(0, -1).join(", ")}${bits.length > 1 ? " and " : ""}${bits[bits.length - 1]}.`;
}

function WorkTab({ ui }: { ui: Ui }) {
  const g = ui.g;
  const p = g.player;
  const cur = g.state.currency;
  const positions = p.positionIds.map((id) => g.state.positions[id]!);
  const history = Object.values(g.state.businesses).flatMap((b) => b.history.filter((h) => h.personId === p.id)).sort((a, b) => b.startTick - a.startTick);
  const open = Object.values(g.state.positions).filter((x) => !x.holderId);
  return (
    <>
      {positions.length === 0 ? <div className="card muted">You don't have a job.</div> : null}
      {positions.map((pos) => {
        const biz = g.state.businesses[pos.businessId]!;
        const boss = biz.ownerId ? g.state.people[biz.ownerId] : null;
        return (
          <div className="card" key={pos.id}>
            <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{pos.title}</div>
            <div className="muted" style={{ fontSize: 13 }}>{biz.name} · {formatMoney(pos.wage, cur)} an hour · {SKILL_LABELS[pos.skill]} Lv {skillLevel(p.skills[pos.skill])}</div>
            <div style={{ fontSize: 14, marginTop: 6 }}>{shiftText(pos.shift.start, pos.shift.end)}, {daysText(pos.shift.days)}</div>
            {boss ? <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Reports to {fullName(boss)} · friendship {Math.round(boss.relationships[p.id]?.friendship ?? 0)}</div> : null}
          </div>
        );
      })}
      <div className="card">
        <h3>Shifts worked</h3>
        {history.length === 0 ? <div className="muted">No completed shifts yet.</div> : null}
        {history.slice(0, 10).map((h, i) => (
          <div className="row" key={i}>
            <div className="grow"><div className="t1">{formatDate(dateTimeOf(h.startTick))}</div><div className="t2">{Math.floor(h.minutes / 60)} h {h.minutes % 60} min{h.output ? ` · ${Math.round(h.output)} parcels` : ""}{h.late ? ` · ${h.late} min late` : ""}</div></div>
            <b style={{ color: C.assetsInk }}>{formatMoney(h.paid, cur)}</b>
          </div>
        ))}
      </div>
      {open.length ? (
        <div className="card">
          <h3>Openings you've heard of</h3>
          {open.map((x) => <div className="row" key={x.id}><div className="grow"><div className="t1">{x.title}, {g.state.businesses[x.businessId]!.name}</div><div className="t2">{shiftText(x.shift.start, x.shift.end)} {daysText(x.shift.days)} · {formatMoney(x.wage, cur)}/h · ask the owner in person</div></div></div>)}
        </div>
      ) : null}
    </>
  );
}

function AssetsTab({ ui }: { ui: Ui }) {
  const g = ui.g;
  const p = g.player;
  const cur = g.state.currency;
  const hh = g.state.households[p.householdId]!;
  const bag = g.state.containers[p.bagId]!;
  const tx = g.ledger.recentFor(p.accountId, 14);
  const hands = g.state.containers[handsId(p.id)]!;
  const carrier = carrierOf(g.state, p);
  const load = encumbrance(g.state, p);
  const lim = carryLimits(p);
  const homeStore = Object.values(g.state.containers).filter((c) => c.ownerId === hh.id && !c.inItem && g.map.furnitureById[c.at ?? c.id]);
  const worth = possessionsValue(g.state, [...homeStore, bag, hands, g.state.containers[wornId(p.id)]!]);
  return (
    <>
      <div className="grid2" style={{ marginBottom: 10 }}>
        <div className="stat"><b style={{ color: C.assetsInk }}>{formatMoney(g.ledger.balance(p.accountId), cur)}</b><span>Checking account</span></div>
        <div className="stat"><b>{formatMoney(hh.rent, cur)}</b><span>Rent / month · {hh.landlord}</span></div>
      </div>
      <div className="card">
        <h3>Recent transactions</h3>
        {tx.length === 0 ? <div className="muted">None yet.</div> : null}
        {tx.map((t) => {
          const out = t.from === p.accountId;
          return (
            <div className="row" key={t.seq}>
              <div className="grow"><div className="t1" style={{ fontWeight: 500 }}>{t.memo}</div><div className="t2">{when(g, t.tick)}</div></div>
              <b style={{ color: out ? C.negativeInk : C.assetsInk }}>{out ? "−" : "+"}{formatMoney(t.amount, cur)}</b>
            </div>
          );
        })}
      </div>
      <div className="card">
        <h3>Carrying</h3>
        <div className="t2" style={{ marginBottom: 6 }}>
          {carrier ? cap(ITEMS[carrier.def]!.name) : "Pockets only"} · {usedVolume(bag).toFixed(1)} of {bag.capacity} L · {load.kg.toFixed(1)} kg
          {load.over ? <span className="tag bad" style={{ marginLeft: 6 }}>heavy: slower, no running</span> : <span className="muted"> (comfortable up to {lim.comfortable.toFixed(0)} kg)</span>}
        </div>
        {bag.stacks.length === 0 && bag.items.length === 0 && hands.items.length === 0 ? <div className="muted">You're carrying nothing.</div> : null}
        {groupStacks(bag).map((s) => (
          <div className="row" key={s.item + s.spoiled}>
            <div className="emoji">{ITEMS[s.item]!.icon}</div>
            <div className="grow"><div className="t1">{s.qty} × {cap(itemName(s.item, s.qty))}</div>{s.spoiled ? <span className="tag bad">spoiled</span> : null}</div>
            {ITEMS[s.item]!.edible && !s.spoiled ? <button className="btn small" onClick={() => { const r = ui.act({ type: "eat", actor: p.id, container: bag.id, item: s.item }); if (r.ok) ui.open(null); }}>{ITEMS[s.item]!.category === "drink" ? "Drink" : "Eat"}</button> : null}
            {ITEMS[s.item]!.med ? <button className="btn small" onClick={() => ui.act({ type: "use_item", actor: p.id, container: bag.id, item: s.item })}>{ITEMS[s.item]!.med!.care ? "Apply" : "Take one"}</button> : null}
            {s.spoiled ? <button className="btn small" onClick={() => ui.act({ type: "discard", actor: p.id, container: bag.id, item: s.item })}>Throw out</button> : null}
          </div>
        ))}
        {hands.items.map((it) => <PossessionRow key={it.id} ui={ui} it={it} here={hands} target={bag} />)}
        {bag.items.map((it) => <PossessionRow key={it.id} ui={ui} it={it} here={bag} />)}
        {carrier ? <PossessionRow ui={ui} it={carrier} here={g.state.containers[wornId(p.id)]!} /> : null}
      </div>
      <div className="card">
        <h3>{g.map.buildings.find((b) => b.id === p.homeId)?.name ?? "Home"}</h3>
        {homeStore.map((c) => (
          <div className="row" key={c.id}>
            <div className="grow">
              <div className="t1">{c.label}</div>
              <div className="t2">{c.kind === "drawer" || c.kind === "cabinet" ? `${c.items.length + c.stacks.reduce((a, s) => a + s.qty, 0)} things` : `${c.stacks.reduce((a, s) => a + s.qty, 0)} items · ${Math.round(totalKcal(c))} kcal of food`}{c.items.length ? ` · ${c.items.slice(0, 4).map((it) => ITEMS[it.def]!.name).join(", ")}${c.items.length > 4 ? "…" : ""}` : ""}</div>
            </div>
          </div>
        ))}
        {g.map.furniture.filter((f) => f.buildingId === p.homeId && g.state.fixtures[f.id]).map((f) => {
          const fx = g.state.fixtures[f.id]!;
          const wear = fx.damage / 4000;
          return (
            <div className="row" key={f.id}>
              <div className="grow">
                <div className="t1">{cap(FIXTURES[f.kind]!.name)}</div>
                <div className="t2">{fx.broken ? `${cap(fx.fault ?? "not working")}${fx.due ? " · repair booked" : ""}` : wear < 0.25 ? "In good order" : wear < 0.5 ? "Showing its age" : "Old and likely to give trouble"}{fx.repairs ? ` · repaired ${fx.repairs === 1 ? "once" : `${fx.repairs} times`}` : ""}</div>
              </div>
              {fx.broken ? <button className="btn small" onClick={() => ui.open({ kind: "fixture", furn: f.id })}>Sort it out</button> : <span className="tag good">working</span>}
            </div>
          );
        })}
        <div className="row"><div className="grow"><div className="t1">What you own is worth about</div><div className="t2">Second-hand value of your things, at home and on you</div></div><b style={{ color: C.assetsInk }}>{formatMoney(worth, cur)}</b></div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>{hh.rent ? "Rented" : "Owned"} since {hh.movedIn}.</div>
      </div>
    </>
  );
}

function WorldTab({ ui, saveInfo }: { ui: Ui; saveInfo: string }) {
  const g = ui.g;
  const s = g.state;
  const cur = s.currency;
  const known = s.facts.filter((_, i) => g.player.counters[`fact:${i}`]);
  const biz = Object.values(s.businesses);
  const totals = g.ledger.totals();
  const days = (s.tick - s.createdTick) / TICKS_PER_DAY;
  return (
    <>
      <Minimap g={g} />
      <div className="card">
        <h3>Local businesses</h3>
        {biz.map((b) => (
          <div className="row" key={b.id}>
            <div className="grow"><div className="t1">{b.name}</div><div className="t2">{b.ownerName} · since {b.founded} · {b.kind === "grocery" ? `open ${b.open}:00–${b.close}:00` : "parcel sorting"}</div></div>
            <div style={{ textAlign: "right" }}><b>{formatMoney(g.ledger.balance(b.accountId), cur)}</b><div className="muted" style={{ fontSize: 11 }}>in the bank</div></div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>The street's past</h3>
        {known.length === 0 ? <div className="muted">Ask neighbours about the neighbourhood to learn its history.</div> : null}
        {known.map((f, i) => <div className="row" key={i}><div style={{ width: 44, fontWeight: 700 }}>{f.year}</div><div className="grow" style={{ fontSize: 13.5 }}>{f.text}</div></div>)}
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{known.length} of {s.facts.length} events learned.</div>
      </div>
      <div className="card">
        <h3>Simulation</h3>
        <div className="grid2">
          <div className="stat"><b>{days.toFixed(1)}</b><span>days lived here</span></div>
          <div className="stat"><b>{s.fidelity.coarseDays}</b><span>days at day-level detail</span></div>
          <div className="stat"><b>{Object.keys(s.people).length}</b><span>people simulated</span></div>
          <div className="stat"><b>{totals[cur] === 0 ? "Balanced" : "ERROR"}</b><span>ledger (every {cur} has a source)</span></div>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Money only enters this neighbourhood through recorded transfers from the wider economy (wages paid by outside customers, pensions, wholesale purchases). {saveInfo}</div>
      </div>
    </>
  );
}

function Minimap({ g }: { g: Game }) {
  const ref = React.useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const W = cv.width;
    const k = W / g.map.width;
    ctx.fillStyle = "#D6E2BC";
    ctx.fillRect(0, 0, cv.width, cv.height);
    const GC: Record<number, string> = { 1: "#B5AEA5", 2: "#E3DACB", 3: "#E6D7B8", 7: "#D4CCC0", 8: "#ECE6DC", 9: "#9CC3CF" };
    for (let y = 0; y < g.map.height; y++) {
      for (let x = 0; x < g.map.width; x++) {
        const c = GC[g.map.ground[y * g.map.width + x]!];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(x * k, y * k, k + 0.5, k + 0.5);
      }
    }
    for (const b of g.map.buildings) {
      ctx.fillStyle = b.id === g.player.homeId ? C.life : b.kind === "home" ? "#C9A98C" : C.world;
      ctx.fillRect(b.rect.x * k, b.rect.y * k, b.rect.w * k, b.rect.h * k);
    }
    for (const p of Object.values(g.state.people)) {
      if (p.away) continue;
      ctx.fillStyle = p.isPlayer ? C.opportunity : "#fff";
      ctx.beginPath();
      ctx.arc(p.pos.x * k, p.pos.y * k, p.isPlayer ? 4 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      if (p.isPlayer) {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  });
  return (
    <div className="card" style={{ padding: 8 }}>
      <canvas ref={ref} width={480} height={Math.round((480 * g.map.height) / g.map.width)} style={{ width: "100%", height: "auto", borderRadius: 10, display: "block", position: "static" }} />
      <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>{g.map.buildings.map((b) => b.name).join(" · ")}</div>
    </div>
  );
}
