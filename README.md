# Quiz Night

> **The evening runs completely offline: Wi-Fi may be off, no internet is needed.**
> Everything runs on **one** laptop. The TV window (`/screen`) and the host window (`/host`) are both opened there. No other devices, no phones. The server is only reachable via `localhost`. Internet is only needed once, for `git clone` and `npm install`.

Local game-show website for the quiz night on 18 December 2026. **2 Teams. 6 Games. 1 Winner.**
A TV shows the show, the host controls it from the laptop.

---

## Quick start on the laptop (Windows, PowerShell)

### Once: set up

1. **Install Node.js:** download the **LTS** version from <https://nodejs.org> and install it (default settings are fine).
2. **Install Git:** <https://git-scm.com/download/win> (default settings), or in PowerShell:
   ```
   winget install --id Git.Git -e
   ```
   **Then close PowerShell and open it again**, otherwise `git` is not found.
3. **Check** in a new PowerShell window:
   ```
   node --version
   git --version
   ```
   Node must show `v22` or higher.
4. **Allow npm scripts once** (PowerShell otherwise blocks `npm` with "running scripts is disabled on this system"):
   ```
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```
   Confirm with `Y`. If you don't want to change this, type `npm.cmd` instead of `npm` everywhere (e.g. `npm.cmd start`).
5. **Get the project:**
   ```
   cd ~\Documents
   git clone https://github.com/ArminCorn/Quiz-Night.git
   cd Quiz-Night
   npm install
   ```
   GitHub may ask you to sign in (private repository). If the folder already exists ("destination path 'Quiz-Night' already exists"), don't clone again – see "Updates" below.

### Updates

```
cd ~\Documents\Quiz-Night
git pull
npm install
npm start
```

`npm start` rebuilds the interface every time, so updates are active immediately. The game state in `data\` is kept.

### On the evening: start

```
cd ~\Documents\Quiz-Night
npm start
```

The addresses appear in PowerShell. **Keep this window open** – closing it stops the server. Stop with `Ctrl + C`.

1. Open the **host window** on the laptop in Chrome or Edge: <http://localhost:3000/host>
2. Click **"Open TV window"** at the top (or open <http://localhost:3000/screen> in a new window).
3. Click once into the **host window** – the keys only work there.

### Connecting the TV

1. Connect the TV via HDMI. `Windows key + P` → **"Extend"** (not "Duplicate").
2. Drag the TV window onto the TV and press **`F11`** (or double-click into the picture) for full screen.
3. On the TV, choose the picture mode **"PC"** or **"Game"** and switch **overscan off** (often called "Just Scan", "Screen Fit", "Full Pixel" or "16:9 Original"). The important parts of the picture stay inside a 5 % safe area anyway, so nothing important is cut off even with overscan.
4. **Choose the audio output deliberately:** click the speaker icon in the taskbar → pick the TV (HDMI) or the laptop speakers. Then click once into the TV window so the browser allows sound.
5. Turn off sleep / screen lock on the laptop for the evening.

The picture is 16:9 and scales cleanly from 1920×1080 to 3840×2160 (Windows scaling 100 to 200 %).

---

## Running order of the evening

| # | Game | Global points for the winner |
|---|---|---|
| 1 | Last One Talking | 1 |
| 2 | Countrivia | 2 |
| 3 | Jam Session | 3 |
| – | **Half-Time Break** (about 15 minutes) | – |
| 4 | Board Meeting | 4 |
| 5 | Same Frequency | 5 |
| 6 | Survey Says | 6 |
| – | **Final screen** (WINNER) | – |

All six games are built.

**Flow of every game:**

```
Overview ──Space──▶ Intro (GAME 01, name, two rule lines)
         ──Space──▶ Game running (lower third + game points)
         ── … ────▶ Game ends
                    Game winner screen (game points)
         ──Space──▶ Standings (overall + global points)
         ──Space──▶ Global points count up
         ──Space──▶ Overview (standings, "Up next")
                    after game 3: Half-Time Break · after game 6: final screen
```

- **Game points** are counted by each game according to its own rules and shown bottom right on the TV.
- **Global points:** the team with more game points wins the game and gets the game's global points (game n gives n). On a **tie, both teams** get them. A tie in the final standings is allowed – there is no tie-breaker.
- **Corrections:** in the host under "Points" with `−` and `+` (game points while a game is running, total points any time).
- **End a game early:** button "End game" (with confirmation).
- **Start a different game:** in the overview, "Start" in the running order on the right.
- **Team names:** in the overview in the host (or beforehand in `config.json`).

### Half-Time Break

- After the standings of **game 3**, Space automatically shows the **Half-Time Break** screen with the current standings. Space ends it.
- The button **"Half-time break"** at the top of the host opens and closes it **at any time** (also mid-game – the game then continues exactly where it was).
- During the break, buzzers and game keys are paused.

### Final screen

- After the standings of **game 6**, Space opens the **final screen**: "WINNER" and the team name large, below it the final global points of both teams (sound `finale`). On a tie: **"IT'S A TIE!"** with both teams.
- The button **"Final screen"** at the top of the host opens and closes it **at any time** (it always shows the current overall standings). Closing it brings back what the TV showed before.
- While it is on, Space does nothing (so it cannot be closed by accident); buzzers and game keys are paused. `Z` undoes the opening.
- In the overview after the last game, Space opens it again.

### Keyboard shortcuts (host window)

| Key | Last One Talking | Countrivia | Jam Session | Board Meeting | Same Frequency | Survey Says |
|---|---|---|---|---|---|---|
| `Space` | next step | next clue / reveal without a hit / next country | start song / reveal / show year / song result / next song | from the reveal back to the board | start round / close round / next round | open the face-off / next round |
| `Enter` | enter the points (Enter → Team B → save) | – | – | – | – | – |
| `R` / `F` | – | answer right / wrong | answer right / wrong (or only half right) | answer right / wrong or "don't know" | – | – |
| `U` | – | – | unlock the 1-point stage | – | – | – |
| `G` / `H` | – | – | year bonus Team A / Team B on/off | – | – | – |
| `N` | – | – | – | no steal | – | – |
| `1` / `2` | – | manual buzz for Team A / B (if the hardware fails) | manual buzz for Team A / B | manual buzz for Team A / B | – | reveal answer 1 / 2 (see `1`–`8`) |
| `E` / `O` / `W` | – | – | – | – | Exact / Off by one / Further for the highlighted row | – |
| `↑` / `↓` | – | – | – | – | highlight the row above / below | – |
| `1`–`8` | – | – | – | – | – | reveal answer 1–8 |
| `X` | – | – | – | – | – | wrong (face-off: big X only) / strike |
| `B` | – | – | – | – | – | face-off: reopen the buzzers |
| `Q` / `P` | – | – | – | – | – | face-off winner Team A / B by hand (normally automatic) |
| `D` / `K` | – | – | – | – | – | Team A / B plays (after "Play" or "Pass") |
| `V` | – | – | – | – | – | after the round: reveal the remaining answers |
| `A` / `L` | – | keyboard buzzer Team A / B (changeable) | keyboard buzzer Team A / B (changeable) | keyboard buzzer Team A / B (changeable) | – (no buzzers) | keyboard buzzer Team A / B (face-off) |
| `Z` | undo | undo | undo | undo | undo | undo |

In Board Meeting the field is picked **by click** in the host board. In Same Frequency every row also has three buttons. In Survey Says the manual buzz is a button in the host (the digits reveal answers).

- `Space` always does what is shown under **"Next step"** at the top of the host. `Z` undoes the last action, as often as you like.
- The legend in the host always shows the keys that currently apply. Everything also works by clicking.
- Keys do nothing while an input field has the focus, and not with `Ctrl`/`Cmd` (so `Ctrl + R` still reloads).

---

## Game 1: Last One Talking

**Rules:** the teams take turns naming things that fit the category. +1 point per valid answer. Whoever repeats an answer or takes too long is out for this category (no penalty); the other team keeps collecting alone. **You count along** – the TV has no live counter, no timer and does not show whose turn it is. The winner is the team with more points over all 10 categories.

1. `Space`: the next category appears large on the TV, below it the starting team ("Team A starts"). The starting team alternates: category 1 Team A, category 2 Team B, …
2. Say the rules / the rule hint out loud – rule hints are only shown in the host.
3. When the category is over: `Enter` → type the points for Team A → `Enter` → points for Team B → `Enter` saves. Empty field = 0, only whole numbers from 0.
4. The TV shows "Team A +7 · Team B +5", then the score bottom right updates.
5. `Space`: next category. After category 10, Space leads to the game winner and the standings.

`Space` is blocked while the points of the current category are missing. Wrong entry? `Z` and enter again, or correct with `−`/`+`.

## Game 2: Countrivia

**Rules:** each country is revealed in four clues, which stay visible: **1 flag colors**, **2 continent**, **3 outline**, **4 hint**. A hit gives **100 · 75 · 55 · 40** points. Each team may buzz **once per clue**; wrong answers cost nothing. 20 countries.

1. `Space`: clue 1 appears, both buzzers are open. The TV shows how many points are at stake.
2. A team buzzes. The TV shows it large ("Team A is answering"), all buzzers lock. The team answers out loud.
3. Judge: `R` right → the team gets the points of the current clue and the reveal follows immediately. `F` wrong → this team is locked for this clue, only the other team may still buzz.
4. `Space` reveals the next clue at any time, even if nobody buzzed; both teams are open again. While a team is answering, Space is blocked (first `R` or `F`).
5. After clue 4 without a hit: `Space` reveals with 0 points ("Reveal without a hit" also works earlier).
6. **Reveal:** country name, flag, outline and who got how many points – or "Nobody guessed the country". `Space` → next country.

The country name and the full flag never reach the TV before the reveal. The host shows them all the time, plus all clues (the next one as a preview), the buzzer status and the game points.

**Content check:** in the host's running order, **"Check content"** next to Countrivia shows all 20 countries below each other – color swatches, outline, flag, continent and hint. Use it before the evening. It is never shown on the TV.

## Game 3: Jam Session

**The website plays no music.** You play the songs from your phone (Spotify) over the Bluetooth speaker; the website has no audio files and no connection to the phone. You start a song on the phone and follow along on the laptop by key press.

**Rules (at most 3 points per team and song):**
- Title **and** artist right: **2 points**.
- Only one of the two, or wrong: **0 points**, the team is **locked** for this song (no minus points).
- 1-point stage (you unlock it): title **or** artist is enough: **1 point**.
- Release year: **+1 bonus** for every team whose guess is at most 1 year off.

**One song, step by step:**

1. **Start the song on the phone**, then `Space`. Both buzzers open. The TV shows "Song 3 · Now playing" with an equalizer – nothing else: no cover, no title, no artist, no year. The score bottom right is hidden until the song result.
2. **2-point stage:** a team buzzes, the TV shows it large. The team names title and artist.
   - `R` right → 2 points, continue with step 5.
   - `F` wrong or only half right → this team is locked for this song; the other team may now buzz for 2 points.
3. **1-point stage:** after about 20 seconds without a hit, press `U`. Only teams that are not locked may buzz; title **or** artist is enough. `R` = 1 point, `F` = locked. There is no timer on the website – you decide when.
4. **Nobody gets it:** when both teams are locked, `Space` reveals. To give up earlier: button **"Reveal without a hit"** (in the 1-point stage `Space` works too). In the 2-point stage `Space` does **not** reveal, so a song can't be given away by accident.
5. **Reveal** (`Space`, always – also without a hit): cover large, title and artist. The year stays hidden.
6. **Year guess:** both teams say a year at the same time – also a locked team, and also when nobody guessed the song.
7. `Space`: the year appears large. Give the bonus with `G` (Team A) / `H` (Team B) or the buttons; pressing again takes it back.
8. `Space`: the TV shows the song's points ("Team A +3 · Team B +1"), then the score bottom right comes back. `Space`: next song.

**End:** the playlist has 15 songs, you decide how many are played. **"End game"** (with confirmation) ends the game at any time, after the last song `Space` does. Then the usual flow: game winner, standings, 3 global points – and then the **Half-Time Break** follows automatically.

**Host:** cheat sheet with song number, title, artist, year and cover, the next song, the current step (Ready → 2-point stage → 1-point stage → Reveal → Year → Result), the buzzer status of both teams (open, answering, locked for this song), the points of this song, the game points and a list of all songs played so far. `Z` undoes every step (buzz, judgement, stage, bonus, song change).

**Content check:** **"Check content"** next to Jam Session shows all 15 songs with cover, title, artist and year. Use it before the evening. It is never shown on the TV.

## Game 4: Board Meeting

**Rules:** a board with 5 categories × 4 questions (200, 400, 600, 1000). The teams take turns – Team A starts, then strictly alternating after every question (also after a steal, also after a right answer).

| | Points |
|---|---|
| Right (team whose turn it is) | + full value |
| Wrong or "don't know" | − half the value |
| Steal right (other team, after a wrong answer) | + half the value |
| Steal wrong | − a quarter of the value |
| No steal | 0 |

Amounts are always whole numbers (1000 → 500 and 250). Game points can go negative. No special fields, no double stakes. The factors are in `formats/board-meeting/content.json` → `factors`.

**One question, step by step:**

1. The board on the TV shows whose pick it is ("Team A's pick"). The team names category and value out loud – you **click the field** in the host board.
2. The TV zooms from the field into the question screen: category, value, the question and the team. The answer is only in the host (with accepted alternatives and hints).
3. The team answers out loud – no timer, you decide. `R` right → full value, the reveal follows. `F` wrong / don't know → minus half, the **steal phase** starts.
4. **Steal phase:** only the other team's buzzer is open (the team that had the question stays locked; its buzzer is ignored). The TV still shows the question, with "Steal chance · Team B – buzz now". `N` ends it without a steal (0 points).
5. When the other team buzzes, the TV shows **STEAL** with the team name. The team gives exactly one answer: `R` = + half, `F` = − a quarter.
6. **Reveal:** the right answer and the points of this question ("Team A −300 · Team B +150"), then the score bottom right updates. The points are booked here. `Space`: back to the board (the field is now used), the other team picks.

`Space` does nothing while a question is open, so nothing is revealed by accident. `Z` undoes every step (pick, judgement, buzz, steal, reveal) – including whose turn it is.

**Special questions:**
- **Pop Culture 1000** (One Direction): only right if all five names are right – no partial points. The note is in the host.
- **Landmarks:** the question shows a picture, as large as possible and never cropped, on a dark field. Small pictures are enlarged at most 2×, so they don't turn into mush.
- **Animals (drawing):** after the click the host shows the animal – **only there**. The TV only shows "DRAW!", the team and the value; never the animal, never a time. Whisper the animal to one player of the team whose turn it is; they draw it for their team. You time 30 seconds yourself. `R` = guessed in time (full value), `F` = time up or wrong (− half), then the normal steal phase: the other team buzzes and names the animal. The reveal shows the animal large.

**End:** after all 20 fields `Space` leads to the game winner (more game points wins, tie = both), the standings and 4 global points. "End game" (with confirmation) ends earlier at any time. The points of a question that is still open (not revealed yet) are not counted then. There is no break after game 4.

**Content check:** **"Check content"** next to Board Meeting shows all 20 questions with value, answer, alternatives, hints and the pictures, plus the four animals. It is never shown on the TV.

---

## Game 5: Same Frequency

**Rules:** 10 rounds, the teams take turns (A, B, A, …). Each round has a category and a scale from 1 to 10 (e.g. Animals: 1 = Ugliest, 10 = Cutest). Every player of the team whose round it is draws a secret number card from 1 to 10 – except the guesser – and names something from the category that fits their number. The guesser then matches the things to numbers.

| Per match | Points |
|---|---|
| Exact | +3 |
| Off by one | −1 |
| Further off | −2 |

Points are always for the team of the round. Game points can go negative. No timer, no buzzers.

**The website never knows the numbers or any names.** The cards stay on the table; you only record per teammate whether the guesser was exact, one off or further off. Nothing else is shown, stored or asked for.

**One round, step by step:**

1. `Space` starts the round. The TV shows the team, the category and a horizontal scale with **only its two ends** ("1 · Ugliest" and "10 · Cutest") – no ticks, no other numbers. Lower third: "Round 3 · Team A".
2. The team plays it out at the table. In the host, one row per teammate of the guesser (default 4). For each row press `E` (Exact), `O` (Off by one) or `W` (Further) – or click the button. The highlighted row fills in and the highlight jumps to the next empty row. `↑` / `↓` choose a row; pressing another button changes a row. The host shows the running sum.
3. Once **every row is filled**, `Space` (or "Close round") closes the round. With an empty row it does nothing. The TV turns over the tiles one by one – Exact (green), Close (yellow), Far (red) – then the round total ("Team A +5"). The score bottom right updates after that. The points are booked here.
4. `Space`: next round (the other team).

`Z` undoes every step (start, each row, closing, next round) – including the team and the points. A reload or restart in the middle of a round keeps all rows.

**End:** after round 10 `Space` leads to the game winner (more game points wins, tie = both), the standings and 5 global points. "End game" (with confirmation) ends earlier at any time; an open round is then not counted.

**Content check:** **"Check content"** next to Same Frequency shows all 10 rounds with team, category and both ends of the scale.

---

## Game 6: Survey Says

**Rules (Family Feud, no multiplier, no fast money, no timer):** 11 rounds. Every round is a survey question with 7 or 8 answers whose points add up to 100. Whether a spoken answer matches an answer on the board is your decision alone.

**One round, step by step:**

1. **Face-off.** Call one player per team to the buzzers, then `Space`: the question appears, both buzzers open.
2. The first to buzz is shown large and answers. Reveal the matching answer (`1`–`8` or click – the points go into the **bank**) or press `X` (big X, **not** a strike).
3. Not the top answer? The other player answers (no buzzer) – reveal or `X`.
4. **The face-off winner follows automatically:**
   - first answer is the top answer → the first team wins right away (the other player does not answer)
   - first a lower answer, then `X` → the first team wins
   - first `X`, then any answer on the board → the second team wins
   - two answers → the higher one wins (same points: you decide with `Q` / `P`)
   - two `X` → the buzzers open again by themselves

   By hand at any time: `Q` (Team A) or `P` (Team B) picks or corrects the winner, `B` reopens the buzzers, `Z` undoes.
5. The winner says "Play" or "Pass". You pick the team that plays: `D` (Team A) or `K` (Team B).
6. **Playing.** The team names answers one after another: reveal (`1`–`8`, the field flips) or `X` = strike (big red X, strikes count up).
7. All answers revealed → the team gets the bank.
8. **3 strikes → steal:** the TV shows STEAL with the other team. They confer and give exactly one answer. Revealed → the answer's points go into the bank and the **whole bank** goes to the stealing team. `X` → the bank goes to the playing team.
9. **Round end:** the TV shows who gets the bank and how much; then the score bottom right updates. `V` reveals the remaining answers (dimmed, no points). `Space`: next round.

`Space` does nothing in the middle of a round, so nothing is skipped by accident. `Z` undoes every step (buzz, reveal, X, face-off winner, play/pass, steal, bank, reveal the rest, next round). If a buzzer fails, use the "Manual buzz" buttons in the host.

**End:** after round 11 `Space` leads to the game winner (more game points wins, tie = both), the standings and 6 global points. "End game" (with confirmation) ends earlier at any time; the bank of an unfinished round is then not counted.

**Content check:** **"Check content"** next to Survey Says shows all 11 rounds with answers, points and accepted variants, and the sum of each round. A round that does not add up to 100 is marked and listed as a warning.

---

## Buzzers: set up and test

The buzzers (arcade buttons on a USB encoder) appear in the browser as **one gamepad with several buttons**.

1. Plug in the encoder, open the host window, click **"Buzzer"** at the top.
2. Press any buzzer. Only then does the browser report the device (a browser safety rule). Under "Gamepads (live)" the pressed button lights up.
3. Team A: **"Assign button"** → press Team A's buzzer. Same for Team B.
4. Press each buzzer once: the right team's test lamp must light up.
5. Optional: change the keys of the keyboard substitute (default `A` and `L`). Keys already in use (`Z`, `R`, `F`, `1`, `2`, …) are rejected.
6. **"Done"** or `Esc`.

- The mapping is stored in `data\settings.json` and survives restarts and "New game".
- While the test screen is open, buzzes do **not** count in the game.
- **If the hardware fails:** keyboard buzzers (`A`/`L`, e.g. on a second keyboard for the teams) or manually by the host (`1`/`2`).
- A buzz only counts if the game has opened the buzzer; otherwise it is silently ignored. The first valid buzz locks all others immediately.
- **Where are the buzzers read?** In the host window (it has the focus during the evening) and additionally in the TV window as a fallback, because depending on browser and system sometimes only one window gets the gamepad data. Duplicate reports result in only one buzz. The TV window can do nothing but buzz.
- If both teams press within the same browser polling cycle (about 16 ms), a coin flip decides.
- The Gamepad API only works on "secure" pages – `http://localhost` is one, so please use exactly this address.

---

## Crash safety

- The game state is saved to `data\state.json` after **every** action.
- Window reloaded, browser crashed, server restarted: on start the last state is restored, including the undo history.
- If the server goes down, both windows reconnect automatically as soon as it runs again (`npm start`).
- **"New game"** (top right in the host) resets everything (with confirmation). The team names stay; the old state is kept as `data\state.backup-<date>.json`.
- A saved state from an older version or a broken file is kept as `data\state.unusable-<date>.json` and a new game starts.

---

## Content

### Categories (Last One Talking)

File: `formats\last-one-talking\content.json`. The order in the file is the order of play; all categories are played.

```json
{
  "introRules": ["Take turns naming things that fit the category.", "1 point per answer. Repeat one or take too long – you're out."],
  "categories": [
    "Sports played with a ball",
    { "title": "Cities with >3M population", "hostNote": "Metropolitan area counts" }
  ]
}
```

- An entry is either a text or an object with `title` and optionally `hostNote` (rule hint, only in the host).
- `introRules`: the two rule lines on the intro screen (every game has them in its content file).
- Changes apply the next time the game starts (no restart needed).
- JSON: texts in `"…"`, a comma between entries, none after the last one.

### Songs (Jam Session)

`formats/jam-session/content.json`, order = order of play:

```json
{ "title": "Redbone", "artist": "Childish Gambino", "year": 2016, "cover": "01-redbone.jpg" }
```

- `year` = first release year (whole number).
- `cover` = file name in `formats/jam-session/covers/`.
- **Change a song:** edit the entry. **Add a song:** add an entry and put its cover into `covers/`. **Remove a song:** delete the entry.
- **Replace a cover:** put a square JPG (or PNG/WebP) into `formats/jam-session/covers/` with the same file name, then restart with `npm start` – the covers are built into the page at the start. The covers are 800×800; on a 4K TV they are scaled up slightly. For a fully sharp picture in 4K, use about 1400×1400.
- A missing cover file doesn't block the game: the TV shows a test-card placeholder with the song number, the host a warning. An entry without title, artist or year is skipped (warning in the host).
- Afterwards: "Check content" in the host.

### Questions and pictures (Board Meeting)

`formats/board-meeting/content.json`: 5 categories in board order, each with `name`, `type` and 4 questions.

```json
{ "name": "History", "type": "text", "questions": [
  { "value": 600, "question": "Which ancient civilization …?", "answer": "The Inca", "alternatives": ["Andean", "Moche"] }
] }
```

- `type`: `text` (question), `image` (picture + question, `"image": "600-petra.jpg"`), `drawing` (`"animal": "Cow"` instead of question and answer).
- `alternatives` (optional): other accepted answers – host only. `hostNote` (optional): a hint for you – host only.
- **Change a question:** edit the entry. **Replace a picture:** put a JPG/PNG/WebP into `formats/board-meeting/images/` (same file name, or change `image`), then restart with `npm start` – pictures are built into the page at the start. Any format and size; larger pictures look better on the TV.
- A missing picture doesn't block the game: the TV shows a test-card placeholder, the host a warning. An incomplete question is shown as used and can't be picked (warning in the host).
- `factors`: the point rules (right ×1, wrong −×0.5, steal right ×0.5, steal wrong −×0.25).
- Afterwards: "Check content" in the host.

### Rounds (Same Frequency)

`formats/same-frequency/content.json`: the rounds in order of play.

```json
{ "team": "A", "category": "Animals", "low": "Ugliest", "high": "Cutest" }
```

- `team`: `A` or `B` (whose round it is). `low` = text for 1, `high` = text for 10.
- **Change a category:** edit the entry. Changes apply the next time the game starts (no restart needed).
- `rows`: input rows per round = teammates of the guesser (default 4, e.g. `3` for smaller teams).
- `points`: `exact`, `offByOne`, `further` (default 3, −1, −2).
- An incomplete round is skipped (warning in the host).
- Afterwards: "Check content" in the host.

### Survey (Survey Says)

`formats/survey-says/content.json`: the rounds in order of play.

```json
{ "question": "Name a pizza topping.", "answers": [
  { "text": "Cheese", "points": 27, "alternatives": ["mozzarella", "burrata"] }
] }
```

- 1 to 8 answers per round (normally 7 or 8), highest first. The points of a round must add up to 100 – otherwise the host shows a warning.
- `alternatives` (optional): accepted variants – host only, never on the TV.
- Changes apply the next time the game starts (no restart needed). Afterwards: "Check content" in the host.

### Countries (Countrivia)

**Create a new country** (after `npm install`, works offline):

```
npm run country -- DE
```

From the ISO code (two letters, e.g. `FR`, `JP`, `BR`) the script creates everything except the hint:
- the **flag** `formats\countrivia\assets\flags\de.svg`,
- the **outline** `…\outlines\de.svg` (core territory only) and `…\outlines\de-full.svg` (all territories),
- the **entry** in `formats\countrivia\content.json` with name, continent suggestion and flag colors. It replaces the first `[COUNTRY]` placeholder or is appended at the end.

Then by hand:
1. **Enter the hint:** replace `"hint": "[HINT]"`. Until then the country is skipped in the game (warning in the host).
2. **Check the colors:** the script prints the colors found with their share of the area. It counts the pixels of the rendered flag; details below 2 % (coats of arms, text) and blended edge colors are ignored, very similar shades are merged. Smaller color areas are listed "for checking".
   - If such a color belongs to the flag, add it to `"colors"` or generate again with a lower threshold, e.g. `npm run country -- VE --min 0.8`.
   - The order of the colors in the JSON doesn't matter – the TV sorts them by lightness.
3. **Check the continent:** borderline cases (e.g. Russia, Turkey) are reported. Allowed: `Europe`, `Asia`, `Africa`, `North America`, `South America`, `Oceania`.
4. **Check name and outline** in the host's **"Check content"**.

An entry in `content.json`:

```json
{
  "iso": "JP",
  "name": "Japan",
  "continent": "Asia",
  "colors": ["#BC002D", "#FFFFFF"],
  "outline": "outlines/jp.svg",
  "flag": "flags/jp.svg",
  "hint": "4th biggest economy in the world",
  "coreTerritoryOnly": true,
  "example": false
}
```

- `coreTerritoryOnly`: `true` shows only the core territory – parts more than 300 km away from the rest are dropped (e.g. France's overseas territories). `false` uses `…-full.svg` automatically (Malaysia, because its two parts are further apart). Different distance: `npm run country -- NZ --km 200`.
- Borders: internationally recognized borders. Morocco is cut back to 27°40′ N (without Western Sahara) by the script.
- **Order** in `"countries"` = order of play. Entries with `[COUNTRY]`/`[HINT]` or missing files are skipped.
- Running the script again for an existing country regenerates flag, outline and colors; name, continent, hint and the switches stay.
- The world map (`assets\world-map.svg`) is ready; `npm run world-map` regenerates it if needed.

### Settings: `config.json`

```json
{
  "title": "Quiz Night",
  "subtitle": "2 Teams. 6 Games. 1 Winner.",
  "teams": { "A": "Team A", "B": "Team B" },
  "gameOrder": ["last-one-talking", "countrivia", "jam-session", "board-meeting", "same-frequency", "survey-says"],
  "halfTimeAfterGame": 3,
  "globalPoints": { "last-one-talking": 1, "countrivia": 2, "jam-session": 3, "board-meeting": 4, "same-frequency": 5, "survey-says": 6 },
  "buzzer": { "keys": { "A": "a", "B": "l" } },
  "port": 3000
}
```

- `teams`: start names of the teams (also changeable in the host).
- `gameOrder`: order of the games in the chapter bar. Changes apply after restarting the server.
- `halfTimeAfterGame`: after which game the half-time break follows.
- `globalPoints`: global points for the winner of each game (both teams on a tie). A game without an entry gives its game number.
- `buzzer.keys`: default keys for the keyboard substitute (keys saved in the buzzer test screen take precedence).
- `port`: if 3000 is in use, enter a different number (the addresses change accordingly).

### Sounds

All sounds are generated by a script (synthesis, no samples, nothing downloaded) and are in the folder `sounds\` as WAV files. To generate them again: `npm run sounds`.

| Sound | When |
|---|---|
| `buzz` | a team has buzzed |
| `correct` | right answer (Countrivia, Jam Session, Board Meeting, Same Frequency "Exact", Survey Says steal) |
| `wrong` | wrong answer (Countrivia, Jam Session, Board Meeting, Same Frequency "Close" / "Far") |
| `strike` | Survey Says: X (face-off X, strike, failed steal) |
| `reveal` | something is revealed (category, clue, song, answer field, …) |
| `roundEnd` | end of a round (Last One Talking, Same Frequency, Survey Says) |
| `scoreUpdate` | global points are added to the standings |
| `formatIntro` | a game starts (intro screen) |
| `finale` | final screen with the overall winner |

- **Only the host window plays sounds** (it is clicked anyway, so the browser allows audio there). The TV window and the preview stay silent – nothing plays twice. Both windows run on the same laptop, so the sound comes out of the same Windows audio output (e.g. the TV via HDMI).
- The panel **"Sound"** in the host: volume, sound on/off (both are kept in this browser, also after "New game") and **"Sound test"** – a button per sound.
- If the host shows "Click anywhere in this window once", the browser is still blocking audio: click once.
- In Jam Session the music comes from the phone; the website only sounds on buzz, right, wrong and the reveal.
- Your own file instead: put e.g. `sounds\buzz.mp3` next to it and delete `buzz.wav` (one file per name). Allowed: `.mp3`, `.ogg`, `.wav`, `.m4a`, `.aac`, `.webm`, `.flac`. Reload the host window.

---

## Adding a new game

A game is a folder under `formats\` plus an entry in `formats\index.js` (the four unbuilt games are already listed there). **The core (`server\`, `web\`) is not touched.**

```
formats/
  index.js              ← registry: id, name, color of all games
  last-one-talking/     ← finished game, good template (points entry)
  countrivia/           ← finished game with buzzers and content check
  my-game/
    server.js           ← game logic (runs on the server, plain JavaScript)
    client.js           ← TV view + host controls (runs in the browser)
    content.json        ← content incl. "introRules" (two rule lines for the intro)
    format.css          ← own styles (optional, classes with an own prefix)
```

A game is **playable** as soon as `server.js` **and** `client.js` exist.

### Interface `server.js`

```js
export default {
  // Start state. content = content.json (or null). Must be JSON-serializable.
  init(content, api) { return { … }; },

  // Actions the host view can trigger. state may be changed directly.
  actions: {
    next(state, payload, api) { … },   // special: triggered by Space
    myAction(state, payload, api) { … },
  },

  // Optional: what each role may see ('screen' | 'host'). Default: everything.
  view(state, role) { return { … }; },

  // Optional: a team buzzed (only if the game opened the buzzers).
  onBuzz(state, team, api) { … },

  // Optional: content overview for the host ("Check content" button).
  checkView(content) { return { … }; },
};
```

The `api` object:

| Call | Effect |
|---|---|
| `api.teams` | `{ A: 'Name', B: 'Name' }` |
| `api.addPoints(team, n)` | game points (`team` = `'A'` or `'B'`) |
| `api.sound(name)` | play a sound in the TV window |
| `api.endFormat()` | end the game → game winner → standings |
| `api.label(text)` | label for "Undo: …" |
| `api.fail(message)` | reject the action; the message appears in the host, nothing changes |
| `api.cleanText(value, { max, label })` / `api.cleanInt(value, { min, max, label })` | validate typed input |
| `api.buzzer.open(['A','B'])` / `.lock()` / `.reset()` / `.state` | buzzer control; the first valid buzz locks everything and calls `onBuzz` |

The core handles undo, saving, syncing, the half-time break, the game winner and the global points.

### Interface `client.js`

```js
import { h, setText, fitText, replay } from '@core/dom.js';   // small DOM helpers
import { numberField, textField, rowsEditor } from '@core/forms.js'; // input forms for the host

export default {
  lowerThird(fv, view) { return 'Round 3'; },                 // "GAME NAME · Round 3"
  nextStep(fv, view) { return { label: '…', detail: '…', disabled: false }; }, // what Space does
  shortcuts: [
    { key: 'r', action: 'correct', label: 'Right' },          // → server action
    { key: '1', buzz: 'A', label: 'Manual buzz Team A' },     // → manual buzz
    { key: 'enter', hostCommand: 'focusScore', label: '…' },  // → command() of the host UI
  ],
  buzzer: true,                                    // optional: shows the keyboard buzzers in the legend
  scoreDelay(fv, prevFv) { return 0; },            // optional: hold back the score bug (ms)
  hideScore(fv) { return false; },                 // optional: hide the score bug (e.g. during a song)
  mountScreen(root, ctx) { return { update(fv, view, { animate, entering, prev }) {}, destroy() {} }; },
  mountHost(root, { send, buzz, toast, formatId }) { return { update(fv, view) {}, command(name) {}, destroy() {} }; },
  mountCheck(root, data) { … },                    // optional: renders checkView() data
};
```

- `fv` is what `view(state, role)` returns; `view` is the shared view (`teams`, `formatPoints`, `totalPoints`, `current`, `chapters`, `phase`, `buzzer`).
- `animate` is `true` when the change came live from an action; after a reload or undo it is `false` – draw **without** animation then.
- The TV stage is 1920×1080; keep text inside the 5 % safe area (96 px left/right, 54 px top/bottom). The game color is available in CSS as `var(--fc)`.
- Input forms: build them once in `mountHost` and only update them in `update()`; fields that are being typed into are never overwritten, and keys do nothing while a field has the focus.

### Checklist

- [ ] Entry in `formats\index.js` (id, name, color from the test-card palette) and in `config.json` (`gameOrder`, `globalPoints`).
- [ ] Folder `formats\<id>\` with `server.js`, `client.js`, `content.json` incl. `introRules`.
- [ ] Only JSON-serializable state; invalid actions with `api.fail('…')`; typed input with `api.cleanText`/`api.cleanInt`.
- [ ] Secrets (answers, next content) only for `'host'` in `view()`.
- [ ] `actions.next` and a matching `nextStep` label.
- [ ] Animations only when `animate === true`.
- [ ] All texts in English; own CSS prefix; no gradients, glows or emoji.
- [ ] Tests in `test\` (see `test\last-one-talking.test.js`), then `npm test`.
- [ ] `npm start`, play the game in the host, check reload and undo.

---

## Technical notes

```
server/
  index.js       HTTP + WebSocket (/ws), pages /screen /host, listens on 127.0.0.1 only
  engine.js      core actions and phases, half-time break, final screen, global points, views per role
  store.js       state, undo history, saving to data/state.json
  registry.js    reads formats/index.js, loads the games' server.js
  settings.js    device settings (buzzer mapping) in data/settings.json
formats/         games (see above); countrivia/assets: flags, outlines, world map
scripts/         tools: country.js (npm run country), world-map.js
web/
  core/          connection, sounds, buzzer input, DOM helpers, input forms, game loader, stage scaling
  screen/        TV view (chapter bar, lower third, score bug, scenes)
  host/          host view, buzzer test screen, content check
  styles/        colors, fonts
sounds/          audio files
data/            saved game state and buzzer mapping (not in the repository)
config.json      title, teams, game order, half-time, global points, buzzer keys, port
test/            automated tests (npm test)
```

- **The state only lives on the server.** The windows send actions and receive the view for their role after every change. The TV never sees secrets.
- **Only the host window controls the game.** The TV window may only buzz (fallback for the gamepad).
- **Local only:** the server listens on `127.0.0.1` and rejects requests with a foreign Host or Origin header, so neither other devices nor other websites in the browser can reach it.
- **Frontend:** Vite with plain JavaScript. Fonts (Archivo, Space Mono) are bundled locally from `@fontsource`.

| Command | Effect |
|---|---|
| `npm start` | build the interface and start the server (for the evening) |
| `npm run dev` | development mode with instant reload |
| `npm run serve` | only start the server (without building) |
| `npm test` | automated tests |
| `npm run country -- DE` | create a country for Countrivia |
| `npm run world-map` | regenerate the world map for Countrivia |

### Troubleshooting

| Problem | Solution |
|---|---|
| `git` is not recognized | Install Git, then close and reopen PowerShell. |
| "running scripts is disabled on this system" | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use `npm.cmd` instead of `npm`. |
| "destination path 'Quiz-Night' already exists" | Don't clone again: `cd ~\Documents\Quiz-Night`, then `git pull`. |
| "Port 3000 is already in use" | Is Quiz Night already running in another window? Otherwise change `port` in `config.json`. |
| `localhost` doesn't load | Open <http://127.0.0.1:3000/host> and <http://127.0.0.1:3000/screen> instead. |
| No sound | Sounds come from the **host** window: click into it once. "Sound" panel: sound on, volume up, try the "Sound test". Check the Windows audio output (TV or laptop). |
| Picture cut off at the edges | Switch overscan off on the TV ("Just Scan"/"Screen Fit"), picture mode "PC" or "Game". |
| Keys don't react | Click into the host window (keys only work there, not in input fields). |
| Host shows "disconnected" | Is the PowerShell window with `npm start` still running? Start it again; the windows reconnect by themselves. |
| Buzzers don't react | Open the test screen ("Buzzer") and press a button. "No gamepad detected": replug the encoder, press a button. Button lights up but no test lamp: assign again. In the game a buzz only counts while the buzzer is open. Fallback: keyboard buzzers (`A`/`L`) or manual (`1`/`2`). |
| A country is skipped | The warning in the host names the reason (e.g. "hint missing"). |
| Clicked something wrong | `Z` (undo), as often as needed. |

### Sources and licenses (Countrivia)

All data comes from npm packages with a fixed version (`package-lock.json`). They are only used by the scripts, **never at runtime**; the generated files are in the repository.

| What | Source | License |
|---|---|---|
| Flags (SVG, colors) | [`svg-country-flags`](https://www.npmjs.com/package/svg-country-flags), from Wikimedia Commons | public domain |
| Borders, outlines, world map | [Natural Earth](https://www.naturalearthdata.com/) 1:10m and 1:110m via [`world-atlas`](https://www.npmjs.com/package/world-atlas) | data public domain, package ISC |
| Projection, geometry | [`d3-geo`](https://www.npmjs.com/package/d3-geo), [`topojson-client`](https://www.npmjs.com/package/topojson-client) | ISC |
| Country names, ISO codes | [`i18n-iso-countries`](https://www.npmjs.com/package/i18n-iso-countries) | MIT |
| Continent suggestion | [`countries-list`](https://www.npmjs.com/package/countries-list) | MIT |
| Rendering flags to count colors | [`@resvg/resvg-wasm`](https://www.npmjs.com/package/@resvg/resvg-wasm) | MPL-2.0 |

Note: the outlines follow internationally recognized borders as far as the data allows; they are no political statement.
