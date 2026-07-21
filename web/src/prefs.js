// Small wrapper around localStorage for persisting UI preferences.
// All access is guarded so a disabled/unavailable localStorage (private mode,
// SSR, storage errors) degrades gracefully to the caller's fallback.

export function getPref(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setPref(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore — persistence is best-effort.
  }
}

// Storage key for a topic's in-progress publish draft. Shared so other panels
// (e.g. a subscription's "Quick use") can seed the same draft the TopicPanel reads.
export const draftKeyFor = (project, topic) => `pubsub-console:publish-draft:${project}/${topic}`;
