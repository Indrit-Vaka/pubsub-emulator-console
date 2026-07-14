# Keep values after publish — design

## Problem

When a user publishes a message from the Topic panel, all publish-form fields
(Data, attributes, ordering key) are cleared. Re-sending the same message
requires re-entering everything. Users want the option to send the same
message twice without re-typing.

## Goal

Add an opt-in preference that preserves the publish-form fields after a
successful publish, persisted across reloads.

## Behavior

- Add a checkbox **"Keep values after publishing"** to the Publish card,
  near the Publish button.
- **Unchecked (default):** current behavior — Data, attributes, and ordering
  key are cleared after a successful publish.
- **Checked:** after a successful publish, all fields stay intact so the user
  can publish the same message again.
- Only successful publishes are affected. On error, fields already stay as-is
  (unchanged from today).

## Persistence

- The checkbox state is a single global preference stored in `localStorage`
  under the key `pubsub-console:keep-publish-values`.
- On load, the checkbox initializes from `localStorage`; default `false`.
- This is the first stored preference, so introduce a small reusable helper
  `web/src/prefs.js` exposing `getPref(key, fallback)` and `setPref(key, value)`.
  - Values are JSON-serialized.
  - All access is wrapped in try/catch so a disabled/unavailable `localStorage`
    (e.g. private mode, SSR) degrades gracefully to the fallback and never
    throws.

## Changes

- `web/src/prefs.js` (new) — `getPref` / `setPref` helpers.
- `web/src/components/TopicPanel.jsx`:
  - New `keepValues` state initialized from `getPref`.
  - Toggling the checkbox calls `setPref` and updates state.
  - The post-publish reset (`setData(''); setAttrs(emptyAttrs); setOrderingKey('')`)
    runs only when `keepValues` is false.
  - Render the checkbox in the Publish card.

No backend or API changes.

## Testing

- `web/src/prefs.test.js`: get/set round-trip, fallback when key absent,
  graceful behavior when `localStorage` throws.
- Behavior of the keep-on-publish clear is covered by the prefs helper tests
  plus manual verification in the running app; a component test is added if it
  fits the existing test setup.
