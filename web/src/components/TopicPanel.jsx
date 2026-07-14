import React, { useState, useEffect } from 'react';
import * as api from '../api.js';
import { getPref, setPref } from '../prefs.js';

const emptyAttrs = [{ key: '', value: '' }];
const KEEP_VALUES_PREF = 'pubsub-console:keep-publish-values';
const draftKeyFor = (project, topic) => `pubsub-console:publish-draft:${project}/${topic}`;

export default function TopicPanel({ project, topic, subscriptions, notify, refresh, onSelect }) {
  // Per-topic draft: restored on mount so navigating away and back (or a reload)
  // keeps the in-progress message. The panel is keyed by topic in App, so this
  // initializer re-runs for each topic.
  const draftKey = draftKeyFor(project, topic);
  const [data, setData] = useState(() => getPref(draftKey, {}).data ?? '');
  const [attrs, setAttrs] = useState(() => {
    const saved = getPref(draftKey, {}).attrs;
    return Array.isArray(saved) && saved.length ? saved : emptyAttrs;
  });
  const [orderingKey, setOrderingKey] = useState(() => getPref(draftKey, {}).orderingKey ?? '');
  const [newSub, setNewSub] = useState('');
  const [busy, setBusy] = useState(false);
  const [keepValues, setKeepValues] = useState(() => getPref(KEEP_VALUES_PREF, false));

  useEffect(() => {
    setPref(draftKey, { data, attrs, orderingKey });
  }, [draftKey, data, attrs, orderingKey]);

  const toggleKeepValues = (v) => { setKeepValues(v); setPref(KEEP_VALUES_PREF, v); };

  const children = subscriptions.filter((s) => s.topic === topic);

  const setAttr = (i, field, v) => setAttrs((a) => a.map((row, idx) => (idx === i ? { ...row, [field]: v } : row)));
  const addAttr = () => setAttrs((a) => [...a, { key: '', value: '' }]);
  const removeAttr = (i) => setAttrs((a) => (a.length === 1 ? emptyAttrs : a.filter((_, idx) => idx !== i)));

  const prettify = () => {
    try { setData(JSON.stringify(JSON.parse(data), null, 2)); }
    catch { notify('Data is not valid JSON', 'error'); }
  };

  const doPublish = async () => {
    setBusy(true);
    try {
      const attributes = Object.fromEntries(attrs.filter((a) => a.key).map((a) => [a.key, a.value]));
      const res = await api.publish(project, topic, { data, attributes, orderingKey: orderingKey || undefined });
      notify(`Published (id ${res.messageIds?.[0] ?? '?'})`, 'success');
      if (!keepValues) { setData(''); setAttrs(emptyAttrs); setOrderingKey(''); }
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  const doDelete = async () => {
    if (!window.confirm(`Delete topic "${topic}"? This cannot be undone.`)) return;
    try { await api.deleteTopic(project, topic); notify(`Topic ${topic} deleted`, 'success'); onSelect(null); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  };

  const doCreateSub = async (e) => {
    e.preventDefault();
    if (!newSub.trim()) return;
    try {
      await api.createSubscription(project, newSub.trim(), `projects/${project}/topics/${topic}`);
      notify(`Subscription ${newSub.trim()} created`, 'success'); setNewSub(''); refresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Topic · {topic}</h2>
        <button className="danger" onClick={doDelete}>Delete topic</button>
      </header>

      <div className="card">
        <h3>Publish message</h3>
        <label className="field">
          <span>Data</span>
          <textarea rows={6} value={data} onChange={(e) => setData(e.target.value)} placeholder="message body (text or JSON)" />
        </label>
        <button className="link" type="button" onClick={prettify}>Pretty-print JSON</button>

        <div className="attrs">
          <span>Attributes</span>
          {attrs.map((row, i) => (
            <div className="attr-row" key={i}>
              <input placeholder="key" value={row.key} onChange={(e) => setAttr(i, 'key', e.target.value)} />
              <input placeholder="value" value={row.value} onChange={(e) => setAttr(i, 'value', e.target.value)} />
              <button className="icon" type="button" onClick={() => removeAttr(i)}>✕</button>
            </div>
          ))}
          <button className="link" type="button" onClick={addAttr}>+ attribute</button>
        </div>

        <label className="field">
          <span>Ordering key (optional)</span>
          <input value={orderingKey} onChange={(e) => setOrderingKey(e.target.value)} />
        </label>

        <div className="publish-actions">
          <button className="primary" disabled={busy} onClick={doPublish}>Publish</button>
          <label className="checkbox">
            <input type="checkbox" checked={keepValues} onChange={(e) => toggleKeepValues(e.target.checked)} />
            <span>Keep values after publishing</span>
          </label>
        </div>
      </div>

      <div className="card">
        <h3>Subscriptions on this topic</h3>
        {children.length === 0 && <p className="muted">None yet.</p>}
        <ul className="link-list">
          {children.map((s) => (
            <li key={s.name}>
              <button className="link" onClick={() => onSelect({ type: 'sub', name: s.name })}>{s.name}</button>
            </li>
          ))}
        </ul>
        <form className="attr-row" onSubmit={doCreateSub}>
          <input placeholder="new subscription id" value={newSub} onChange={(e) => setNewSub(e.target.value)} />
          <button type="submit">Create subscription</button>
        </form>
      </div>
    </section>
  );
}
