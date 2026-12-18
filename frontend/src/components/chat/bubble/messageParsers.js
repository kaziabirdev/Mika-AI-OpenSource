const OPEN_RE = /<think>|<thought>|<\|thought\|>|<\|channel>thought/gi;
const CLOSE_RE = /<\/think>|<\/thought>|<\|end_thought\|>|<channel\|>/i;
const STRAY_CLOSE_RE = /<\/think>|<\/thought>|<\|end_thought\|>|<channel\|>/gi;

export function parseReasoningContent(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { hasThink: false, thinking: '', answer: '', isClosed: true };
  }

  if (!/<think>|<thought>|<\|thought\|>|<\|channel>thought/i.test(rawText)) {
    const cleaned = rawText.replace(STRAY_CLOSE_RE, '');
    return { hasThink: false, thinking: '', answer: cleaned, isClosed: true };
  }

  const thinkChunks = [];
  let remaining = '';
  let cursor = 0;
  let isClosed = true;
  const openTagRegex = new RegExp(OPEN_RE.source, 'gi');

  while (cursor < rawText.length) {
    openTagRegex.lastIndex = cursor;
    const openMatch = openTagRegex.exec(rawText);
    if (!openMatch) {
      remaining += rawText.slice(cursor);
      break;
    }

    remaining += rawText.slice(cursor, openMatch.index);
    const contentStart = openMatch.index + openMatch[0].length;
    const closeMatch = CLOSE_RE.exec(rawText.slice(contentStart));

    if (closeMatch) {
      const thought = rawText.slice(contentStart, contentStart + closeMatch.index).trim();
      if (thought) thinkChunks.push(thought);
      cursor = contentStart + closeMatch.index + closeMatch[0].length;
    } else {
      const thought = rawText.slice(contentStart).trim();
      if (thought) thinkChunks.push(thought);
      isClosed = false;
      cursor = rawText.length;
      break;
    }
  }

  const thinking = thinkChunks.join('\n\n').trim();
  const answer = remaining.replace(STRAY_CLOSE_RE, '').trim();
  const hasThink = Boolean(thinking) || !isClosed;

  return { hasThink, thinking, answer, isClosed };
}

export const parseThinkContent = parseReasoningContent;

/**
 * Converts \(...\) -> $...$ and \[...\] -> $$...$$ outside fenced code blocks
 * and inline backtick spans so code snippets are never corrupted.
 */
export function normalizeLatexDelimiters(md) {
  if (!md || typeof md !== 'string') return '';
  const segments = md.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `$$${inner}$$`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner}$`);
    })
    .join('');
}

export function extractDomain(url) {
  try {
    const parsed = new URL(url);
    let hostname = parsed.hostname;
    if (hostname.startsWith('www.')) hostname = hostname.slice(4);
    return hostname;
  } catch {
    return 'web';
  }
}

/**
 * Strips Markdown formatting, HTML/XML tags, links, and code blocks from text
 * so that Text-to-Speech (TTS) only reads natural conversational text.
 */
export function cleanTextForSpeech(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';

  let cleaned = rawText;

  // 1. Strip Mika system status, stream markers, and <think> reasoning blocks
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');
  cleaned = cleaned.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '');
  cleaned = cleaned.replace(/<thought>[\s\S]*?(?:<\/thought>|$)/gi, '');
  cleaned = cleaned.replace(/<\|thought\|>[\s\S]*?(?:<\|end_thought\|>|$)/gi, '');
  cleaned = cleaned.replace(/<\|channel>thought[\s\S]*?(?:<channel\|>|$)/gi, '');

  // 2. Completely remove fenced multi-line code blocks (```language ... ```)
  cleaned = cleaned.replace(/```[\s\S]*?```/g, ' ');

  // 3. Convert inline code (`variable`) into plain words
  cleaned = cleaned.replace(/`([^`]+)`/g, '$1');

  // 4. Remove Markdown images ![alt](url)
  cleaned = cleaned.replace(/!\[([^\]]*)\]\([^)]*\)/g, '');

  // 5. Convert Markdown links [label](url) to just the label text
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // 6. Strip HTML / JSX tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');

  // 7. Remove Markdown headings (# Heading, ## Subheading)
  cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');

  // 8. Remove bold, italic, and strikethrough formatting
  cleaned = cleaned.replace(/(\*\*|__)(.*?)\1/g, '$2');
  cleaned = cleaned.replace(/(\*|_)(.*?)\1/g, '$2');
  cleaned = cleaned.replace(/~~(.*?)~~/g, '$1');

  // 9. Remove blockquote markers (> quote)
  cleaned = cleaned.replace(/^\s*>\s+/gm, '');

  // 10. Remove bullet point list prefixes and numbered list digits
  cleaned = cleaned.replace(/^\s*[-*+]\s+/gm, '');
  cleaned = cleaned.replace(/^\s*\d+\.\s+/gm, '');

  // 11. Remove horizontal rules (---, ***, ___)
  cleaned = cleaned.replace(/^[-*_]{3,}\s*$/gm, '');

  // 12. Normalize whitespace and replace multiple linebreaks with speech pauses
  cleaned = cleaned.replace(/\n+/g, '. ');
  cleaned = cleaned.replace(/\.{2,}/g, '.');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  // If text consisted solely of code blocks and is now empty:
  if (!cleaned || cleaned.replace(/[.\s]/g, '').length === 0) {
    return 'Here is the response code you requested.';
  }

  return cleaned;
}
