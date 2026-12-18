import { API_BASE_URL } from './apiConfig';

/**
 * Load connected Cloud models from cache, syncing /api/models/cloud/sync
 * for any connected provider missing from localStorage (when internetEnabled).
 */
export async function loadConnectedCloudModels({ internetEnabled = true, perProviderLimit = 12 } = {}) {
  let keyStatus = {};
  try {
    const keyRes = await fetch(`${API_BASE_URL}/api/settings/keys`);
    if (keyRes.ok) keyStatus = await keyRes.json();
  } catch {
    return [];
  }

  let synced = {};
  try {
    synced = JSON.parse(localStorage.getItem('mika_synced_cloud_models') || '{}') || {};
  } catch {
    synced = {};
  }

  const connectedProviders = Object.entries(keyStatus || {})
    .filter(([, connected]) => Boolean(connected))
    .map(([prov]) => prov);

  if (internetEnabled && connectedProviders.length > 0) {
    let cacheUpdated = false;
    await Promise.all(
      connectedProviders.map(async (prov) => {
        const existing = synced[prov] || synced[prov.toLowerCase()];
        if (Array.isArray(existing) && existing.length > 0) return;
        try {
          const syncRes = await fetch(
            `${API_BASE_URL}/api/models/cloud/sync?provider=${encodeURIComponent(prov)}`
          );
          if (syncRes.ok) {
            const data = await syncRes.json();
            if (Array.isArray(data?.models) && data.models.length > 0) {
              synced[prov.toLowerCase()] = data.models;
              cacheUpdated = true;
            }
          }
        } catch {}
      })
    );
    if (cacheUpdated) {
      try {
        localStorage.setItem('mika_synced_cloud_models', JSON.stringify(synced));
      } catch {}
    }
  }

  const clouds = [];
  Object.entries(synced || {}).forEach(([prov, list]) => {
    const provLower = prov.toLowerCase();
    if (!keyStatus?.[provLower] && !keyStatus?.[prov]) return;
    if (!Array.isArray(list)) return;
    list.slice(0, perProviderLimit).forEach((m) => {
      const id = typeof m === 'string' ? m : m?.id;
      const label = typeof m === 'string' ? m : (m?.name || m?.label || id);
      const cat = typeof m === 'object' ? m?.category : 'chat';
      if (id && cat !== 'specialized') {
        clouds.push({ id, label, provider: prov, is_cloud: true });
      }
    });
  });

  return clouds;
}
