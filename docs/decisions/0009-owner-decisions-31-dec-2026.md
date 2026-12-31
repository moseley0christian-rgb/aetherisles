# 0009. Owner decisions, 31 December 2026

The owner answered 24 open questions on 31 Dec 2026. This record keeps the answers. It sets no balance numbers: every rate, yield, or price that the prototype does not already have stays a `[OWNER DECISION]` placeholder in `data/` until the owner sets it. Each rule below lands in its own small pull request.

## Merging

- PRs #41–#44 merge in order, with the log kept from both sides. They are merged on `main`: #41 `a64447f` (strict save shape check), #42 `44928e3` (AI work routine through `performAction`), #43 `06622f7` (HANDOFF and ROADMAP status), and #44 `ec49958` (page controls for `act`).

## God view and possession

- Possession is open at every age. There is no lock to Future.
- God powers stay usable while the civilization grows. They already are.
- A possessed citizen waits for the player. The calling does not run by itself while possessed. That is today's rule.
- The camera keeps the close follow orbit. First person is not approved.
- Desktop action keys stay `G` (work) and `R` (socialize).
- The god camera focus clamp and the closed desktop chronicle were explained again in plain English on 31 Dec 2026. They are unanswered and stay as they are until then.

## Actions

- AI sleep and leisure join the action catalog. They are quiet actions and add no chronicle line for the AI.
- AI work adds no chronicle line.
- Every action in `data/actions.json` must have a real effect. No action stays a planned label. `build`, `trade`, `steal`, `campaign`, and `vote` each get their system and real effect, one at a time.

## Rules for the built layers

- **Personas.** Low needs lower mood. Traits nudge action choice. The numbers in `data/citizens.json` stay placeholders.
- **History ledger.** Keep it as a record. A later citizen story view may read it.
- **Institutions.** Keep the names and ages. When the holder dies, the next living member of that tribe succeeds. Each body gives a small themed bonus. The numbers stay placeholders in `data/institutions.json`.
- **Saves.** Old saves stay rejected with a clear error. The page gets a Save button.
- **Stand-in numbers.** The trade, persona, and history placeholders stay until playtest.
- **Vessels.** Boats and airships are real objects the player can see travelling between lands.
- **Ageing.** Citizens age and die of old age. New citizens are born at age 0.
- **Callings.** A calling sends the citizen to work where called. The work they do changes food, faith, or the resource of that calling.
- **Starvation.** At food 0, citizens die slowly.
- **Faith.** Faith gates no more than it does today: only powers whose `faithCost` is above 0.
- **Harvest.** Harvest reads the field records.
- **Sky isles.** They sit far from the main island, not above it. The four shrines are removed.
- **Players.** Single player for now. The six-player server waits.

## God tasks

The owner asked for more god powers: the player tells citizens what to do, for example dig a river, build a house, or mine a mountain. The citizens start a real task and collect the materials it needs. The materials are real stock. The player sees progress while they work. Each task power is one command and one state change. Rates, costs, and yields stay `[OWNER DECISION]` placeholders in `data/`.

## Engine

UE5 stays the long-term goal (`docs/decisions/0001-prototype-scope-and-6-player-cap.md`). No port starts yet.

## Still waiting on the owner

- The god camera focus clamp and the closed desktop chronicle (explained again on 31 Dec 2026).
- Which age subtitles become systems, and in which age (explained again on 31 Dec 2026).
- Balance numbers for each new rule above. Each lands in `data/` as `[OWNER DECISION]`.
