<div align="center">

# Pocket Pixel — Expense Tracker

**Level up your finances. Track every coin, quest every habit.**

[![CI/CD](https://github.com/ali-ahnaf/pocket_pixel/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/ali-ahnaf/pocket_pixel/actions/workflows/ci-cd.yml)
[![Build provenance](https://img.shields.io/badge/build-attested-brightgreen)](https://github.com/ali-ahnaf/pocket_pixel/attestations)
[![CodeQL](https://github.com/ali-ahnaf/pocket_pixel/actions/workflows/codeql.yml/badge.svg)](https://github.com/ali-ahnaf/pocket_pixel/actions/workflows/codeql.yml)
[![Dependabot](https://img.shields.io/badge/Dependabot-enabled-025e8c?logo=dependabot)](https://github.com/ali-ahnaf/pocket_pixel/network/updates)
[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Expo](https://img.shields.io/badge/Expo-React%20Native-000020?logo=expo)](https://expo.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-TypeORM-003b57?logo=sqlite&logoColor=white)](https://typeorm.io/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Stars](https://img.shields.io/github/stars/ali-ahnaf/pocket_pixel?style=social)](https://github.com/ali-ahnaf/pocket_pixel)

![Banner](assets/banner.png)

</div>

## What is Pocket Pixel?

Pocket Pixel is a **gamified personal finance tracker** built for people who want to make budgeting actually fun. Inspired by retro RPG aesthetics, it wraps your income and expenses in a pixel-art UI where categories become **Vaults**, habits become **Quests**, and every transaction is part of your financial adventure.

## Core features

Bank alerts turn into transactions without typing. Pocket Pixel reads them from two places:

- **Gmail auto parsing.** Connect Gmail with an app password, point a Gmail label or folder at a vault, and matching emails become transactions each time you open the app or pull to refresh.
- **SMS auto parsing (Android only).** Add a listener for a sender such as your bank, with an optional text filter, and matching texts are logged the same way.

Both use the same pipeline. A template you write from a real alert, with placeholders for the amount, date and merchant, is tried first. It runs on the device with no AI call, and a match is recorded as a transaction right away. Anything the templates don't match waits in a pending review queue on the Home tab, where AI parsing reads it using your own OpenRouter key. You confirm or dismiss each item.

## Other features

- **Vaults** with an icon, color, default flag and optional monthly budget
- **Recurring quests** for rent, salary and other repeating transactions (daily, weekly, monthly or yearly)
- **Tags** with custom icons and colors
- **AI entry.** Describe a purchase in plain words ("Spent 24 on groceries") and it is filled in for you
- **Wizard assistant.** Chat with Aldric the Wise about your spending, and get a monthly recap as a notification
- **Debts.** Track money owed to you or by you, with due-date reminders, and apply a due as a transaction
- **Adventures.** Plan a trip or project with a budget, planned and real costs per item
- **Analytics** by month, year or all time, with tag breakdown, vault budgets and CSV export
- **Tabular view.** A year of spending by month and tag, with projections from recurring quests
- **Wealth status.** The home screen shows a money status (broke, tight, comfy or rich) based on how much of this month's income you kept
- **Backup and restore.** Export your data as a SQLite file and restore it later
- **Profiles** with avatars

### Your data stays on your phone

Pocket Pixel is an **offline-first** mobile app. All data lives in SQLite on the device and there is no server. Gmail import and AI parsing run on the device with your own Gmail app password and your own OpenRouter key.

See [`docs/GUIDE.md`](docs/GUIDE.md) for the Gmail setup.

### Installing the Android app

Pocket Pixel is not on Google Play, so Android shows a few security warnings during install. They appear for every app installed this way and don't mean the app is harmful. Follow these steps on your phone:

1. Open the [releases page](https://github.com/ali-ahnaf/pocket_pixel/releases) in your phone's browser and download the latest `.apk` file.
2. Open the downloaded file from the browser's download notice or from your Files app.
3. If Android says it can't install apps from this source, tap Settings and switch on "Allow from this source" for your browser or file manager. Then press Back to return to the install screen. You can switch this off again after the install.
4. If Google Play Protect says the app is unrecognized, tap "More details", then "Install anyway". Google has never seen this app or its signing key, which is all the warning says.
5. If Play Protect says "App blocked to protect your device" and only offers "Got it", it is blocking the install because the app can request SMS access. Tap "Got it", then open the Play Store, tap your profile icon, then Play Protect, then the gear icon. Turn off or pause "Scan apps with Play Protect" and retry the install. Turn it back on once the app is installed.
6. Tap Install, then Open.

Pocket Pixel only reads SMS. It cannot send or receive texts. Reading happens on the device, and a message leaves the phone only when a template doesn't match it and you open it in the review queue, where it goes to OpenRouter with your own key. You can skip the SMS permission and use the app without that feature.

The source is in this repository, and the release APK is built from it by [`ci-cd.yml`](.github/workflows/ci-cd.yml). Google Play only allows `READ_SMS` for apps whose main job is handling SMS, which is why the app is distributed this way. Updates are manual: download the new APK and install it over the old one.

---

## Guide

Each topic below has a short narrated video in [`docs/demo/out/`](docs/demo/out/). The videos are built from mock screens in [`docs/mock-screens/`](docs/mock-screens/), with sample data. Captions come from Aldric the Wise.

To rebuild a video, run `node docs/demo/build.mjs <id>` (needs Google Chrome and `ffmpeg`). The narration comes from `python3 docs/demo/voiceover.py <id>` and needs an ElevenLabs key. The audio is not committed.

<table>
  <tr>
    <th>Steps</th>
    <th>Video</th>
  </tr>
  <tr>
    <td valign="top">

**Add an expense**

1. Tap the green **+** button on the Home tab.
2. Type what you spent, for example "Spent 24 on groceries at the market", and press SEND. This needs an OpenRouter key (see below).
3. Or switch on MANUAL ENTRY, fill in the title, amount, vault and tags, and press RECORD.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/8c2dc278-d02a-44e4-a643-c053ea5949bb

</td>
  </tr>
  <tr>
    <td valign="top">

**Import bank emails from Gmail**

1. Open Settings, then Gmail Connection, and connect Gmail with your address and a Gmail app password. Your Google account needs 2-Step Verification turned on.
2. Under Bank Alert Watch, tap Set Up Automation on the vault that should receive the transactions.
3. Tap the dashed box, pick the Gmail label or folder that holds your bank alerts, and optionally add a subject filter.
4. Save the listener. New emails are checked each time you open the app. Matches are recorded, and unclear ones wait in the pending review queue.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/52054458-b781-46d4-97fe-8b256f969e89

</td>
  </tr>
  <tr>
    <td valign="top">

**Import bank texts from SMS**

SMS reading only works in the Android build.

1. Open Settings, then SMS Access, and allow SMS access.
2. Tap Set Up Automation on a vault, then add a trigger.
3. Enter the sender exactly as your messages app shows it, and optionally a text filter such as `debited`.
4. Save the listener. Each listener is a small flow: a trigger, a template that reads the text, and the transaction it creates.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/59ed2766-0ab1-4c65-b9cb-0cac6a023201

</td>
  </tr>
  <tr>
    <td valign="top">

**Set up AI and the Wizard**

1. Open Settings, then OpenRouter AI, paste your OpenRouter API key and press Save Key. The key stays in the phone's secure storage.
2. Pick a model. AI transaction entry and email parsing now work.
3. Open the Stats tab and tap the wand to chat with Aldric the Wise about your spending.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/d182551b-0ff3-4d01-9c36-d0932a578113

</td>
  </tr>
  <tr>
    <td valign="top">

**Track money owed**

The Debts tab keeps reusable dues, such as money a friend owes you or a loan you pay back. Add a due with a name, amount and type, and an optional due date for a reminder. When the payment happens, tap Apply, pick a vault and confirm to record the transaction.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/ae119e7d-b61c-46ab-8b22-0a36effbf1da

</td>
  </tr>
  <tr>
    <td valign="top">

**Read your analytics**

The Analytics tab shows income, spending and net yield for a month, a year or all time. Pick which vaults to include, see where the money goes by tag, check vault savings against budgets, and export your transactions as a CSV file.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/c5b0bf03-9e39-4297-9e17-e59ca92891d0

</td>
  </tr>
  <tr>
    <td valign="top">

**Set up your profile**

Choose an avatar and player name, then manage your vaults (with a default vault and optional monthly budget), recurring quests such as rent or salary, and the tags you put on transactions.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/2766d359-06d0-432b-8838-9716974d8e2b

</td>
  </tr>
  <tr>
    <td valign="top">

**Plan a trip or project**

An adventure is a trip or project with its own budget. Add the items you plan to buy with a planned cost, tick them off as you buy them, enter the real cost, and watch the Quest Chest totals. Tap Complete quest when it is over.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/bdb1124c-5796-4bfb-ae96-886b971900a4

</td>
  </tr>
  <tr>
    <td valign="top">

**See the whole year in a table**

Open the side menu and choose Tabular view to see a year of spending month by month and tag by tag, including projections from recurring quests. Filter by vault and move between years.

</td>
    <td valign="top">

https://github.com/user-attachments/assets/e828753c-3d01-46c1-98a1-734fde3e7122

</td>
  </tr>
</table>

---

## Project Structure

```
pocket_pixel/
├── packages/
│   ├── app/          # Expo / React Native app
│   │   └── src/
│   │       ├── app/          # Screens (Expo Router)
│   │       ├── components/   # Shared UI
│   │       ├── services/     # Business logic
│   │       ├── repositories/ # TypeORM data access
│   │       ├── entities/     # TypeORM entities
│   │       ├── migrations/   # On-device migrations, run at app start
│   │       └── tests/        # Jest unit tests
│   │
│   └── shared/       # Shared TypeScript types/interfaces
│
├── tsconfig.base.json
└── package.json          # Workspace root
```

---

## Getting Started

### Clone the repo

```bash
git clone git@github.com:ali-ahnaf/pocket_pixel.git
cd pocket_pixel
npm install
npm run build:shared # builds shared dependencies
```

### Development

```bash
npm run dev:app   # Expo dev server
npm run dev:ios   # build and run on iOS
```

Android builds go through EAS (see [`packages/app/README.md`](packages/app/README.md)).

### Test

```bash
npm run test:app
```

---

## Features In Depth

### Gmail and SMS auto parsing

Both sources feed the same listener model. A listener belongs to a vault and has a trigger, one or more templates, and the transaction it creates.

Gmail triggers on a label or folder and an optional subject filter. SMS triggers on the sender, which must match what your messages app shows (case does not matter, but `+8801711...` and `01711...` are different senders), and an optional text filter. A listener with a text filter wins over a catch-all listener for the same sender.

For each new message:

1. The listener's templates are tried in order. A template is a real alert with placeholders: `{amount}`, `{date}`, `{merchant}`, `{card_last4}` and `{any}`. It also sets the transaction type, tag, date format and an optional billing day. The editor checks the template against your sample message as you type.
2. On a match, the transaction is recorded and the message never reaches the queue.
3. On no match, the message goes to the pending review queue. Open it and AI parses it on the device with your OpenRouter key. Confirm to record it, or dismiss it.

The app only reads mail, over IMAP, and the sync runs when the app opens or when you pull to refresh. SMS reading needs Android and the SMS permission. Gmail setup is in [`docs/GUIDE.md`](docs/GUIDE.md).

### Vaults

Buckets for your money. Each has a name, icon, background color and optional monthly budget, and one can be the default. Transactions without a vault fall into the default one.

### Recurring quests

A transaction that repeats on a `daily`, `weekly`, `monthly` or `yearly` schedule. Due occurrences are created when the app opens, so nothing is missed while it is closed.

### Analytics and tabular view

Analytics shows income, spending and net yield for a month, a year or all time, split by tag, with vault savings against budgets. Export transactions as CSV. The tabular view (side menu) lays out a year month by month and tag by tag, including projections from recurring quests.

### Debts and adventures

Debts are reusable dues with an optional reminder date. Apply one to record it as a transaction in a vault. An adventure is a trip or project with its own budget: add planned items, tick them off with the real cost, and complete the quest when it ends.

### Wizard assistant and monthly recap

The wizard chat (Stats tab) and AI transaction entry use your OpenRouter key, stored in the phone's secure storage. Settings also has a monthly recap: pick a day from 1 to 28 and the wizard posts a summary of the previous month as a notification. It needs notification permission and an AI key.

### Backup and restore

Settings can export your data as a SQLite file. Restoring a backup replaces the signed-in account's data on the device with the backup copy for the same email, and cannot be undone.

---

## Contributing

Contributions are what make open source awesome. All skill levels welcome — whether it's fixing a typo, adding a new feature, or improving the docs.

### How to Contribute

1. **Fork** the repository
2. **Create** a feature branch
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. **Make** your changes — keep commits focused and descriptive
4. **Test** your changes locally (`npm run test:app` and `npm run dev:app`)
5. **Push** your branch and **open a Pull Request**

### Code Style

- Prettier is configured
- TypeScript strict mode is enforced
- Keep components small and single-purpose
- Name things clearly — no abbreviations unless obvious
- Do not make changes in the file that are not relevant to the task at hand.

### Reporting Bugs

Open an issue with:

- What you expected vs. what happened
- Steps to reproduce
- Your OS and Node.js version

---

## ⚔️ The Adventuring Party

```
                              ╔═══════════════════════════════════════════════════╗
                              ║   ★  P A R T Y   R O S T E R  ★                    ║
                              ║   These brave heroes joined the quest to slay      ║
                              ║   the dreaded budget-goblins of Pocket Pixel.      ║
                              ╚═══════════════════════════════════════════════════╝
```

<div align="center">

<!-- CONTRIBUTORS:START -->
<img src="https://img.shields.io/badge/PARTY_SIZE-62_HEROES-2ea44f?style=for-the-badge&logo=github&logoColor=white" alt="party size"/>
<img src="https://img.shields.io/badge/QUEST-EXPENSE_TRACKER-8B5CF6?style=for-the-badge" alt="quest"/>

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/ali-ahnaf">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/46298019&w=100&h=100&fit=cover" width="100" alt="ali-ahnaf"/><br/>
        <sub><b>ali-ahnaf</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_195-GUILD_MASTER-FFD700?style=for-the-badge&labelColor=1a1a1a" alt="Guild Master"/>
    </td>
    <td align="center">
      <a href="https://github.com/namahu">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/6575515&w=100&h=100&fit=cover" width="100" alt="namahu"/><br/>
        <sub><b>namahu</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_11-RANGER-38A169?style=for-the-badge&labelColor=1a1a1a" alt="Ranger"/>
    </td>
    <td align="center">
      <a href="https://github.com/Adolinnn">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/169942942&w=100&h=100&fit=cover" width="100" alt="Adolinnn"/><br/>
        <sub><b>Adolinnn</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_4-MAGE-8B5CF6?style=for-the-badge&labelColor=1a1a1a" alt="Mage"/>
    </td>
    <td align="center">
      <a href="https://github.com/Diyaaa-12">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/189824242&w=100&h=100&fit=cover" width="100" alt="Diyaaa-12"/><br/>
        <sub><b>Diyaaa-12</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_4-MAGE-8B5CF6?style=for-the-badge&labelColor=1a1a1a" alt="Mage"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/uttam12331">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/159913047&w=100&h=100&fit=cover" width="100" alt="uttam12331"/><br/>
        <sub><b>uttam12331</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_4-MAGE-8B5CF6?style=for-the-badge&labelColor=1a1a1a" alt="Mage"/>
    </td>
    <td align="center">
      <a href="https://github.com/Ayu360">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/81370467&w=100&h=100&fit=cover" width="100" alt="Ayu360"/><br/>
        <sub><b>Ayu360</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_3-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/Wasif123-rgb">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199018168&w=100&h=100&fit=cover" width="100" alt="Wasif123-rgb"/><br/>
        <sub><b>Wasif123-rgb</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_3-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/Mas1101">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/271606713&w=100&h=100&fit=cover" width="100" alt="Mas1101"/><br/>
        <sub><b>Mas1101</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_3-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/sihab-hasan">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/190931179&w=100&h=100&fit=cover" width="100" alt="sihab-hasan"/><br/>
        <sub><b>sihab-hasan</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_3-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/Arina-Arni">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/262958008&w=100&h=100&fit=cover" width="100" alt="Arina-Arni"/><br/>
        <sub><b>Arina-Arni</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/Asif177164">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/192567126&w=100&h=100&fit=cover" width="100" alt="Asif177164"/><br/>
        <sub><b>Asif177164</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/afija0022-655">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/251452707&w=100&h=100&fit=cover" width="100" alt="afija0022-655"/><br/>
        <sub><b>afija0022-655</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/developmentwithparth1311">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/255421661&w=100&h=100&fit=cover" width="100" alt="developmentwithparth1311"/><br/>
        <sub><b>developmentwithparth1311</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/fahmida47">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198680886&w=100&h=100&fit=cover" width="100" alt="fahmida47"/><br/>
        <sub><b>fahmida47</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/isratarna">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/180515630&w=100&h=100&fit=cover" width="100" alt="isratarna"/><br/>
        <sub><b>isratarna</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/jemifish0-0">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/243257633&w=100&h=100&fit=cover" width="100" alt="jemifish0-0"/><br/>
        <sub><b>jemifish0-0</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/nazifa-14">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/359052888&w=100&h=100&fit=cover" width="100" alt="nazifa-14"/><br/>
        <sub><b>nazifa-14</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/Omee1612">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/176672994&w=100&h=100&fit=cover" width="100" alt="Omee1612"/><br/>
        <sub><b>Omee1612</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_2-KNIGHT-C0C0C0?style=for-the-badge&labelColor=1a1a1a" alt="Knight"/>
    </td>
    <td align="center">
      <a href="https://github.com/AimanCrafts">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/192534791&w=100&h=100&fit=cover" width="100" alt="AimanCrafts"/><br/>
        <sub><b>AimanCrafts</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/raiyannewaz">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/191887393&w=100&h=100&fit=cover" width="100" alt="raiyannewaz"/><br/>
        <sub><b>raiyannewaz</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/MFA-G">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/136257088&w=100&h=100&fit=cover" width="100" alt="MFA-G"/><br/>
        <sub><b>MFA-G</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/Srabon006">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199022794&w=100&h=100&fit=cover" width="100" alt="Srabon006"/><br/>
        <sub><b>Srabon006</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/HmsRafin">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/273382342&w=100&h=100&fit=cover" width="100" alt="HmsRafin"/><br/>
        <sub><b>HmsRafin</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/Ishraq970">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199017731&w=100&h=100&fit=cover" width="100" alt="Ishraq970"/><br/>
        <sub><b>Ishraq970</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/Ishrat-alt">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/173817616&w=100&h=100&fit=cover" width="100" alt="Ishrat-alt"/><br/>
        <sub><b>Ishrat-alt</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/IsratHossainSnigdha">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/170188352&w=100&h=100&fit=cover" width="100" alt="IsratHossainSnigdha"/><br/>
        <sub><b>IsratHossainSnigdha</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/Joyaaa-91">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/195418075&w=100&h=100&fit=cover" width="100" alt="Joyaaa-91"/><br/>
        <sub><b>Joyaaa-91</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/joyanta07">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198935673&w=100&h=100&fit=cover" width="100" alt="joyanta07"/><br/>
        <sub><b>joyanta07</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/Khubaira">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/197590920&w=100&h=100&fit=cover" width="100" alt="Khubaira"/><br/>
        <sub><b>Khubaira</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/miftahuljannat850-netizen">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/269421297&w=100&h=100&fit=cover" width="100" alt="miftahuljannat850-netizen"/><br/>
        <sub><b>miftahuljannat850-netizen</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/mubasshirahin">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/104796739&w=100&h=100&fit=cover" width="100" alt="mubasshirahin"/><br/>
        <sub><b>mubasshirahin</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/munawarmoon">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/187245635&w=100&h=100&fit=cover" width="100" alt="munawarmoon"/><br/>
        <sub><b>munawarmoon</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/nazifa-haque39">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/230526375&w=100&h=100&fit=cover" width="100" alt="nazifa-haque39"/><br/>
        <sub><b>nazifa-haque39</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/tuwang2301">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/125725836&w=100&h=100&fit=cover" width="100" alt="tuwang2301"/><br/>
        <sub><b>tuwang2301</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/urmee111">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/262960131&w=100&h=100&fit=cover" width="100" alt="urmee111"/><br/>
        <sub><b>urmee111</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/NujhatMaliha99">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/256851119&w=100&h=100&fit=cover" width="100" alt="NujhatMaliha99"/><br/>
        <sub><b>NujhatMaliha99</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/RaisulSifat">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198881006&w=100&h=100&fit=cover" width="100" alt="RaisulSifat"/><br/>
        <sub><b>RaisulSifat</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/CodeWizard973">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/197094928&w=100&h=100&fit=cover" width="100" alt="CodeWizard973"/><br/>
        <sub><b>CodeWizard973</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/Sadman-Wolfie">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/203669289&w=100&h=100&fit=cover" width="100" alt="Sadman-Wolfie"/><br/>
        <sub><b>Sadman-Wolfie</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/SarahZaman1310">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/204079725&w=100&h=100&fit=cover" width="100" alt="SarahZaman1310"/><br/>
        <sub><b>SarahZaman1310</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/SheikhMahmudArman">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/215951139&w=100&h=100&fit=cover" width="100" alt="SheikhMahmudArman"/><br/>
        <sub><b>SheikhMahmudArman</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/Talha-Morshed">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/273560396&w=100&h=100&fit=cover" width="100" alt="Talha-Morshed"/><br/>
        <sub><b>Talha-Morshed</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/tarannum007">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198879222&w=100&h=100&fit=cover" width="100" alt="tarannum007"/><br/>
        <sub><b>tarannum007</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/tirtha-96">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198875039&w=100&h=100&fit=cover" width="100" alt="tirtha-96"/><br/>
        <sub><b>tirtha-96</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/siyamzawad190">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/297543422&w=100&h=100&fit=cover" width="100" alt="siyamzawad190"/><br/>
        <sub><b>siyamzawad190</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/abidhasan176">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/203552162&w=100&h=100&fit=cover" width="100" alt="abidhasan176"/><br/>
        <sub><b>abidhasan176</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/afra012">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198680918&w=100&h=100&fit=cover" width="100" alt="afra012"/><br/>
        <sub><b>afra012</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/ahona030">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/177945372&w=100&h=100&fit=cover" width="100" alt="ahona030"/><br/>
        <sub><b>ahona030</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/ayesha523">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199019280&w=100&h=100&fit=cover" width="100" alt="ayesha523"/><br/>
        <sub><b>ayesha523</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/eshaaaa1212">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/195303313&w=100&h=100&fit=cover" width="100" alt="eshaaaa1212"/><br/>
        <sub><b>eshaaaa1212</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/faysaliqbal007">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198849341&w=100&h=100&fit=cover" width="100" alt="faysaliqbal007"/><br/>
        <sub><b>faysaliqbal007</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/irin123-hash">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198684987&w=100&h=100&fit=cover" width="100" alt="irin123-hash"/><br/>
        <sub><b>irin123-hash</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/isKaushik2">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/204235530&w=100&h=100&fit=cover" width="100" alt="isKaushik2"/><br/>
        <sub><b>isKaushik2</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/mashru04">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/203539625&w=100&h=100&fit=cover" width="100" alt="mashru04"/><br/>
        <sub><b>mashru04</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/minhalriaz">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/203744899&w=100&h=100&fit=cover" width="100" alt="minhalriaz"/><br/>
        <sub><b>minhalriaz</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/munia71">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/200257088&w=100&h=100&fit=cover" width="100" alt="munia71"/><br/>
        <sub><b>munia71</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/nafi0001">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199020965&w=100&h=100&fit=cover" width="100" alt="nafi0001"/><br/>
        <sub><b>nafi0001</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/proyas2005">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/199010630&w=100&h=100&fit=cover" width="100" alt="proyas2005"/><br/>
        <sub><b>proyas2005</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/razihasan98">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/198874549&w=100&h=100&fit=cover" width="100" alt="razihasan98"/><br/>
        <sub><b>razihasan98</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/0xAhnaf">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/173501441&w=100&h=100&fit=cover" width="100" alt="0xAhnaf"/><br/>
        <sub><b>0xAhnaf</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/ssirajussalikin119">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/266295150&w=100&h=100&fit=cover" width="100" alt="ssirajussalikin119"/><br/>
        <sub><b>ssirajussalikin119</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
    <td align="center">
      <a href="https://github.com/tashrik404">
        <img src="https://images.weserv.nl/?url=avatars.githubusercontent.com/u/169609646&w=100&h=100&fit=cover" width="100" alt="tashrik404"/><br/>
        <sub><b>tashrik404</b></sub>
      </a><br/>
      <img src="https://img.shields.io/badge/LVL_1-MONK-DD6B20?style=for-the-badge&labelColor=1a1a1a" alt="Monk"/>
    </td>
  </tr>
</table>
<!-- CONTRIBUTORS:END -->

<br/>

<em>🗡️ Want to join the party? Grab a quest from the <a href="../../issues">issue board</a> and roll for initiative.</em>

</div>

---

## License

MIT — do whatever you want with it. See [LICENSE](LICENSE) for details.

---

<div align="center">

Made with ☕ and a lot of pixel art inspiration.

**[⬆ Back to top](#-pocket-pixel--expense-tracker)**

</div>
