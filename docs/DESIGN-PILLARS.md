# Player experience, design pillars, core loop and scope

**Status: draft for the owner to confirm.** The wording is assembled from the owner's two directives and `PROJECT-VISION.md`. Nothing here is a new decision. The scope table at the end is a proposal, because the first release has never been defined; it needs the owner's answer.

Written for steps 2, 3, 5 and 12 of `GAME_DEVELOPMENT_MANUAL.md`.

## Intended player experience

The player should feel that they are living one ordinary life in a town that is really there.

- **Freedom:** today is for whatever the player decides. Nothing in an ordinary day is compulsory except its consequences.
- **Competence that accumulates:** a meal cooked better, a knife sharpened, a neighbour who now says hello, a little more in the account.
- **Consequences that make sense:** when something happens, the player can find out why.
- **A world that does not wait:** people keep their own hours, remember, age, and carry on when the player is elsewhere.
- **Time passing:** a day can be lived minute by minute or a year can go by, and both feel like the same life.

What the game contains (a ledger, a body model, containers) is not the experience. Each system earns its place only by producing situations the player notices and cares about.

## Design pillars

| Pillar | Meaning | Supports it | Contradicts it | How to check |
|---|---|---|---|---|
| **1. A life lived physically** | The player walks, reaches and uses things in a continuous place. Screens support this; they do not replace it. | Free movement, tap to use, sheets that open from furniture, NPCs seen doing things. | Doing ordinary actions from a menu; tile-step movement; teleporting to tasks. | A new player completes a morning (eat, wash, leave) without opening a management tab. Needs a human playtest. |
| **2. Everything has a cause and a source** | The engine owns state. Money, goods, illness and outcomes come from somewhere recorded. AI proposes and narrates; it never commits. | Double-entry ledger, item origins, conditions with causes, idempotent receipts. | Rewards from nowhere; narration that changes state; random diagnoses. | Conservation tests; every possession has an origin; a player can open the reason for any event. |
| **3. Depth without chores** | Systems are deep, but an ordinary day does not nag. Realism is not busywork. | Thresholds before warnings; one "put everything away" action; appliances break about yearly. | Alerts for a missed meal; mandatory micro-steps; frequent interruptions. | Count warnings and forced stops in an ordinary simulated week; ask playtesters what felt like a chore. |
| **4. A world that goes on without you** | People and businesses are persistent and act by the same rules as the player. The street has a past and will have a future. | NPC schedules and needs through the same actions; history facts; aging and succession (planned). | NPCs that exist only near the player; state that resets; scripted events with no cause. | Run a month with the player away and compare; NPC plan-failure counts. |
| **5. Your time, your pace** | One clock. Pause, speed up, or skip to a birthday; decisions interrupt and the target is kept. | Speeds, sleep and wait skips, Age Up, steering at 1×. | Hidden background time; speed that breaks control; skips that discard a decision. | Clock tests; skip tests; playtest whether speed changes ever cause a mistake. |

A proposed feature should name the pillar it serves. One that serves none, or contradicts one, is cut or redesigned.

## Core loop

- **Moment (seconds):** notice a need or an opportunity → walk there → use it → see the consequence.
- **Day (minutes of play):** wake → look after the body → work or use free time → shop, cook, mend → see people → sleep. The day's choices change money, skills, relationships and the state of the home.
- **Life (hours of play):** weeks and years change the person: skills and techniques, friendships, jobs, savings and debts, health, age. The player sets direction, then lives days or skips time.

The loop is implemented and plays end to end in the self-hosted runtime (see `STATUS.md`). Whether it is **enjoyable** has not been evaluated by any human player.

## Scope of a first complete release (proposal — owner to decide)

| Class | Contents |
|---|---|
| Essential | One neighbourhood with homes, shops, clinic and workplaces; body, health, possessions, skills, making and mending; jobs that can be found, changed and lost; neighbours with initiative; money with provenance; reliable saves; verified on a real iPhone inside hosted Yumina. |
| Important | AI dialogue and free-form actions with engine validation; aging to the end of a life and one succession; weather and lighting polish. |
| Optional | Transport beyond the street as a second small district; education. |
| Future | City, region and nation tiers; production chains; global economy; deep procedural history; many generations. |
| Excluded | Combat as a core activity; an apocalypse; tile-step movement. |

The owner's directives describe the long-term vision (the Future row included). They do not say where the first release stops. Until that is decided, work follows the order in the second directive.
