import React, { useState } from 'react';
import * as api from '../api.js';
import { setPref, draftKeyFor } from '../prefs.js';

const isJson = (s) => { try { JSON.parse(s); return true; } catch { return false; } };

const copyText = async (text) => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text ?? '');
      return true;
    }
  } catch { /* fall through to legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text ?? '';
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
};

export default function SubscriptionPanel({ project, sub, subscriptions, notify, refresh, onSelect, onCleared }) {
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState(null);            // 'peek' | 'pull' | null
  const [selected, setSelected] = useState(new Set());
  const [maxMessages, setMaxMessages] = useState(10);
  const [busy, setBusy] = useState(false);

  const topic = subscriptions?.find((s) => s.name === sub)?.topic;

  const copyData = async (data) => {
    const ok = await copyText(data);
    notify(ok ? 'Copied message body to clipboard' : 'Copy failed', ok ? 'success' : 'error');
  };

  const quickUse = (m) => {
    if (!topic) { notify('Cannot resolve the topic for this subscription', 'error'); return; }
    const attrs = Object.entries(m.attributes || {}).map(([key, value]) => ({ key, value }));
    setPref(draftKeyFor(project, topic), {
      data: m.data ?? '',
      attrs: attrs.length ? attrs : [{ key: '', value: '' }],
      orderingKey: m.orderingKey || '',
    });
    notify(`Loaded message into topic ${topic}`, 'info');
    onSelect({ type: 'topic', name: topic });
  };

  const load = async (which) => {
    setBusy(true);
    try {
      const fn = which === 'peek' ? api.peek : api.pull;
      const res = await fn(project, sub, Number(maxMessages));
      setMessages(res.messages || []);
      setMode(which);
      setSelected(new Set());
      notify(`${which === 'peek' ? 'Peeked' : 'Pulled'} ${res.messages?.length || 0} message(s)`, 'info');
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(false); }
  };

  const toggle = (ackId) => setSelected((s) => {
    const n = new Set(s); n.has(ackId) ? n.delete(ackId) : n.add(ackId); return n;
  });

  const toggleAll = () => setSelected((s) =>
    s.size === messages.length ? new Set() : new Set(messages.map((m) => m.ackId)));

  const dropSelected = (ackIds) =>
    setSelected((s) => {
      const n = new Set(s);
      ackIds.forEach((id) => n.delete(id));
      return n;
    });

  const doAck = async (ackIds) => {
    try {
      await api.ackMessages(project, sub, ackIds);
      notify(`Acked ${ackIds.length} message(s) — deleted`, 'success');
      setMessages((m) => m.filter((x) => !ackIds.includes(x.ackId)));
      dropSelected(ackIds);
    } catch (e) { notify(e.message, 'error'); }
  };

  const doNack = async (ackIds) => {
    try {
      await api.nackMessages(project, sub, ackIds);
      notify(`Nacked ${ackIds.length} message(s) — requeued`, 'info');
      setMessages((m) => m.filter((x) => !ackIds.includes(x.ackId)));
      dropSelected(ackIds);
    } catch (e) { notify(e.message, 'error'); }
  };

  const doPurge = async () => {
    if (!window.confirm(`Purge subscription "${sub}"? Drops all undelivered messages.`)) return;
    try { await api.purge(project, sub); notify(`Purged ${sub}`, 'success'); setMessages([]); setMode(null); }
    catch (e) { notify(e.message, 'error'); }
  };

  const doDelete = async () => {
    if (!window.confirm(`Delete subscription "${sub}"?`)) return;
    try { await api.deleteSubscription(project, sub); notify(`Deleted ${sub}`, 'success'); onCleared(); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  };

  const ackable = mode === 'pull';
  const allSelected = messages.length > 0 && selected.size === messages.length;
  const someSelected = selected.size > 0 && !allSelected;

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Subscription · {sub}</h2>
        <div className="actions">
          <button className="danger" onClick={doPurge}>Purge</button>
          <button className="danger" onClick={doDelete}>Delete sub</button>
        </div>
      </header>

      <div className="toolbar">
        <label>Max <input type="number" min="1" max="100" value={maxMessages} onChange={(e) => setMaxMessages(e.target.value)} /></label>
        <button disabled={busy} onClick={() => load('peek')}>Peek (non-destructive)</button>
        <button disabled={busy} onClick={() => load('pull')}>Pull (consume)</button>
        {ackable && selected.size > 0 && (
          <>
            <button className="primary" onClick={() => doAck([...selected])}>Ack selected ({selected.size})</button>
            <button onClick={() => doNack([...selected])}>Nack selected ({selected.size})</button>
          </>
        )}
      </div>

      {mode === 'peek' && (
        <p className="banner">
          Peek shows the current backlog without consuming it. The emulator exposes no exact backlog
          count — this is what a single peek returned. Use <strong>Pull</strong> to ack (delete) or nack (requeue).
        </p>
      )}

      <table className="messages">
        <thead>
          <tr>
            {ackable && (
              <th>
                <input type="checkbox" title="Select all"
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = someSelected; }}
                  onChange={toggleAll} />
              </th>
            )}
            <th>messageId</th><th>publishTime</th><th>orderingKey</th><th>attributes</th><th>data</th>
            {ackable && <th></th>}
          </tr>
        </thead>
        <tbody>
          {messages.length === 0 && (
            <tr><td colSpan={ackable ? 7 : 5} className="muted">No messages loaded. Peek or Pull to view.</td></tr>
          )}
          {messages.map((m) => (
            <tr key={m.ackId}>
              {ackable && <td><input type="checkbox" checked={selected.has(m.ackId)} onChange={() => toggle(m.ackId)} /></td>}
              <td className="mono">{m.messageId}</td>
              <td className="mono">{m.publishTime}</td>
              <td className="mono">{m.orderingKey}</td>
              <td>{Object.entries(m.attributes).map(([k, v]) => <span className="chip" key={k}>{k}={v}</span>)}</td>
              <td>
                <pre className={isJson(m.data) ? 'json' : ''}>{m.data}</pre>
                <div className="cell-actions">
                  <button className="link" type="button" onClick={() => copyData(m.data)}>Copy</button>
                  {topic && (
                    <button className="link" type="button" title={`Fill publish form on topic ${topic}`} onClick={() => quickUse(m)}>
                      Quick use →
                    </button>
                  )}
                </div>
              </td>
              {ackable && (
                <td className="row-actions">
                  <button title="Acknowledge = delete" onClick={() => doAck([m.ackId])}>Ack</button>
                  <button title="Nack = requeue" onClick={() => doNack([m.ackId])}>Nack</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
