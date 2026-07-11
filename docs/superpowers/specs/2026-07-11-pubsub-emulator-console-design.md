# Pub/Sub Emulator Console — Design

**Date:** 2026-07-11
**Status:** Approved (pending spec review)
**Home repo:** standalone open-source repo `pubsub-emulator-console` (app at repo root), MIT-licensed
**Published as:** `indritvaka/pubsub-emulator-console:main` plus matching Git tags (Docker Hub), via GitHub Actions

## Problem

The teo dataflow local-dev stack ships an off-the-shelf Pub/Sub emulator UI
(`echocode/gcp-pubsub-emulator-ui`) that is largely read-only. Developers cannot
comfortably publish test messages, non-destructively inspect a subscription
backlog, acknowledge/requeue individual messages, purge a subscription, or
manage topics/subscriptions from the browser. Today those actions require
shelling into containers and hand-rolling `curl` calls against the emulator REST
API.

We want a purpose-built local Pub/Sub **console** with full CRUD + message
operations, packaged as a reusable Docker image (not teo-specific) and published
to Docker Hub so any project's local stack can consume it.

## Goals

- One self-contained container: serves the UI **and** proxies the emulator.
- Message operations: **publish**, **peek** (non-destructive), **pull** (consume),
  **ack** (= delete a message), **nack** (= requeue), **purge** (drop backlog).
- Resource management: create/delete **topics** and **subscriptions**, view the
  topic → subscription relationship.
- Reusable + generic: no teo-specific naming; configured entirely by env.
- Standalone MIT-licensed repo; GitHub Actions builds/pushes the image to Docker Hub.

## Non-Goals

- Authentication / multi-user access control. It is a localhost dev tool and
  binds to the local docker network only.
- Production Pub/Sub (real GCP) support. Target is the **emulator** REST API.
- Exact live backlog/undelivered-count metrics — the emulator does not expose
  them (see Limitations).

## Architecture

Single container, multi-stage `node:24-alpine` image.

```
Browser ──HTTP──▶ Express (:8680)
                    ├── serves the built React SPA (static files)
                    └── /api/* ──▶ Pub/Sub emulator REST (PUBSUB_EMULATOR_HOST)
```

- **Stage 1 (build):** `vite build` compiles the React SPA to static assets.
- **Stage 2 (runtime):** Node/Express serves the static bundle and exposes a
  thin `/api/*` proxy to the emulator.

The backend exists for two reasons:

1. **CORS** — the emulator serves no CORS headers, so a browser-only page cannot
   reliably issue the `POST` calls (`pull`, `acknowledge`, `seek`). The proxy is
   same-origin with the SPA.
2. **Semantics the raw API lacks** — notably a true non-destructive **peek**
   (`pull` immediately followed by `modifyAckDeadline: 0`), and convenience
   shaping of request/response payloads (base64 encode/decode of message data).

### Configuration (env)

| Var | Default | Meaning |
|---|---|---|
| `PUBSUB_EMULATOR_HOST` | `localhost:8086` | `host:port` of the emulator |
| `GCP_PROJECT_IDS` | `` (required) | comma-separated project ids shown in the UI |
| `PORT` | `8680` | port Express listens on |

Same env var names as the current `echocode` service, so the compose swap is
drop-in.

## Component: Backend API (`server/`)

Thin wrappers over the emulator `/v1` REST API. All paths are relative to the
selected `projects/{projectId}`.

| Endpoint | Method | Emulator action |
|---|---|---|
| `/api/projects` | GET | list from `GCP_PROJECT_IDS` |
| `/api/topics` | GET | `topics.list` |
| `/api/topics/:id` | PUT | `topics.create` |
| `/api/topics/:id` | DELETE | `topics.delete` |
| `/api/subscriptions` | GET | `subscriptions.list` (includes `topic`) |
| `/api/subscriptions/:id` | PUT | `subscriptions.create` (body: `{ topic }`) |
| `/api/subscriptions/:id` | DELETE | `subscriptions.delete` |
| `/api/topics/:id/publish` | POST | `topics.publish` — body `{ data, attributes, orderingKey }`; server base64-encodes `data` |
| `/api/subscriptions/:id/peek` | POST | `pull` then `modifyAckDeadline: 0` on returned ackIds (non-destructive) |
| `/api/subscriptions/:id/pull` | POST | `pull` — returns messages **with** ackIds |
| `/api/subscriptions/:id/ack` | POST | `acknowledge` — body `{ ackIds }` (this is "delete message(s)") |
| `/api/subscriptions/:id/nack` | POST | `modifyAckDeadline: 0` — body `{ ackIds }` (requeue) |
| `/api/subscriptions/:id/purge` | POST | `seek` to `time: now` (drop backlog) |

Behavior:

- The proxy forwards the emulator's HTTP status and error body on failure so the
  UI can surface a meaningful toast.
- `data` is transported as UTF-8 text in the API and base64-encoded/decoded at
  the proxy boundary (the emulator wire format is base64).
- Peek pulls up to N messages (default 10, `maxMessages` param) with
  `returnImmediately: true`, then immediately nacks every returned ackId so the
  backlog is unchanged.

## Component: Frontend SPA (`web/`, React + Vite)

- **Left sidebar:** project selector (from `/api/projects`) → topics list →
  subscriptions list (grouped under their topic).
- **Topic view:**
  - Create / delete topic (delete behind a confirm dialog).
  - **Publish panel:** data textarea (with a JSON pretty-print toggle),
    repeatable attribute key/value rows, optional ordering key, Publish button.
  - Lists child subscriptions with a link to each subscription view.
- **Subscription view:**
  - Create subscription (choose parent topic) / delete (confirm).
  - **Peek** (non-destructive) and **Pull** (consume) buttons, with a
    `maxMessages` control.
  - Message table: `messageId`, `publishTime`, `orderingKey`, attributes
    (chips), and expandable `data` (pretty-printed if JSON).
  - Per-row actions: **Ack (delete)** and **Nack (requeue)**; checkbox
    selection with **bulk ack**.
  - **Purge** button (seek-to-now) behind a confirm dialog.
- Toasts for success/error surfaced from proxy responses.
- Destructive actions (delete topic/sub, purge) always require confirmation.

## Error Handling

- Proxy: any non-2xx from the emulator is relayed with its status code and body;
  network failures to the emulator return `502` with a clear message.
- UI: every action shows a success or error toast; the error toast includes the
  emulator's message where available.
- Confirm dialogs gate all irreversible actions.

## Limitations (documented in the UI + README)

- **No exact backlog counts.** The emulator does not report
  `num_undelivered_messages` on the subscription resource (it is a Cloud
  Monitoring metric, absent locally). The UI shows the count of messages
  **peeked/pulled** in the current action, labelled as such — never a false
  "N in backlog" badge.
- Peek is best-effort: it reflects whatever the emulator returns for a
  `returnImmediately` pull at that moment, then restores the backlog via nack.

## Testing

- **Backend unit tests (Vitest):** each `/api/*` endpoint tested with the
  emulator `fetch` mocked, asserting correct upstream URL/method/body mapping.
  Highest-value cases:
  - peek = `pull` **then** `modifyAckDeadline: 0` on exactly the returned ackIds;
  - purge = `seek` with `time` set to ~now;
  - publish base64-encodes `data` and passes attributes/orderingKey through;
  - ack/nack forward the given ackIds.
  - Error passthrough: upstream 404/409 is relayed with status + body.
- **Smoke checklist (README):** against the real emulator via `docker compose up`
  — publish → peek (backlog unchanged) → pull → ack → verify gone → publish →
  purge → verify empty.

Test-driven: backend endpoints are written test-first per the TDD workflow.

## Packaging & Publishing

Standalone open-source repo (app at the repo root):

```
pubsub-emulator-console/
  LICENSE             # MIT
  Dockerfile          # multi-stage: vite build → node express runtime
  .dockerignore
  .github/workflows/
    docker-publish.yml  # test + build + push to Docker Hub
  package.json
  server/             # Express proxy
  web/                # React + Vite SPA
  README.md           # config reference + smoke checklist + build/push
```

- GitHub Actions (`docker-publish.yml`) runs `npm test`, then builds and pushes
  `indritvaka/pubsub-emulator-console:main` on push to `main`, and publishes the
  matching image tag on Git tag pushes, using `DOCKERHUB_USERNAME` /
  `DOCKERHUB_TOKEN` from GitHub repository/environment configuration.
- Also buildable/pushable manually via `docker build`/`docker push`, documented
  in the README.

## Consumer wiring (teo reno repo — separate change)

Replace the `teo-pubsub-ui` service in the reno `docker-compose.yaml`:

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

The old `echocode/gcp-pubsub-emulator-ui` service is removed; the new console
takes over port `8680` (same URL developers already use). This consumer edit
lives in the reno repo and is tracked as a follow-up to the image work.

## Open questions

None blocking.
