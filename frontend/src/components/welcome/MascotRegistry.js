import React from 'react';
import { Mascot } from 'page-mascot';
import mikaBrandLogo from '../../assets/logo.png';

// =====================================================================
// CURATED 6-PRESET ACCENT THEMES
// =====================================================================
export const ACCENT_PRESETS = [
  { id: 'emerald', name: 'Emerald', swatch: '#10b981', ring: '#059669' },
  { id: 'ocean', name: 'Ocean', swatch: '#2563eb', ring: '#1d4ed8' },
  { id: 'violet', name: 'Violet', swatch: '#7c3aed', ring: '#6d28d9' },
  { id: 'rose', name: 'Rose', swatch: '#e11d48', ring: '#be123c' },
  { id: 'amber', name: 'Amber', swatch: '#d97706', ring: '#b45309' },
  { id: 'slate', name: 'Slate', swatch: '#475569', ring: '#334155' },
];

export const VALID_ACCENT_IDS = new Set(ACCENT_PRESETS.map(p => p.id));

export function getStoredAccentTheme() {
  try {
    const saved = localStorage.getItem('mika_accent_theme');
    if (saved && VALID_ACCENT_IDS.has(saved)) return saved;
  } catch {}
  return 'emerald';
}

export function applyAccentThemeToDom(accentId) {
  const safeId = VALID_ACCENT_IDS.has(accentId) ? accentId : 'emerald';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-accent', safeId);
  }
  return safeId;
}

export function saveAccentTheme(accentId) {
  const safeId = applyAccentThemeToDom(accentId);
  try {
    localStorage.setItem('mika_accent_theme', safeId);
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mika_accent_change', { detail: { accent: safeId } }));
  }
  return safeId;
}

// =====================================================================
// 8 LICENSE-SAFE BUILT-IN MASCOTS + CUSTOM UPLOAD SUPPORT
// =====================================================================
export const BUILTIN_MASCOTS = [
  { id: 'mika-robot', name: 'Mika Robot', badge: 'Default' },
  { id: 'astro-bot', name: 'Astro Bot' },
  { id: 'cyber-cat', name: 'Cyber Cat' },
  { id: 'wise-owl', name: 'Wise Owl' },
  { id: 'pixel-fox', name: 'Pixel Fox' },
  { id: 'glowing-orb', name: 'Glowing Orb' },
  { id: 'minimal-spark', name: 'Minimal Spark' },
  { id: 'terminal-buddy', name: 'Terminal Buddy' },
];

const MAX_CUSTOM_MASCOT_BYTES = 512 * 1024; // 512 KB

export function getStoredMascotConfig() {
  try {
    const id = localStorage.getItem('mika_mascot_id') || 'mika-robot';
    const customDataUrl = localStorage.getItem('mika_mascot_custom') || '';
    return { id, customDataUrl };
  } catch {
    return { id: 'mika-robot', customDataUrl: '' };
  }
}

export function saveMascotConfig({ id, customDataUrl }) {
  try {
    if (id) localStorage.setItem('mika_mascot_id', id);
    if (typeof customDataUrl === 'string') {
      if (customDataUrl) localStorage.setItem('mika_mascot_custom', customDataUrl);
      else localStorage.removeItem('mika_mascot_custom');
    }
  } catch {}
  const next = getStoredMascotConfig();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mika_mascot_change', { detail: next }));
  }
  return next;
}

export async function processCustomMascotUpload(file) {
  if (!file) throw new Error('No file selected.');
  const allowed = ['image/png', 'image/svg+xml', 'image/webp', 'image/gif'];
  const extOk = /\.(png|svg|webp|gif)$/i.test(file.name || '');
  if (!allowed.includes(file.type) && !extOk) {
    throw new Error('Please upload a .png, .svg, .webp, or .gif mascot.');
  }

  const readAsDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(blob);
    });

  // SVGs and animated GIFs must stay untouched (enforce 512 KB cap)
  if (file.type === 'image/svg+xml' || file.type === 'image/gif' || /\.(svg|gif)$/i.test(file.name || '')) {
    if (file.size > MAX_CUSTOM_MASCOT_BYTES) {
      throw new Error('SVG/GIF mascots must be 512 KB or smaller.');
    }
    return readAsDataUrl(file);
  }

  if (file.size <= MAX_CUSTOM_MASCOT_BYTES) {
    return readAsDataUrl(file);
  }

  // Compress oversized PNG/WebP down to <= 256x256 WebP/PNG
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image.'));
      el.src = objUrl;
    });
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const compressed = canvas.toDataURL('image/webp', 0.85);
    if (compressed.length > MAX_CUSTOM_MASCOT_BYTES * 1.4) {
      throw new Error('Compressed mascot is still too large (> 512 KB). Try a smaller image.');
    }
    return compressed;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function BuiltinSvgMascot({ id, size = 58 }) {
  const s = Number(size) || 58;
  switch (id) {
    case 'astro-bot':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Astro Bot">
          <circle cx="32" cy="34" r="22" fill="#1e293b" stroke="var(--mika-accent, #10b981)" strokeWidth="2.5" />
          <rect x="16" y="23" width="32" height="19" rx="9.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
          <circle cx="25" cy="32.5" r="3.5" fill="var(--mika-accent, #10b981)" />
          <circle cx="39" cy="32.5" r="3.5" fill="var(--mika-accent, #10b981)" />
          <path d="M27 38.5c2 1.8 8 1.8 10 0" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
          <line x1="32" y1="12" x2="32" y2="6" stroke="var(--mika-accent, #10b981)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="32" cy="5" r="3" fill="var(--mika-accent, #10b981)" />
        </svg>
      );
    case 'cyber-cat':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Cyber Cat">
          <path d="M14 26L17 10L29 20H35L47 10L50 26C52 30 53 35 52 40C50 50 42 56 32 56C22 56 14 50 12 40C11 35 12 30 14 26Z" fill="#1e1b4b" stroke="var(--mika-accent, #10b981)" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M19 16L25 21H18L19 16Z" fill="var(--mika-accent, #10b981)" opacity="0.6" />
          <path d="M45 16L39 21H46L45 16Z" fill="var(--mika-accent, #10b981)" opacity="0.6" />
          <ellipse cx="24" cy="35" rx="3.5" ry="4.5" fill="var(--mika-accent, #10b981)" />
          <ellipse cx="40" cy="35" rx="3.5" ry="4.5" fill="var(--mika-accent, #10b981)" />
          <path d="M29 43L32 45.5L35 43" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 39H20M44 39H50" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'wise-owl':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Wise Owl">
          <ellipse cx="32" cy="36" rx="21" ry="22" fill="#334155" stroke="var(--mika-accent, #10b981)" strokeWidth="2.2" />
          <path d="M16 19L22 12L26 20M48 19L42 12L38 20" stroke="var(--mika-accent, #10b981)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="32" r="7.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          <circle cx="40" cy="32" r="7.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          <line x1="31.5" y1="32" x2="32.5" y2="32" stroke="#0f172a" strokeWidth="2.2" />
          <circle cx="24.5" cy="32" r="3" fill="#0f172a" />
          <circle cx="40.5" cy="32" r="3" fill="#0f172a" />
          <path d="M29 41L32 46L35 41H29Z" fill="#f59e0b" />
        </svg>
      );
    case 'pixel-fox':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Pixel Fox">
          <rect x="12" y="12" width="10" height="10" rx="2" fill="#ea580c" />
          <rect x="42" y="12" width="10" height="10" rx="2" fill="#ea580c" />
          <rect x="12" y="20" width="40" height="28" rx="6" fill="#f97316" />
          <path d="M12 36H26L32 48L38 36H52V44C52 47 49 50 46 50H18C15 50 12 47 12 44V36Z" fill="#fff7ed" />
          <rect x="20" y="28" width="6" height="6" rx="1.5" fill="#0f172a" />
          <rect x="38" y="28" width="6" height="6" rx="1.5" fill="#0f172a" />
          <rect x="29" y="38" width="6" height="5" rx="2" fill="#0f172a" />
        </svg>
      );
    case 'glowing-orb':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Glowing Orb">
          <circle cx="32" cy="32" r="24" fill="var(--mika-accent-soft, rgba(16,185,129,0.16))" />
          <circle cx="32" cy="32" r="17" fill="var(--mika-accent, #10b981)" opacity="0.88" />
          <circle cx="26" cy="25" r="5.5" fill="#ffffff" opacity="0.55" />
          <circle cx="32" cy="32" r="22" stroke="var(--mika-accent, #10b981)" strokeWidth="1.5" strokeDasharray="4 4" />
        </svg>
      );
    case 'minimal-spark':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Minimal Spark">
          <rect x="8" y="8" width="48" height="48" rx="16" fill="var(--mika-accent-soft, rgba(16,185,129,0.14))" stroke="var(--mika-accent-border, rgba(16,185,129,0.35))" strokeWidth="2" />
          <path d="M32 14L36.5 27.5L50 32L36.5 36.5L32 50L27.5 36.5L14 32L27.5 27.5L32 14Z" fill="var(--mika-accent, #10b981)" />
        </svg>
      );
    case 'terminal-buddy':
      return (
        <svg width={s} height={s} viewBox="0 0 64 64" fill="none" aria-label="Terminal Buddy">
          <rect x="8" y="12" width="48" height="40" rx="10" fill="#0f172a" stroke="var(--mika-accent, #10b981)" strokeWidth="2.5" />
          <circle cx="17" cy="20" r="2" fill="#f43f5e" />
          <circle cx="24" cy="20" r="2" fill="#f59e0b" />
          <circle cx="31" cy="20" r="2" fill="#10b981" />
          <path d="M18 32L25 37L18 42" stroke="var(--mika-accent, #10b981)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="30" y1="42" x2="44" y2="42" stroke="#e2e8f0" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

export const WELCOME_ICON_MODES = [
  { id: 'mascot', label: 'Mascot', desc: 'Built-in or custom companion' },
  { id: 'logo', label: 'Mika AI Logo', desc: 'Accent-tinted brand emblem' },
  { id: 'none', label: 'Minimal', desc: 'Hide center & floating icon' },
];

export function getStoredWelcomeIconMode() {
  try {
    const saved = localStorage.getItem('mika_welcome_icon_mode');
    if (saved === 'mascot' || saved === 'logo' || saved === 'none') {
      return saved;
    }
    if (localStorage.getItem('mika_show_mascot') === 'false' || localStorage.getItem('hideMascot') === 'true') {
      return 'none';
    }
  } catch {}
  return 'mascot';
}

export function saveWelcomeIconMode(mode) {
  const safeMode = mode === 'logo' || mode === 'none' ? mode : 'mascot';
  const showFloatingMascot = safeMode === 'mascot';
  try {
    localStorage.setItem('mika_welcome_icon_mode', safeMode);
    localStorage.setItem('mika_show_mascot', String(showFloatingMascot));
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mika_welcome_icon_mode_change', { detail: { mode: safeMode } }));
    window.dispatchEvent(new CustomEvent('mika_mascot_toggle', { detail: { showMascot: showFloatingMascot } }));
  }
  return safeMode;
}

export function MikaBrandLogoMark({ size = 46 }) {
  const s = Number(size) || 46;
  return (
    <div
      style={{
        width: s,
        height: s,
        backgroundColor: 'var(--mika-accent-soft, rgba(16, 185, 129, 0.12))',
        borderColor: 'var(--mika-accent-border, rgba(16, 185, 129, 0.35))',
        boxShadow: '0 8px 24px -6px var(--mika-accent-ring, rgba(16, 185, 129, 0.35))',
      }}
      className="rounded-2xl border-2 p-1 flex items-center justify-center transition-all duration-200 select-none"
    >
      <img
        src={mikaBrandLogo}
        alt="Mika AI"
        className="w-full h-full rounded-xl object-cover"
      />
    </div>
  );
}

export function MascotRenderer({
  mascotId = 'mika-robot',
  customDataUrl = '',
  size = 58,
  isDarkMode = false
}) {
  if (mascotId === 'custom' && customDataUrl) {
    return (
      <img
        src={customDataUrl}
        alt="Custom Mascot"
        style={{ width: size, height: size }}
        className="rounded-2xl object-contain select-none"
      />
    );
  }

  if (mascotId === 'mika-robot' || !mascotId) {
    return (
      <Mascot
        key={isDarkMode ? 'mascot-dark' : 'mascot-light'}
        size={size}
        directions={isDarkMode ? '/mascots/tv-directions-dark.webp' : '/mascots/tv-directions.webp'}
        reactions={isDarkMode ? '/mascots/tv-reactions-dark.webp' : '/mascots/tv-reactions.webp'}
      />
    );
  }

  return <BuiltinSvgMascot id={mascotId} size={size} />;
}
