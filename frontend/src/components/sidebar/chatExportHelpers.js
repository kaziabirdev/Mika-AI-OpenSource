export const PROJECT_COLORS = [
  { id: 'emerald', label: 'Emerald', iconClass: 'text-emerald-500 dark:text-emerald-400', dotClass: 'bg-emerald-500', ringClass: 'ring-emerald-500/40' },
  { id: 'blue', label: 'Blue', iconClass: 'text-blue-500 dark:text-blue-400', dotClass: 'bg-blue-500', ringClass: 'ring-blue-500/40' },
  { id: 'violet', label: 'Violet', iconClass: 'text-violet-500 dark:text-violet-400', dotClass: 'bg-violet-500', ringClass: 'ring-violet-500/40' },
  { id: 'amber', label: 'Amber', iconClass: 'text-amber-500 dark:text-amber-400', dotClass: 'bg-amber-500', ringClass: 'ring-amber-500/40' },
  { id: 'rose', label: 'Rose', iconClass: 'text-rose-500 dark:text-rose-400', dotClass: 'bg-rose-500', ringClass: 'ring-rose-500/40' },
  { id: 'slate', label: 'Slate', iconClass: 'text-slate-500 dark:text-slate-400', dotClass: 'bg-slate-500', ringClass: 'ring-slate-500/40' }
];

export function getProjectColorMeta(colorId) {
  return PROJECT_COLORS.find(c => c.id === colorId) || PROJECT_COLORS[0];
}

export function sanitizeChatFilename(title = 'New chat') {
  const slug = String(title || 'New chat')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_\s]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'chat'}.md`;
}

export function formatMessageBody(msg) {
  const raw = msg?.content || msg?.text || '';
  if (msg?.role === 'image') return raw && !String(raw).startsWith('data:') ? `![Generated image](${raw})` : '[Generated image]';
  if (msg?.role === 'video') return raw && !String(raw).startsWith('data:') ? `[Generated video](${raw})` : '[Generated video]';
  if (msg?.role === 'music') return raw && !String(raw).startsWith('data:') ? `[Generated audio](${raw})` : '[Generated audio]';
  return String(raw).trim();
}

export function formatChatAsMarkdown(chat) {
  const title = chat?.title || 'New chat';
  const msgs = Array.isArray(chat?.messages) ? chat.messages : [];
  const sections = msgs.map((msg) => {
    const isUser = msg?.role === 'user' || msg?.sender === 'user';
    const speaker = isUser ? 'User' : 'Assistant';
    return `## ${speaker}\n\n${formatMessageBody(msg)}`;
  });
  return `# ${title}\n\n${sections.join('\n\n')}\n`;
}

export function formatChatAsPlainText(chat) {
  const title = chat?.title || 'New chat';
  const msgs = Array.isArray(chat?.messages) ? chat.messages : [];
  const sections = msgs.map((msg) => {
    const isUser = msg?.role === 'user' || msg?.sender === 'user';
    const speaker = isUser ? 'User' : 'Assistant';
    return `${speaker}:\n${formatMessageBody(msg)}`;
  });
  return `${title}\n\n${sections.join('\n\n')}`;
}
