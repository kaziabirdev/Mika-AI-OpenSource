/**
 * Backend-only Intent Router detection.
 *
 * `gemma-4-e2b-router` runs exclusively inside the backend to orchestrate
 * offline tools. It must never surface in the main chat model picker or be
 * auto-selected as the active chat model — only Settings → Models may show it.
 */

export const BACKEND_ROUTER_MODEL_ID = 'gemma-4-e2b-router';

/**
 * True when a model entry (or raw model id) is a backend-only router.
 * Matches the dedicated router id, an "Intent Router" display name, or a
 * `role: 'router'` catalog marker.
 */
export function isBackendRouterModel(model) {
  if (!model) return false;
  const entry = typeof model === 'string' ? { id: model } : model;
  const id = String(entry.id || '').trim().toLowerCase();
  if (id === BACKEND_ROUTER_MODEL_ID) return true;
  if (entry.role === 'router') return true;
  return /intent\s*router/i.test(String(entry.name || ''));
}
