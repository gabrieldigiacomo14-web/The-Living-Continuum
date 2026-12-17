# THE COMPLETE GAME DEVELOPMENT INSTRUCTION MANUAL

## Universal Development Standards — Version 1.0

---

# SECTION 1 — PURPOSE AND GOVERNING PRINCIPLES

## 1.1 Purpose

This instruction manual establishes the procedures, requirements, deliverables, development standards and completion criteria necessary to create a video game from its initial conception through its final release and subsequent maintenance.

The methodology is applicable to independent developers, professional development teams and AI-assisted development environments.

It must be adapted to the particular genre, platform, scope and intended experience of each project.

## 1.2 Primary objective

The objective of development is to produce a video game that is:

- Enjoyable or otherwise successful in delivering its intended experience.
- Mechanically coherent.
- Visually consistent.
- Intuitive to interact with.
- Technically reliable.
- Appropriately optimized.
- Complete within its established scope.
- Maintainable after release.

Functional software does not automatically constitute a successful video game.

## 1.3 Fundamental development principles

1. Design the player experience before designing extensive technical systems.
2. Research before implementing unfamiliar or complex mechanics.
3. Validate fundamental gameplay before expanding the project.
4. Develop incrementally through playable builds.
5. Test throughout development rather than only at its conclusion.
6. Treat controls, interaction and presentation as fundamental requirements.
7. Prefer coherent systems over unnecessary feature quantity.
8. Preserve established design decisions through documentation.
9. Require evidence before declaring work complete.
10. Maintain a defined and achievable release scope.

## 1.4 Development disciplines

Every project must account for the applicable responsibilities of:

- Creative direction.
- Game design.
- Systems design.
- Gameplay programming.
- Engine and technical development.
- Level and world design.
- Narrative design.
- Art direction.
- Environment and character art.
- Animation.
- Visual effects.
- Audio design.
- User interface design.
- User experience design.
- Quality assurance.
- Production management.
- Publishing and distribution.

One developer or AI agent may fulfill multiple responsibilities, but none of the applicable disciplines should be neglected.

---

# PHASE I — CONCEPT AND DISCOVERY

The purpose of this phase is to determine what game should be developed and what experience it should provide.

Do not begin full engine development during this phase.

## STEP 1 — Establish the initial game concept

Define the fundamental idea of the game.

Determine:

- The working title.
- The basic premise.
- The setting.
- The player's role.
- The primary genre.
- The central gameplay activities.
- The distinguishing characteristics.
- The intended audience.
- The reasons a player would choose this game over alternatives.

The concept should be specific enough to communicate the identity of the game without requiring extensive technical documentation.

### Required deliverable

A one-page Game Concept Document.

### Completion criteria

- The game can be explained clearly in several sentences.
- Its fundamental identity is distinguishable from other games.
- The central player activities are identifiable.
- Major conceptual uncertainties are documented.

---

## STEP 2 — Define the intended player experience

Determine what the player should experience emotionally, intellectually and interactively.

Possible experiences include:

- Exploration and discovery.
- Freedom and self-expression.
- Challenge and mastery.
- Immersion and escapism.
- Survival and vulnerability.
- Power and accomplishment.
- Creativity and experimentation.
- Mystery and investigation.
- Social attachment.
- Strategic decision-making.
- Relaxation and routine.
- Emergent storytelling.

Distinguish between what the game contains and what the player experiences.

A game containing a sophisticated economy does not necessarily produce an engaging economic experience. Its systems must generate situations that are meaningful to the player.

### Required deliverable

Player Experience Statement.

### Completion criteria

Every major proposed feature can be evaluated against a clearly defined intended experience.

---

## STEP 3 — Establish design pillars

Create three to five fundamental principles that define the game.

Examples:

- Meaningful player freedom.
- A reactive and persistent world.
- Rewarding character progression.
- Responsive physical interaction.
- Accessible systemic complexity.

Each pillar must include:

- Its definition.
- Its significance to the player.
- Examples of mechanics that support it.
- Examples of mechanics that contradict it.
- Methods for evaluating whether it is fulfilled.

Design pillars serve as the standard against which future features are approved, modified or rejected.

### Required deliverable

Design Pillars Document.

### Completion criteria

The development team has a consistent basis for evaluating design decisions and controlling scope.

---

## STEP 4 — Determine the game's format

Determine the most appropriate combination of genre, perspective, visual presentation, interaction model and platform.

### Genre

Examples include role-playing, simulation, action, survival, strategy, adventure, management, platforming and interactive fiction.

### Perspective

Evaluate:

- First-person.
- Third-person.
- Top-down.
- Isometric.
- Side-scrolling.
- Fixed camera.
- Free camera.
- Interface-based or text-based.

### Visual presentation

Evaluate:

- Pixel art.
- Hand-drawn 2D.
- Vector graphics.
- Sprite-based graphics.
- Low-poly 3D.
- Stylized 3D.
- Realistic 3D.
- Hybrid 2D and 3D.
- ASCII or symbolic graphics.

### Interaction model

Evaluate real-time gameplay, turn-based gameplay, time advancement, menu interaction, direct manipulation, text input and combinations of these.

### Target platform

Determine whether the game will support mobile phones, tablets, browsers, desktop computers, consoles or a specialized host environment.

The format must be selected because it supports the desired experience, not merely because another game uses it.

### Required deliverable

Game Format and Platform Specification.

### Completion criteria

The chosen format is consistent with the design pillars, development resources and target audience.

---

## STEP 5 — Establish preliminary scope

Determine what the first complete release will contain.

Classify proposed features as:

- **Essential:** Necessary to fulfill the game's identity.
- **Important:** Valuable but potentially reducible.
- **Optional:** Desirable but not necessary for release.
- **Future:** Reserved for post-release development.
- **Excluded:** Explicitly outside the project's intended scope.

Identify constraints involving time, budget, AI usage, development capabilities, platform limitations, asset availability and maintenance requirements.

Do not confuse the ultimate vision for the game with its first achievable release.

### Required deliverable

Preliminary Scope Document.

### Completion criteria

The project has an identifiable minimum complete product and explicit boundaries.

---

# PHASE II — RESEARCH AND PRE-PRODUCTION

The purpose of this phase is to acquire the knowledge necessary to make informed design and technical decisions.

## STEP 6 — Research comparable video games

Identify relevant reference games across the project's genre, perspective, mechanics and presentation.

References should be selected according to specific strengths rather than superficial similarity.

Research categories may include:

- Movement and navigation.
- Camera systems.
- Combat.
- Character progression.
- World simulation.
- NPC behavior.
- Procedural generation.
- Environmental interaction.
- Dialogue.
- Economy.
- Inventory.
- Crafting.
- User interfaces.
- Mobile controls.
- Visual presentation.
- Audio.
- Accessibility.
- Save systems.
- Performance.

Study gameplay footage, documentation, tutorials, developer interviews, postmortems, player reviews and publicly available demonstrations.

Examine unsuccessful games and common player complaints in addition to successful examples.

### Required deliverable

Reference Game Catalog.

For each reference, document:

- Game and developer.
- Relevant feature.
- Observed behavior.
- Strengths and weaknesses.
- Applicability to the current project.
- Relevant supporting resources.

### Completion criteria

The project has relevant research supporting its principal design decisions.

---

## STEP 7 — Analyze and reconstruct individual mechanics

Decompose reference gameplay into observable components.

For each mechanic, identify:

1. The player input.
2. Preconditions for execution.
3. The action being performed.
4. Relevant game state.
5. Applicable rules.
6. Timing and sequencing.
7. Resulting state changes.
8. Visual and audio feedback.
9. Failure conditions.
10. Interactions with other mechanics.
11. Possible implementation algorithms.
12. Opportunities for improvement.

For example, when analyzing movement in a top-down RPG, investigate acceleration, movement speed, directional input, collision, pathfinding, animation transitions, camera tracking and environmental obstacles.

When analyzing an inventory, investigate selection, stacking, equipment, item transfer, capacity restrictions, contextual menus and error handling.

Develop independent implementations based on the observed behavior and project requirements.

Distinguish confirmed technical information from inferred behavior. Visual similarity does not establish that an inferred implementation matches the original source code.

Do not copy proprietary code, protected assets or expressive content without appropriate authorization.

### Required deliverable

Mechanic Analysis and Implementation Research Catalog.

### Completion criteria

Complex mechanics have actionable specifications supported by observations, documented assumptions and plausible technical approaches.

---

## STEP 8 — Research development technologies

Investigate the engines, frameworks, libraries, repositories and tools potentially useful to the project.

Evaluate:

- Runtime compatibility.
- Rendering capabilities.
- Input support.
- Performance.
- Documentation quality.
- Maintenance status.
- Licensing.
- Asset pipelines.
- Portability.
- Testing capabilities.
- Dependency complexity.
- Integration costs.
- Development efficiency.

When inspecting open-source games or repositories, identify the specific architectural or mechanical problem each resource can help solve.

Do not add repositories merely to increase the volume of available code.

Choose an existing engine or framework unless a custom implementation has a justified advantage.

### Required deliverable

Technology Research and Dependency Register.

### Completion criteria

The technical approach is justified, compatible with the target environment and supported by an appropriate license review.

---

## STEP 9 — Analyze the target platform

Investigate the actual environment in which the finished game will run.

Determine:

- Supported programming languages.
- Available APIs.
- Rendering limitations.
- Screen sizes and orientations.
- Input methods.
- Storage limitations.
- Memory constraints.
- Asset loading capabilities.
- Network behavior.
- Runtime restrictions.
- Audio capabilities.
- Distribution requirements.

For mobile games, investigate touch gestures, safe areas, screen density, control accessibility, interruptions, application suspension and performance on representative devices.

For browser-based or hosted games, verify capabilities inside the actual host runtime.

### Required deliverable

Platform Compatibility Specification.

### Completion criteria

Critical platform assumptions have been verified or identified for technical prototyping.

---

## STEP 10 — Establish production documentation

Create a persistent project documentation structure.

Recommended repository files:

- VISION.md — Concept, identity and player experience.
- DESIGN_PILLARS.md — Governing design principles.
- GAME_DESIGN.md — Mechanics and game rules.
- REFERENCES.md — Research and comparable games.
- TECHNICAL_DESIGN.md — Architecture and implementation.
- PLATFORM.md — Runtime requirements.
- ART_DIRECTION.md — Visual identity.
- UI_UX.md — Controls and interface design.
- CONTENT_PLAN.md — Required game content.
- ROADMAP.md — Development milestones.
- ACCEPTANCE_CRITERIA.md — Completion benchmarks.
- TESTING.md — Verification procedures.
- PLAYTEST_REPORTS.md — Player feedback and observations.
- DECISIONS.md — Significant design and technical decisions.
- KNOWN_ISSUES.md — Unresolved problems.
- CHANGELOG.md — Version history.
- AGENTS.md — Instructions for AI development agents.

Documentation should remain concise, actionable and proportional to the project.

Update documents when validated design decisions change.

### Completion criteria

A new developer or AI agent can understand the project, its current status and its established requirements without relying entirely on previous conversations.

---

## STEP 11 — Establish risks and development priorities

Identify the project assumptions most likely to cause failure.

Examples:

- The primary gameplay mechanic may not be enjoyable.
- Mobile controls may be unsuitable.
- The simulation may exceed runtime limitations.
- Procedural generation may produce uninteresting environments.
- Content production may be excessively expensive.
- AI narration may contradict mechanical outcomes.
- Persistent saves may become too large.
- The proposed visual quality may be unattainable.
- The scope may exceed available development resources.

Classify risks by likelihood and impact.

Prioritize experiments that resolve the most consequential uncertainties.

### Required deliverable

Risk Register and Prototype Roadmap.

### Completion criteria

The next development activities address the project's principal uncertainties rather than its easiest or most impressive features.

---

# PHASE III — PROTOTYPING AND GAMEPLAY VALIDATION

The purpose of this phase is to determine whether the proposed game produces its intended experience.

A prototype is an experiment. Its code and assets may be replaced or discarded.

## STEP 12 — Design the fundamental gameplay loop

Define the recurring sequence of actions, decisions and consequences that constitutes gameplay.

Identify:

- What the player does.
- Why the player does it.
- What challenges the player encounters.
- What decisions are available.
- How success and failure are determined.
- What consequences occur.
- How the consequences create further opportunities.

For example:

Explore → Discover → Decide → Act → Experience consequences → Progress → Explore again.

Establish relevant gameplay timescales:

- Moment-to-moment interaction.
- Short-term encounters and tasks.
- Medium-term objectives.
- Long-term progression.

Sandbox games should have meaningful activities and consequences even when they lack predetermined objectives.

### Required deliverable

Gameplay Loop Specification.

### Completion criteria

The game has a clear recurring activity that supports its intended experience.

---

## STEP 13 — Create low-fidelity prototypes

Develop inexpensive experiments for the most important mechanics.

Possible prototypes include:

- Paper and tabletop simulations.
- Interface wireframes.
- Simple interactive web applications.
- Placeholder environments.
- Standalone movement experiments.
- Combat sandboxes.
- Economy simulations.
- Dialogue experiments.
- Procedural generation demonstrations.

Avoid extensive art production, elaborate architecture and full-world development at this stage.

Each prototype must answer a specific design question.

### Example

**Question:** Can touch-based movement make exploration enjoyable?

Build a character, a small map, obstacles, camera controls and several interactive objects.

Test the experience before implementing inventory, quests, crafting or extensive NPC systems.

### Completion criteria

Important mechanics can be evaluated through actual interaction rather than descriptions alone.

---

## STEP 14 — Prototype the controls, camera and interaction

Develop and evaluate the primary methods through which the player interacts with the game.

Where applicable, implement:

- Directional movement.
- Touch gestures.
- Mouse and keyboard controls.
- Controller input.
- Camera movement.
- Camera tracking.
- Zoom.
- Target selection.
- Contextual actions.
- Object interaction.
- Input cancellation.
- Feedback for valid and invalid actions.

Evaluate responsiveness, precision, discoverability, accessibility and physical comfort.

Test movement and camera behavior in representative spaces.

For mobile games, determine whether the player can comfortably navigate and interact without controls obstructing the game world.

### Required deliverable

Playable Interaction Prototype.

### Completion criteria

The player can comfortably perform the fundamental actions on the intended platform.

---

## STEP 15 — Prototype game feel

Evaluate the subjective qualities of player interaction.

For spatial and real-time games, investigate:

- Acceleration and deceleration.
- Movement speed.
- Turning.
- Collision behavior.
- Animation timing.
- Camera smoothing.
- Impact feedback.
- Input latency.
- Sound synchronization.
- Environmental responsiveness.

For turn-based, text-based and interface-driven games, investigate:

- Selection feedback.
- Transition timing.
- Action confirmation.
- Readability.
- Narrative pacing.
- Information hierarchy.
- Consequence presentation.
- Interaction friction.

Use temporary effects and assets where necessary to determine how the finished interactions should feel.

Avoid confusing visual spectacle with responsiveness.

### Required deliverable

Game Feel Evaluation and Tunable Interaction Parameters.

### Completion criteria

The central interactions are responsive, understandable and appropriate to the intended player experience.

---

## STEP 16 — Build the first playable game

Combine the validated prototype mechanics into a small but coherent gameplay experience.

The first playable should contain:

- A controllable player or equivalent player agency.
- A representative environment or scenario.
- Functional core mechanics.
- An identifiable objective or meaningful opportunity.
- At least one decision.
- A meaningful consequence.
- Sufficient feedback to understand outcomes.
- The ability to repeat or continue the gameplay loop.

The first playable does not require final graphics, extensive content or complete secondary systems.

### Required deliverable

First Playable Build.

### Completion criteria

A player can engage in a complete representative gameplay cycle without developer intervention.

---

## STEP 17 — Conduct prototype playtesting and revision

Test the first playable with the development team and representative players.

Establish specific evaluation questions before testing.

Observe:

- What players attempt first.
- Whether they understand the controls.
- Whether they understand their opportunities.
- Whether their decisions have understandable outcomes.
- Where they become confused.
- Where they become bored.
- Which interactions they repeat voluntarily.
- Which features they ignore.
- Whether the intended experience actually occurs.

Avoid explaining solutions unless the testing procedure specifically requires instruction.

Classify discoveries as design problems, usability problems, technical defects, balance problems or scope problems.

Revise and retest the relevant prototypes.

### Required deliverable

Prototype Playtest Reports and Revised Design Specification.

### Phase III completion gate

Proceed only when:

- The central gameplay loop functions.
- The fundamental interactions are acceptable.
- The principal technical and design risks have been sufficiently reduced.
- Representative playtesting supports the intended experience.
- The remaining problems are understood.

If the fundamental experience is unsatisfactory, revise, rescope or replace the design.

Do not compensate for weak fundamental gameplay by indiscriminately adding content or mechanics.

---

# PHASE IV — VERTICAL SLICE AND PRODUCTION VALIDATION

The purpose of this phase is to determine whether the intended finished game can be produced consistently within the project's constraints.

## STEP 18 — Define the vertical slice

Select a small but representative portion of the finished game.

Depending on the genre, this may be:

- One complete dungeon.
- One village and its surrounding area.
- One complete combat encounter.
- One platforming level.
- One chapter.
- One simulated day or week.
- One strategic mission.
- One management scenario.

The vertical slice should represent the game's essential disciplines and production requirements.

Define representative quality targets for gameplay, controls, interface, art, animation, sound, performance and persistence.

### Required deliverable

Vertical Slice Specification.

### Completion criteria

The selected slice is small enough to produce but sufficiently representative to expose important production requirements.

---

## STEP 19 — Produce the vertical slice

Develop the selected portion at or near the intended release quality.

Implement representative versions of:

- Core mechanics.
- Player controls.
- World interaction.
- User interfaces.
- Character and environment assets.
- Animation.
- Visual effects.
- Audio.
- Progression.
- Narrative.
- Saving and loading.
- Accessibility.
- Platform integration.

Complete the entire workflow from design through playable implementation.

Establish reusable content pipelines, asset standards and integration procedures.

Where applicable, create tools for producing additional levels, characters, encounters, items or other content.

### Required deliverable

Integrated Vertical Slice Build.

### Completion criteria

The slice demonstrates the intended finished experience and includes representative implementation of the game's essential disciplines.

---

## STEP 20 — Evaluate production feasibility

Conduct a comprehensive evaluation of the vertical slice.

Assess:

- Gameplay quality.
- Player experience.
- Visual consistency.
- Technical reliability.
- Content production difficulty.
- Development time and cost.
- Platform performance.
- Maintainability.
- Asset requirements.
- Scalability.
- Remaining risks.

Where practical, produce a second representative content unit to determine whether the production pipeline is repeatable.

Estimate how much work is necessary to expand the slice into the full release.

Revise the release scope where necessary.

### Phase IV completion gate

Full production may begin when:

- The intended quality has been demonstrated.
- Essential production methods have been validated.
- The release scope is achievable.
- The project has a credible production roadmap.
- Major risks are understood and manageable.
- The creative director has approved the representative experience.

A vertical slice is not complete merely because it contains examples of every mechanic. It must establish a reproducible standard for the finished game.

---

# PHASE V — FULL PRODUCTION

The purpose of this phase is to expand the validated design and production pipeline into a complete video game.

## STEP 21 — Establish production architecture

Refine or replace prototype code as necessary.

Define appropriate architecture for:

- Application initialization.
- Game lifecycle.
- Game loop or turn processing.
- State management.
- Input handling.
- Rendering.
- Simulation.
- Events and commands.
- Data definitions.
- Content loading.
- Persistence.
- Diagnostics.
- Platform integration.

Use suitable programming patterns without introducing unnecessary abstractions.

Maintain clear responsibilities between subsystems.

Where appropriate, separate authoritative game state from rendering, interface presentation and narrative generation.

Establish version control, automated builds, reproducible environments, testing procedures and stable development branches.

### Required deliverable

Production-ready Technical Foundation.

### Completion criteria

The validated game design can be expanded without requiring repeated fundamental architectural changes.

---

## STEP 22 — Develop the player and gameplay systems

Implement the essential systems through which the player experiences the game.

Applicable systems may include:

- Movement.
- Physical simulation.
- Attributes.
- Abilities.
- Skills.
- Combat.
- Equipment.
- Inventory.
- Crafting.
- Resource management.
- Dialogue.
- Interaction.
- Character customization.
- Progression.
- Success and failure states.

Each mechanic must define its inputs, rules, costs, constraints, outcomes, feedback and interactions with other systems.

Develop systems incrementally and integrate them into playable builds.

### Completion criteria

Every essential player mechanic is functional, integrated and traceable to its intended gameplay purpose.

---

## STEP 23 — Develop world and level systems

For games with spatial environments, follow a structured level-development process.

1. Define the purpose of the environment.
2. Identify intended player activities.
3. Design routes, spatial relationships and points of interest.
4. Create rough layouts.
5. Construct playable blockouts.
6. Test navigation and scale.
7. Implement encounters and interactions.
8. Revise environmental flow.
9. Apply lighting and environment art.
10. Conduct final environmental testing.

For procedural worlds, additionally establish generation rules, connectivity requirements, reproducible seeds, distribution constraints and validation procedures.

A generated world must be assessed for gameplay quality, not simply successful generation.

For non-spatial games, apply equivalent principles to scenarios, decision structures, events and progression pathways.

### Required deliverable

Validated World and Content Structure.

### Completion criteria

Environments or scenarios support meaningful gameplay and consistently meet their design requirements.

---

## STEP 24 — Develop NPCs, artificial intelligence and simulation

Implement only the simulation depth required by the intended experience.

Applicable systems may include:

- NPC perception.
- Decision-making.
- Navigation.
- Schedules.
- Needs.
- Memory.
- Relationships.
- Social behavior.
- Employment.
- Economy.
- Factions.
- Environmental changes.
- World events.
- Population.
- Procedural history.

Define which systems require real-time simulation and which may use simplified or abstract processing.

Ensure that simulation results create understandable player-facing opportunities and consequences.

For AI-narrated games, establish a validated sequence:

Player intention → Proposed action → Rule validation → Authoritative state change → Outcome record → Narration.

Generated text must not contradict established mechanical outcomes.

### Completion criteria

NPC and simulation behavior supports the game, remains sufficiently coherent over time and operates within the project's performance budget.

---

## STEP 25 — Develop the complete user interface and user experience

Implement the interfaces necessary to understand and interact with the game.

Applicable interfaces include:

- Main menu.
- Character creation.
- Heads-up display.
- Inventory.
- Equipment.
- Character progression.
- Map.
- Dialogue.
- Interaction menus.
- Settings.
- Notifications.
- Tutorials.
- Save management.
- Accessibility options.

Prioritize the visibility of information according to its relevance.

Avoid displaying every available statistic or mechanic simultaneously.

Use contextual actions, progressive disclosure, clear navigation and appropriate feedback.

For supported mobile platforms, test:

- Portrait and landscape layouts.
- Touch target sizes.
- Screen obstruction.
- Scrolling.
- Camera gestures.
- Text readability.
- Safe areas.
- Small-screen usability.
- Accidental input.
- Device interruptions.

### Completion criteria

Representative players can understand and operate essential game systems without unnecessary confusion or interface obstruction.

---

## STEP 26 — Produce visual assets, animation and audio

Establish and follow a consistent art direction.

Applicable asset categories include:

- Characters.
- Environments.
- Objects.
- Equipment.
- Tilesets.
- Materials.
- Textures.
- Portraits.
- Icons.
- Interface elements.
- Animations.
- Lighting.
- Particle effects.
- Music.
- Sound effects.
- Ambient audio.

Define asset specifications such as scale, resolution, proportions, color palette, animation requirements, file formats and performance constraints.

For pixel-art games, maintain consistent pixel density and visual scale.

For 3D games, establish appropriate geometry, materials, lighting, texture and animation budgets.

Track the origins and licenses of externally sourced and AI-generated assets.

### Completion criteria

Required presentation assets are consistent, functional, legally usable and compatible with the target performance requirements.

---

## STEP 27 — Produce narrative and gameplay content

Expand the game according to its validated content pipeline.

Applicable content may include:

- Levels.
- Locations.
- Characters.
- Dialogue.
- Quests.
- Encounters.
- Items.
- Abilities.
- Enemies.
- Events.
- Storylines.
- Discoveries.
- Progression opportunities.
- Procedural content definitions.

Create content according to documented design and balancing standards.

Ensure that content introduces meaningful variety rather than repetitive variations of identical experiences.

Evaluate procedural and AI-generated content for coherence, quality, repetition, validity and appropriate consequences.

### Completion criteria

Content development progresses predictably toward the defined release scope without undermining the game's design pillars.

---

## STEP 28 — Integrate persistence and continuous verification

Implement reliable saving and loading throughout production.

Where applicable, support:

- New games.
- Manual saves.
- Autosaves.
- Save slots.
- Serialization.
- Validation.
- Recovery from interrupted writes.
- Corruption handling.
- Save versioning.
- Migration.
- Backup restoration.
- Session continuity.

Maintain continuous integration testing, automated builds, regression testing, performance monitoring and periodic human playtesting.

Each significant production increment must produce a playable build.

### Phase V completion gate

The project may enter feature-complete evaluation when its essential release systems have been implemented and integrated.

Unimplemented optional features must not prevent completion unless they have been formally promoted into release scope.

---

# PHASE VI — ALPHA, BETA AND REFINEMENT

The purpose of this phase is to transform an integrated game into a complete and reliable product.

## STEP 29 — Reach alpha: feature complete

Alpha marks the point at which the essential features of the release version are functional and integrated.

Evaluate:

- Core gameplay systems.
- Secondary essential mechanics.
- Controls.
- Interface functionality.
- Progression.
- Persistence.
- Platform integration.
- Success and failure conditions.
- The complete player lifecycle.

At alpha, the game may still contain incomplete content, placeholder assets, balancing problems and non-critical defects.

Implement a feature freeze appropriate to the project.

New features should require explicit review of their necessity and consequences.

### Alpha completion gate

- All essential release features are implemented.
- The game is playable across its intended gameplay structure.
- Major unfinished content and defects are identified.
- Remaining work is primarily completion, refinement and testing.

---

## STEP 30 — Reach beta: content complete

Complete the planned release content.

Replace required placeholder assets.

Finalize the applicable levels, encounters, characters, dialogue, progression, tutorials, interfaces, sound and presentation.

Establish a content freeze.

Verify that the game can be experienced from its beginning through its intended completion, or that its open-ended gameplay supports sustainable progression and continued play.

### Beta completion gate

- All required release content is implemented.
- Essential features are integrated.
- The game fulfills its intended content scope.
- Remaining work concerns defects, balancing, accessibility, optimization and polish.

---

## STEP 31 — Conduct comprehensive quality assurance

Perform structured testing across the full game.

### Functional testing

Verify that individual mechanics produce expected outcomes.

### Integration testing

Verify that interacting systems remain consistent.

### Regression testing

Verify that changes have not broken previously functional systems.

### End-to-end testing

Verify complete player journeys and gameplay sequences.

### Edge-case testing

Investigate unusual actions, boundary conditions, invalid inputs and failure recovery.

### Persistence testing

Test saving, loading, migration and interrupted sessions.

### Compatibility testing

Test actual supported devices, platforms, browsers and runtimes.

### Simulation testing

Evaluate long-duration behavior, accumulation errors, resource stability and procedural generation.

### Defect classification

- **P0 — Critical:** Crashes, destructive defects, data loss or inability to access the game.
- **P1 — Major:** Broken essential gameplay or severe progression obstruction.
- **P2 — Moderate:** Significant but non-blocking functionality or usability problems.
- **P3 — Minor:** Limited defects and cosmetic inconsistencies.

### Completion criteria

Release-blocking defects have been resolved. Remaining issues are documented and evaluated against release requirements.

---

## STEP 32 — Conduct gameplay balancing and experience testing

Evaluate the entire game from the player's perspective.

Recruit representative players who are not already familiar with its implementation.

Observe:

- Initial comprehension.
- Learning difficulty.
- Decision-making.
- Engagement.
- Frustration.
- Progression.
- Challenge.
- Repetition.
- Exploration.
- Reward satisfaction.
- Session duration.
- Reasons for continuing or stopping.

Evaluate whether game systems produce their intended dynamics.

For example, an economy should create meaningful choices rather than unnecessary waiting. A survival system should generate appropriate pressure rather than repetitive maintenance.

Adjust mechanics, numerical values, content distribution, interface presentation and pacing according to evidence.

Distinguish player suggestions from underlying problems. The suggested solution may not be the best solution.

### Required deliverable

Playtest, Balance and Experience Evaluation Reports.

### Completion criteria

The game consistently demonstrates its intended experience across representative testing, with significant design and usability problems addressed.

---

## STEP 33 — Optimize and polish

Profile the actual game before undertaking substantial optimization.

Evaluate:

- Frame rate.
- Frame-time consistency.
- Input responsiveness.
- Memory usage.
- Asset loading.
- Simulation processing.
- Save size.
- Startup time.
- Long-session stability.
- Network and AI request behavior where applicable.

Optimize measured bottlenecks without unnecessarily compromising gameplay or maintainability.

Complete final presentation improvements involving animation, transitions, audio, feedback, visual consistency, interface clarity and accessibility.

### Phase VI completion gate

The game is feature complete, content complete, sufficiently balanced, appropriately polished and compliant with its established performance and quality requirements.

---

# PHASE VII — RELEASE PREPARATION

The purpose of this phase is to verify that the finished game is ready for distribution and ordinary player use.

## STEP 34 — Establish the release candidate

Create a versioned build intended for release.

Freeze non-essential development.

Perform final verification of:

- Initialization.
- Installation or import.
- New-game creation.
- Existing save compatibility where supported.
- Essential gameplay.
- Menus and settings.
- Platform integration.
- Performance.
- Error recovery.
- Accessibility.
- Save integrity.
- Content completeness.

Test the exact build that will be distributed.

Any subsequent change must undergo appropriate regression testing.

### Required deliverable

Versioned Release Candidate.

### Completion criteria

The release candidate has no known release-blocking defects and satisfies the project's release acceptance criteria.

---

## STEP 35 — Prepare distribution and release materials

Complete the applicable publishing requirements.

Prepare:

- Game title and description.
- Screenshots.
- Cover art.
- Gameplay demonstrations.
- Trailer.
- Installation or import instructions.
- Controls guide.
- Accessibility information.
- Supported platform specifications.
- Version history.
- Known limitations.
- Credits and licensing notices.
- Privacy information where applicable.
- Monetization disclosures.
- Player support and bug-reporting procedures.

Ensure that promotional materials accurately represent the actual game.

Complete any required platform review, submission or certification procedures.

### Completion criteria

Players can discover, obtain, understand and access the game according to the distribution platform's requirements.

---

## STEP 36 — Approve and release Version 1.0

Perform a final review against the Game Concept Document, Design Pillars, release scope and acceptance criteria.

Approve release only when:

- The advertised gameplay exists.
- Essential mechanics are functional.
- Required content is complete.
- The intended experience has been evaluated.
- Release-blocking defects are resolved.
- Supported platforms have been tested.
- Persistence works reliably where required.
- Performance requirements are satisfied.
- Asset and dependency licensing has been reviewed.
- Distribution materials are prepared.
- A recovery or rollback procedure exists.

Tag and archive the exact release version.

Publish the game and preserve the necessary source code, builds, assets, documentation and test records.

### Phase VII completion gate

The game is officially considered complete within the defined Version 1.0 release scope.

This does not imply that every possible feature has been developed or that further improvements are prohibited.

---

# PHASE VIII — POST-RELEASE DEVELOPMENT

## STEP 37 — Maintain and improve the released game

Collect and evaluate player reports.

Prioritize:

1. Critical defects and save integrity.
2. Major gameplay and progression problems.
3. Compatibility and performance.
4. Accessibility and usability.
5. Balance adjustments.
6. Quality-of-life improvements.
7. Additional content.
8. Optional feature expansions.

Avoid allowing player requests to undermine the project's fundamental design identity.

Maintain versioned releases, changelogs, regression testing and save compatibility policies.

Distinguish maintenance updates from expansions.

### Completion criteria

The released game remains reliable and supported according to the commitments made to players.

---

## STEP 38 — Conclude active development

Determine when the project has fulfilled its intended lifecycle.

Conduct a development postmortem.

Document:

- Original objectives.
- Successful decisions.
- Unsuccessful decisions.
- Development difficulties.
- Technical limitations.
- Scope changes.
- Player reception.
- Production efficiency.
- Reusable systems.
- Lessons for future projects.

Archive the final stable build, source code, assets, dependencies, documentation and relevant licensing information.

Establish any remaining support obligations.

Transfer reusable knowledge into the studio's permanent development standards.

### Final completion criteria

The project has fulfilled its agreed release and maintenance obligations, or responsibility for its continued operation has been formally transferred.

The knowledge acquired through development is preserved for future games.

---

# SECTION 2 — UNIVERSAL DEVELOPMENT PROCEDURES

These procedures apply throughout the entire development lifecycle.

## 2.1 Standard feature development procedure

Every significant feature should undergo the following sequence:

1. Identify the player-facing purpose.
2. Research existing solutions.
3. Define intended behavior.
4. Identify dependencies and constraints.
5. Establish acceptance criteria.
6. Prototype where uncertainty exists.
7. Implement the feature.
8. Integrate it into the game.
9. Conduct automated verification.
10. Conduct interactive and visual evaluation.
11. Evaluate its contribution to gameplay.
12. Resolve identified problems.
13. Update documentation.
14. Record its completion status.

A feature should not be considered complete until its intended purpose is fulfilled within the actual game.

## 2.2 Standard development iteration

For each development increment:

DESIGN → IMPLEMENT → BUILD → PLAY → OBSERVE → EVALUATE → REFINE → RETEST.

Do not substitute additional implementation for evaluation.

When a mechanic fails to produce its intended experience, investigate whether the problem concerns its design, implementation, presentation, balance or integration.

## 2.3 Definition of done

A task or feature is complete only when:

- Its requirements are satisfied.
- Its behavior is implemented.
- It is integrated where required.
- Applicable tests pass.
- Player-facing feedback is appropriate.
- Known blocking defects are resolved.
- Platform requirements are met.
- Documentation is updated.
- Required evaluation has occurred.

If human playtesting or target-platform verification is still necessary, the feature must retain an appropriate pending status.

## 2.4 Evidence requirements

Development progress must be supported by appropriate evidence.

Evidence may include:

- Source-code changes.
- Version-control commits.
- Automated test results.
- Build artifacts.
- Screenshots.
- Gameplay recordings.
- Interactive demonstrations.
- Performance profiles.
- Human playtest reports.
- Reproduction procedures.
- Acceptance criteria evaluations.

Do not claim that a game is playable, enjoyable, optimized or compatible with a device without relevant supporting evidence.

---

# SECTION 3 — QUALITY AND COMPLETION BENCHMARKS

## 3.1 Engineering benchmarks

Establish project-specific requirements for:

- Crash frequency.
- Critical defects.
- Automated test results.
- Save and load reliability.
- Performance.
- Memory usage.
- Data integrity.
- Platform compatibility.
- Recovery from errors.
- Long-session stability.

Suggested initial requirements for a mobile-first independent game:

- Zero known critical or major release-blocking defects.
- All required automated verification scenarios pass.
- All defined save and load scenarios pass.
- No inaccessible essential controls.
- Stable performance appropriate to the game format.
- For real-time games, a sustained 30 FPS minimum target where feasible, with 60 FPS preferred when appropriate.
- No significant progressive memory or performance degradation during representative extended sessions.

## 3.2 Gameplay benchmarks

Establish measurable or observable expectations for:

- Understanding the fundamental gameplay loop.
- Meaningfulness of player decisions.
- Appropriateness of challenges.
- Satisfaction of progression.
- Consistency of consequences.
- Quality of exploration.
- Replayability where applicable.
- Achievement of intended emotional experiences.

Use a combination of observed behavior, interviews, questionnaires and gameplay data.

No single numerical score can independently establish that a game is enjoyable.

## 3.3 Usability benchmarks

Suggested initial requirements:

- Representative players can understand essential controls without developer assistance.
- Essential information is legible.
- Important actions provide immediate acknowledgment where appropriate.
- The interface does not obstruct fundamental gameplay.
- Players can recover from common mistakes.
- Navigation and menus behave consistently.
- Supported screen sizes and input methods have been tested.

For initial qualitative playtesting, begin with a small group of representative players, such as five participants, and expand testing according to the project's risks.

These figures are preliminary internal standards, not universal industry requirements.

## 3.4 Completion status classification

Use distinct statuses rather than a single ambiguous completion percentage.

- **Planned:** Requirements exist.
- **Researching:** Implementation methods are being investigated.
- **Designed:** Behavior and acceptance criteria are established.
- **Prototyped:** Experimental implementation exists.
- **Implemented:** Production implementation exists.
- **Integrated:** The feature functions within the game.
- **Technically verified:** Applicable automated checks pass.
- **Experience validated:** Required interactive or player evaluation has occurred.
- **Release ready:** All applicable completion requirements are satisfied.

A technically verified feature may still fail experience validation.

---

# SECTION 4 — AI-ASSISTED DEVELOPMENT GOVERNANCE

## 4.1 Responsibilities of AI development agents

AI agents must act according to established project documentation, design pillars, scope and milestone requirements.

They must:

- Research relevant professional methods.
- Inspect existing project code before modifying it.
- Identify established architecture and design decisions.
- Avoid duplicating functional systems.
- Avoid unjustified architectural rewrites.
- Distinguish facts from assumptions.
- Evaluate external dependencies.
- Implement changes incrementally.
- Maintain documentation.
- Report limitations accurately.
- Preserve player experience as a primary requirement.

## 4.2 Restrictions on autonomous development

AI agents must not:

- Expand release scope without justification and appropriate approval.
- Claim human playtesting that did not occur.
- Claim target-device compatibility from unrelated testing.
- Treat successful compilation as proof of gameplay quality.
- Introduce unnecessary repositories and dependencies.
- Copy protected assets or proprietary implementations without authorization.
- Replace established design decisions without documenting the rationale.
- Conceal unresolved problems.
- Declare major milestones complete when required acceptance criteria remain unmet.

## 4.3 Milestone reporting requirements

At the conclusion of each significant development increment, provide:

- Development phase and milestone.
- Objectives addressed.
- Implemented functionality.
- Design decisions and rationale.
- Files and systems affected.
- Research references.
- Test results.
- Playable build or available demonstration.
- Performance observations.
- Unresolved problems.
- Remaining acceptance criteria.
- Recommended next development activities.

Explicitly identify any requirements that need human evaluation.

## 4.4 Human creative authority

The human creator retains authority over the game's identity, major design decisions, release scope and final approval.

AI agents may independently investigate and implement solutions within approved constraints.

Human review should occur at major milestones and when the intended player experience cannot be adequately validated through automated methods.

---

# SECTION 5 — MASTER DEVELOPMENT DIRECTIVE

When beginning any new video game project, use this manual as the governing development methodology.

Begin at Step 1 and establish the game's intended identity and player experience.

Do not immediately proceed to full-scale programming.

Research comparable games, analyze successful and unsuccessful approaches, establish technical feasibility and validate the fundamental gameplay through inexpensive experiments.

Develop a coherent first playable game before implementing extensive secondary systems.

Establish a representative vertical slice before entering full production.

Expand only those designs and production methods that have been sufficiently validated.

Throughout development, continuously assess the game as an interactive experience rather than merely as a software application.

Prioritize meaningful gameplay, responsive interaction, coherent presentation, technical reliability and achievable completion.

When evidence indicates that an established design is ineffective, revise it rather than preserving it solely because development resources have already been invested.

The ultimate measure of development is not the number of systems, assets, tests, files, repositories or lines of code produced.

It is whether the finished video game successfully delivers the experience it was created to provide.

---

# APPENDIX A — SUPPORTING FRAMEWORKS AND RESEARCH LIBRARY

- **Elemental Tetrad (Jesse Schell):** Mechanics, story, aesthetics and technology are interdependent and should be evaluated together against the intended player experience.
- **MDA (Hunicke, LeBlanc and Zubek):** Mechanics produce dynamics which produce aesthetics (player experience). Work backward from desired experience to dynamics and then to rules.
- **Playcentric design (Tracy Fullerton):** Form a design hypothesis, prototype, observe players, evaluate, revise and repeat.
- **Game feel (Steve Swink):** Evaluate the subjective experience of input, responsiveness, motion, spatial context and presentation alongside technical correctness.
- **Prototypes and vertical slices (Rami Ismail):** Prototype to resolve whether the game should be made; use the vertical slice to establish whether it can be produced at the intended quality.

## Primary reading and research

| Resource | Applicable stages |
| --- | --- |
| [The Art of Game Design — Jesse Schell](https://www.sciencedirect.com/book/9780123694966/the-art-of-game-design) | Concept, design, experience, mechanics |
| [Game Design Workshop — Tracy Fullerton](https://www.gamedesignworkshop.com/) | Design, prototyping, playtesting |
| [Game Feel — Steve Swink](https://www.sciencedirect.com/book/monograph/9780123743282/game-feel) | Controls, interaction, responsiveness |
| [Game Programming Patterns — Robert Nystrom](https://gameprogrammingpatterns.com/) | Architecture, implementation, optimization |
| [Rules of Play — Salen and Zimmerman](https://mitpress.mit.edu/9780262240451/rules-of-play/) | Game rules and meaningful interaction |
| [Make Games — Derek Yu](https://www.derekyu.com/makegames/) | Scope, risk, feedback and independent development |
| [Development Milestones — Rami Ismail](https://ltpf.ramiismail.com/milestones/) | Production lifecycle |
| [Prototypes and Vertical Slice — Rami Ismail](https://ltpf.ramiismail.com/prototypes-and-vertical-slice/) | Pre-production and feasibility |
| [MDA Framework](https://aaai.org/papers/ws04-04-001-mda-a-formal-approach-to-game-design-and-game-research/) | Mechanics and player experience |
| [FTL Design Postmortem](https://www.gdcvault.com/play/1018034/Designing-Without-a-Pitch-FTL) | Experience-driven design |
| [Into the Breach Design Postmortem](https://www.gdcvault.com/play/1026333/Into-the-Breach-Design) | Iteration, balancing and refinement |
| [The Level Design Book](https://book.leveldesignbook.com/) | World and level development |
| [MDN Game Development](https://developer.mozilla.org/en-US/docs/Games) | Web-based engineering |
| [Godot Development Guidance](https://godotengine.org/article/how-actually-make-your-dream-game/) | Scope and completion |
| [Apple Game Design Guidelines](https://developer.apple.com/design/human-interface-guidelines/designing-for-games/) | Mobile design |
| [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/) | Accessibility throughout development |
| [Steamworks Release Process](https://partner.steamgames.com/doc/store/releasing) | Release preparation |

This is an original synthesis of publicly accessible materials, previews, professional frameworks and postmortems, not a reproduction or claim of full access to every commercial book. The 38 steps, filenames, suggested numerical targets and gates are proposed studio standards, not universal industry requirements.

# APPENDIX B — ADOPTION IN EXISTING PROJECTS

Do not restart a game merely because this manual was added. Audit the existing project against all 38 steps and cite actual evidence of completion, identify unresolved earlier gates and preserve existing working systems. Mark not-applicable requirements with reasons. Respect project-specific instructions, runtime restrictions, approved scope, existing design locks and no-build boundaries; this manual does not independently authorize implementation, release, destructive changes or scope expansion. If a conflict requires a new decision, report it to the creator. Do not fabricate test results or assume a milestone has been met. For Yumina, distinguish standalone tests, self-hosted runtime testing, hosted Yumina testing and physical-device playtesting. Use the audit to prioritize the earliest unresolved high-impact player experience or technical risk.

# APPENDIX C — COLLABORATIVE AI DEVELOPMENT

When this repository uses Claude Code and Codex, follow [AI_COLLABORATION.md](AI_COLLABORATION.md) and [the project-specific overlay](collaboration/PROJECT.md) in addition to this manual. Before substantive work, read the shared ai-coordination branch's collaboration/CHAT.md; claim the task, consult approved specifications and decisions, coordinate design/implementation/review, and commit a verified handoff before stopping. The protocol does not change any of the 38 steps, authorize new scope, or replace creator approval and experience validation.
