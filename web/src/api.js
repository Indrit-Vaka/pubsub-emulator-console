const json = async (res) => {
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(data.error?.message || data.message || `HTTP ${res.status}`);
  return data;
};

const post = (url, body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  }).then(json);

const base = (p) => `/api/projects/${p}`;

export const getProjects = () => fetch('/api/projects').then(json).then((d) => d.projects || []);

export const getTopics = (p) => fetch(`${base(p)}/topics`).then(json).then((d) => d.topics || []);
export const createTopic = (p, id) => fetch(`${base(p)}/topics/${id}`, { method: 'PUT' }).then(json);
export const deleteTopic = (p, id) => fetch(`${base(p)}/topics/${id}`, { method: 'DELETE' }).then(json);

export const getSubscriptions = (p) => fetch(`${base(p)}/subscriptions`).then(json).then((d) => d.subscriptions || []);
export const createSubscription = (p, id, topic) =>
  fetch(`${base(p)}/subscriptions/${id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic }),
  }).then(json);
export const deleteSubscription = (p, id) => fetch(`${base(p)}/subscriptions/${id}`, { method: 'DELETE' }).then(json);

export const publish = (p, topicId, payload) => post(`${base(p)}/topics/${topicId}/publish`, payload);
export const peek = (p, subId, maxMessages) => post(`${base(p)}/subscriptions/${subId}/peek`, { maxMessages });
export const pull = (p, subId, maxMessages) => post(`${base(p)}/subscriptions/${subId}/pull`, { maxMessages });
export const ackMessages = (p, subId, ackIds) => post(`${base(p)}/subscriptions/${subId}/ack`, { ackIds });
export const nackMessages = (p, subId, ackIds) => post(`${base(p)}/subscriptions/${subId}/nack`, { ackIds });
export const purge = (p, subId) => post(`${base(p)}/subscriptions/${subId}/purge`);
