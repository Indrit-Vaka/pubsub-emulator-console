# pubsub-emulator-console

A single-container web console for a Google Pub/Sub **emulator**. Publish, peek
(non-destructive), pull, ack (delete) / nack (requeue), purge, and manage topics
and subscriptions. Built for local development — no auth, localhost only.

MIT-licensed. Contributions welcome.

## Run

```bash
docker run -d -p 127.0.0.1:8680:8680 \
  -e PUBSUB_EMULATOR_HOST=<emulator-host>:8086 \
  -e GCP_PROJECT_IDS=teo-local \
  indritvaka/pubsub-emulator-console:main
```

Open http://localhost:8680.

> **Bind to loopback.** This console has **no authentication** and can delete
> topics/subscriptions and purge backlogs, so keep it off public interfaces.
> The example binds to `127.0.0.1` on purpose — a plain `-p 8680:8680` publishes
> on `0.0.0.0` (all interfaces). In Docker Compose, put it on an internal network
> or map `127.0.0.1:8680:8680`.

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
PUBSUB_EMULATOR_HOST=localhost:8086 GCP_PROJECT_IDS=teo-local npm run dev:server
npm run dev:web          # vite dev server on :5173, proxies /api to :8680
```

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
