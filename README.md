# Garvey

A simple place to write anything: stories, scripts, essays, pamphlets. You take notes, tag them to the passages they are about, and write. It runs locally, and your writing stays on your machine as plain files.

## What's in it

- **Home**: the last things you worked on, then everything you've written, sorted by title, last edit or when it was added. Folders are optional and can go inside each other.
- **Writing**: a page with sections, a brief, comments on blocks, a preview, version history and export.
- **Notes**: captured in the inbox or beside a writing, and tagged to a writing, a section or a single block. Several notes can be merged into one.

Claude helps with three things, and only when asked:

- **Synonyms**: other words for the one you select, or the word, phrase or idiom you describe (type `/` and pick "Find a word or phrase").
- **Transcription**: the text in an image you attach.
- **Research**: looks into a question on the web and writes up what it found, with its sources.

## Requirements

- [Node.js](https://nodejs.org) 20.9 or later
- [Bun](https://bun.sh) (recommended; npm also works)
- One way to reach Claude:
  - an **Anthropic API key** from [console.anthropic.com](https://console.anthropic.com), or
  - a **Claude Pro or Max subscription**, signed in through [Claude Code](https://docs.claude.com/en/docs/claude-code)

AI calls go through the [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview). It downloads its own copy of Claude Code during install, so you don't need to install Claude Code separately unless you want to use your subscription.

## Setup

```bash
git clone https://github.com/africanyeast/garvey-2.git garvey
cd garvey
bun install
```

### Connect to Claude

Choose one option.

**Option A: API key.** Copy the example env file and add your key:

```bash
cp .env.local.example .env.local
```

```
ANTHROPIC_API_KEY=sk-ant-...
```

Every AI call is then billed to that key. If a key is set, it takes priority over a Claude Code login.

**Option B: Claude subscription.** Install Claude Code, run `claude` once and sign in with your Claude account. Leave `ANTHROPIC_API_KEY` unset. Garvey uses the same login.

### Run

```bash
bun dev
```

Open [http://localhost:3000](http://localhost:3000).

Garvey keeps two folders at the repo root:

- `vault/` holds your writings, notes and uploads, one Markdown file per item.
- `.os/` holds the AI call log, with what each call cost (`.os/runs/`). An optional style profile there (`.os/styles/default.md`) shapes the synonyms.

Both are gitignored, so your writing is never committed. Back them up yourself.

### Run a production build in the background

For everyday use, run the production build as a background service on port 3001. It starts at login, restarts if it crashes, and logs to `~/Library/Logs/garvey.log`:

```bash
bun run deploy
```

Run the same command after any change to build and restart on the new version. The first run installs the service (a launchd agent at `~/Library/LaunchAgents/com.garvey.server.plist`). Then open [http://localhost:3001](http://localhost:3001).

```bash
tail -f ~/Library/Logs/garvey.log                                 # follow the server's output
launchctl bootout gui/$(id -u)/com.garvey.server                  # stop it (comes back on next deploy or login)
```

## Development

```bash
bun test      # unit tests
bun run lint
bun run build
```

## Stack

Claude Agent SDK · Next.js · BlockNote · local-first file vault
