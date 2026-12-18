/**
 * Formats Browser Agent results and visited source links for chat Markdown & chips.
 */

export function getSourceDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return String(url || '');
  }
}

export function getSourceMarkdownTitle(source) {
  const rawTitle = String(source?.title || '').replace(/[\r\n]+/g, ' ').trim();
  const safeTitle = rawTitle.replaceAll('[', '').replaceAll(']', '').trim();
  return safeTitle || getSourceDomain(source?.url) || 'Source';
}

export function getSourceChipLabel(source) {
  const domain = getSourceDomain(source?.url);
  const title = getSourceMarkdownTitle(source);
  if (title && domain && title.toLowerCase() !== domain.toLowerCase() && title.length <= 28) {
    return title;
  }
  return domain || title || 'Source';
}

export function formatBrowserAnswerWithSources(answerText, sources = []) {
  const base = String(answerText || '').trim();
  const valid = (Array.isArray(sources) ? sources : []).filter(
    s => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url)
  );
  if (!valid.length) return base;

  const lines = valid.map(s => `- [${getSourceMarkdownTitle(s)}](${s.url})`);
  return `${base}\n\n**Sources**\n${lines.join('\n')}`.trim();
}
