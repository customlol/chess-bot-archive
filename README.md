# Bot Archive (for Chess.com) — v1.0.0

An unofficial Firefox & Chrome extension that restores **253 retired seasonal & event bots** across **53 groups** (2021–2026) directly into `chess.com/play/computer`, complete with year filter tabs and live dialogue for **217 bots**.

> [!NOTE]
> **Desktop Recommended:** This extension is mainly built for desktop browsers (Firefox, Chrome, Edge, Brave). Mobile support is only possible by playing Chess(dot)com in the browser using a browser that supports extensions. I also don't have a specific tutorial for mobile, but if you have a Chromium-based browser like Kiwi Browser (Android) or Microsoft Edge (IOS/Android), it is pretty much the exact same steps as installing it onto Chrome.

> **Disclaimer:** This is an independent, non-commercial fan project. It is **not affiliated with, endorsed by, or sponsored by Chess.com**. It only modifies the computer-bot selection page and does not provide engine assistance, move suggestions, or anything affecting live games against human players.

## Features
- **253 Archived Bots / 53 Groups** spanning 2021–2026 (including Holiday, Halloween, Mom Bots, Moo Deng, Chess Divers, Kingdom Chess, A.I. Bots, and more).
- **217 Bots with Live Speech** served from official dialogue assets.
- **Year Filter Tabs** injected cleanly into `/play/computer`.
- **Popup Controls** to toggle archive injection, show/hide pre-v2 (2021–2023) profile-only bots, and inspect RPC calls.
- **Custom Bots** Make your own custom bots using the "add_custom_bot.py" file!




## Installation (Firefox)

1. Download the latest Firefox `.zip` from the [Releases](https://github.com/customlol/chess-bot-archive/releases) page (don't use the green **Code → Download ZIP** button).
2. Extract the archive into your extension folder.
3. Open `about:debugging#/runtime/this-firefox` in Firefox.
4. Click **Load Temporary Add-on...** and select `manifest.json` (or click **Reload** if updating).
5. Visit `https://www.chess.com/play/computer` and hard-reload (`Ctrl+Shift+R`).

## Installation (Chrome/Edge/Brave)

1. Download the latest Chrome `.zip` from the [Releases](https://github.com/customlol/chess-bot-archive/releases) page (don't use the green **Code → Download ZIP** button).
2. Extract the archive into its own folder (make sure `manifest.json` sits directly inside the folder you pick, not nested one level deeper).
3. Open `chrome://extensions` in Chrome (or `edge://extensions` / `brave://extensions` on Chromium-based browsers).
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted extension folder (or click the **Reload** icon on the card if updating).
6. Visit `https://www.chess.com/play/computer` and hard-reload (`Ctrl+Shift+R`).

## Video Tutorial for both Chrome and Firefox if you are confused.
[![Watch the installation tutorial](https://img.youtube.com/vi/rmAW2gFFCG8/hqdefault.jpg)](https://www.youtube.com/watch?v=rmAW2gFFCG8)


## Video Tutorial for making custom bots if you are confused.
[![Watch the installation tutorial](https://img.youtube.com/vi/Z88WVRQGUoQ/hqdefault.jpg)](https://www.youtube.com/watch?v=Z88WVRQGUoQ)

## Missing Dialogue / Lost Media Callout

**217 of 253** archived bots include their complete original Chess.com v2 speech files, and **5** additional bots (**Scaredy Cat**, **Angry Cat**, **Mr. Grumpers**, **Catspurrov**, and **M3GAN**) include partial verbatim dialogue restored from 2023 community logs.

The remaining **31 pre-v2 bots** (2021–2023) used Chess.com's legacy inline `phraseList` system loaded dynamically into `sessionStorage` (`bot-personalities-data-...`) rather than standalone `speech-assets.chess.com` files, and their raw payloads were never captured by public web archives. They are still 100% playable with their ratings, styles, and avatars, just silent in chat.

**Help complete the archive!** If you saved a browser `sessionStorage` dump (`bot-personalities-data-...`) or HAR capture from Chess.com between **October 2021 and mid-2023**, please open an issue or PR! We are specifically looking for full `phraseList` dialogue for:

- **Cat Bots (Jan 2023 — partial speech only):** Scaredy Cat (`ScaredyCatBot`), Angry Cat (`AngryDinnerCatBot`), Mr. Grumpers (`MrGrumpersBot`), Catspurrov (`CatspurrovBot`), M3GAN (`M3GANbot`)
- **A.I. Bots (2023):** PAL 9000 (`Pal9000Bot`), Skyweb (`SkyWebBot`), Agent Chess (`AgentChessbot1`)
- **Artist Bots (2023):** Donatello (`donatello-bardi`), Raphael (`raphael-urbino`), Artemisia (`artemisia-gentileschi`), Michelangelo (`michelangelo-simoni`), Leonardo (`leonardo-da-vinci`)
- **Super Plumber Bots (2023):** Boshi (`BoshiBot`), Fabigi (`FabigiBot`), Lario (`LarioBot`), Princess Nectarine (`PrincessNectarineBot`), Howser (`HowserBot`)
- **Women's History Month (Mar 2023):** Jane Goodall (`JaneGoodallBot`), Hedy Lamarr (`HedyLamarrBot`), Ada Lovelace (`AdaLovelaceBot`), Mary Jackson (`MaryJacksonBot`), Malala Yousafzai (`MalalaYousafzaiBot`)
- **Billionaire Bots (2022):** Barron Wuffet (`BarronWuffetBot`), Biff Jezos (`BiffJezosBot`), Zark Muckerberg (`ZarkMuckerbergBot`), Melon Husk (`MelonHuskBot`), Gill Bates (`GillBatesBot`)
- **Mom Bots (2022):** Mom With Cookies (`MomWithCookies`), Mom With Hugs (`MomWithHugs`), Mom With Advice (`MomWithAdvice`), Mom With Chancla (`MomWithChancla`)
- **Halloween 2021:** Jack-o-lantern (`JackoLanternBot`)
- **Holiday 2021–2022:** Powder the Snowman (`powder-bot`), Eve the Elf (`Eve-Bot`), Dash the Reindeer (`Dash-Bot`)



## FAQ

<details>
<summary><b>Will using this get me banned on Chess.com?</b></summary>

Almost certainly not. This extension only runs on `/play/computer` to restore retired bots and does not touch live games against human players, ratings, or paid features. If you'd rather be extra cautious, you can always play archived bots while logged out or toggle the extension off when playing humans.
</details>

<details>
<summary><b>Does this work on mobile (iOS / Android)?</b></summary>

No—this extension is built for desktop browsers only, and mobile support is not planned.
</details>

<details>
<summary><b>Does this work on Edge, Brave, or Opera?</b></summary>

Yes! Use the **Chrome** `.zip` from the [Releases](https://github.com/customlol/chess-bot-archive/releases) page and load it unpacked at `edge://extensions`, `brave://extensions`, or `opera://extensions`.
</details>

<details>
<summary><b>Why does the Firefox extension disappear when I close Firefox?</b></summary>

Add-ons loaded through `about:debugging` are temporary by design in standard Firefox, so they unload when the browser closes. You just need to re-select `manifest.json` there when you reopen Firefox.
</details>

<details>
<summary><b>Why are some 2021–2023 bots silent in chat?</b></summary>

Older pre-v2 bots loaded their dialogue dynamically instead of using standalone speech files, so some of those original lines weren't captured by public web archives. Those bots are still 100% playable with their ratings, styles, and avatars—just without chat lines until community dumps are found.
</details>

<details>
<summary><b>Chrome says "Manifest file is missing or unreadable" — how do I fix it?</b></summary>

Make sure you downloaded the **Chrome** `.zip` from the [Releases](https://github.com/customlol/chess-bot-archive/releases) page (not the green **Code → Download ZIP** button), extracted it first, and selected the folder that directly contains `manifest.json`.
</details>

<details>
<summary><b>I only see the extension popup, and not on chess.com. </b></summary>
You accidentally opened the "popup.html" file. Follow the step by step instructions or use the video tutorial if you need more help.
</details>

