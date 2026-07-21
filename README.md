# pubsub-emulator-console

A single-container web console for a Google Pub/Sub **emulator**. Publish, peek
(non-destructive), pull, ack (delete) / nack (requeue), purge, and manage topics
and subscriptions. Built for local development — no auth, localhost only.

Built by [Indrit Vaka](https://indritvaka.com). MIT-licensed. Contributions welcome.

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
- Purge subscription backlogs
- Create and delete topics
- Create and delete subscriptions
- View topic → subscription relationships

## Run

```bash
docker run -d -p 127.0.0.1:8680:8680 \
  -e PUBSUB_EMULATOR_HOST=<emulator-host>:8086 \
  -e GCP_PROJECT_IDS=local-dev \
  indritvaka/pubsub-emulator-console:main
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
    image: ${PUBSUB_UI_IMAGE:-indritvaka/pubsub-emulator-console:main}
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
- `PUBSUB_UI_IMAGE` lets you pin a different tag, such as
  `indritvaka/pubsub-emulator-console:v0.1.0`.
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

## Release recommendation

Because the project has so far been tested in a limited number of setups, the
recommended first public release is:

- **`v0.1.0`**

That version communicates that the tool is usable and open source, while still
leaving room to harden behavior across more environments before calling it
`1.0.0`.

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

`docker-compose.dev.yml` runs the Pub/Sub emulator alongside the console
**built from this repo**, so you can exercise your changes end to end:

```bash
# emulator + console, built from source, at http://localhost:8680
docker compose -f docker-compose.dev.yml up --build

# same, but also seed demo topics/subscriptions so the console has data
docker compose -f docker-compose.dev.yml --profile seed up --build
```

(This is separate from the production Compose example above, which pulls the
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
- `DOCKERHUB_TOKEN` — a Docker Hub access token (Account Settings → Security),
  stored as an environment/repository secret

To publish manually instead:

```bash
docker build -t indritvaka/pubsub-emulator-console:main .
docker push indritvaka/pubsub-emulator-console:main

# versioned release example
docker build -t indritvaka/pubsub-emulator-console:v1.2.3 .
docker push indritvaka/pubsub-emulator-console:v1.2.3
```

## Docker Hub listing content

Use the following details for the Docker Hub repository page.

### Repository description

Web console for the Google Pub/Sub emulator with publish, peek, pull, ack/nack,
purge, and topic/subscription management.

### Category

- Developer Tools

### Suggested tags / keywords

- `google-pubsub`
- `pubsub`
- `emulator`
- `developer-tools`
- `local-development`
- `testing`
- `react`
- `express`

### Repository overview

`pubsub-emulator-console` is an open-source web UI for the **Google Pub/Sub
emulator**.

It was created because the existing emulator tools were too limited for daily
development work: they mostly provided read-only visibility, but not the actual
operations developers need when testing message flows locally.

With this tool, you can:

- publish messages
- peek messages without consuming them
- pull messages for processing
- ack or nack messages
- purge a subscription backlog
- create and delete topics
- create and delete subscriptions

The container bundles a React frontend with an Express backend that serves the
UI and proxies browser requests to the emulator API. It is designed for **local
development only** and intentionally has **no authentication**, so it should be
bound to loopback or kept on an internal Docker network.

### Repository links

- Source repository: `https://github.com/Indrit-Vaka/pubsub-emulator-console`
- Issue tracker: `https://github.com/Indrit-Vaka/pubsub-emulator-console/issues`
- Documentation: `https://github.com/Indrit-Vaka/pubsub-emulator-console#readme`
- Docker image: `https://hub.docker.com/r/indritvaka/pubsub-emulator-console`

### Docker Hub image gallery placeholders

![img.png](img.png)
subscriptions
![img_1.png](img_1.png)

