import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api.js';
import Sidebar from './components/Sidebar.jsx';
import Toasts from './components/Toasts.jsx';
import TopicPanel from './components/TopicPanel.jsx';
import SubscriptionPanel from './components/SubscriptionPanel.jsx';

const shortName = (full) => (full || '').split('/').pop();

export default function App() {
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState('');
  const [topics, setTopics] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [selection, setSelection] = useState(null);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, kind = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const refresh = useCallback(async (p) => {
    const pid = p || project;
    if (!pid) return;
    try {
      const [tp, sb] = await Promise.all([api.getTopics(pid), api.getSubscriptions(pid)]);
      setTopics(tp.map((x) => shortName(x.name)));
      setSubscriptions(sb.map((x) => ({ name: shortName(x.name), topic: shortName(x.topic) })));
    } catch (e) { notify(e.message, 'error'); }
  }, [project, notify]);

  const createTopic = useCallback(async (name) => {
    try { await api.createTopic(project, name); notify(`Topic ${name} created`, 'success'); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  }, [project, notify, refresh]);

  useEffect(() => {
    api.getProjects()
      .then((ps) => { setProjects(ps); if (ps[0]) setProject(ps[0]); })
      .catch((e) => notify(e.message, 'error'));
  }, [notify]);

  useEffect(() => { refresh(project); setSelection(null); }, [project]); // eslint-disable-line

  return (
    <div className="layout">
      <Sidebar
        projects={projects} project={project} onProject={setProject}
        topics={topics} subscriptions={subscriptions}
        selection={selection} onSelect={setSelection} onCreateTopic={createTopic}
      />
      <main className="content">
        {!selection && <div className="empty">Select a topic or subscription, or create one.</div>}
        {selection?.type === 'topic' && (
          <TopicPanel key={`topic:${project}/${selection.name}`}
            project={project} topic={selection.name} subscriptions={subscriptions}
            notify={notify} refresh={refresh} onSelect={setSelection} />
        )}
        {selection?.type === 'sub' && (
          <SubscriptionPanel project={project} sub={selection.name} subscriptions={subscriptions}
            notify={notify} refresh={refresh} onSelect={setSelection} onCleared={() => setSelection(null)} />
        )}
      </main>
      <Toasts toasts={toasts} />
    </div>
  );
}
