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
