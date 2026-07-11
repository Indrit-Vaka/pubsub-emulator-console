# Pub/Sub Emulator Console Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a reusable, single-container local Pub/Sub console (publish, peek, pull, ack/nack, purge, manage topics & subscriptions) published as `indritvaka/pubsub-emulator-console`, and wire it into the teo reno local stack in place of the read-only `echocode` UI.
**Architecture:** One `node:24-alpine` container. An Express backend serves a pre-built React/Vite SPA and proxies `/api/*` calls to the Pub/Sub **emulator** REST API (`PUBSUB_EMULATOR_HOST`). The proxy exists to bypass the emulator's missing CORS and to add semantics the raw API lacks (non-destructive **peek** = pull-then-nack, base64 encode/decode of message data).

**Tech Stack:** Node 24, Express 4, React 18, Vite 5, Vitest 2, supertest. Docker multi-stage build.

## Global Constraints

- Node 24; ES modules everywhere (`"type": "module"` in package.json).
- **Express `^4`** (not 5) — the SPA fallback route uses `app.get('*', …)`, which Express 5's path parser rejects.
- Runtime image installs **only** production deps (express); React/Vite/Vitest are devDependencies used at build/test time.
- Standalone **open-source** repo `pubsub-emulator-console`; the app lives at the repo root (Docker build context = `.`). MIT-licensed.
- Published image: `indritvaka/pubsub-emulator-console:main` plus matching Git tags on Docker Hub, built by GitHub Actions on pushes to `main` and Git tags.
- Container listens on `PORT` (default `8680`). Config env: `PUBSUB_EMULATOR_HOST` (default `localhost:8086`), `GCP_PROJECT_IDS` (comma-separated), `PORT`.
- No authentication — localhost dev tool only.
- Message `data` crosses the `/api` boundary as UTF-8 text; base64 encode/decode happens only at the emulator boundary (in `server/pubsub.js`).
- Backend API paths carry the project id: `/api/projects/:projectId/...`.

---

## File Structure

```
pubsub-emulator-console/   (repo root; open-source, MIT)
  LICENSE                 # MIT (already present)
  .gitignore              # node_modules, dist, .superpowers (already present)
  package.json          # deps + scripts (Task 1)
  vite.config.js        # Vite root=web, build→dist, dev proxy /api (Task 3)
  .dockerignore         # (Task 7)
  .github/workflows/
    docker-publish.yml  # test + build + push to Docker Hub (Task 7)
  server/
    pubsub.js           # emulator client: all message/resource ops (Task 1)
    pubsub.test.js      # Vitest, mocked fetch (Task 1)
    routes.js           # Express Router mapping /api/* → pubsub.js (Task 2)
    routes.test.js      # Vitest + supertest (Task 2)
    index.js            # Express entry: json + /api + static + SPA fallback (Task 2)
  web/
    index.html          # Vite entry (Task 3)
    src/
      main.jsx          # React root (Task 3)
      api.js            # fetch wrappers to /api (Task 3)
      api.test.js       # Vitest, mocked fetch (Task 3)
      styles.css        # all styling (Task 3)
      App.jsx           # layout + state + toasts (Task 4)
      components/
        Sidebar.jsx     # project select + topic/sub lists + new-topic form (Task 4)
        Toasts.jsx      # toast stack (Task 4)
        TopicPanel.jsx  # delete topic, publish, child subs, create sub (Task 5)
        SubscriptionPanel.jsx  # peek/pull table, ack/nack, purge, delete (Task 6)
  Dockerfile            # multi-stage build (Task 7)
  README.md             # config, smoke checklist, build/push (Task 7)
```

Consumer (separate repo, Task 8):
```
reno/teo/teo-81207-dataflow-routing-pipeline/docker-compose.yaml   # swap teo-pubsub-ui service
reno/teo/teo-81207-dataflow-routing-pipeline/.env.example          # PUBSUB_UI_IMAGE
reno/teo/teo-81207-dataflow-routing-pipeline/local-dev/LOCAL_DEV_README.md  # note the new console
```

Work from the repo root `/home/indrit-vaka/projects/pubsub-emulator-console` as CWD for Tasks 1–7 unless a path says otherwise.

---

### Task 1: Emulator client (`server/pubsub.js`)

The heart of the backend: pure functions that map each operation to the emulator REST API. This is the highest-value TDD target (spec calls out peek/purge/publish mapping explicitly).

**Files:**
- Create: `package.json`
- Create: `server/pubsub.js`
- Test: `server/pubsub.test.js`

**Interfaces:**
- Consumes: nothing (Node 24 global `fetch`, `Buffer`).
- Produces (all return `{ ok, status, data }`):
  - `callEmulator(path, { method, body }) -> {ok,status,data}`
  - `listTopics(projectId)`, `createTopic(projectId, id)`, `deleteTopic(projectId, id)`
  - `listSubscriptions(projectId)`, `createSubscription(projectId, id, topic)`, `deleteSubscription(projectId, id)`
  - `publish(projectId, topicId, { data, attributes, orderingKey }) -> {..., data:{messageIds}}`
  - `pull(projectId, subId, maxMessages) -> {..., data:{ messages:[{ackId,messageId,publishTime,orderingKey,attributes,data}] }}`
  - `peek(projectId, subId, maxMessages)` — same shape as `pull`, backlog unchanged
  - `ack(projectId, subId, ackIds)`, `nack(projectId, subId, ackIds)`, `purge(projectId, subId)`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "pubsub-emulator-console",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev:web": "vite",
    "dev:server": "node server/index.js",
    "build": "vite build",
    "start": "node server/index.js",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^4.19.2"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.1",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "supertest": "^7.0.0",
    "vite": "^5.4.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Install deps (creates lockfile)**

Run: `npm install`
Expected: completes; `package-lock.json` created.

- [ ] **Step 3: Write the failing test `server/pubsub.test.js`**

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as ps from './pubsub.js';

function stubFetch(status, body) {
  const fn = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => { process.env.PUBSUB_EMULATOR_HOST = 'emu:8086'; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('publish', () => {
  it('base64-encodes data and wraps in a messages array', async () => {
    const f = stubFetch(200, { messageIds: ['1'] });
    await ps.publish('p1', 't1', { data: 'hello', attributes: { a: 'b' }, orderingKey: 'k' });
    const [url, opts] = f.mock.calls[0];
    expect(url).toBe('http://emu:8086/v1/projects/p1/topics/t1:publish');
    expect(opts.method).toBe('POST');
    const sent = JSON.parse(opts.body);
    expect(sent.messages[0].data).toBe(Buffer.from('hello').toString('base64'));
    expect(sent.messages[0].attributes).toEqual({ a: 'b' });
    expect(sent.messages[0].orderingKey).toBe('k');
  });
});

describe('pull', () => {
  it('decodes base64 data and surfaces ackIds', async () => {
    stubFetch(200, { receivedMessages: [
      { ackId: 'A1', message: { messageId: 'm1', publishTime: 't', data: Buffer.from('hi').toString('base64'), attributes: { x: '1' } } },
    ]});
    const res = await ps.pull('p1', 's1', 5);
    expect(res.data.messages).toEqual([
      { ackId: 'A1', messageId: 'm1', publishTime: 't', orderingKey: '', attributes: { x: '1' }, data: 'hi' },
    ]);
  });
});

describe('peek', () => {
  it('pulls then nacks exactly the returned ackIds', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ receivedMessages: [{ ackId: 'A1', message: { messageId: 'm1', data: Buffer.from('hi').toString('base64') } }] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' });
    vi.stubGlobal('fetch', f);
    const res = await ps.peek('p1', 's1', 5);
    expect(res.data.messages[0].data).toBe('hi');
    expect(f).toHaveBeenCalledTimes(2);
    const [url2, opts2] = f.mock.calls[1];
    expect(url2).toBe('http://emu:8086/v1/projects/p1/subscriptions/s1:modifyAckDeadline');
    expect(JSON.parse(opts2.body)).toEqual({ ackIds: ['A1'], ackDeadlineSeconds: 0 });
  });
});

describe('purge', () => {
  it('seeks to a timestamp', async () => {
    const f = stubFetch(200, {});
    await ps.purge('p1', 's1');
    const [url, opts] = f.mock.calls[0];
    expect(url).toBe('http://emu:8086/v1/projects/p1/subscriptions/s1:seek');
    expect(JSON.parse(opts.body).time).toBeTruthy();
  });
});

describe('ack', () => {
  it('forwards ackIds to :acknowledge', async () => {
    const f = stubFetch(200, {});
    await ps.ack('p1', 's1', ['A1', 'A2']);
    const [url, opts] = f.mock.calls[0];
    expect(url).toBe('http://emu:8086/v1/projects/p1/subscriptions/s1:acknowledge');
    expect(JSON.parse(opts.body)).toEqual({ ackIds: ['A1', 'A2'] });
  });
});

describe('error passthrough', () => {
  it('relays a non-2xx status and body', async () => {
    stubFetch(409, { error: { message: 'exists' } });
    const res = await ps.createTopic('p1', 't1');
    expect(res.ok).toBe(false);
    expect(res.status).toBe(409);
    expect(res.data.error.message).toBe('exists');
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npx vitest run server/pubsub.test.js`
Expected: FAIL — `Cannot find module './pubsub.js'` / functions undefined.

- [ ] **Step 5: Implement `server/pubsub.js`**

```js
const host = () => process.env.PUBSUB_EMULATOR_HOST || 'localhost:8086';
const base = () => `http://${host()}/v1`;
const proj = (projectId) => `/projects/${projectId}`;

export async function callEmulator(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }
  return { ok: res.ok, status: res.status, data };
}

export const listTopics = (p) => callEmulator(`${proj(p)}/topics`);
export const createTopic = (p, id) => callEmulator(`${proj(p)}/topics/${id}`, { method: 'PUT' });
export const deleteTopic = (p, id) => callEmulator(`${proj(p)}/topics/${id}`, { method: 'DELETE' });

export const listSubscriptions = (p) => callEmulator(`${proj(p)}/subscriptions`);
export const createSubscription = (p, id, topic) =>
  callEmulator(`${proj(p)}/subscriptions/${id}`, { method: 'PUT', body: { topic } });
export const deleteSubscription = (p, id) =>
  callEmulator(`${proj(p)}/subscriptions/${id}`, { method: 'DELETE' });

export function publish(p, topicId, { data = '', attributes = {}, orderingKey } = {}) {
  const message = { data: Buffer.from(data, 'utf8').toString('base64') };
  if (attributes && Object.keys(attributes).length) message.attributes = attributes;
  if (orderingKey) message.orderingKey = orderingKey;
  return callEmulator(`${proj(p)}/topics/${topicId}:publish`, {
    method: 'POST', body: { messages: [message] },
  });
}

function decode(received = []) {
  return received.map((r) => ({
    ackId: r.ackId,
    messageId: r.message?.messageId,
    publishTime: r.message?.publishTime,
    orderingKey: r.message?.orderingKey || '',
    attributes: r.message?.attributes || {},
    data: r.message?.data ? Buffer.from(r.message.data, 'base64').toString('utf8') : '',
  }));
}

export async function pull(p, subId, maxMessages = 10) {
  const res = await callEmulator(`${proj(p)}/subscriptions/${subId}:pull`, {
    method: 'POST', body: { maxMessages, returnImmediately: true },
  });
  if (!res.ok) return res;
  return { ...res, data: { messages: decode(res.data.receivedMessages) } };
}

export const ack = (p, subId, ackIds) =>
  callEmulator(`${proj(p)}/subscriptions/${subId}:acknowledge`, { method: 'POST', body: { ackIds } });

export const nack = (p, subId, ackIds) =>
  callEmulator(`${proj(p)}/subscriptions/${subId}:modifyAckDeadline`, {
    method: 'POST', body: { ackIds, ackDeadlineSeconds: 0 },
  });

export async function peek(p, subId, maxMessages = 10) {
  const res = await pull(p, subId, maxMessages);
  if (!res.ok) return res;
  const ackIds = res.data.messages.map((m) => m.ackId).filter(Boolean);
  if (ackIds.length) await nack(p, subId, ackIds);
  return res;
}

export const purge = (p, subId) =>
  callEmulator(`${proj(p)}/subscriptions/${subId}:seek`, {
    method: 'POST', body: { time: new Date().toISOString() },
  });
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run server/pubsub.test.js`
Expected: PASS (all describe blocks green).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json server/pubsub.js server/pubsub.test.js
git commit -m "feat(pubsub-console): emulator client for topics, subs, publish, peek, pull, ack/nack, purge"
```

---

### Task 2: API router + server entry (`server/routes.js`, `server/index.js`)

Express routes map `/api/*` onto the Task 1 client and relay the emulator's status; the server entry adds JSON parsing, static file serving, and the SPA fallback.

**Files:**
- Create: `server/routes.js`
- Create: `server/index.js`
- Test: `server/routes.test.js`

**Interfaces:**
- Consumes: everything exported from `server/pubsub.js` (Task 1).
- Produces: `apiRouter()` returning an Express `Router`; `server/index.js` is the process entry (`node server/index.js`).

- [ ] **Step 1: Write the failing test `server/routes.test.js`**

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { apiRouter } from './routes.js';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api', apiRouter());
  return a;
}

beforeEach(() => {
  process.env.GCP_PROJECT_IDS = 'p1, p2';
  process.env.PUBSUB_EMULATOR_HOST = 'emu:8086';
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /api/projects', () => {
  it('returns the configured, trimmed project ids', async () => {
    const res = await request(app()).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body.projects).toEqual(['p1', 'p2']);
  });
});

describe('POST publish route', () => {
  it('relays the emulator response body and status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ messageIds: ['9'] }) })));
    const res = await request(app())
      .post('/api/projects/p1/topics/t1/publish')
      .send({ data: 'hi' });
    expect(res.status).toBe(200);
    expect(res.body.messageIds).toEqual(['9']);
  });
});

describe('emulator unreachable', () => {
  it('returns 502 when the upstream fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));
    const res = await request(app()).get('/api/projects/p1/topics');
    expect(res.status).toBe(502);
    expect(res.body.error.message).toMatch(/unreachable/i);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/routes.test.js`
Expected: FAIL — `Cannot find module './routes.js'`.

- [ ] **Step 3: Implement `server/routes.js`**

```js
import express from 'express';
import * as ps from './pubsub.js';

export function apiRouter() {
  const router = express.Router();
  const projects = (process.env.GCP_PROJECT_IDS || '')
    .split(',').map((s) => s.trim()).filter(Boolean);

  const relay = async (res, promise) => {
    try {
      const r = await promise;
      res.status(r.status).json(r.data);
    } catch (e) {
      res.status(502).json({ error: { message: `Emulator unreachable: ${e.message}` } });
    }
  };

  router.get('/projects', (_req, res) => res.json({ projects }));

  router.get('/projects/:p/topics', (req, res) => relay(res, ps.listTopics(req.params.p)));
  router.put('/projects/:p/topics/:id', (req, res) => relay(res, ps.createTopic(req.params.p, req.params.id)));
  router.delete('/projects/:p/topics/:id', (req, res) => relay(res, ps.deleteTopic(req.params.p, req.params.id)));

  router.get('/projects/:p/subscriptions', (req, res) => relay(res, ps.listSubscriptions(req.params.p)));
  router.put('/projects/:p/subscriptions/:id', (req, res) => relay(res, ps.createSubscription(req.params.p, req.params.id, req.body.topic)));
  router.delete('/projects/:p/subscriptions/:id', (req, res) => relay(res, ps.deleteSubscription(req.params.p, req.params.id)));

  router.post('/projects/:p/topics/:id/publish', (req, res) => relay(res, ps.publish(req.params.p, req.params.id, req.body)));
  router.post('/projects/:p/subscriptions/:id/peek', (req, res) => relay(res, ps.peek(req.params.p, req.params.id, req.body.maxMessages)));
  router.post('/projects/:p/subscriptions/:id/pull', (req, res) => relay(res, ps.pull(req.params.p, req.params.id, req.body.maxMessages)));
  router.post('/projects/:p/subscriptions/:id/ack', (req, res) => relay(res, ps.ack(req.params.p, req.params.id, req.body.ackIds)));
  router.post('/projects/:p/subscriptions/:id/nack', (req, res) => relay(res, ps.nack(req.params.p, req.params.id, req.body.ackIds)));
  router.post('/projects/:p/subscriptions/:id/purge', (req, res) => relay(res, ps.purge(req.params.p, req.params.id)));

  return router;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/routes.test.js`
Expected: PASS.

- [ ] **Step 5: Implement `server/index.js`**

```js
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');

const app = express();
app.use(express.json());
app.use('/api', apiRouter());
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

const port = Number(process.env.PORT || 8680);
app.listen(port, () => console.log(`pubsub-emulator-console listening on :${port}`));
```

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: PASS — both `pubsub.test.js` and `routes.test.js` green.

- [ ] **Step 7: Commit**

```bash
git add server/routes.js server/routes.test.js server/index.js
git commit -m "feat(pubsub-console): express /api router + server entry with SPA fallback"
```

---

### Task 3: Frontend scaffold + API client (`web/`, `vite.config.js`, `web/src/api.js`)

Vite project plus the browser-side API wrappers. `api.js` is unit-tested (pure fetch mapping); the visual components in Tasks 4–6 are verified via the dev server and the Task 7 smoke run.

**Files:**
- Create: `vite.config.js`
- Create: `web/index.html`
- Create: `web/src/main.jsx`
- Create: `web/src/api.js`
- Create: `web/src/styles.css`
- Test: `web/src/api.test.js`

**Interfaces:**
- Consumes: the `/api/*` routes from Task 2.
- Produces (all throw `Error(message)` on non-2xx):
  - `getProjects() -> string[]`
  - `getTopics(p) -> [{name}]`, `createTopic(p, id)`, `deleteTopic(p, id)`
  - `getSubscriptions(p) -> [{name, topic}]`, `createSubscription(p, id, topic)`, `deleteSubscription(p, id)`
  - `publish(p, topicId, {data, attributes, orderingKey}) -> {messageIds}`
  - `peek(p, subId, maxMessages) -> {messages}`, `pull(p, subId, maxMessages) -> {messages}`
  - `ackMessages(p, subId, ackIds)`, `nackMessages(p, subId, ackIds)`, `purge(p, subId)`

- [ ] **Step 1: Create `vite.config.js`**

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8680' },
  },
});
```

- [ ] **Step 2: Create `web/index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Pub/Sub Emulator Console</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

- [ ] **Step 3: Write the failing test `web/src/api.test.js`**

```js
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as api from './api.js';

afterEach(() => vi.unstubAllGlobals());

function stub(body, ok = true, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status, text: async () => JSON.stringify(body) })));
}

describe('getTopics', () => {
  it('unwraps the topics array', async () => {
    stub({ topics: [{ name: 'projects/p1/topics/messages' }] });
    const t = await api.getTopics('p1');
    expect(t[0].name).toBe('projects/p1/topics/messages');
  });
  it('returns [] when the emulator omits topics', async () => {
    stub({});
    expect(await api.getTopics('p1')).toEqual([]);
  });
});

describe('publish', () => {
  it('POSTs to the publish route with the payload', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ messageIds: ['1'] }) }));
    vi.stubGlobal('fetch', f);
    await api.publish('p1', 't1', { data: 'x' });
    const [url, opts] = f.mock.calls[0];
    expect(url).toBe('/api/projects/p1/topics/t1/publish');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toEqual({ data: 'x' });
  });
  it('throws the emulator error message on non-2xx', async () => {
    stub({ error: { message: 'nope' } }, false, 400);
    await expect(api.publish('p1', 't1', { data: 'x' })).rejects.toThrow('nope');
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npx vitest run web/src/api.test.js`
Expected: FAIL — `Cannot find module './api.js'`.

- [ ] **Step 5: Implement `web/src/api.js`**

```js
const json = async (res) => {
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.error?.message || data.message || `HTTP ${res.status}`);
  return data;
};

const post = (url, body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(json);

const base = (p) => `/api/projects/${p}`;

export const getProjects = () => fetch('/api/projects').then(json).then((d) => d.projects || []);

export const getTopics = (p) => fetch(`${base(p)}/topics`).then(json).then((d) => d.topics || []);
export const createTopic = (p, id) => fetch(`${base(p)}/topics/${id}`, { method: 'PUT' }).then(json);
export const deleteTopic = (p, id) => fetch(`${base(p)}/topics/${id}`, { method: 'DELETE' }).then(json);

export const getSubscriptions = (p) => fetch(`${base(p)}/subscriptions`).then(json).then((d) => d.subscriptions || []);
export const createSubscription = (p, id, topic) =>
  fetch(`${base(p)}/subscriptions/${id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic }),
  }).then(json);
export const deleteSubscription = (p, id) => fetch(`${base(p)}/subscriptions/${id}`, { method: 'DELETE' }).then(json);

export const publish = (p, topicId, payload) => post(`${base(p)}/topics/${topicId}/publish`, payload);
export const peek = (p, subId, maxMessages) => post(`${base(p)}/subscriptions/${subId}/peek`, { maxMessages });
export const pull = (p, subId, maxMessages) => post(`${base(p)}/subscriptions/${subId}/pull`, { maxMessages });
export const ackMessages = (p, subId, ackIds) => post(`${base(p)}/subscriptions/${subId}/ack`, { ackIds });
export const nackMessages = (p, subId, ackIds) => post(`${base(p)}/subscriptions/${subId}/nack`, { ackIds });
export const purge = (p, subId) => post(`${base(p)}/subscriptions/${subId}/purge`);
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run web/src/api.test.js`
Expected: PASS.

- [ ] **Step 7: Create `web/src/main.jsx`**

```jsx
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
```

- [ ] **Step 8: Create `web/src/styles.css`**

```css
:root {
  --bg: #0f1420; --panel: #161c2b; --edge: #263145; --text: #e6ebf5;
  --muted: #8595b0; --accent: #4f8cff; --danger: #ff5c72; --ok: #37d18e;
  --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); }
.layout { display: grid; grid-template-columns: 300px 1fr; min-height: 100vh; }
.sidebar { background: var(--panel); border-right: 1px solid var(--edge); padding: 18px; overflow-y: auto; }
.brand { font-size: 15px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.content { padding: 24px 28px; overflow-y: auto; }
.empty { color: var(--muted); margin-top: 40px; text-align: center; }
.field { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; }
.field > span { font-size: 12px; color: var(--muted); }
input, select, textarea { background: var(--bg); color: var(--text); border: 1px solid var(--edge);
  border-radius: 8px; padding: 8px 10px; font: inherit; }
textarea { font-family: var(--mono); resize: vertical; }
.group { margin-top: 22px; }
.group h2 { font-size: 12px; text-transform: uppercase; color: var(--muted); display: flex; justify-content: space-between; }
.count { background: var(--edge); border-radius: 10px; padding: 0 8px; font-size: 11px; }
.group ul { list-style: none; margin: 8px 0 0; padding: 0; }
.group li { padding: 7px 9px; border-radius: 8px; cursor: pointer; font-size: 14px; }
.group li:hover { background: var(--edge); }
.group li.active { background: var(--accent); color: #fff; }
.sub-topic { color: var(--muted); font-size: 12px; }
.group li.active .sub-topic { color: #dbe6ff; }
button { cursor: pointer; border: 1px solid var(--edge); background: var(--edge); color: var(--text);
  border-radius: 8px; padding: 8px 12px; font: inherit; }
button:hover { border-color: var(--accent); }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
button.danger { background: transparent; border-color: var(--danger); color: var(--danger); }
button.link { background: none; border: none; color: var(--accent); padding: 4px 0; }
button.icon { padding: 4px 8px; }
button:disabled { opacity: .5; cursor: not-allowed; }
.panel-head { display: flex; align-items: center; justify-content: space-between; }
.panel-head .actions { display: flex; gap: 8px; }
.card { background: var(--panel); border: 1px solid var(--edge); border-radius: 12px; padding: 16px; margin-top: 16px; }
.attrs { margin: 10px 0; display: flex; flex-direction: column; gap: 6px; }
.attr-row { display: flex; gap: 8px; align-items: center; }
.attr-row input { flex: 1; }
.toolbar { display: flex; gap: 10px; align-items: center; margin-top: 14px; flex-wrap: wrap; }
.toolbar input[type=number] { width: 70px; }
.banner { background: #1d2740; border: 1px solid var(--edge); border-radius: 8px; padding: 10px 12px;
  color: var(--muted); font-size: 13px; }
table.messages { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 13px; }
.messages th, .messages td { border-bottom: 1px solid var(--edge); padding: 8px; text-align: left; vertical-align: top; }
.mono { font-family: var(--mono); color: var(--muted); }
.messages pre { margin: 0; white-space: pre-wrap; word-break: break-word; max-width: 340px; }
.messages pre.json { color: var(--ok); }
.chip { display: inline-block; background: var(--edge); border-radius: 6px; padding: 1px 6px; margin: 1px; font-size: 11px; }
.row-actions { display: flex; gap: 6px; }
.muted { color: var(--muted); }
.link-list { list-style: none; padding: 0; }
.toasts { position: fixed; right: 18px; bottom: 18px; display: flex; flex-direction: column; gap: 8px; }
.toast { padding: 10px 14px; border-radius: 8px; background: var(--panel); border: 1px solid var(--edge); font-size: 13px; }
.toast.success { border-color: var(--ok); }
.toast.error { border-color: var(--danger); }
```

- [ ] **Step 9: Commit** (App.jsx does not exist yet, so `vite build` is deferred to Task 4)

```bash
git add vite.config.js web/index.html web/src/main.jsx web/src/api.js web/src/api.test.js web/src/styles.css
git commit -m "feat(pubsub-console): vite scaffold + tested browser api client"
```

---

### Task 4: App shell — layout, sidebar, toasts, create-topic (`App.jsx`, `Sidebar.jsx`, `Toasts.jsx`)

First runnable UI: pick a project, browse topics/subscriptions, create a topic, and see toasts. Verified by `vite build` (compiles) and a dev-server click-through against a running emulator.

**Files:**
- Create: `web/src/App.jsx`
- Create: `web/src/components/Sidebar.jsx`
- Create: `web/src/components/Toasts.jsx`

**Interfaces:**
- Consumes: `api.js` (Task 3).
- Produces: default-export `App`; `Sidebar` props `{ projects, project, onProject, topics, subscriptions, selection, onSelect, onCreateTopic }`; `Toasts` props `{ toasts }`. Shared shapes: `selection = { type: 'topic'|'sub', name } | null`; `topics = string[]`; `subscriptions = [{ name, topic }]`; `toast = { id, message, kind }`. `App` provides `notify(message, kind)` and `refresh(project?)` down to child panels (used in Tasks 5–6).

- [ ] **Step 1: Create `web/src/components/Toasts.jsx`**

```jsx
import React from 'react';

export default function Toasts({ toasts }) {
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Create `web/src/components/Sidebar.jsx`**

```jsx
import React, { useState } from 'react';

export default function Sidebar({ projects, project, onProject, topics, subscriptions, selection, onSelect, onCreateTopic }) {
  const [newTopic, setNewTopic] = useState('');

  const submitTopic = (e) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    onCreateTopic(newTopic.trim());
    setNewTopic('');
  };

  return (
    <aside className="sidebar">
      <h1 className="brand">Pub/Sub Console</h1>

      <label className="field">
        <span>Project</span>
        <select value={project} onChange={(e) => onProject(e.target.value)}>
          {projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>

      <div className="group">
        <h2>Topics <span className="count">{topics.length}</span></h2>
        <form className="attr-row" onSubmit={submitTopic}>
          <input placeholder="new topic id" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} />
          <button type="submit">Add</button>
        </form>
        <ul>
          {topics.map((t) => (
            <li key={t}
              className={selection?.type === 'topic' && selection.name === t ? 'active' : ''}
              onClick={() => onSelect({ type: 'topic', name: t })}>
              {t}
            </li>
          ))}
        </ul>
      </div>

      <div className="group">
        <h2>Subscriptions <span className="count">{subscriptions.length}</span></h2>
        <ul>
          {subscriptions.map((s) => (
            <li key={s.name}
              className={selection?.type === 'sub' && selection.name === s.name ? 'active' : ''}
              onClick={() => onSelect({ type: 'sub', name: s.name })}>
              {s.name} <span className="sub-topic">→ {s.topic}</span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
```

- [ ] **Step 3: Create `web/src/App.jsx`**

```jsx
import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api.js';
import Sidebar from './components/Sidebar.jsx';
import Toasts from './components/Toasts.jsx';
import TopicPanel from './components/TopicPanel.jsx';
import SubscriptionPanel from './components/SubscriptionPanel.jsx';

const shortName = (full) => (full || '').split('/').pop();

export default function App() {
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState('');
  const [topics, setTopics] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [selection, setSelection] = useState(null);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, kind = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const refresh = useCallback(async (p) => {
    const pid = p || project;
    if (!pid) return;
    try {
      const [tp, sb] = await Promise.all([api.getTopics(pid), api.getSubscriptions(pid)]);
      setTopics(tp.map((x) => shortName(x.name)));
      setSubscriptions(sb.map((x) => ({ name: shortName(x.name), topic: shortName(x.topic) })));
    } catch (e) { notify(e.message, 'error'); }
  }, [project, notify]);

  const createTopic = useCallback(async (name) => {
    try { await api.createTopic(project, name); notify(`Topic ${name} created`, 'success'); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  }, [project, notify, refresh]);

  useEffect(() => {
    api.getProjects()
      .then((ps) => { setProjects(ps); if (ps[0]) setProject(ps[0]); })
      .catch((e) => notify(e.message, 'error'));
  }, [notify]);

  useEffect(() => { refresh(project); setSelection(null); }, [project]); // eslint-disable-line

  return (
    <div className="layout">
      <Sidebar
        projects={projects} project={project} onProject={setProject}
        topics={topics} subscriptions={subscriptions}
        selection={selection} onSelect={setSelection} onCreateTopic={createTopic}
      />
      <main className="content">
        {!selection && <div className="empty">Select a topic or subscription, or create one.</div>}
        {selection?.type === 'topic' && (
          <TopicPanel project={project} topic={selection.name} subscriptions={subscriptions}
            notify={notify} refresh={refresh} onSelect={setSelection} />
        )}
        {selection?.type === 'sub' && (
          <SubscriptionPanel project={project} sub={selection.name}
            notify={notify} refresh={refresh} onCleared={() => setSelection(null)} />
        )}
      </main>
      <Toasts toasts={toasts} />
    </div>
  );
}
```

Note: `App.jsx` imports `TopicPanel`/`SubscriptionPanel`, created in Tasks 5–6. To let the build pass now, create the two placeholder files in Steps 4–5, then flesh them out in the next tasks.

- [ ] **Step 4: Create placeholder `web/src/components/TopicPanel.jsx`**

```jsx
import React from 'react';
export default function TopicPanel({ topic }) {
  return <section className="panel"><h2>Topic · {topic}</h2></section>;
}
```

- [ ] **Step 5: Create placeholder `web/src/components/SubscriptionPanel.jsx`**

```jsx
import React from 'react';
export default function SubscriptionPanel({ sub }) {
  return <section className="panel"><h2>Subscription · {sub}</h2></section>;
}
```

- [ ] **Step 6: Verify the build compiles**

Run: `npm run build`
Expected: Vite build succeeds; `dist/index.html` and `dist/assets/*` produced.

- [ ] **Step 7: Manual click-through against a running emulator**

Prereq: a Pub/Sub emulator reachable (e.g. `gcloud beta emulators pubsub start --host-port=0.0.0.0:8086 --project=teo-local`, or the reno compose `teo-pubsub`).

```bash
PUBSUB_EMULATOR_HOST=localhost:8086 GCP_PROJECT_IDS=teo-local npm run dev:server &   # backend on :8680
npm run dev:web                                                                       # vite on :5173
```
Open http://localhost:5173. Verify: project `teo-local` shown; add a topic (e.g. `demo`) → toast + it appears in the list; clicking it selects it.
Stop the background server when done: `kill %1`.

- [ ] **Step 8: Commit**

```bash
git add web/src/App.jsx web/src/components/
git commit -m "feat(pubsub-console): app shell with sidebar, project switch, create-topic, toasts"
```

---

### Task 5: Topic panel — delete, publish, child subscriptions, create subscription (`TopicPanel.jsx`)

Replaces the Task 4 placeholder with the full topic view.

**Files:**
- Modify: `web/src/components/TopicPanel.jsx` (replace placeholder)

**Interfaces:**
- Consumes: `api.publish/deleteTopic/createSubscription` (Task 3); props `{ project, topic, subscriptions, notify, refresh, onSelect }` from `App` (Task 4).
- Produces: none (leaf view). Selecting a child subscription calls `onSelect({ type: 'sub', name })`; deleting the topic calls `onSelect(null)`.

- [ ] **Step 1: Replace `web/src/components/TopicPanel.jsx`**

```jsx
import React, { useState } from 'react';
import * as api from '../api.js';

const emptyAttrs = [{ key: '', value: '' }];

export default function TopicPanel({ project, topic, subscriptions, notify, refresh, onSelect }) {
  const [data, setData] = useState('');
  const [attrs, setAttrs] = useState(emptyAttrs);
  const [orderingKey, setOrderingKey] = useState('');
  const [newSub, setNewSub] = useState('');
  const [busy, setBusy] = useState(false);

  const children = subscriptions.filter((s) => s.topic === topic);

  const setAttr = (i, field, v) => setAttrs((a) => a.map((row, idx) => (idx === i ? { ...row, [field]: v } : row)));
  const addAttr = () => setAttrs((a) => [...a, { key: '', value: '' }]);
  const removeAttr = (i) => setAttrs((a) => (a.length === 1 ? emptyAttrs : a.filter((_, idx) => idx !== i)));

  const prettify = () => {
    try { setData(JSON.stringify(JSON.parse(data), null, 2)); }
    catch { notify('Data is not valid JSON', 'error'); }
  };

  const doPublish = async () => {
    setBusy(true);
    try {
      const attributes = Object.fromEntries(attrs.filter((a) => a.key).map((a) => [a.key, a.value]));
      const res = await api.publish(project, topic, { data, attributes, orderingKey: orderingKey || undefined });
      notify(`Published (id ${res.messageIds?.[0] ?? '?'})`, 'success');
      setData(''); setAttrs(emptyAttrs); setOrderingKey('');
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  const doDelete = async () => {
    if (!window.confirm(`Delete topic "${topic}"? This cannot be undone.`)) return;
    try { await api.deleteTopic(project, topic); notify(`Topic ${topic} deleted`, 'success'); onSelect(null); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  };

  const doCreateSub = async (e) => {
    e.preventDefault();
    if (!newSub.trim()) return;
    try {
      await api.createSubscription(project, newSub.trim(), `projects/${project}/topics/${topic}`);
      notify(`Subscription ${newSub.trim()} created`, 'success'); setNewSub(''); refresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Topic · {topic}</h2>
        <button className="danger" onClick={doDelete}>Delete topic</button>
      </header>

      <div className="card">
        <h3>Publish message</h3>
        <label className="field">
          <span>Data</span>
          <textarea rows={6} value={data} onChange={(e) => setData(e.target.value)} placeholder="message body (text or JSON)" />
        </label>
        <button className="link" type="button" onClick={prettify}>Pretty-print JSON</button>

        <div className="attrs">
          <span>Attributes</span>
          {attrs.map((row, i) => (
            <div className="attr-row" key={i}>
              <input placeholder="key" value={row.key} onChange={(e) => setAttr(i, 'key', e.target.value)} />
              <input placeholder="value" value={row.value} onChange={(e) => setAttr(i, 'value', e.target.value)} />
              <button className="icon" type="button" onClick={() => removeAttr(i)}>✕</button>
            </div>
          ))}
          <button className="link" type="button" onClick={addAttr}>+ attribute</button>
        </div>

        <label className="field">
          <span>Ordering key (optional)</span>
          <input value={orderingKey} onChange={(e) => setOrderingKey(e.target.value)} />
        </label>

        <button className="primary" disabled={busy} onClick={doPublish}>Publish</button>
      </div>

      <div className="card">
        <h3>Subscriptions on this topic</h3>
        {children.length === 0 && <p className="muted">None yet.</p>}
        <ul className="link-list">
          {children.map((s) => (
            <li key={s.name}>
              <button className="link" onClick={() => onSelect({ type: 'sub', name: s.name })}>{s.name}</button>
            </li>
          ))}
        </ul>
        <form className="attr-row" onSubmit={doCreateSub}>
          <input placeholder="new subscription id" value={newSub} onChange={(e) => setNewSub(e.target.value)} />
          <button type="submit">Create subscription</button>
        </form>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Verify the build compiles**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 3: Manual click-through** (emulator + servers running as in Task 4 Step 7)

Select a topic → publish a JSON message (Pretty-print works, add an attribute) → success toast. Create a subscription on the topic → it appears under the topic and in the sidebar. Delete a throwaway topic → it disappears.

- [ ] **Step 4: Commit**

```bash
git add web/src/components/TopicPanel.jsx
git commit -m "feat(pubsub-console): topic view with publish, delete, and subscription management"
```

---

### Task 6: Subscription panel — peek/pull, ack/nack, purge, delete (`SubscriptionPanel.jsx`)

Replaces the Task 4 placeholder with the full subscription view. Peek is read-only (row actions hidden); Pull yields ackable messages.

**Files:**
- Modify: `web/src/components/SubscriptionPanel.jsx` (replace placeholder)

**Interfaces:**
- Consumes: `api.peek/pull/ackMessages/nackMessages/purge/deleteSubscription` (Task 3); props `{ project, sub, notify, refresh, onCleared }` from `App` (Task 4).
- Produces: none (leaf view). Deleting the subscription calls `onCleared()`.

- [ ] **Step 1: Replace `web/src/components/SubscriptionPanel.jsx`**

```jsx
import React, { useState } from 'react';
import * as api from '../api.js';

const isJson = (s) => { try { JSON.parse(s); return true; } catch { return false; } };

export default function SubscriptionPanel({ project, sub, notify, refresh, onCleared }) {
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState(null);            // 'peek' | 'pull' | null
  const [selected, setSelected] = useState(new Set());
  const [maxMessages, setMaxMessages] = useState(10);
  const [busy, setBusy] = useState(false);

  const load = async (which) => {
    setBusy(true);
    try {
      const fn = which === 'peek' ? api.peek : api.pull;
      const res = await fn(project, sub, Number(maxMessages));
      setMessages(res.messages || []);
      setMode(which);
      setSelected(new Set());
      notify(`${which === 'peek' ? 'Peeked' : 'Pulled'} ${res.messages?.length || 0} message(s)`, 'info');
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  const toggle = (ackId) => setSelected((s) => {
    const n = new Set(s); n.has(ackId) ? n.delete(ackId) : n.add(ackId); return n;
  });

  const doAck = async (ackIds) => {
    try {
      await api.ackMessages(project, sub, ackIds);
      notify(`Acked ${ackIds.length} message(s) — deleted`, 'success');
      setMessages((m) => m.filter((x) => !ackIds.includes(x.ackId)));
      setSelected(new Set());
    } catch (e) { notify(e.message, 'error'); }
  };

  const doNack = async (ackIds) => {
    try {
      await api.nackMessages(project, sub, ackIds);
      notify(`Nacked ${ackIds.length} message(s) — requeued`, 'info');
      setMessages((m) => m.filter((x) => !ackIds.includes(x.ackId)));
    } catch (e) { notify(e.message, 'error'); }
  };

  const doPurge = async () => {
    if (!window.confirm(`Purge subscription "${sub}"? Drops all undelivered messages.`)) return;
    try { await api.purge(project, sub); notify(`Purged ${sub}`, 'success'); setMessages([]); setMode(null); }
    catch (e) { notify(e.message, 'error'); }
  };

  const doDelete = async () => {
    if (!window.confirm(`Delete subscription "${sub}"?`)) return;
    try { await api.deleteSubscription(project, sub); notify(`Deleted ${sub}`, 'success'); onCleared(); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  };

  const ackable = mode === 'pull';

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Subscription · {sub}</h2>
        <div className="actions">
          <button className="danger" onClick={doPurge}>Purge</button>
          <button className="danger" onClick={doDelete}>Delete sub</button>
        </div>
      </header>

      <div className="toolbar">
        <label>Max <input type="number" min="1" max="100" value={maxMessages} onChange={(e) => setMaxMessages(e.target.value)} /></label>
        <button disabled={busy} onClick={() => load('peek')}>Peek (non-destructive)</button>
        <button disabled={busy} onClick={() => load('pull')}>Pull (consume)</button>
        {ackable && selected.size > 0 && (
          <button className="primary" onClick={() => doAck([...selected])}>Ack selected ({selected.size})</button>
        )}
      </div>

      {mode === 'peek' && (
        <p className="banner">
          Peek shows the current backlog without consuming it. The emulator exposes no exact backlog
          count — this is what a single peek returned. Use <strong>Pull</strong> to ack (delete) or nack (requeue).
        </p>
      )}

      <table className="messages">
        <thead>
          <tr>
            {ackable && <th></th>}
            <th>messageId</th><th>publishTime</th><th>orderingKey</th><th>attributes</th><th>data</th>
            {ackable && <th></th>}
          </tr>
        </thead>
        <tbody>
          {messages.length === 0 && (
            <tr><td colSpan={ackable ? 7 : 5} className="muted">No messages loaded. Peek or Pull to view.</td></tr>
          )}
          {messages.map((m) => (
            <tr key={m.ackId}>
              {ackable && <td><input type="checkbox" checked={selected.has(m.ackId)} onChange={() => toggle(m.ackId)} /></td>}
              <td className="mono">{m.messageId}</td>
              <td className="mono">{m.publishTime}</td>
              <td className="mono">{m.orderingKey}</td>
              <td>{Object.entries(m.attributes).map(([k, v]) => <span className="chip" key={k}>{k}={v}</span>)}</td>
              <td><pre className={isJson(m.data) ? 'json' : ''}>{m.data}</pre></td>
              {ackable && (
                <td className="row-actions">
                  <button title="Acknowledge = delete" onClick={() => doAck([m.ackId])}>Ack</button>
                  <button title="Nack = requeue" onClick={() => doNack([m.ackId])}>Nack</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
```

- [ ] **Step 2: Verify the build compiles**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 3: Manual click-through** (emulator + servers running as in Task 4 Step 7)

Publish 2–3 messages to a topic (Task 5). Select its subscription → **Peek**: rows appear, no ack/nack buttons, banner shown. Peek again → same messages still present (backlog unchanged). **Pull**: rows appear with checkboxes + Ack/Nack. Ack one → toast, row removed. Pull again → the acked one is gone; Nack another → it returns on the next Pull. **Purge** → confirm → table clears and a later Pull shows nothing.

- [ ] **Step 4: Commit**

```bash
git add web/src/components/SubscriptionPanel.jsx
git commit -m "feat(pubsub-console): subscription view with peek, pull, ack/nack, purge, delete"
```

---

### Task 7: Dockerfile, GitHub Actions publish workflow, README, end-to-end smoke

Package the app as the publishable open-source image, add CI that pushes to Docker Hub, and prove the whole chain works inside the container against a real emulator.

**Files:**
- Create: `Dockerfile`
- Create: `.dockerignore`
- Create: `.github/workflows/docker-publish.yml`
- Create: `README.md`

(`.gitignore` and `LICENSE` already exist at the repo root.)

**Interfaces:**
- Consumes: the full app (Tasks 1–6).
- Produces: the image `indritvaka/pubsub-emulator-console:main` (built by GitHub Actions on push to `main`; locally buildable with `docker build -t pubsub-emulator-console:local .`).

- [ ] **Step 1: Create `.dockerignore`**

```
node_modules
dist
*.test.js
.git
.github
docs
```

- [ ] **Step 2: Create `Dockerfile`**

```dockerfile
# syntax=docker/dockerfile:1

# ---- build stage: compile the SPA ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.js ./
COPY web ./web
RUN npm run build

# ---- runtime stage: express serving dist + /api proxy ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8680
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=build /app/dist ./dist
EXPOSE 8680
CMD ["node", "server/index.js"]
```

- [ ] **Step 3: Create `.github/workflows/docker-publish.yml`**

```yaml
name: docker-publish

on:
  push:
    branches: [main]
    tags: ['*']
  workflow_dispatch:

permissions:
  contents: read

jobs:
  test-and-publish:
    runs-on: ubuntu-latest
    environment: prod
    env:
      DOCKERHUB_USERNAME: ${{ vars.DOCKERHUB_USERNAME || secrets.DOCKERHUB_USERNAME }}
      DOCKERHUB_TOKEN: ${{ secrets.DOCKERHUB_TOKEN }}
    steps:
      - uses: actions/checkout@v5

      - uses: actions/setup-node@v5
        with:
          node-version: '24'
          cache: npm

      - run: npm ci
      - run: npm test

      - name: Validate Docker Hub credentials
        run: |
          test -n "$DOCKERHUB_USERNAME" || { echo "Missing DOCKERHUB_USERNAME. Set it as a repository/environment variable or secret."; exit 1; }
          test -n "$DOCKERHUB_TOKEN" || { echo "Missing DOCKERHUB_TOKEN. Set it as a repository/environment secret."; exit 1; }

      - name: Determine image tag
        id: image_tag
        run: |
          if [ "$GITHUB_REF_TYPE" = "branch" ]; then
            IMAGE_TAG="$GITHUB_REF_NAME"
          elif [ "$GITHUB_REF_TYPE" = "tag" ]; then
            IMAGE_TAG=$(printf '%s' "$GITHUB_REF_NAME" | tr '/' '-')
          else
            echo "Unsupported ref type: $GITHUB_REF_TYPE"
            exit 1
          fi

          test -n "$IMAGE_TAG" || { echo "Resolved empty Docker image tag."; exit 1; }
          echo "value=$IMAGE_TAG" >> "$GITHUB_OUTPUT"

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to Docker Hub
        uses: docker/login-action@v3
        with:
          username: ${{ env.DOCKERHUB_USERNAME }}
          password: ${{ env.DOCKERHUB_TOKEN }}

      - name: Build and push
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: indritvaka/pubsub-emulator-console:${{ steps.image_tag.outputs.value }}
```

Note: this requires two repo secrets — `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access token). Document that in the README (Step 6).

- [ ] **Step 4: Build the image**

Run: `docker build -t pubsub-emulator-console:local .` (from the repo root)
Expected: build succeeds through both stages.

- [ ] **Step 5: End-to-end smoke against a real emulator**

```bash
docker network create psc-smoke || true
docker run -d --name psc-emu --network psc-smoke \
  gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators \
  gcloud beta emulators pubsub start --host-port=0.0.0.0:8086 --project=teo-local
docker run -d --name psc-ui --network psc-smoke -p 8680:8680 \
  -e PUBSUB_EMULATOR_HOST=psc-emu:8086 -e GCP_PROJECT_IDS=teo-local \
  pubsub-emulator-console:local

# wait for readiness, then exercise the API the SPA uses:
sleep 5
curl -s http://localhost:8680/api/projects                                   # {"projects":["teo-local"]}
curl -s -X PUT http://localhost:8680/api/projects/teo-local/topics/smoke
curl -s -X PUT -H 'Content-Type: application/json' \
  -d '{"topic":"projects/teo-local/topics/smoke"}' \
  http://localhost:8680/api/projects/teo-local/subscriptions/smoke
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"data":"{\"hi\":1}","attributes":{"src":"smoke"}}' \
  http://localhost:8680/api/projects/teo-local/topics/smoke/publish          # {"messageIds":["..."]}
curl -s -X POST -H 'Content-Type: application/json' -d '{"maxMessages":10}' \
  http://localhost:8680/api/projects/teo-local/subscriptions/smoke/peek      # message present, data decoded
curl -s -X POST -H 'Content-Type: application/json' -d '{"maxMessages":10}' \
  http://localhost:8680/api/projects/teo-local/subscriptions/smoke/peek      # STILL present (backlog unchanged)
curl -s -X POST http://localhost:8680/api/projects/teo-local/subscriptions/smoke/purge
curl -s -X POST -H 'Content-Type: application/json' -d '{"maxMessages":10}' \
  http://localhost:8680/api/projects/teo-local/subscriptions/smoke/pull      # {"messages":[]} after purge
```
Expected: outputs match the inline comments (peek is repeatable and non-destructive; purge empties the backlog). Also open http://localhost:8680 and confirm the SPA loads and shows the `smoke` topic.

Cleanup: `docker rm -f psc-ui psc-emu && docker network rm psc-smoke`

- [ ] **Step 6: Create `README.md`**

````markdown
# pubsub-emulator-console

A single-container web console for a Google Pub/Sub **emulator**. Publish, peek
(non-destructive), pull, ack (delete) / nack (requeue), purge, and manage topics
and subscriptions. Built for local development — no auth, localhost only.

MIT-licensed. Contributions welcome.

## Run

```bash
docker run -d -p 8680:8680 \
  -e PUBSUB_EMULATOR_HOST=<emulator-host>:8086 \
  -e GCP_PROJECT_IDS=teo-local \
  indritvaka/pubsub-emulator-console:main
```

Open http://localhost:8680.

## Configuration

| Var | Default | Meaning |
|---|---|---|
| `PUBSUB_EMULATOR_HOST` | `localhost:8086` | `host:port` of the emulator |
| `GCP_PROJECT_IDS` | (required) | comma-separated project ids to show |
| `PORT` | `8680` | port the console listens on |

## Limitation

The emulator does not expose exact backlog/undelivered counts (a Cloud
Monitoring metric, absent locally). The console shows the count of messages a
**peek/pull** returned, never a fabricated "N in backlog" badge.

## Develop

```bash
npm install
npm test                 # vitest: emulator client, api router, browser api client
PUBSUB_EMULATOR_HOST=localhost:8086 GCP_PROJECT_IDS=teo-local npm run dev:server
npm run dev:web          # vite dev server on :5173, proxies /api to :8680
```

## Publish to Docker Hub

CI (`.github/workflows/docker-publish.yml`) runs the tests, then builds and
pushes `indritvaka/pubsub-emulator-console:main` on every push to `main`. It
needs two repository secrets:

- `DOCKERHUB_USERNAME` — your Docker Hub username (`indritvaka`)
- `DOCKERHUB_TOKEN` — a Docker Hub access token (Account Settings → Security)

To publish manually instead:

```bash
docker build -t indritvaka/pubsub-emulator-console:main .
docker push indritvaka/pubsub-emulator-console:main
```
````

- [ ] **Step 7: Commit**

```bash
git add Dockerfile .dockerignore .github/workflows/docker-publish.yml README.md
git commit -m "feat(pubsub-console): dockerfile, github actions publish, and README"
```

---

### Task 8: Wire the console into the teo reno local stack

Swap the read-only `echocode` UI for the new console in the reno repo. This task lives in a **different repository**.

**Files:**
- Modify: `/home/indrit-vaka/projects/reno/teo/teo-81207-dataflow-routing-pipeline/docker-compose.yaml` (the `teo-pubsub-ui` service)
- Modify: `/home/indrit-vaka/projects/reno/teo/teo-81207-dataflow-routing-pipeline/.env.example`
- Modify: `/home/indrit-vaka/projects/reno/teo/teo-81207-dataflow-routing-pipeline/local-dev/LOCAL_DEV_README.md`

**Interfaces:**
- Consumes: the published image `indritvaka/pubsub-emulator-console:main` (Task 7).
- Produces: none.

- [ ] **Step 1: Replace the `teo-pubsub-ui` service** in `docker-compose.yaml`

Find the existing block:

```yaml
  teo-pubsub-ui:
    image: echocode/gcp-pubsub-emulator-ui:latest
    container_name: teo-pubsub-ui
    depends_on:
      teo-pubsub:
        condition: service_healthy
    ports:
      - "${PUBSUB_UI_PORT:-8680}:8680"
    environment:
      PUBSUB_EMULATOR_HOST: teo-pubsub:8086
      GCP_PROJECT_IDS: teo-local
    networks:
      - teo-local-network
```

Replace it with:

```yaml
  teo-pubsub-ui:
    image: ${PUBSUB_UI_IMAGE:-indritvaka/pubsub-emulator-console:main}
    container_name: teo-pubsub-ui
    depends_on:
      teo-pubsub:
        condition: service_healthy
    ports:
      - "${PUBSUB_UI_PORT:-8680}:8680"
    environment:
      PUBSUB_EMULATOR_HOST: teo-pubsub:8086
      GCP_PROJECT_IDS: teo-local
    networks:
      - teo-local-network
```

(The env var names are unchanged, so this is a drop-in swap. `PUBSUB_UI_IMAGE` lets you pin a different tag locally.)

- [ ] **Step 2: Document `PUBSUB_UI_IMAGE`** in `.env.example`

Add near the other Pub/Sub UI settings:

```env
# Pub/Sub console image (override to pin a tag or a locally-built image)
PUBSUB_UI_IMAGE=indritvaka/pubsub-emulator-console:main
```

- [ ] **Step 3: Update `local-dev/LOCAL_DEV_README.md`**

Find any description of the Pub/Sub UI (the `echocode` image / port 8680) and replace it with a short note that the stack now runs `indritvaka/pubsub-emulator-console` at http://localhost:8680, with publish / peek / pull / ack / nack / purge and topic-subscription management. Keep surrounding wording/style intact.

- [ ] **Step 4: Verify the swapped stack end-to-end**

Run (from `.../teo-81207-dataflow-routing-pipeline`):
```bash
docker compose pull teo-pubsub-ui
docker compose up -d teo-pubsub teo-pubsub-ui
```
Open http://localhost:8680 → the new console loads, project `teo-local` present. Create topic `messages` + subscription `messages`, publish a message, peek it. Then `docker compose down` (or continue with the normal stack).

- [ ] **Step 5: Commit** (in the reno repo, on a feature branch — do not commit to `develop` directly)

```bash
cd /home/indrit-vaka/projects/reno/teo/teo-81207-dataflow-routing-pipeline
git add docker-compose.yaml .env.example local-dev/LOCAL_DEV_README.md
git commit -m "feat(local-dev): use pubsub-emulator-console for the local Pub/Sub UI"
```

---

## Self-Review

**Spec coverage:**
- Publish → Task 5 (UI) + Task 1 (`publish`) + Task 2 (route). ✓
- Peek (non-destructive) → Task 1 (`peek` = pull+nack), Task 6 (read-only view + banner). ✓
- Pull / ack (delete) / nack (requeue) → Task 1, Task 6. ✓
- Purge (seek-now) → Task 1 (`purge`), Task 6. ✓
- Manage topics & subscriptions (create/delete, topic→sub view) → Task 4 (create topic), Task 5 (delete topic, create sub, child list), Task 6 (delete sub). ✓
- Backend proxy + CORS rationale + config env → Task 2, Task 7. ✓
- Backlog-count limitation surfaced honestly → Task 6 banner, Task 7 README. ✓
- Testing (Vitest client/router/api mapping; smoke checklist) → Tasks 1, 2, 3, 7. ✓
- Packaging as a standalone MIT repo with GitHub Actions → Docker Hub → Task 7. ✓
- Consumer wiring (replace echocode, keep port 8680, env names) → Task 8. ✓

**Placeholder scan:** Task 4 intentionally creates two placeholder components so the build compiles; they are fully replaced in Tasks 5–6 (noted inline). No "TBD"/"add error handling"/vague steps remain; every code step shows complete code.

**Type consistency:** message shape `{ ackId, messageId, publishTime, orderingKey, attributes, data }` is produced by `pubsub.js` `decode()` (Task 1), passed through unchanged by routes (Task 2) and `api.js` (Task 3), and consumed by `SubscriptionPanel` (Task 6). `selection = { type, name }`, `topics: string[]`, `subscriptions: [{name, topic}]`, `toast: {id, message, kind}`, and the `notify`/`refresh` signatures match between `App` (Task 4) and the panels (Tasks 5–6). API function names (`ackMessages`, `nackMessages`, `getSubscriptions`, etc.) are identical across definition (Task 3) and use (Tasks 4–6).
