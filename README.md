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
