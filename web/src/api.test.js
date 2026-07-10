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
