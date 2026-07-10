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
