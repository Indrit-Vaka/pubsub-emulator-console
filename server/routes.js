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
