import React, { useState } from 'react';

export default function Sidebar({ projects, project, onProject, topics, subscriptions, selection, onSelect, onCreateTopic }) {
  const [newTopic, setNewTopic] = useState('');

  const submitTopic = (e) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    onCreateTopic(newTopic.trim());
    setNewTopic('');
  };

  return (
    <aside className="sidebar">
      <h1 className="brand">Pub/Sub Console</h1>

      <label className="field">
        <span>Project</span>
        <select value={project} onChange={(e) => onProject(e.target.value)}>
          {projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>

      <div className="group">
        <h2>Topics <span className="count">{topics.length}</span></h2>
        <form className="attr-row" onSubmit={submitTopic}>
          <input placeholder="new topic id" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} />
          <button type="submit">Add</button>
        </form>
        <ul>
          {topics.map((t) => (
            <li key={t}
              className={selection?.type === 'topic' && selection.name === t ? 'active' : ''}
              onClick={() => onSelect({ type: 'topic', name: t })}>
              {t}
            </li>
          ))}
        </ul>
      </div>

      <div className="group">
        <h2>Subscriptions <span className="count">{subscriptions.length}</span></h2>
        <ul>
          {subscriptions.map((s) => (
            <li key={s.name}
              className={selection?.type === 'sub' && selection.name === s.name ? 'active' : ''}
              onClick={() => onSelect({ type: 'sub', name: s.name })}>
              {s.name} <span className="sub-topic">→ {s.topic}</span>
            </li>
          ))}
        </ul>
      </div>

      <footer className="credit">
        Built by <a href="https://indritvaka.com" target="_blank" rel="noreferrer">Indrit Vaka</a>
      </footer>
    </aside>
  );
}
