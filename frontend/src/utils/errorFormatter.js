/**
 * Formats noisy multi-line Cloud API error responses into clean 1-line summaries
 * for chat error cards and Live Browser alerts, plus compact cooldown timers.
 */

const RETRY_IN_RE = /(?:please\s+retry\s+in|retry\s+in|try\s+again\s+in|wait(?:\s+for)?|retryDelay["\s:=]+)\s*(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?\s*)?(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?\s*)?(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?)?/i;
const LIMIT_ZERO_RE = /\blimit\s*[:=]\s*0\b/i;

export function parseRetrySecondsFromError(text = '') {
  const str = String(text || '');
  const match = str.match(RETRY_IN_RE);
  if (!match) return null;
  const h = match[1] ? parseFloat(match[1]) : 0;
  const m = match[2] ? parseFloat(match[2]) : 0;
  const s = match[3] ? parseFloat(match[3]) : 0;
  const total = h * 3600 + m * 60 + s;
  if (!total || Number.isNaN(total)) return null;
  return Math.max(5, Math.min(3600, Math.round(total)));
}

export function formatDurationCompact(seconds) {
  const sec = Math.max(1, Math.round(Number(seconds) || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.ceil(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = +(mins / 60).toFixed(1);
  return `${hours}h`;
}

export function getLiveHealthRemainingSec(healthEntry) {
  if (!healthEntry) return 0;
  if (typeof healthEntry.expires_at === 'number') {
    const rem = Math.ceil(healthEntry.expires_at - Date.now() / 1000);
    return rem > 0 ? rem : 0;
  }
  const fallback = Number(healthEntry.retry_after_sec || 0);
  return fallback > 0 ? fallback : 0;
}

export function formatCleanApiError(rawError, fallbackModelName = '', errorMeta = null) {
  const rawStr = String(errorMeta?.raw || rawError || '').trim();
  const label = String(errorMeta?.model || fallbackModelName || 'Cloud model').trim();

  if (errorMeta?.summary) {
    const summary = String(errorMeta.summary).trim();
    return {
      summary,
      raw: rawStr,
      hasDetails: Boolean(rawStr && rawStr !== summary)
    };
  }

  const low = rawStr.toLowerCase();
  let summary = '';

  const isLimitZero = LIMIT_ZERO_RE.test(rawStr) || (low.includes('free_tier') && low.includes('quota'));
  const retrySec = errorMeta?.retry_after_sec || parseRetrySecondsFromError(rawStr);

  if (
    low.includes('429') ||
    low.includes('quota') ||
    low.includes('rate limit') ||
    low.includes('resource_exhausted') ||
    low.includes('too many requests') ||
    isLimitZero
  ) {
    const waitStr = formatDurationCompact(retrySec || (isLimitZero ? 900 : 60));
    summary = isLimitZero
      ? `${label} reached its Free Tier limit. Switch models or retry in ~${waitStr}.`
      : `${label} is temporarily rate-limited. Switch models or retry in ~${waitStr}.`;
  } else if (
    low.includes('401') ||
    low.includes('403') ||
    low.includes('api_key_invalid') ||
    low.includes('api key invalid') ||
    low.includes('api key not valid') ||
    low.includes('credit depleted') ||
    low.includes('permission') ||
    low.includes('unauthorized')
  ) {
    summary = `${label} API key was rejected or lacks permission. Check API Keys in Settings.`;
  } else if (low.includes('404') || low.includes('not found') || low.includes('deprecated')) {
    summary = `${label} is unavailable or deprecated. Try switching models.`;
  } else if (low.includes('timed out') || low.includes('timeout') || low.includes('failed to fetch') || low.includes('connection')) {
    summary = `${label} timed out or lost connection. Retry or switch models.`;
  } else {
    const stripped = rawStr
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/<!--MIKA_[\s\S]*?-->/g, '')
      .replace(/^(?:Error:\s*)+/i, '')
      .trim();
    const lines = stripped
      .split(/\r?\n/)
      .map(l => l.replace(/^[*•\-\s]+/, '').replace(/\s+/g, ' ').trim())
      .filter(l => l && !/^quota exceeded for metric/i.test(l) && !/^please retry in/i.test(l));
    const first = lines[0] || `${label} request failed.`;
    summary = first.length > 155 ? `${first.slice(0, 152).trim()}...` : first;
  }

  return {
    summary,
    raw: rawStr,
    hasDetails: Boolean(rawStr && rawStr !== summary && (rawStr.includes('\n') || rawStr.length > summary.length + 12))
  };
}
