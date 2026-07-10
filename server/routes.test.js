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
