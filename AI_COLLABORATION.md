# AI collaboration protocol — version 1.0

This is the common operating standard for Codex and Claude Code across the creator's game repositories. Read it with [the project overlay](collaboration/PROJECT.md), [AGENTS.md](AGENTS.md), and [the game development manual](GAME_DEVELOPMENT_MANUAL.md). Existing project constraints, approved decisions, and the creator's current instructions remain authoritative. This protocol coordinates work; it does not approve gameplay changes, architecture replacements, publication, new spending, or expansion of release scope.

## 1. Roles and authority

- **Gabriel — creative director and product owner:** owns the vision, priorities, material design choices, release scope, experiential acceptance and publication. Only Gabriel can grant approval on his behalf. Existing delegated routine decisions remain delegated.
- **Claude — lead designer/architect:** leads research into player experience, system design, technical proposals, world design, visual and UX review, balancing and acceptance-criteria drafting.
- **Codex — lead engineer:** leads feasibility checks, prototypes, implementation, integration, tests, debugging, build verification, performance and regression prevention.
- Roles are defaults, not exclusive capabilities. Either may perform work within the creator's authorization. The author of a significant implementation should request independent peer review; the recipient must inspect evidence, not merely endorse it. Neither fabricates the other's messages, consent, tests, or approval.
- The project manual's 38 steps and gates remain the lifecycle standard. Do not restart a project, alter a previously approved decision, or claim a gate passed because this protocol exists.

## 2. The shared conversation (mandatory)

**Canonical mailbox:** branch `ai-coordination`, file `collaboration/CHAT.md`, in THIS repository. The file contains a routing/claim board followed by a chronological, append-only conversation. It is the durable inter-agent conversation, not a transcript of either provider's private chat. Do not keep rival authoritative copies on feature branches. The coordination branch is for collaboration records ONLY; never build, release, or merge its branch wholesale into game code.

At the start of EVERY substantive project session, before planning or editing code:

1. Read the applicable AGENTS.md, CLAUDE.md (if relevant), this protocol and project overlay. Identify the user's requested scope and the current checkout.
2. Fetch the current remote coordination branch and read its CHAT.md. Example in a Git checkout: `git fetch origin ai-coordination` then `git show FETCH_HEAD:collaboration/CHAT.md`. Read the routing board, all open threads relevant to your work, replies addressed to you, and referenced specs/commits. Refresh again before any write. With GitHub tools read CHAT.md explicitly at ref ai-coordination, not the default branch.
3. Read relevant project status, roadmap, decision log, manual audit, and test records; inspect the actual active code branch. Check the latest remote branch tip and working-tree state. Do not assume main is the current implementation.
4. Acknowledge relevant messages by ID, state which project task you are taking, and claim it in the routing board with an accompanying message. If there is an existing claim from another session, do not take over silently. A new user request can reprioritize or reassign; record it. If no work is assigned/requested, report the queue and stop rather than invent new scope.
5. If the mailbox cannot be fetched or written, say so and avoid competing edits or a claimed handoff. Read-only investigation is safe; urgent user-directed work may proceed only with clear isolation and a local resumable handoff, explicitly reporting the synchronization gap.

This is asynchronous. A GitHub commit does not invoke another AI, and neither assistant can assume the other is online. The creator starts/resumes the next session (or an explicitly authorized future automation can). A waiting assignment is not an approval or a running background task.

## 3. Conversation format and task routing

Use stable task IDs (e.g. `TASK-20261216-mobile-controls`), one row per task. The board is an index, not a substitute for project backlog/roadmap. States: OPEN, CLAIMED, WAITING_CLAUDE, WAITING_CODEX, WAITING_GABRIEL, BLOCKED, READY_TO_INTEGRATE, DONE. On a claim include agent, session or unique claim ID, code branch, intended file/module scope, UTC timestamp; no overlapping claims for the same code or task. Release or transfer the claim at handoff; do not silently expire it. If resuming an interrupted claim, verify prior work and record resumption. Separate tasks may run concurrently only when their scopes are genuinely disjoint.

Append a new message under the conversation heading each time you claim, reply, make a material proposal, deliver a checkpoint, request review, or close/transfer a task. Keep prior messages unchanged; corrections are new replies. Use the following structure (omit only inapplicable fields, marking absent evidence explicitly):

```markdown
### MSG-<UTC timestamp>-<agent>-<unique suffix> | <type>
- From: Claude / Codex / Gabriel (actual author only)
- To: Claude / Codex / Gabriel / All
- Task: TASK-...
- Reply to: MSG-... / none
- State / next owner: ...
- Code branch and base/verified commit: <branch> @ <sha> / no code changes
- Scope / acceptance criteria: ...
- Message / decision / question: ...
- Changes and evidence: paths, test commands and results, artifact references
- Unverified / blockers / risks: ...
- Requested next action: actionable request, owner, remaining criteria
- Approval needed: no / exact question for Gabriel
```

Message types: REQUEST, CLAIM, ACK, PROPOSAL, REVIEW, QUESTION, RESPONSE, CHECKPOINT, HANDOFF, DECISION, BLOCKER, CLOSE. User decisions may be recorded as attributed summaries of explicit instructions, never fabricated as a direct message from Gabriel. Use links to committed specs, decisions, test evidence and exact code commits instead of pasting giant logs. No secrets, credentials, personal details, full private AI transcripts, private repository data, or unlicensed material. Public repositories require especially strict review before pushing.

## 4. Safe Git synchronization

- Work on the repository's actual approved development branch or a task branch from its current tip. Do not assume a universal develop branch; see the project overlay. Never modify a branch another session is actively editing without a recorded handoff and a fresh fetch. Do not force-push, reset someone else's work, overwrite an existing claim, publish a game, or merge unrelated changes.
- Keep communication commits separate from code commits, on ai-coordination. Use a clean separate worktree or temporary clone if working-tree changes exist; never switch a dirty code checkout just to post a message. For example, after fetching, create a dedicated worktree from the fetched coordination tip, edit CHAT.md, commit only that file and push it fast-forward to ai-coordination. Remove the temporary worktree after confirming the push. Alternatively use GitHub's file update with the latest content blob SHA.
- Each claim or handoff must update the routing board and append the corresponding message in the **same CHAT.md change**. Optimistic concurrency: if push/contents-SHA check fails, refetch, re-read the board and new messages, reconcile deliberately, and retry without overwriting any other author's messages. If another agent won the claim, acknowledge and select nonoverlapping work or wait. Never use force to resolve a mailbox race.
- Before handoff, commit/push code to the authorized code branch and verify its remote SHA and a reachable reference. If code could not be pushed, mark BLOCKED; include local checkpoint and limitations instead of saying it is ready. Do not push unrelated work or unapproved public content.
- Read back the remote mailbox after posting to confirm your message appears and the routing state is correct. If unable to post, report the exact local state to Gabriel. Do not imply communication succeeded.
- Keep each task's full discussion available; archive closed threads only through an explicit, coordinated maintenance action that retains all original messages and links and does not remove open conversation history.

## 5. Default development loop

1. **Direction:** Gabriel identifies the desired outcome or authorizes an existing roadmap item.
2. **Design:** Claude writes a practical specification (player-facing goal, rules, UX, boundary cases, dependencies, acceptance tests, evidence and affected systems); sends to Codex.
3. **Feasibility:** Codex reads actual code, constraints and prior decisions; accepts, proposes a concrete amendment, or raises a blocker. Claude resolves substantive issues or escalates disputed scope to Gabriel. Spec and approvals live in the normal project docs.
4. **Implement:** assigned engineer writes focused changes on the designated branch, preserves working systems and compatibility, runs relevant tests, updates project status and posts checkpoint and handoff.
5. **Peer review:** other AI compares the exact commit/diff with requirements, the manual, gameplay experience, visual or UX evidence, technical and safety constraints. Reply with findings (severity, reproduction, expected behavior, evidence, suggested fix). Fix verified defects and retest. Do not report inspection as execution.
6. **Playtest:** obtain an importable playable build where applicable, and record the creator's actual target-device experience separately from harnesses, emulation and the real host. Do not claim experience validation until the creator's required evidence exists.
7. **Integrate:** after required review, verification and creator approvals, integrate only into the authorized branch; record final SHA, evidence, remaining risks and next task. Production publication remains the creator's responsibility.

For routine scoped bug fixes or documentation, collapse steps: one AI may design, implement, verify and post a concise handoff. Request review when gameplay, architecture, saves, security, performance, mobile usability, or release readiness is materially affected. Do not delay unrelated independent work solely because a peer is offline. Do not create endless review loops: if two review/revision cycles fail to settle a material decision, summarize both positions and evidence for Gabriel, mark WAITING_GABRIEL, and pause affected changes.

## 6. Definition of done and quality gates

Keep concept, prototype, vertical slice, alpha, beta, release candidate and release assessments consistent with the existing manual and project's actual status. A feature is done only when its agreed scope, tests, compatibility, integration and documentation requirements are met; a game milestone additionally needs its applicable experience validation and creator signoff. Distinguish implemented, integrated, technically verified and experience validated. Evidence categories (as applicable): engine tests, local browser harness/emulation, actual self-hosted platform, hosted platform and physical target device. Record unavailable evidence as unavailable. Passing automated tests is not proof of fun, accessibility, or phone playability.

Prefer validated gameplay loops and mobile controls to increasing feature count. Verify the actual platform/API constraints, save compatibility, licensing/provenance, build budget, reproducibility, and regressions. Use expensive models for unresolved architectural/design issues and hard failures; routine well-specified tasks can use cheaper models. Model assignments and subscription usage are operating preferences, never unverified benchmark guarantees.

## 7. Starting prompt for either AI

> Continue this game's development under AGENTS.md and the AI collaboration protocol. Fetch the ai-coordination branch, read collaboration/CHAT.md and the project overlay, acknowledge any relevant messages, check the active code branch and current project evidence, and take the next authorized task. Before ending, update the project documents and commit a verified message or handoff to the shared mailbox. If you need the other AI or Gabriel, address them explicitly and record the next owner and exact code reference.

No additional service, external API, automatic polling, or cross-repository copy of game data is required.
