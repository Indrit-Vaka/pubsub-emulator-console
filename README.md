# pubsub-emulator-console

A single-container web console for a Google Pub/Sub **emulator**. Publish, peek
(non-destructive), pull, ack (delete) / nack (requeue), purge, and manage topics
and subscriptions. Built for local development — no auth, localhost only.

Built by [Indrit Vaka](https://indritvaka.com). MIT-licensed. Contributions welcome.

## Ports

| What             | Port     |                                                |
|------------------|----------|------------------------------------------------|
| Console UI       | **8680** | `http://localhost:8680` — override with `PORT` |
| Pub/Sub emulator | **8086** | not Google's default 8085 — see below          |

The console listens on **8680**.

**Why the emulator is on 8086 rather than Google's documented default of 8085:**
`gcloud` already uses 8085 itself — `gcloud auth login` starts a local callback
server on that port to complete the browser sign-in flow. An emulator sitting on
8085 clashes with it, so everything in this repo defaults to **8086** instead. If
you do run the emulator on 8085, just point the console at it:
`PUBSUB_EMULATOR_HOST=localhost:8085`.

## Why this exists

This project was built because the existing Pub/Sub emulator UI tools were too
limited for real local-development workflows. The tools I tried mostly offered
only a **view** of topics/subscriptions and message state, without the actions
needed to actually work with the emulator during development.

The biggest gaps were:

- no non-destructive **peek**
- no direct **pull** workflow
- no **purge** option for subscription backlogs
- no easy **delete subscription** flow
- no quick **create topic** flow
- limited or missing topic/subscription management beyond basic viewing

This console exists to make those common emulator tasks available from a simple
browser UI.

## Features

- Publish messages to topics
- Peek messages non-destructively
- Pull messages from subscriptions
- Ack messages
- Nack / requeue messages
- Bulk-select messages (select-all) to ack or nack in one click
- Copy a message body to the clipboard
- "Quick use" a pulled message to pre-fill the publish form on its topic
- Keep an unsent publish draft per topic, so a half-written message (data,
  attributes, ordering key) survives navigating away, or a page reload
- "Keep values after publishing" to resend the same message without retyping it
- Purge subscription backlogs
- Create and delete topics
- Create and delete subscriptions
- View topic → subscription relationships

## Screenshots

Topic view — compose a message with attributes and an ordering key, keep the
values to resend, and see the subscriptions attached to the topic:

![Topic view: publish form holding a JSON body, a source=checkout attribute, an ordering key, and the "Keep values after publishing" option, above the list of subscriptions on the topic](docs/screenshots/topic-view.png)

Subscription view — peek or pull, then ack, nack or purge; select rows to act on
them in bulk, or copy and "quick use" a single message:

![Subscription view: four pulled messages listed by id, publish time, ordering key, attributes and data, all selected, with "Ack selected" and "Nack selected" bulk actions and per-row Copy and Quick use links](docs/screenshots/subscription-view.png)

## Run

```bash
docker run -d -p 127.0.0.1:8680:8680 \
  -e PUBSUB_EMULATOR_HOST=<emulator-host>:8086 \
  -e GCP_PROJECT_IDS=local-dev \
  indritvaka/pubsub-emulator-console:latest
```

Open http://localhost:8680.

> **Bind to loopback.** This console has **no authentication** and can delete
> topics/subscriptions and purge backlogs, so keep it off public interfaces.
> The example binds to `127.0.0.1` on purpose — a plain `-p 8680:8680` publishes
> on `0.0.0.0` (all interfaces). In Docker Compose, put it on an internal network
> or map `127.0.0.1:8680:8680`.

### Docker Compose example

If you are running the emulator and the console together in Docker Compose, the
console should point to the emulator by **service name** (`pubsub-emulator:8086` in
this example), not `localhost:8086`.

```yaml
services:
  # ---------------------------------------------------------------------------
  # Pub/Sub emulator — local development project
  # ---------------------------------------------------------------------------
  pubsub-emulator:
    image: gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators
    container_name: pubsub-emulator
    ports:
      - "8086:8086"
    environment:
      CLOUDSDK_CORE_DISABLE_FILE_LOGGING: "true"
    command: >
      gcloud beta emulators pubsub start
      --host-port=0.0.0.0:8086
      --project=local-dev
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost:8086 || exit 1"]
      interval: 5s
      timeout: 3s
      retries: 12
      start_period: 10s
    networks:
      - pubsub-network

  # ---------------------------------------------------------------------------
  # Pub/Sub console — full-featured web UI at http://localhost:8680
  # (publish, peek, pull, ack/nack, purge, manage topics & subscriptions).
  # Image: github.com -> Docker Hub indritvaka/pubsub-emulator-console.
  # Bound to 127.0.0.1: the console is unauthenticated and can delete/purge,
  # so it must not be exposed beyond the local host.
  # ---------------------------------------------------------------------------
  pubsub-console:
    image: ${PUBSUB_UI_IMAGE:-indritvaka/pubsub-emulator-console:latest}
    container_name: pubsub-console
    depends_on:
      pubsub-emulator:
        condition: service_healthy
    ports:
      - "127.0.0.1:${PUBSUB_UI_PORT:-8680}:8680"
    environment:
      PUBSUB_EMULATOR_HOST: pubsub-emulator:8086
      GCP_PROJECT_IDS: local-dev
    networks:
      - pubsub-network

networks:
  pubsub-network:
```

Notes:

- `PUBSUB_EMULATOR_HOST` is `pubsub-emulator:8086` because that is the emulator
  container's hostname on the Compose network.
- `GCP_PROJECT_IDS` is set to `local-dev` to match the emulator's configured
  project.
- `PUBSUB_UI_IMAGE` lets you pin a different tag. `latest` is the most recent
  tagged release, `vX.Y.Z` pins one exactly (for example
  `indritvaka/pubsub-emulator-console:v0.3.0`), and `main` tracks the tip of the
  default branch.
- `PUBSUB_UI_PORT` lets you override the host port while still keeping the
  container bound to `127.0.0.1`.

## Configuration

| Var | Default | Meaning |
|---|---|---|
| `PUBSUB_EMULATOR_HOST` | `localhost:8086` | `host:port` of the emulator |
| `GCP_PROJECT_IDS` | (required) | comma-separated project ids to show |
| `PORT` | `8680` | port the console listens on |

## Limitations

The emulator does not expose exact backlog/undelivered counts (a Cloud
Monitoring metric, absent locally). The console shows the count of messages a
**peek/pull** returned, never a fabricated "N in backlog" badge.

Ordering keys are passed through and displayed faithfully, but subscriptions
created here are not made ordering-enabled, so ordered delivery is not
guaranteed for console-created subscriptions.

## Develop

Use a current maintained Node release (the repo CI/container image uses Node
24).

```bash
npm install
npm test                 # vitest: emulator client, api router, browser api client
PUBSUB_EMULATOR_HOST=localhost:8086 GCP_PROJECT_IDS=local-dev npm run dev:server
npm run dev:web          # vite dev server on :5173, proxies /api to :8680
```

To seed a running emulator with a few demo topics/subscriptions:

```bash
PUBSUB_EMULATOR_HOST=localhost:8086 PROJECT=local-dev npm run seed
```

### Local stack with Docker Compose (build from source)

`docker-compose.yml` in this repo runs the Pub/Sub emulator alongside the console
**built from source**, so you can exercise your changes end to end:

```bash
# emulator + console, built from source, at http://localhost:8680
docker compose up --build

# same, but also seed demo topics/subscriptions so the console has data
docker compose --profile seed up --build
```

Both ports are overridable without editing the compose file — copy `.env.example`
to `.env` and set `CONSOLE_PORT` / `PUBSUB_EMULATOR_PORT`.

(This is separate from the deployment Compose example above, which pulls the
published image instead of building locally.)

## Author

Created and maintained by **Indrit Vaka** — [indritvaka.com](https://indritvaka.com).

## Publish to Docker Hub

CI (`.github/workflows/docker-publish.yml`) runs the tests, then builds and
pushes `indritvaka/pubsub-emulator-console:main` on every push to `main`. On
Git tag pushes, it publishes both the matching Docker tag and `latest` (for
example, `v1.2.3` → `indritvaka/pubsub-emulator-console:v1.2.3` and
`indritvaka/pubsub-emulator-console:latest`). The job targets the `prod`
GitHub environment and expects:

- `DOCKERHUB_USERNAME` — your Docker Hub username (`indritvaka`), stored as an
  environment/repository variable or secret
- `DOCKERHUB_TOKEN` — a Docker Hub personal access token (Account Settings →
  Personal access tokens), stored as an environment/repository secret. It needs
  **Read, Write, Delete** scope, not just Read & Write — see below.

On `main` the same job also pushes [`DOCKERHUB.md`](DOCKERHUB.md) to the Docker
Hub repository page as its overview text, so the listing can no longer drift from
the repo. That step runs last, after the image push, so a failure to update the
description cannot block a release.

Updating the description goes through the Docker Hub API (`hub.docker.com`),
which is a different service from the registry that `docker push` talks to, and
it demands a broader token. A `Read & Write` token pushes images fine but is
rejected here: the log shows `Acquiring token` succeeding and then the `PATCH`
returning **403 Forbidden**. The fix is a token with `Read, Write, Delete`.

To publish manually instead:

```bash
docker build -t indritvaka/pubsub-emulator-console:main .
docker push indritvaka/pubsub-emulator-console:main

# versioned release example
docker build -t indritvaka/pubsub-emulator-console:v1.2.3 .
docker push indritvaka/pubsub-emulator-console:v1.2.3
```

## Docker Hub listing content

The Docker Hub page's overview text lives in [`DOCKERHUB.md`](DOCKERHUB.md) and is
pushed automatically by CI on every push to `main` — edit that file rather than
the Docker Hub web form, or the next CI run will overwrite your edit. It uses
absolute image URLs because Docker Hub does not resolve repository-relative
paths.

Fields that CI does not manage, to set once by hand on the repository page:

- **Category** — Developer Tools
- **Suggested tags / keywords** — `google-pubsub`, `pubsub`, `emulator`,
  `developer-tools`, `local-development`, `testing`, `react`, `express`

