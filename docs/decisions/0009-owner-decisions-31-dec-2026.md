# 0009. Owner decisions, 31 December 2026

The owner answered 24 open questions on 31 Dec 2026. Two more answers arrived the same day: every age subtitle becomes a real system, and the god camera moves further. This record keeps the answers. It sets no balance numbers: every rate, yield, or price that the prototype does not already have stays a `[OWNER DECISION]` placeholder in `data/` until the owner sets it. The owner later asked for the remaining rules to land in larger pull requests.

## Merging

- PRs #41–#44 merge in order, with the log kept from both sides. They are merged on `main`: #41 `a64447f` (strict save shape check), #42 `44928e3` (AI work routine through `performAction`), #43 `06622f7` (HANDOFF and ROADMAP status), and #44 `ec49958` (page controls for `act`).

## God view and possession

- Possession is open at every age. There is no lock to Future.
- God powers stay usable while the civilization grows. They already are.
- A possessed citizen waits for the player. The calling does not run by itself while possessed. That is today's rule.
- The camera keeps the close follow orbit. First person is not approved.
- Desktop action keys stay `G` (work) and `R` (socialize).
- The god camera can move further (follow-up answer, 31 Dec 2026). The `168` focus clamp is dropped, so once the sky is open the god camera pans freely to reach the sky isles. Before the sky opens it still stops at the main-isle edge. The zoom limits stay.
- The desktop chronicle still starts closed. That part of the question was not answered and stays as it is.

## Age subtitles

- Every age subtitle becomes a real system, in the age it describes (follow-up answer, 31 Dec 2026). "In the age" means the system switches on from that age index on.

| Age | Subtitle | Real system (planned) | Runs today |
| ---: | --- | --- | --- |
| 0 Stone | Fire, shelter & foraging | Fire and shelter warm and steady the people; foraging brings food | planned |
| 1 Neolithic | Farming & the first village | Fields grow food; the first village settles | field records exist; Harvest on fields is planned |
| 2 Bronze | Metalwork & the sky opens | Metal tools raise work yield; the sky opens | sky opens today |
| 3 Iron | Roads, coin & larger armies | Roads; coin as currency; larger militia squads | roads and squads exist; coin is trade wealth only |
| 4 Classical | Philosophy & great wonders | Scholars raise ideas; great wonders stand and change the land | planned |
| 5 Medieval | Castles & cathedral spires | Castles defend; cathedral spires raise faith | planned |
| 6 Renaissance | Science & navigation | Science grows; navigation reaches farther routes | planned |
| 7 Industrial | Steam, steel & smokestacks | Steam speeds work and travel; steel is a material; smokestacks show factories | planned |
| 8 Sky Mastery | Lift crystals & sky galleons | Lift crystals power flight; sky galleons carry larger cargo | airships exist as trade vessels |
| 9 Modern | Electricity & flight | Electricity powers towns; flight speeds travel | planned |
| 10 Future | Arcologies & living stars | Arcologies house many; living stars give power | planned |

Each row lands with `[OWNER DECISION]` placeholder numbers in `data/`. The exact mechanics stay open until the owner sets those numbers.

## Actions

- AI sleep and leisure join the action catalog. They are quiet actions and add no chronicle line for the AI.
- AI work adds no chronicle line.
- Every action in `data/actions.json` must have a real effect. No action stays a planned label. `build`, `trade`, `steal`, `campaign`, and `vote` each get their system and real effect.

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

- Balance numbers for each new rule above. Each lands in `data/` as `[OWNER DECISION]`.
- Whether the desktop chronicle stays closed at start. It was not part of the follow-up reply and stays closed for now.
