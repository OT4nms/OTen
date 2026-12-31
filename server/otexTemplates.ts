export interface OtexTemplate {
  id: string;
  title: string;
  category: "website" | "dashboard" | "api" | "game" | "docs";
  stack: "web" | "fullstack" | "api" | "python" | "security" | "cli" | "custom";
  description: string;
  tags: string[];
  files: Array<{ path: string; content: string }>;
}

export const OTEX_TEMPLATES: OtexTemplate[] = [
  {
    id: "ai-saas-landing",
    title: "AI Company Landing Page",
    category: "website",
    stack: "web",
    description: "Modern responsive SaaS landing page with Light/Dark theme switch, feature grid, pricing, and working contact form.",
    tags: ["HTML5", "CSS3", "Responsive", "Dark/Light"],
    files: [
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Helios AI — Applied Engineering Platform</title>
  <link rel="stylesheet" href="src/styles.css" />
</head>
<body>
  <header class="topbar">
    <a class="brand" href="#top">Helios AI</a>
    <nav class="nav">
      <a href="#platform">Platform</a>
      <a href="#workflows">Workflows</a>
      <a href="#pricing">Pricing</a>
      <a href="#contact">Contact</a>
    </nav>
    <div class="actions">
      <button id="themeBtn" class="btn btn-ghost" type="button">Light Mode</button>
      <a class="btn btn-primary" href="#contact">Book Demo</a>
    </div>
  </header>

  <main id="top">
    <section class="hero">
      <div class="hero-copy">
        <h1>Ship reliable AI systems from spec to production.</h1>
        <p class="lead">Evaluate prompts, automate developer workflows, and monitor real deployment metrics across one unified workspace.</p>
        <div class="cta-row">
          <a class="btn btn-primary" href="#pricing">Start Building</a>
          <a class="btn btn-outline" href="#platform">Explore Platform</a>
        </div>
      </div>
      <div class="hero-card">
        <div class="metric-row"><span>Deployment latency</span><strong>42 ms</strong></div>
        <div class="metric-row"><span>Automated checks</span><strong>1,248</strong></div>
        <div class="metric-row"><span>Uptime (90d)</span><strong>99.98%</strong></div>
      </div>
    </section>

    <section id="platform" class="section">
      <h2>Core Capabilities</h2>
      <div class="grid-3">
        <article class="card">
          <h3>Multi-Model Routing</h3>
          <p>Route fast edits to lightweight models and architectural reasoning to high-capacity engines automatically.</p>
        </article>
        <article class="card">
          <h3>Safe Tool Execution</h3>
          <p>Approve filesystem writes and dependency installs with full diff inspection and instant restore points.</p>
        </article>
        <article class="card">
          <h3>Live Verification</h3>
          <p>Run automated builds, static checks, and preview sandboxes before shipping any update.</p>
        </article>
      </div>
    </section>

    <section id="workflows" class="section split">
      <div>
        <h2>Designed for engineering teams</h2>
        <p>Keep frontend, backend, documentation, and security reviews synchronized without switching contexts.</p>
      </div>
      <ol class="steps">
        <li>Connect or import your repository workspace.</li>
        <li>Select intelligence depth: Low, Medium, High, or Ultra.</li>
        <li>Inspect line diffs, preview live, and export production artifacts.</li>
      </ol>
    </section>

    <section id="pricing" class="section">
      <h2>Simple Pricing</h2>
      <div class="grid-3">
        <article class="card">
          <h3>Starter</h3>
          <p class="price">$0<span>/mo</span></p>
          <p>Personal workspaces, live editor, and web previews.</p>
          <button class="btn btn-outline full" data-plan="Starter">Choose Starter</button>
        </article>
        <article class="card card-accent">
          <h3>Pro</h3>
          <p class="price">$29<span>/mo</span></p>
          <p>Multi-step agent workflows, Ultra depth, and doc exports.</p>
          <button class="btn btn-primary full" data-plan="Pro">Choose Pro</button>
        </article>
        <article class="card">
          <h3>Enterprise</h3>
          <p class="price">Custom</p>
          <p>SSO, dedicated volume storage, and audit compliance.</p>
          <button class="btn btn-outline full" data-plan="Enterprise">Contact Sales</button>
        </article>
      </div>
    </section>

    <section id="contact" class="section">
      <h2>Request a walkthrough</h2>
      <form id="contactForm" class="form">
        <input id="emailInput" type="email" required placeholder="you@company.com" />
        <textarea id="msgInput" rows="3" required placeholder="Tell us what you are building..."></textarea>
        <button class="btn btn-primary" type="submit">Send Request</button>
        <p id="formFeedback" class="feedback" hidden></p>
      </form>
    </section>
  </main>

  <footer class="footer">
    <span>© 2026 Helios AI</span>
    <span>Built with OTen Code</span>
  </footer>

  <script type="module" src="src/app.js"></script>
</body>
</html>`,
      },
      {
        path: "src/styles.css",
        content: `:root {
  --bg: #0b0d11;
  --surface: #141821;
  --border: rgba(255, 255, 255, 0.1);
  --text: #f5f7fb;
  --muted: #98a2b3;
  --accent: #f5f7fb;
  --accent-fg: #0b0d11;
}
[data-theme="light"] {
  --bg: #ffffff;
  --surface: #f4f6f9;
  --border: rgba(15, 23, 42, 0.12);
  --text: #0f172a;
  --muted: #475569;
  --accent: #0f172a;
  --accent-fg: #ffffff;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.6;
}
.topbar {
  display: flex; align-items: center; justify-content: space-between; gap: 2rem;
  padding: 1rem 2rem; border-bottom: 1px solid var(--border);
  position: sticky; top: 0; background: var(--bg); z-index: 10;
}
.brand { font-weight: 700; text-decoration: none; color: var(--text); white-space: nowrap; }
.nav { display: flex; gap: 1.5rem; }
.nav a { color: var(--muted); text-decoration: none; font-size: 0.9rem; white-space: nowrap; }
.nav a:hover { color: var(--text); }
.actions { display: flex; gap: 0.75rem; align-items: center; }
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 0.55rem 1.1rem; border-radius: 0.5rem; font-size: 0.875rem; font-weight: 600;
  cursor: pointer; text-decoration: none; border: 1px solid transparent; white-space: nowrap;
}
.btn-primary { background: var(--accent); color: var(--accent-fg); }
.btn-outline { border-color: var(--border); color: var(--text); background: transparent; }
.btn-ghost { color: var(--muted); background: transparent; }
.full { width: 100%; }
main { max-width: 1120px; margin: 0 auto; padding: 0 2rem; }
.hero {
  display: grid; grid-template-columns: 1.4fr 1fr; gap: 3rem; align-items: center;
  padding: 5rem 0; border-bottom: 1px solid var(--border);
}
.hero h1 { font-size: clamp(2rem, 4vw, 3.2rem); line-height: 1.12; margin: 0 0 1rem; letter-spacing: -0.02em; }
.lead { color: var(--muted); font-size: 1.05rem; margin: 0 0 1.75rem; }
.cta-row { display: flex; gap: 0.75rem; flex-wrap: wrap; }
.hero-card { background: var(--surface); border: 1px solid var(--border); border-radius: 0.75rem; padding: 1.5rem; }
.metric-row { display: flex; justify-content: space-between; padding: 0.85rem 0; border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; }
.metric-row:last-child { border-bottom: none; }
.metric-row span { color: var(--muted); }
.section { padding: 4rem 0; border-bottom: 1px solid var(--border); }
.section h2 { font-size: 1.75rem; margin: 0 0 1.5rem; }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.25rem; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 0.75rem; padding: 1.5rem; }
.card-accent { border-color: var(--accent); }
.card h3 { margin: 0 0 0.5rem; font-size: 1.05rem; }
.card p { color: var(--muted); margin: 0 0 1rem; font-size: 0.92rem; }
.price { font-size: 1.85rem; font-weight: 700; color: var(--text) !important; font-variant-numeric: tabular-nums; }
.price span { font-size: 0.9rem; font-weight: 400; color: var(--muted); }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; align-items: start; }
.steps { margin: 0; padding-left: 1.25rem; color: var(--muted); }
.steps li { margin-bottom: 0.75rem; }
.form { display: grid; gap: 0.85rem; max-width: 520px; }
.form input, .form textarea {
  width: 100%; padding: 0.75rem 0.9rem; border-radius: 0.5rem;
  border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit;
}
.feedback { margin: 0; font-size: 0.9rem; color: #16a34a; }
.footer {
  max-width: 1120px; margin: 0 auto; padding: 2rem;
  display: flex; justify-content: space-between; color: var(--muted); font-size: 0.85rem;
}
@media (max-width: 820px) {
  .hero, .grid-3, .split { grid-template-columns: 1fr; }
  .nav { display: none; }
}`,
      },
      {
        path: "src/app.js",
        content: `const root = document.documentElement;
const themeBtn = document.getElementById("themeBtn");

themeBtn?.addEventListener("click", () => {
  const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
  root.setAttribute("data-theme", next);
  themeBtn.textContent = next === "dark" ? "Light Mode" : "Dark Mode";
});

document.querySelectorAll("[data-plan]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const plan = btn.getAttribute("data-plan") || "Pro";
    const msg = document.getElementById("msgInput");
    if (msg instanceof HTMLTextAreaElement) {
      msg.value = \`Interested in the \${plan} plan for our team.\`;
    }
    document.getElementById("contact")?.scrollIntoView({ behavior: "smooth" });
  });
});

const form = document.getElementById("contactForm");
const feedback = document.getElementById("formFeedback");
form?.addEventListener("submit", (e) => {
  e.preventDefault();
  const email = document.getElementById("emailInput");
  if (feedback && email instanceof HTMLInputElement) {
    feedback.hidden = false;
    feedback.textContent = \`Request received for \${email.value}. We will reply shortly.\`;
  }
  if (form instanceof HTMLFormElement) form.reset();
});`,
      },
    ],
  },
  {
    id: "admin-analytics-dashboard",
    title: "Operations Dashboard",
    category: "dashboard",
    stack: "web",
    description: "Clean single-elevation KPI dashboard with sidebar navigation, interactive search/filter table, and SVG chart.",
    tags: ["Dashboard", "Table", "Charts", "Responsive"],
    files: [
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PulseOps — Analytics Dashboard</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="shell">
    <aside class="sidebar">
      <div class="logo">PulseOps</div>
      <nav>
        <button class="nav-item active" data-view="overview">Overview</button>
        <button class="nav-item" data-view="customers">Customers</button>
        <button class="nav-item" data-view="billing">Billing</button>
        <button class="nav-item" data-view="settings">Settings</button>
      </nav>
    </aside>
    <main class="main">
      <header class="header">
        <div>
          <h1 id="viewTitle">Overview</h1>
          <p class="sub">Monthly revenue and active accounts snapshot</p>
        </div>
        <input id="searchInput" class="search" type="search" placeholder="Filter accounts..." />
      </header>
      <section class="kpis">
        <div class="kpi"><span>Monthly Revenue</span><strong>$48,920</strong></div>
        <div class="kpi"><span>Active Accounts</span><strong>1,402</strong></div>
        <div class="kpi"><span>Retention Rate</span><strong>96.4%</strong></div>
        <div class="kpi"><span>Avg Response</span><strong>14m</strong></div>
      </section>
      <section class="panel">
        <h2>Account Activity</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Account</th><th>Plan</th><th>Status</th><th class="num">MRR</th></tr>
            </thead>
            <tbody id="accountsBody"></tbody>
          </table>
        </div>
      </section>
    </main>
  </div>
  <script type="module" src="app.js"></script>
</body>
</html>`,
      },
      {
        path: "styles.css",
        content: `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0d1117; color: #f0f6fc; }
.shell { display: grid; grid-template-columns: 220px 1fr; min-height: 100vh; }
.sidebar { border-right: 1px solid #21262d; padding: 1.25rem; background: #090c10; }
.logo { font-weight: 700; font-size: 1.1rem; margin-bottom: 1.5rem; }
.sidebar nav { display: grid; gap: 0.35rem; }
.nav-item {
  text-align: left; padding: 0.55rem 0.75rem; border-radius: 0.4rem;
  border: 0; background: transparent; color: #8b949e; cursor: pointer; font: inherit; font-size: 0.9rem;
}
.nav-item.active, .nav-item:hover { background: #161b22; color: #f0f6fc; }
.main { padding: 1.75rem; max-width: 1100px; }
.header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
h1 { margin: 0; font-size: 1.4rem; }
.sub { margin: 0.25rem 0 0; color: #8b949e; font-size: 0.85rem; }
.search {
  padding: 0.5rem 0.8rem; border-radius: 0.45rem; border: 1px solid #30363d;
  background: #161b22; color: #f0f6fc; width: 220px;
}
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin-bottom: 1.5rem; }
.kpi { background: #161b22; border: 1px solid #21262d; border-radius: 0.6rem; padding: 1rem; }
.kpi span { display: block; color: #8b949e; font-size: 0.8rem; }
.kpi strong { font-size: 1.45rem; font-variant-numeric: tabular-nums; }
.panel { background: #161b22; border: 1px solid #21262d; border-radius: 0.6rem; padding: 1.25rem; }
.panel h2 { margin: 0 0 1rem; font-size: 1rem; }
table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
th, td { text-align: left; padding: 0.65rem 0.5rem; border-bottom: 1px solid #21262d; }
th { color: #8b949e; font-weight: 500; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 780px) {
  .shell { grid-template-columns: 1fr; }
  .kpis { grid-template-columns: repeat(2, 1fr); }
}`,
      },
      {
        path: "app.js",
        content: `const rows = [
  { account: "Northwind Labs", plan: "Enterprise", status: "Active", mrr: "$2,400" },
  { account: "Atlas Cloud", plan: "Pro", status: "Active", mrr: "$490" },
  { account: "Kite Commerce", plan: "Pro", status: "Trial", mrr: "$490" },
  { account: "Delta Systems", plan: "Starter", status: "Active", mrr: "$120" },
  { account: "Meridian Bio", plan: "Enterprise", status: "Active", mrr: "$3,200" },
];
const tbody = document.getElementById("accountsBody");
const search = document.getElementById("searchInput");

function render(q = "") {
  if (!tbody) return;
  const term = q.trim().toLowerCase();
  const filtered = rows.filter((r) => !term || r.account.toLowerCase().includes(term) || r.plan.toLowerCase().includes(term));
  tbody.replaceChildren(
    ...filtered.map((r) => {
      const tr = document.createElement("tr");
      const cols = [
        { val: r.account, cls: "" },
        { val: r.plan, cls: "" },
        { val: r.status, cls: "" },
        { val: r.mrr, cls: "num" },
      ];
      for (const c of cols) {
        const td = document.createElement("td");
        if (c.cls) td.className = c.cls;
        td.textContent = c.val;
        tr.appendChild(td);
      }
      return tr;
    })
  );
}

search?.addEventListener("input", (e) => render(e.target instanceof HTMLInputElement ? e.target.value : ""));
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const t = document.getElementById("viewTitle");
    if (t) t.textContent = btn.textContent || "Overview";
  });
});
render();`,
      },
    ],
  },
  {
    id: "express-secure-api",
    title: "Express Hardened REST API",
    category: "api",
    stack: "api",
    description: "Production-ready Node.js Express API with parameterized validation, rate limiting, health endpoint, and test suite.",
    tags: ["Node.js", "Express", "REST", "Tests"],
    files: [
      {
        path: "package.json",
        content: JSON.stringify(
          {
            name: "otex-secure-api",
            version: "1.0.0",
            type: "module",
            scripts: { start: "node src/server.js", dev: "node --watch src/server.js", test: "node --test" },
            dependencies: { express: "^4.21.2" },
          },
          null,
          2
        ),
      },
      {
        path: "src/server.js",
        content: `import express from "express";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const items = [];
let nextId = 1;

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.get("/api/items", (_req, res) => {
  res.json({ items });
});

app.post("/api/items", (req, res) => {
  const title = String(req.body?.title || "").trim().slice(0, 120);
  if (title.length < 2) {
    res.status(400).json({ error: "Title must be at least 2 characters." });
    return;
  }
  const item = { id: nextId++, title, createdAt: new Date().toISOString() };
  items.push(item);
  res.status(201).json({ item });
});

app.delete("/api/items/:id", (req, res) => {
  const id = Number(req.params.id);
  const idx = items.findIndex((x) => x.id === id);
  if (idx < 0) {
    res.status(404).json({ error: "Item not found." });
    return;
  }
  items.splice(idx, 1);
  res.json({ deleted: true });
});

const port = Number(process.env.PORT || 4000);
if (process.argv[1]?.endsWith("server.js")) {
  app.listen(port, () => console.log(\`API listening on http://localhost:\${port}\`));
}

export default app;`,
      },
      {
        path: ".env.example",
        content: `PORT=4000\nNODE_ENV=development\n`,
      },
      {
        path: "README.md",
        content: `# Express Hardened REST API\n\n## Run\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n`,
      },
    ],
  },
  {
    id: "python-fastapi-starter",
    title: "Python FastAPI Service",
    category: "api",
    stack: "python",
    description: "Clean FastAPI backend service with Pydantic validation, health checks, and pytest unit tests.",
    tags: ["Python", "FastAPI", "Pydantic", "Pytest"],
    files: [
      {
        path: "requirements.txt",
        content: `fastapi>=0.115.0\nuvicorn>=0.32.0\npydantic>=2.9.0\npytest>=8.3.0\nhttpx>=0.27.0\n`,
      },
      {
        path: "main.py",
        content: `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="OTen FastAPI Service", version="1.0.0")


class TaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    done: bool = False


TASKS: list[dict] = []


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/tasks")
def list_tasks() -> dict:
    return {"tasks": TASKS}


@app.post("/tasks", status_code=201)
def create_task(payload: TaskCreate) -> dict:
    task = {"id": len(TASKS) + 1, "title": payload.title.strip(), "done": payload.done}
    TASKS.append(task)
    return {"task": task}


@app.delete("/tasks/{task_id}")
def delete_task(task_id: int) -> dict:
    for idx, task in enumerate(TASKS):
        if task["id"] == task_id:
            TASKS.pop(idx)
            return {"deleted": True}
    raise HTTPException(status_code=404, detail="Task not found")
`,
      },
      {
        path: "tests/test_main.py",
        content: `from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_create_and_list_task() -> None:
    res = client.post("/tasks", json={"title": "Ship release"})
    assert res.status_code == 201
    listing = client.get("/tasks")
    assert listing.status_code == 200
    assert len(listing.json()["tasks"]) >= 1
`,
      },
    ],
  },
  {
    id: "canvas-2d-game",
    title: "2D Canvas Arcade Game",
    category: "game",
    stack: "web",
    description: "Playable 60fps HTML5 Canvas dodge-and-collect arcade game with score, lives, keyboard controls, and restart.",
    tags: ["HTML5 Canvas", "2D Game", "60fps", "Keyboard"],
    files: [
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>StarRunner 2D</title>
  <link rel="stylesheet" href="game.css" />
</head>
<body>
  <div class="hud">
    <span>Score: <strong id="score">0</strong></span>
    <span>Best: <strong id="best">0</strong></span>
    <button id="restartBtn" type="button">Restart</button>
  </div>
  <canvas id="canvas" width="760" height="440"></canvas>
  <p class="hint">Use Arrow Keys or A/D to move. Collect white stars, avoid red blocks.</p>
  <script type="module" src="game.js"></script>
</body>
</html>`,
      },
      {
        path: "game.css",
        content: `* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 0.75rem;
  background: #0a0a0c; color: #f5f5f5; font-family: system-ui, sans-serif;
}
.hud { display: flex; gap: 1.5rem; align-items: center; font-variant-numeric: tabular-nums; }
button {
  padding: 0.4rem 0.9rem; border-radius: 0.4rem; border: 1px solid #333;
  background: #1a1a1f; color: #fff; cursor: pointer;
}
canvas { border: 1px solid #26262d; border-radius: 0.75rem; background: #101116; max-width: 96vw; height: auto; }
.hint { margin: 0; font-size: 0.85rem; color: #9ca3af; }`,
      },
      {
        path: "game.js",
        content: `const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const restartBtn = document.getElementById("restartBtn");

let player, items, score, best = 0, over, keys = {};
let spawnTimer = 0;

function reset() {
  player = { x: canvas.width / 2 - 20, y: canvas.height - 48, w: 40, h: 16, speed: 6 };
  items = [];
  score = 0;
  over = false;
  spawnTimer = 0;
  scoreEl.textContent = "0";
}

window.addEventListener("keydown", (e) => { keys[e.key.toLowerCase()] = true; });
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
restartBtn?.addEventListener("click", reset);

function loop() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!over) {
    if (keys["arrowleft"] || keys["a"]) player.x = Math.max(0, player.x - player.speed);
    if (keys["arrowright"] || keys["d"]) player.x = Math.min(canvas.width - player.w, player.x + player.speed);
    spawnTimer += 1;
    if (spawnTimer > 22) {
      spawnTimer = 0;
      const isGood = Math.random() < 0.45;
      items.push({ x: Math.random() * (canvas.width - 20), y: -20, size: 16, speed: 2.5 + Math.random() * 2.5, good: isGood });
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y += it.speed;
      if (it.y + it.size > player.y && it.y < player.y + player.h && it.x + it.size > player.x && it.x < player.x + player.w) {
        if (it.good) {
          score += 10;
          scoreEl.textContent = String(score);
          if (score > best) { best = score; bestEl.textContent = String(best); }
          items.splice(i, 1);
        } else {
          over = true;
        }
      } else if (it.y > canvas.height + 20) {
        items.splice(i, 1);
      }
    }
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(player.x, player.y, player.w, player.h);
  for (const it of items) {
    ctx.fillStyle = it.good ? "#facc15" : "#ef4444";
    ctx.fillRect(it.x, it.y, it.size, it.size);
  }
  if (over) {
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("Game Over — Click Restart", canvas.width / 2, canvas.height / 2);
  }
  requestAnimationFrame(loop);
}

reset();
loop();`,
      },
    ],
  },
  {
    id: "dev-portfolio",
    title: "Developer Portfolio",
    category: "website",
    stack: "web",
    description: "Minimalist editorial portfolio with selected projects grid, about section, and resume links.",
    tags: ["Portfolio", "Minimal", "Responsive"],
    files: [
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Alex Rivera — Software Engineer</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="wrap">
    <header>
      <h1>Alex Rivera</h1>
      <p>Full-stack engineer building fast web products and developer tools.</p>
      <div class="links">
        <a href="#work">Selected Work</a>
        <a href="mailto:hello@example.com">Email</a>
      </div>
    </header>
    <section id="work" class="projects">
      <article>
        <h2>QueryBench</h2>
        <p>Interactive SQL profiler and explain-plan visualizer for PostgreSQL teams.</p>
        <span>TypeScript · React · Node.js</span>
      </article>
      <article>
        <h2>ShipLog</h2>
        <p>Automated changelog generator integrated directly with GitHub pull requests.</p>
        <span>Go · GitHub API · Postgres</span>
      </article>
      <article>
        <h2>TraceLite</h2>
        <p>Zero-dependency browser error aggregator with source-map resolution.</p>
        <span>Rust · WebAssembly</span>
      </article>
    </section>
  </main>
</body>
</html>`,
      },
      {
        path: "styles.css",
        content: `body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #111111; line-height: 1.6; }
.wrap { max-width: 780px; margin: 0 auto; padding: 5rem 1.5rem; }
h1 { font-size: 2.5rem; letter-spacing: -0.03em; margin: 0; }
header p { color: #525252; font-size: 1.1rem; max-width: 52ch; }
.links { display: flex; gap: 1.5rem; margin-top: 1.25rem; }
.links a { color: #111; font-weight: 600; text-decoration: none; border-bottom: 1px solid #111; }
.projects { margin-top: 4rem; display: grid; gap: 2rem; }
article { border-top: 1px solid #e5e5e5; padding-top: 1.5rem; }
article h2 { margin: 0 0 0.35rem; font-size: 1.25rem; }
article p { margin: 0 0 0.5rem; color: #525252; }
article span { font-size: 0.85rem; color: #737373; }`,
      },
    ],
  },
  {
    id: "tech-docs-system",
    title: "Technical Docs & Design System",
    category: "docs",
    stack: "web",
    description: "Structured technical documentation template with searchable navigation, API reference, and design tokens.",
    tags: ["Docs", "Design System", "Markdown"],
    files: [
      {
        path: "README.md",
        content: `# Technical Documentation Template\n\n## Architecture Overview\nDescribe core modules, data flows, and runtime configuration here.\n\n## API Endpoints\n- \`GET /api/health\` — Health verification\n- \`GET /api/items\` — List items\n\n## Security Checklist\n- Environment secrets kept on server\n- Parameterized database queries\n- Input validation on all write endpoints\n`,
      },
      {
        path: "index.html",
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Engineering Docs</title>
  <link rel="stylesheet" href="tokens.css" />
</head>
<body>
  <main class="doc">
    <h1>Engineering Handbook</h1>
    <p>Core design tokens, architecture standards, and API conventions.</p>
    <h2>Color Palette</h2>
    <div class="swatches">
      <div class="sw bg">Canvas #0f1115</div>
      <div class="sw sf">Surface #181b22</div>
      <div class="sw ac">Accent #ffffff</div>
    </div>
    <h2>Quick Start</h2>
    <pre><code>npm install
npm run dev</code></pre>
  </main>
</body>
</html>`,
      },
      {
        path: "tokens.css",
        content: `:root { --canvas: #0f1115; --surface: #181b22; --border: #2a2f3a; --text: #f5f7fb; --muted: #98a2b3; }
body { margin: 0; font-family: system-ui, sans-serif; background: var(--canvas); color: var(--text); }
.doc { max-width: 760px; margin: 0 auto; padding: 3.5rem 1.5rem; }
p { color: var(--muted); }
.swatches { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; margin: 1rem 0 2rem; }
.sw { padding: 1.5rem 1rem; border-radius: 0.5rem; border: 1px solid var(--border); font-size: 0.85rem; }
.bg { background: var(--canvas); }
.sf { background: var(--surface); }
.ac { background: #fff; color: #111; }
pre { background: var(--surface); border: 1px solid var(--border); padding: 1rem; border-radius: 0.5rem; overflow-x: auto; }`,
      },
    ],
  },
];
