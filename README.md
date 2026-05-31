# wechat2feishu

Archive WeChat public articles into a Feishu wiki through a Feishu bot.

## Why this project exists

Teams that collect research, operations notes, or reference material from WeChat public articles often end up with links scattered across chat threads.
`wechat2feishu` turns that manual copy-paste workflow into a repeatable archive flow:

- receive an article link in Feishu
- fetch the rendered article in a browser environment
- write the content into a Feishu doc with images preserved
- move the result into a target wiki node for long-term retrieval

This keeps the archive step inside the tools many China-based teams already use day to day: WeChat for discovery and Feishu for internal knowledge management.

Current flow:

1. Send a WeChat article link to the bot in a Feishu direct message
2. The service fetches the rendered article with Chrome + Puppeteer
3. The service creates a Feishu doc, uploads article images, and moves the doc into a target wiki node
4. The bot replies with the final Feishu wiki link

## What works today

- WeChat public article fetching through Puppeteer
- Feishu long-connection event handling
- Immediate bot acknowledgment after a link is received
- Feishu doc creation with text and images
- Move archived docs into a configured Feishu wiki node
- SQLite task persistence and URL deduplication

## Current constraints

- Entry point is Feishu bot direct message only
- Focused on publicly accessible WeChat articles
- Slow or media-heavy articles can take around 1-2 minutes to finish
- A reachable Chrome executable is required on the server

## Requirements

- Node.js 22+
- A Linux server or desktop environment that can run Chrome headless
- Google Chrome or Chromium installed locally
- A Feishu self-built app with bot capability enabled

## Feishu app setup

Use a self-built Feishu app and enable long-connection event delivery.

Required app capabilities:

- Bot
- Event subscription through persistent connection

Required message permissions:

- Bot message send permission
- Direct-message read permission for the bot

Required document permissions:

- Doc creation permissions for docx
- Media upload permission for doc images and attachments

Required wiki permissions:

- Read wiki node information
- Move or create wiki nodes/documents under the target wiki space

Operational permissions you must also grant:

- Share the target archive folder to the app so it can create docx files there
- Share the target wiki node or its parent to the app so it can move the doc into the wiki

## Configuration

Copy `.env.example` to `.env` and fill in the values:

```dotenv
PORT=3000
HOST=0.0.0.0
LOG_LEVEL=info
DATABASE_PATH=./data/wechat2feishu.db
CHROME_EXECUTABLE_PATH=/usr/bin/google-chrome
FEISHU_APP_ID=
FEISHU_APP_SECRET=
FEISHU_BOT_VERIFICATION_TOKEN=
FEISHU_BOT_ENCRYPT_KEY=
FEISHU_REPLY_BASE_URL=https://open.feishu.cn
FEISHU_DOC_FOLDER_TOKEN=
FEISHU_WIKI_NODE_TOKEN=
```

Notes:

- `FEISHU_DOC_FOLDER_TOKEN` is the staging folder where the app first creates docx files
- `FEISHU_WIKI_NODE_TOKEN` is the target wiki node under which archived docs will appear
- `FEISHU_BOT_ENCRYPT_KEY` can be left empty when encryption is not enabled

## Local development

Install dependencies:

```bash
npm install
```

Run checks:

```bash
npm run build
npm run lint:types
npm test
```

Start in watch mode:

```bash
npm run dev
```

The health endpoint is:

```text
GET /healthz
```

## Server deployment

Install system dependencies first. On Ubuntu, the simplest reliable option is Google Chrome:

```bash
wget -q https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt-get update
sudo apt-get install -y ./google-chrome-stable_current_amd64.deb
```

Then deploy the app:

```bash
git clone <your-repo-url>
cd wechat2feishu
cp .env.example .env
npm install
npm run build
npm start
```

Recommended runtime details:

- Use `CHROME_EXECUTABLE_PATH=/usr/bin/google-chrome`
- Keep the process running with `systemd`, `pm2`, or another supervisor
- Persist the SQLite database directory across deploys

## Runtime behavior

When a supported link arrives:

1. The bot replies: `Received. Archiving to Feishu wiki now...`
2. The service fetches the article
3. The service writes the doc and images
4. The service moves the doc into the wiki
5. The bot replies with the final wiki URL

## Troubleshooting

### The bot receives the link but nothing is archived

Check:

- The app is using long-connection event mode
- The service process is running
- The link was sent in a direct message to the bot

### The app can create docs but not move them into the wiki

Check:

- Wiki permissions are enabled on the app
- The target wiki node is shared to the app with edit access
- `FEISHU_WIKI_NODE_TOKEN` is the correct target node

### The doc is created without images

Check:

- Media upload permission is enabled
- The article images are publicly reachable from the server
- The server can access WeChat image URLs

### WeChat fetching times out

Check:

- `CHROME_EXECUTABLE_PATH` points to a working browser
- The server can reach `mp.weixin.qq.com`
- The article is still publicly accessible

## Contributing

Contributions are welcome.
See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, pull request expectations, and security notes.

## License

[MIT](LICENSE)

## Repository hygiene

Do not commit:

- `.env`
- private keys
- server passwords
- app secrets
- access tokens

Only `.env.example` should be committed.
