# Motherboard: Ferrond

A Foundry VTT module for the Daggerheart campaign *White Signal*, set in Ferrond.
It holds the setting's house rules: money, scrap loot, the scrap trade, the Ikonis, crafting and the
Rustling Transformation. Every window is a device somebody in Ferrond put together from scrap: sheet
metal and rust, keys, lamps and a cable. Quest Log and Data Carrier Journal share the look.

- Foundry VTT 14, Daggerheart system 2.12.9
- Replaces [dh-ikonis](https://git.geeks.gay/cosmo/dh-ikonis): Ferrond brings its own Ikonis. Switch dh-ikonis off.

## What it does

### Bits, Bytes and Chunks

The character sheets show Ferrond's money instead of Gold or Quantum:
**Bits**, **Bytes** and **Chunks** (8 Bits = 1 Byte, 8 Bytes = 1 Chunk).
The module writes this into Daggerheart's Homebrew currency settings. dh-ikonis would put
Quantum back on every start, so the module switches off its setting *Enable Quantum Currency*.
Amounts already on the sheets stay where they are (Quantum becomes Bits).

### Scrap

The compendium **Ferrond Items** holds the 18 scrap pieces of the Motherboard frame.
A piece is worth the number in its table: Shards in Bits, Metals in Bytes, Components in Chunks.

| Shards (d6) | 1 Gear · 2 Coil · 3 Wire · 4 Trigger · 5 Lens · 6 Crystal |
|---|---|
| **Metals (d8)** | 1 Aluminum · 3 Copper · 5 Cobalt · 6 Silver · 7 Platinum · 8 Gold |
| **Components (d10)** | 1 Fuse · 3 Circuit · 6 Disc · 8 Relay · 9 Capacitor · 10 Battery |

A roll between two numbers gives the lower piece (a 2 on the Metals die is Aluminum).
**Ferrond Tables** has the same three tables as roll tables. Both compendiums are GM only.

Scrap items get their own **Loot** section in the inventory and show kind and worth as tags.

### The Ferrond toolbar

The scene controls on the left get their own group **Ferrond** (gear):

- **Scrap Reward** (GM) – release scrap after a fight or a search.
- **Scrap Shack** – the GM manages the shop; players see the group only while a shop is open
  and use it to browse the shop.
- **Crafting** (GM, wrench) – the crafting overview: every character's projects, design requests,
  blueprints and own recipes.
- **Rustling (GM)** (wave) – the Rustling overview (see *Rustling Transformation*).
- **Calendar** (GM) – Ferrond's calendar with all controls (see *Ferrond's calendar*).

The group has no canvas layer of its own, so the token layer stays active while it is selected.

### Scrap Reward (GM)

**Ferrond → Scrap Reward**:

1. Choose **Fight** (Easy … Very Difficult) or **Search** without a fight (type the DC:
   up to 12 Easy, 13–17 Standard, 18–22 Difficult, 23+ Very Difficult).
2. Choose how many **remnants** (machines) were among the enemies or are in the place.
3. The characters and their dice come from the loot table. Untick a character or change
   any number for this release only.
4. **Release** posts a card in the chat.

Every player gets their own dice. On the card they either click **Take scrap** to roll in
Foundry, or first type the results of physical dice (empty fields are rolled in Foundry).
The GM's client checks the results and puts the scrap straight into the inventory;
equal pieces stack. Typed results are marked with a hand. Each entry can be taken once.

Default loot table (dice per player):

| Remnants | Easy | Standard | Difficult | Very Difficult |
|---|---|---|---|---|
| None | 1 S | 2 S, 1 M | 3 S, 2 M | 3 S, 3 M |
| Some | 2 S | 2 S, 2 M | 3 S, 3 M | 3 S, 3 M, 1 C |
| Many | 3 S | 3 S, 2 M | 3 S, 3 M, 1 C | 3 S, 3 M, 2 C |

*S = Shard, M = Metal, C = Component.* Change it in the module settings: **Edit loot table**.

### Scrap Shack

**Ferrond → Scrap Shack** (GM) shows the shop front, shutter down: write the name on the sign, check
the daily stock on the shelves – rolled like the SRD, 1d10 of each Shard, 1d8 of each Metal, 1d6 of
each Component – then **Open shop**. **Roll stock** rolls again. While the shop is open every change
to name, workshop or stock saves at once; **New day** rolls a new stock, **Close shop** closes it,
**Browse** shows the players' window. One shop is open at a time.

**An open shop is the GM's approval.** Players open the shop from the Ferrond group or from the
chat card and trade without asking:

- **Buy**: pick pieces from the shelves; the receipt lists them with the total and what you have
  left. The button stays off if the money is not enough. Payment makes change in Ferrond's ladder – a Gear (1 Bit) paid with a Chunk gives
  7 Bytes and 7 Bits back.
- **Sell**: your scrap at its worth; sold pieces go into the shop's stock. **All** picks every piece of
  one kind of scrap or of a whole group, **Select all** everything you have.

Prices are the scrap values, for buying and selling alike. Every trade runs through the GM's
client (stock and money are checked again) and is posted in the chat.

### Selling scrap outside a shop

Scrap items have **Sell** in their item menu (⋮ or right click). While a shop is open it leads to the
shop's **Sell**. Otherwise the window **Sell scrap** opens with the same list, and the GM gets one
**Approve / Deny** for everything chosen (in Ferrond you sell in town). Only on approval the pieces
leave the inventory and their worth is added to the matching currency. The sale appears in the chat.

### Ikonis and augments

An **Ikonis** is a weapon bound to its person. It has **Bonded** (Daggerheart's own weapon feature:
+ your level to damage with it) and grows through **augments**.

- Every weapon sheet has an **Ikonis** tab. The GM clicks **Make Ikonis** and can keep the weapon's
  stats or take the Iconic Weapon stats of the Motherboard frame: Physical Melee d12+1,
  Very Close d10+2, Close d10 · Tech Far d8+1, Very Far d6+1 (plus a trait).
- **Slots:** two at the start, one more per tier of the character.
- **Augments** are items in the inventory (own section *Augments*). In the Ikonis tab the owner
  installs one (it leaves the inventory) or takes it out again (it comes back). The same augment does
  not work twice. Every swap is posted in the chat – swapping happens during downtime.
- Installed, an augment is a Daggerheart weapon feature, so the system adds its effects itself:
  +1/+2/+3 damage (Force, Sear, Bury) and to attack rolls (Converge, Target), Armor Score
  (Guard, Deny, Block with −1 Evasion), an extra Armor Slot (Absorb), Powerful (Amplify),
  advantage reminder (Override), one range step (Scope). Augments with a Stress cost (Split,
  Magnetzug, Kick, Follow) get an action that pays it. The rest is rule text on the weapon.
- The compendium **Ferrond Items** has all augments in the folder *Augments*; the GM can also hand
  them out from there.

Augments come from the recipe table in the vault note *Crafting (DH)* (`npm run recipes`).

**Moving from dh-ikonis:** switch dh-ikonis off and reload. Ferrond then removes its leftovers
(weapon features "Ikonis: …" on weapons and in the Homebrew settings). While dh-ikonis is on,
the GM gets a reminder.

### The workbench

Every character has a **workbench** – one window for everything a character builds and fits. The
**Workbench** bar at the top of the inventory opens it (Daggerheart's sheet and Sleek UI); the Ikonis
and Armor Part tabs on the item sheets link to it too. The left rail has seven areas:

- **Overview** – one project lies on the bench as a workshop ticket (number, countdown boxes, last
  roll) with the one button for its Finesse roll. The other projects lie beside it as slips – click
  one to put it on the bench. Finished pieces carry a *Done* stamp and, where they fit, **Install**
  leads straight to the free slot. Below: what a ready study roll can go into, what you can build
  right now, your blueprints and your scrap.
- **Build** – the recipes you know, filtered by *Ready* or *Missing parts*, and a work order with the
  materials (have / missing) and **Start project**.
- **Consumables** – lay out parts for several pieces and build them in one roll.
- **Design** – ask the GM for something new and work out its blueprint (see *Custom crafting*).
- **Ikonis** – the slots of every Ikonis; install augments from the inventory or take them out.
- **Armor** – the part slot of every armor; build a part in or take it out.
- **Take apart** – take pieces apart or study them for their blueprint.

The head shows whether the project roll and the study roll are ready (the GM can allow or take back
either one there).

**Recipes stay secret:** consumables, Common and Uncommon are known to everyone; from Rare on a recipe
shows up only when its **blueprint item** is in the inventory – in the workbench, at the shop and in
the item texts (Rare items don't list their parts). A piece you have no blueprint for shows
"Parts unknown" until you take it apart.

The recipes come from the vault note *Crafting (DH)*.

- **Projects** take their parts when they start; **Cancel** gives them back.
- **The roll:** taking **Work on a Project** at a long rest makes one roll ready – in Daggerheart's rest
  window or in the downtime window of *Daggerheart: Quick Actions* (when the GM applies the rest)
  (the GM can also allow one by hand). It is Daggerheart's own Finesse action roll against the
  project's Difficulty – Experiences, Hope and Fear as usual. The progress countdown moves like a
  Dynamic Countdown: Critical −3, Success with Hope −2, with Fear −1, Failure with Hope 0, with Fear +1
  (never above its start). At 0 the item is in the inventory and the ticket gets its *Done* stamp.
- **Consumables** are built in one roll (Difficulty 10): always at least one, up to tier + 1
  (tier + 2 on a critical, never more than you laid out). With Fear one of them is **Flawed**: before
  it works, a Fate Roll with the Hope Die – on 3 or more it works. Only the parts of what is built
  are used.
- The GM can change a project's Difficulty on its ticket. Everything is posted in the chat.
- **From the chat:** the line after a long rest has a **Roll Finesse** button for every open project (up to three), and
  **Roll Knowledge** or **Study a piece** for the study move. A finished augment or armor part has
  **Install**. Only the newest line of a character has buttons, for the player – and for the GM while
  no player of that character is online.
- Stages: Consumable and Common Difficulty 10, Uncommon 12 (countdown 2), Rare 15 (3, Tier 2),
  Very Rare 18 (4, Tier 3), Legendary 21 (5, Tier 4).

The compendium has every product: devices, armor parts and blueprints as loot with their own
inventory sections, consumables as Daggerheart consumables, augments as before.

**Take apart and study** (workbench, *Take apart*): an augment, device or armor part gives all its
parts back. A piece from Rare on can be **studied** instead – a Knowledge roll against the
Difficulty + 5 (Rare 20 · Very Rare 23 · Legendary 26). The piece is taken apart either way;
Critical and Success give the blueprint, Fear breaks one Component (the GM picks it on the chat
card, the other parts come back then). The study roll comes from the downtime move
**Study a Blueprint**, which the module adds to Daggerheart's rest window and to the custom moves of
*Daggerheart: Quick Actions* (setting), or the GM allows one by hand.

### Crafting overview (GM)

**Ferrond → Crafting** (wrench) gives the GM one window for the whole group:

- **Projects** – on top what waits for you (design requests), then every character with their
  projects as slips: progress boxes, Difficulty (change it right there), last roll. Chips in each
  character's head allow the project or study roll; a button opens their workbench.
- **Requests** – design requests from the players, with **Work it out** (see below).
- **Blueprints** – who knows which blueprint; tick a box to give one (posted in the chat) or untick
  it to take it back.
- **Recipes** – every custom recipe with its parts, who it is for and who has the blueprint.
  Edit, delete or make a new one yourself.

### Custom crafting

Players can build things that are not in the recipe table:

1. **Ask:** in the workbench, area *Design*, **New design** – a name and a sentence on what it
   should do. The GM gets a chat card (only the GM and the player see it) and the request in the
   crafting overview.
2. **Work it out:** the GM opens the recipe window from the card or from *Requests* and sets type
   (augment, device, armor part, consumable), rarity, picture, parts and rules text. The window shows
   Difficulty, countdown, tier and workshop for that rarity; Crystal or Silver makes it Patcher work.
   **Approve** posts it in the chat; **Turn down** tells the player.
3. **Design roll:** at a long rest the player takes **Study a Blueprint** and then, in *Design*,
   **Work it out** – a Knowledge roll against the rarity's Difficulty (no + 5). Success puts the
   blueprint in the inventory; on a failure they try again after the next long rest.
4. **Build:** from then on it is a recipe like any other – workbench, shop commission, take apart.

Custom recipes are stored in the world (not in the vault or the compendium). They always need their
blueprint, whatever their rarity. Their rules text is shown on the item but **not automated** –
the GM applies it. Custom augments still go into Ikonis slots and custom armor parts into armor.
Without a picture of its own a custom piece shows the blueprint picture.

### Having something built (Scrap Shack)

In the Scrap Shack window every tab has its slip on the right: a receipt for **Buy** and **Sell**, a
work order for **Have it built**. What you can order right now stands first.

The GM gives the open shop a **workshop**: **Scraphead** (the body: metal, mechanics, current),
**Patcher** (the Aether: everything with Crystal or Silver in its recipe) or **both**. The shop
window's tab **Commission** lists what this workshop builds:

- No roll, no countdown. The wage is the most valuable part × the stage factor
  (Magnetzug: Relay 8 Chunks × 2 = 16 Chunks), in that part's currency; consumables per piece.
- Parts come from the inventory; missing ones are bought from the shop's stock at their worth.
- Rare and up are listed only with the character's blueprint; from Very Rare on the GM is asked
  (the workshop wants a favour).
- The chat says what was built, the price and how long it takes.

### Armor parts

One part per armor – in the workbench (*Armor*) or on Daggerheart's armor sheet, tab **Armor Part**
(open the armor item itself). The owner builds a part in
(Prallblech, Hitzefutter) or takes it out again; the swap is posted in the chat. Installed, the part
is an armor feature with an action that works once per long rest (Prallblech pays a Stress);
Daggerheart's rest refreshes it.

### Rustling Transformation

Cyware takes a character over step by step. The GM decides who is a **Rustling**: in
**Ferrond → Rustling (GM)** tick the character. Their inventory then gets a **Rustling** bar with the
stage and the points; it opens the character's **Rustling window**.

- **Transformation:** Stage 1 (1 boost), Stage 2 (2 boosts), Stage 3 (last action). Stages never go
  back down.
- **Corruption:** five boxes. At 5 points the character finishes the action and its boosts, then
  clicks **Advance to Stage …** – the boxes are cleared. At Stage 3 the window shows the
  **Blaze of Glory**: one final action that critically succeeds (with GM approval), then Cyware takes
  over for good.
- **Overdrive** (once per scene, not at Stage 3): before an action roll the player clicks
  **Overdrive** and describes Cyware pushing a capability beyond its limits. Their next Daggerheart
  action roll is a **Cyware Roll**. The chat card lists the boosts to pick on a success
  (Power, Reach, Speed – applied by hand). With Fear **Blue Static** marks a Corruption Point,
  success or failure. At Stage 2 the GM also gets **Violent Override** with **Spend a Fear**: the GM
  controls one action (attack the nearest reachable person, allies included).
  **Take back** returns an unused Overdrive. It is ready again after **New scene** (GM overview) or
  when a combat with the character ends.
- **Fear Die after a long rest:** a long rest in Daggerheart's rest window or in the downtime window
  of *Daggerheart: Quick Actions* (when the GM clicks *Start Downtime*) makes the Fear Die due. The
  chat line has **Roll Fear Die**, the inventory bar shows **Fear Die due**, and it is the big button in
  the Rustling window. The d12 marks a point on 1–3 at Stage 1 or 1–6 at Stage 2; with all
  five boxes full nothing more is marked until the character advances. No Fear Die at Stage 3.
- **Maintenance:** a Backsplicer removes a Corruption Point (GM). The name and the date are stamped
  in the window.

Rustling cards in the chat are whispered to the character's owners and the GM. The newest one has the
next step as a button: **Roll Fear Die** or, with five points, **Advance to Stage …**.

**Rustling (GM)** is a wall of screens, one per Rustling: the failing portrait, stage and Blue Static
boxes, and one line on how things stand – what is due (Fear Die, the next stage) is filled. On each
screen: the **Fear Die** (make it due by hand or take it back), **Netshadow**, Maintenance and the
last one. Below the wall you tick who is a Rustling. **Netshadow** is the GM's rule for characters cut off from the network: while ticked
they get no Fear Die after a long rest. Players never see it. **New scene** makes Overdrive ready
again for every Rustling.

The GM can correct a stage or clear a point in the Rustling window; everything else follows play.

### Ferrond's calendar

8 days are a week, 8 weeks a month, 8 months the full year of 512 days. A real year has as many
weeks as Lumenwerk announces and ends with the **Whiteout** on a Mendurance Day; then the next year
starts with 1/1. Dates are written day/week/year: **3/27/489** is the third day of week 27 in 489.
Day 4 is **Debyte Day** (the CDBF collects), day 8 **Mendurance Day** (Lumenwerk takes the grid down).
Every week past 64 is the **Overdraft** – however many there are. 489 has 67 weeks: its Whiteout
falls on 8/67/489, the third week of the Overdraft.

- **The clock** is Foundry's world time: a day is 86 400 seconds, world time 0 is 1/1/489. The module
  keeps the length of every year since 489. Foundry's own calendar is set to Ferrond's, so other
  modules that read `game.time` get the right year and day of the year – also in a year of 67 weeks.
- **The date for everyone** sits bottom left, right above the player list: the date and month, the
  next Debyte or Mendurance Day and the countdown to the Whiteout, with a small calendar sheet. On a
  Mendurance Day it shows that the grid is down. The arrow folds it; a click on the date opens the calendar.
- **The calendar** (everyone): the months of the running year on the left – weeks past 64 are the
  *Overdraft*, all of them in one block – and a month as 8 weeks × 8 days. Every day is a key: today's
  is lit, days that are over stay pressed in, Mendurance Days are oxidised copper, the Whiteout is
  frosted glass.
  On the right hangs the **tear-off sheet** of the chosen day with its events: today's, until you click
  another day (*Back to today* returns). Below it, **Next events** lists the next eight. Earlier years
  cannot be looked at.
- **The year** (above the months): all weeks on one page, a row per month and the Overdraft below. This
  week is highlighted, the Whiteout has a sun, dots are events. Weeks a short year does not reach are
  dashed. A click on a week opens its month.
- **Events:** the GM adds, changes and deletes events on any day: title, a short note, and whether
  everyone sees it or only the GM. Players see the public events in the grid and the list. An event can
  **repeat** every week or every month (the same day of the same week, so every 8 weeks; the count
  starts again with each year), without end or up to a last day. A repeating event is one event:
  changing or deleting it changes all its days. *Next events* lists it once, with its next day.
- **Moving time** (GM) happens on the sheet: *Next day* tears it off, below are *Next week* and one day
  back. On the sheet of another day you add an event or *make this today*. **Controls**, below the
  months, sets a date and the length of the running year and opens **Lumenwerk's announcement**;
  **Expenses** opens its own window. Time never runs past
  the Whiteout: *Next week* stops on it. Setting a date in an earlier year forgets the lengths of the
  years after it.
- **Cards** when time moves forward onto a day: Debyte Day for the GM only (or the expenses card); Mendurance Day for
  everyone (an open Scrap Shack closes or the GM is asked – setting); on the last Mendurance Day the
  Whiteout card instead.
- **Lumenwerk's announcement** opens for the GM on 1/1 of a new year: roll the length or type it,
  change it if you like, then **Announce** – the year gets its length and a card tells everyone the
  new calendar and its Whiteout. The roll follows the scheme the years 1 to 489 came from: a rounded
  normal distribution, mean 59.5 and spread 5.0 weeks in 488, drifting by −0.03 and +0.025 per year
  after that, kept between 50 and 72 weeks. The roll goes to the GM's chat only.
- **Long rest:** the calendar moves to the next day automatically, after asking the GM, or not at all
  (setting). A rest of the whole group counts once.

### Expenses

Every player character has a **lifestyle**: Low, Standard, Medium, High, Luxurious, a custom amount,
or none (the start). On every **Debyte Day** the CDBF collects a week of it from the character's Bits,
Bytes and Chunks – breaking larger money and giving change. What they cannot pay becomes **debt**
and is collected first on the next Debyte Day.

On top of the lifestyle a character can have **other charges** – a rate at Sanfid, a licence, protection
money: a reason, an amount a week, and either a number of payments or no end. They are collected on the
same Debyte Day. A charge with a number of payments counts them down and ends after the last one; a
payment the character cannot make becomes part of the debt.

- **The Expenses window** (GM, from the calendar) is the CDBF's statement for one week: each
  character with their money and lifestyle, what is due and how much of it they cannot pay. Below them
  stand old debt (the eraser clears it) and their charges: **+** adds one, the pen changes it, the bin
  removes it. The slip at the end has the sum and **Collect now**, which collects one week at once,
  after showing the list. The prices per week are beside it.
- **Prices per week** (changeable): Low 1 Chunk (a bunk in Rostgrund), Standard 2 (a room there),
  Medium 4 (a flat in Nodport), High 8 (a flat with a workshop in Nodport), Luxurious 32 (a flat in
  Cachemont).
- **Every Debyte Day counts once.** When time jumps over several, they are collected together;
  stepping back and forward again collects nothing twice.
- **The card** goes to the GM and the owners of the characters: who paid what and for what, who
  owes what. It replaces the plain Debyte card. Players see their lifestyle, charges and debt in the
  calendar.

### Tech damage

Ferrond knows only physical and tech damage. The module names Daggerheart's magic damage **Tech**
(microchip icon) in the Homebrew settings; the rules stay the same. A name set there by hand is kept.

## Settings

- **Bits, Bytes and Chunks** – on by default. Off keeps whatever currency is set.
- **Edit loot table** – dice per player for every row and column.
- **Tech instead of Magic damage** – on by default.
- **Downtime move "Study a Blueprint"** – on by default; adds the move to both rest windows.
- **Calendar after a long rest** – next day without asking, ask the GM (default), or nothing.
- **Scrap Shack on Mendurance Day** – ask the GM (default), close it, or leave it open.
- **Expenses on Debyte Day** – collect automatically (default), ask the GM first, or off.
- **Year length** – Lumenwerk's roll after 488: the change of mean and spread per year, the shortest
  and the longest year.

For macros: `game.modules.get("motherboard-ferrond").api` has `openScrapReward()`,
`openShopManager()`, `openShopWindow()`,
`makeIkonis(weapon)`, `installAugment(weapon, item)`, `removeAugment(weapon, key)`, `addAugmentItem(actor, key)`,
`openWorkbench(actor)`, `setRollReady(actor, true, "project" | "study")`, `addProduct(actor, key, count)`,
`commission(actor, key, pieces)`, `disassemble(actor, item)`, `studyPiece(actor, item)`,
`installArmorPart(armor, item)`, `removeArmorPart(armor)`, `openCraftingOverview(view)`,
`openRecipeEditor(id)`, `requestDesign(actor, name, idea)`, `designRecipe(actor, key)`,
`openRustling(actor)`, `openRustlingOverview()`, `setRustling(actor, true)`, `markCorruption(actor)`,
`advanceStage(actor)`, `maintenance(actor, by)`, `useOverdrive(actor)`, `startNewScene(actors)`,
`rollFearDie(actor)` and `setFearDieDue(actor, true)`.

Ferrond's calendar is `api.calendar`: `getDate()` (`{ day, week, year, month, beyond, named,
whiteout, weeks, text }`), `format()`, `daysUntil("debyte" | "mendurance" | "whiteout" | "3/27/489")`,
`advance(days)`, `setDate(day, week, year)`, `setYearLength(weeks)`, `rollYearLength(year)`,
`knownYears()`, `getEvents({ date, from, to })`, `createEvent({ title, text, gmOnly, day, week, year,
repeat, until, source, flags })` (`repeat`: `"week"` or `"month"`, `until`: the last possible day),
`updateEvent(id, changes)`, `deleteEvent(id)`, `open()` and `openAnnouncement()`.
With a `date` or a range `getEvents` gives a repeating event for every day it falls on, `first` is its
first day.
Hooks: `motherboard-ferrond.newDay` (date, previous), `.debyteDay`, `.menduranceDay`, `.whiteout`,
`.newYear` (only when time moves forward onto the day) and `.calendarEvents` (events).

Expenses are `api.expenses` (amounts in Bits): `get(actor)` (`{ tier, custom, debt, charges }`),
`set(actor, { tier, custom, debt })`, `addCharge(actor, { reason, amount, left })`,
`updateCharge(actor, id, changes)`, `removeCharge(actor, id)`, `prices()`, `setPrices({ low, standard, … })`,
`collect({ weeks, ask })` and `open()`.

## Install

Foundry Setup → Add-on Modules → Install Module → Manifest URL:

```
https://github.com/ichezzy/motherboard-ferrond/releases/latest/download/module.json
```

## Development

```
npm install
npm test               # rules and release helpers
npm run icons          # art/originals/*.webp → assets/icons (trimmed, 512 / 256 / 128 px)
npm run recipes        # vault note "Crafting (DH)" → scripts/recipes-data.mjs (vault folder in tools/vault.txt)
npm run packs          # build packs/ from scripts/data.mjs
```

- `scripts/data.mjs` holds all rules as plain data (scrap tables, loot table, currency).
- `scripts/recipes-data.mjs` is generated from the vault; `scripts/ikonis-rules.mjs` says what each augment does in Foundry.
- `docs/icon-prompts.md` has the image prompts for the icons.
- `tools/deploy.ps1` copies the module to the Foundry server (target in `tools/target.txt`).
- `Ferrond veröffentlichen.bat` publishes a new version on GitHub (tests, compendiums, ZIP, release).
