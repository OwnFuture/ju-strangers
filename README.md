# JU Strangers

Anonymous one-to-one text chat for Jahangirnagar University students. Unofficial: it is not run by the university.

- No signup, no database. Chats live in server memory and vanish when the chat ends.
- Bangla / English interface (toggle at top right).
- Next, Report, Block, 18+ gate, rules, safety popup (999 and Kaan Pete Roi).
- Reports save the last ~40 messages to `data/reports.jsonl`; review them at `/admin?key=YOUR_ADMIN_KEY`.
- 3 reports from 3 different people in 24h = automatic 24h ban.

## Run on your computer

    npm install
    ADMIN_KEY=choose-a-long-secret npm start     # Windows PowerShell: $env:ADMIN_KEY="secret"; npm start

Open http://localhost:3000 in two browser windows (one normal, one private) to talk to yourself.
`npm test` runs an automatic check of matching, messages, reports and blocking.

## Put it online (free): Render

1. Create a GitHub account and a new **private** repository. Upload everything in this folder
   (do not upload `node_modules`; `.gitignore` already skips it).
2. Go to render.com, sign up with GitHub, click **New > Web Service**, pick your repository.
3. Settings: Runtime **Node**, Build command `npm install`, Start command `npm start`, Instance type **Free**.
   (Or choose **New > Blueprint**; `render.yaml` fills this in for you.)
4. Under **Environment**, add `ADMIN_KEY` = a long random secret (only you know it).
5. Click **Create / Deploy**. After a few minutes you get a link like `https://ju-strangers.onrender.com`.
   Share that link.

Free-tier notes:
- The free service sleeps after ~15 minutes without visitors; the next visitor waits ~30-60 s.
  Use a free uptime monitor (UptimeRobot) to ping `https://YOUR-LINK/healthz` every 5 minutes to keep it awake.
- Files on the free plan are erased on every redeploy/restart, so old reports and permanent bans can be lost.
  Read reports regularly, or use a paid disk, or a small VPS (below).
- It runs a single server process. That is fine for hundreds of simultaneous users. Do not run several copies.

## Other options

- **Railway / Fly.io:** same idea; start command `npm start`, set `ADMIN_KEY`. Attach a volume and set `DATA_DIR` to it to keep reports.
- **A VPS (about $4-6/month):** install Node 18+, copy the folder, run `npm install`, start with `pm2 start server.js`,
  and put Caddy or nginx in front for HTTPS (WebSockets must be forwarded).
- **Own domain:** buy one from any registrar and add it in Render > Settings > Custom Domains. `.bd` domains go through BTCL / .bd registrars.

## Settings (environment variables)

| Name | What it does |
| --- | --- |
| `ADMIN_KEY` | Secret for `/admin`. Without it the admin page is off. |
| `ALLOWED_ORIGINS` | Optional. Comma-separated, e.g. `https://yoursite.com`. Blocks other sites from using your server. |
| `DATA_DIR` | Where reports and bans are saved (default `./data`). |
| `MAX_CONN_PER_IP` | Default 60. Campus Wi-Fi shares IPs, so keep it high. |

## Moderation (important)

Anonymous chat attracts abuse. Before sharing widely:
- Check `/admin` every day. Ban users with the **token** button. The **IP** button can block a whole hall/campus Wi-Fi, so use it rarely.
- Keep the 18+ gate and the rules. Consider recruiting 2-3 trusted moderators.
- This site cannot confirm that someone really studies at JU. If you need that later, add login with a `@juniv.edu` email code.
- Do not use the university's logo or name as if you were official. The footer disclaimer should stay.

## Files

- `server.js` matching, relay, reports, bans, admin page
- `public/` the website (`index.html`, `style.css`, `app.js`, `favicon.svg`)
- `smoke-test.js` automatic test, `render.yaml` Render settings
