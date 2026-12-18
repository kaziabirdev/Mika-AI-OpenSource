/**
 * Pure helpers for detecting and titling previewable code artifacts.
 */

const TYPE_MAP = {
  html: 'html',
  htm: 'html',
  svg: 'svg',
  jsx: 'react',
  tsx: 'react',
  react: 'react',
  mermaid: 'mermaid',
  python: 'python',
  py: 'python',
};

const DEFAULT_TITLES = {
  html: 'HTML Canvas',
  svg: 'SVG Graphic',
  react: 'React Component',
  mermaid: 'Mermaid Diagram',
  python: 'Python Data Sandbox',
};

export function normalizeArtifactLanguage(langOrClass = '') {
  const raw = String(langOrClass || '')
    .toLowerCase()
    .replace(/^language-/, '')
    .trim();
  return TYPE_MAP[raw] || null;
}

export function isPreviewableArtifact(langOrClass = '') {
  return normalizeArtifactLanguage(langOrClass) !== null;
}

export function extractArtifactTitle(code = '', type = 'html') {
  const src = String(code || '');
  if (type === 'html') {
    const titleMatch = src.match(/<title[^>]*>([^<]{1,80})<\/title>/i);
    if (titleMatch?.[1]?.trim()) return titleMatch[1].trim();
  }
  const firstComment = src
    .split('\n')
    .slice(0, 6)
    .map((l) => l.trim())
    .find((l) => l.startsWith('# ') || l.startsWith('// '));
  if (firstComment) {
    const clean = firstComment.replace(/^(#|\/\/)\s*/, '').trim();
    if (clean.length >= 3 && clean.length <= 72) return clean;
  }
  if (type === 'react') {
    const compMatch = src.match(/(?:function|const)\s+([A-Z][A-Za-z0-9_]*)/);
    if (compMatch?.[1]) return compMatch[1];
  }
  return DEFAULT_TITLES[type] || 'Live Artifact';
}
