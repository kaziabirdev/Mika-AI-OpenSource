import React, { useState, useRef } from 'react';
import { Sun, Moon, Monitor, Check, Upload, Trash2 } from 'lucide-react';
import LanguageSelectDropdown from '../LanguageSelectDropdown';
import MikaSelect from '../common/MikaSelect';
import {
  ACCENT_PRESETS,
  BUILTIN_MASCOTS,
  WELCOME_ICON_MODES,
  MascotRenderer,
  getStoredAccentTheme,
  saveAccentTheme,
  getStoredMascotConfig,
  saveMascotConfig,
  getStoredWelcomeIconMode,
  saveWelcomeIconMode,
  processCustomMascotUpload
} from '../welcome/MascotRegistry';

export default function GeneralTab({
  theme,
  handleThemeChange,
  language,
  handleLanguageChange,
  selectedWallpaper,
  handleWallpaperChange,
  actualWallpapers = [],
  showAllWallpapers,
  setShowAllWallpapers,
  showMascot,
  handleMascotToggle,
  t
}) {
  const [sendWithCtrlEnter, setSendWithCtrlEnter] = useState(() => {
    try {
      return localStorage.getItem('mika_send_with_ctrl_enter') === 'true';
    } catch {
      return false;
    }
  });

  const [uiAnimations, setUiAnimations] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_ui_animations');
      if (saved === 'false') return false;
      if (saved === 'true') return true;
      return !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    } catch {
      return true;
    }
  });
  const [accentTheme, setAccentTheme] = useState(() => getStoredAccentTheme());
  const [mascotConfig, setMascotConfig] = useState(() => getStoredMascotConfig());
  const [welcomeIconMode, setWelcomeIconMode] = useState(() => getStoredWelcomeIconMode());
  const [mascotUploadError, setMascotUploadError] = useState('');
  const mascotFileInputRef = useRef(null);

  const handleSelectAccent = (presetId) => {
    const saved = saveAccentTheme(presetId);
    setAccentTheme(saved);
  };

  const handleSelectWelcomeIconMode = (nextMode) => {
    const saved = saveWelcomeIconMode(nextMode);
    setWelcomeIconMode(saved);
    const shouldShow = saved === 'mascot';
    if (Boolean(showMascot) !== shouldShow && typeof handleMascotToggle === 'function') {
      handleMascotToggle();
    }
  };

  const handleSelectMascot = (mascotId) => {
    setMascotUploadError('');
    const next = saveMascotConfig({ id: mascotId });
    setMascotConfig(next);
    if (welcomeIconMode !== 'mascot') {
      handleSelectWelcomeIconMode('mascot');
    }
  };

  const handleCustomMascotFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMascotUploadError('');
    try {
      const dataUrl = await processCustomMascotUpload(file);
      const next = saveMascotConfig({ id: 'custom', customDataUrl: dataUrl });
      setMascotConfig(next);
      if (welcomeIconMode !== 'mascot') {
        handleSelectWelcomeIconMode('mascot');
      }
    } catch (err) {
      setMascotUploadError(err.message || 'Could not upload custom mascot.');
    } finally {
      if (mascotFileInputRef.current) mascotFileInputRef.current.value = '';
    }
  };

  const handleClearCustomMascot = () => {
    const next = saveMascotConfig({ id: 'mika-robot', customDataUrl: '' });
    setMascotConfig(next);
  };

  const handleUiAnimationsToggle = () => {
    const next = !uiAnimations;
    setUiAnimations(next);
    try {
      localStorage.setItem('mika_ui_animations', String(next));
      if (next) {
        document.documentElement.classList.remove('mika-reduce-motion');
      } else {
        document.documentElement.classList.add('mika-reduce-motion');
      }
      window.dispatchEvent(new Event('mika_settings_changed'));
    } catch {}
  };

  const handleSendShortcutChange = (val) => {
    const enabled = Boolean(val);
    setSendWithCtrlEnter(enabled);
    try {
      localStorage.setItem('mika_send_with_ctrl_enter', String(enabled));
      window.dispatchEvent(new Event('mika_settings_changed'));
    } catch {}
  };

  return (
    <div className="space-y-6">
      {/* Theme Selector */}
      <div>
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          {t('settings.appearance.theme', 'THEME')}
        </label>
        <div className="grid grid-cols-3 gap-2">
          <button 
            type="button" 
            onClick={() => handleThemeChange('light')}
            className={`py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              theme === 'light'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/20'
                : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-750'
            }`}
          >
            <Sun size={14} /> {t('settings.appearance.theme_light', 'Light')}
          </button>
          <button 
            type="button" 
            onClick={() => handleThemeChange('dark')}
            className={`py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              theme === 'dark'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/20'
                : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-755'
            }`}
          >
            <Moon size={14} /> {t('settings.appearance.theme_dark', 'Dark')}
          </button>
          <button 
            type="button" 
            onClick={() => handleThemeChange('system')}
            className={`py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              theme === 'system'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/20'
                : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-750'
            }`}
          >
            <Monitor size={14} /> {t('settings.appearance.theme_system', 'System')}
          </button>
        </div>
      </div>

      {/* Language Selector with Custom Dropdown */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
            {t('settings.appearance.language', 'LANGUAGE')}
          </label>
          <span className="text-[11px] text-gray-400">
            {t('settings.appearance.language_desc', 'Select application language')}
          </span>
        </div>
        <LanguageSelectDropdown
          selectedLanguage={language}
          onSelectLanguage={(newLang) => handleLanguageChange(newLang)}
          hasWallpaper={false}
        />
      </div>

      {/* Chat Wallpaper Selector */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center justify-between mb-2">
          <div>
            <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
              {t('settings.appearance.wallpaper', 'WALLPAPER')}
            </label>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('settings.appearance.wallpaper_desc', 'Curated backdrops for your chat workspace.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAllWallpapers(prev => !prev)}
            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer transition-colors"
          >
            {showAllWallpapers ? t('settings.appearance.show_less', 'Show less') : t('settings.appearance.show_more', 'More…')}
          </button>
        </div>

        <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2 ${showAllWallpapers ? 'max-h-60 overflow-y-auto pr-1' : ''} select-none`}>
          {/* Tile 1: None */}
          <button
            type="button"
            onClick={() => handleWallpaperChange('')}
            className={`relative rounded-xl border p-2 flex flex-col items-center justify-center h-20 transition-all cursor-pointer ${
              !selectedWallpaper 
                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-500/20 shadow-xs' 
                : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 hover:border-gray-300'
            }`}
            title={t('settings.appearance.wallpaper_none', 'None (Clean background)')}
          >
            <span className="text-xs font-medium text-gray-600 dark:text-gray-300">{t('settings.appearance.wallpaper_none', 'None')}</span>
            {!selectedWallpaper && (
              <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-emerald-500 text-white rounded-full flex items-center justify-center">
                <Check size={9} />
              </span>
            )}
          </button>

          {/* Wallpaper thumbnails */}
          {(showAllWallpapers ? actualWallpapers : actualWallpapers.slice(0, 3)).map(wp => {
            const isSelected = selectedWallpaper === wp.path;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => handleWallpaperChange(wp.path)}
                className={`relative rounded-xl border overflow-hidden h-20 group transition-all cursor-pointer ${
                  isSelected 
                    ? 'border-emerald-500 ring-2 ring-emerald-500/30 shadow-xs' 
                    : 'border-gray-200 hover:border-gray-400'
                }`}
                title={wp.name}
              >
                <img 
                  src={wp.path} 
                  alt={wp.name} 
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                  loading="lazy"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-1 pt-3">
                  <p className="text-[9px] font-medium text-white truncate text-center leading-tight">
                    {wp.name}
                  </p>
                </div>
                {isSelected && (
                  <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-emerald-500 text-white rounded-full flex items-center justify-center shadow-xs">
                    <Check size={9} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Theme Picker (6 Curated Presets) */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          ACCENT THEME
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {ACCENT_PRESETS.map((preset) => {
            const isSelected = accentTheme === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectAccent(preset.id)}
                className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white dark:bg-[#1e2532] border-[var(--mika-accent)] ring-2 ring-[var(--mika-accent-soft)] text-gray-900 dark:text-white shadow-xs'
                    : 'bg-gray-50 dark:bg-[#141923] border-gray-200 dark:border-[#2a3038] text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shadow-xs"
                  style={{ backgroundColor: preset.swatch }}
                >
                  {isSelected && <Check size={11} className="text-white" />}
                </span>
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Welcome Center Icon Mode (Mascot | Mika AI Logo | Minimal) & Mascot Picker */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-3">
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
            WELCOME CENTER ICON
          </label>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Choose a playful mascot, Mika AI&apos;s accent-tinted brand logo, or a pure minimal layout.
          </p>
        </div>

        {/* 3-Mode Segmented Selector */}
        <div className="grid grid-cols-3 gap-2">
          {WELCOME_ICON_MODES.map((opt) => {
            const active = welcomeIconMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectWelcomeIconMode(opt.id)}
                className={`flex flex-col items-start gap-0.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1e2532] border-[var(--mika-accent)] ring-2 ring-[var(--mika-accent-soft)] shadow-xs'
                    : 'bg-gray-50 dark:bg-[#141923] border-gray-200 dark:border-[#2a3038] hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3] flex items-center gap-1.5">
                  <span>{opt.label}</span>
                  {active && <Check size={11} style={{ color: 'var(--mika-accent)' }} />}
                </span>
                <span className="text-[10.5px] text-gray-500 dark:text-gray-400 leading-tight">
                  {opt.desc}
                </span>
              </button>
            );
          })}
        </div>

        {/* 8 Built-in Mascots Grid */}
        <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2 transition-opacity ${welcomeIconMode === 'mascot' ? 'opacity-100' : 'opacity-50'}`}>
          {BUILTIN_MASCOTS.map((m) => {
            const isPicked = welcomeIconMode === 'mascot' && mascotConfig.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectMascot(m.id)}
                className={`relative flex flex-col items-center gap-1.5 p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  isPicked
                    ? 'bg-white dark:bg-[#1e2532] border-[var(--mika-accent)] ring-2 ring-[var(--mika-accent-soft)] shadow-xs'
                    : 'bg-gray-50 dark:bg-[#141923] border-gray-200 dark:border-[#2a3038] hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="h-10 flex items-center justify-center">
                  <MascotRenderer mascotId={m.id} size={36} isDarkMode={theme === 'dark'} />
                </div>
                <span className="text-[11px] font-medium text-gray-800 dark:text-gray-200 truncate w-full">
                  {m.name}
                </span>
                {isPicked && (
                  <span
                    className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full text-white flex items-center justify-center"
                    style={{ backgroundColor: 'var(--mika-accent)' }}
                  >
                    <Check size={10} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Custom Mascot Upload Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 dark:bg-[#141923] border border-gray-200 dark:border-[#2a3038]">
          <div className="flex items-center gap-2.5 min-w-0">
            {mascotConfig.customDataUrl ? (
              <img
                src={mascotConfig.customDataUrl}
                alt="Custom Mascot"
                className="w-9 h-9 rounded-lg object-contain bg-white dark:bg-[#0f141e] border border-gray-200 dark:border-[#2e3640] p-0.5 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#0f141e] border border-dashed border-gray-300 dark:border-[#2e3640] flex items-center justify-center text-gray-400 shrink-0">
                <Upload size={14} />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                Custom Mascot
              </p>
              <p className="text-[10.5px] text-gray-500 dark:text-gray-400 truncate">
                Upload .png, .svg, .webp, or .gif (max 512 KB)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <input
              ref={mascotFileInputRef}
              type="file"
              accept=".png,.svg,.webp,.gif,image/png,image/svg+xml,image/webp,image/gif"
              onChange={handleCustomMascotFile}
              className="hidden"
            />
            {mascotConfig.customDataUrl && (
              <>
                <button
                  type="button"
                  onClick={() => handleSelectMascot('custom')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    welcomeIconMode === 'mascot' && mascotConfig.id === 'custom'
                      ? 'mika-accent-soft'
                      : 'bg-white dark:bg-[#1a1f27] border-gray-200 dark:border-[#2e3640] text-gray-700 dark:text-gray-200'
                  }`}
                >
                  {welcomeIconMode === 'mascot' && mascotConfig.id === 'custom' ? 'Active' : 'Use'}
                </button>
                <button
                  type="button"
                  onClick={handleClearCustomMascot}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="Remove custom mascot"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => mascotFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#1a1f27] hover:bg-gray-100 dark:hover:bg-[#232a33] text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-[#2e3640] transition-colors cursor-pointer"
            >
              <Upload size={12} />
              <span>Upload</span>
            </button>
          </div>
        </div>
        {mascotUploadError && (
          <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
            {mascotUploadError}
          </p>
        )}
      </div>

      {/* Send Message Shortcut */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          Send Message Shortcut
        </label>
        <MikaSelect
          value={sendWithCtrlEnter}
          onChange={handleSendShortcutChange}
          options={[
            { value: false, label: 'Enter to send (Shift + Enter for new line)' },
            { value: true, label: 'Ctrl + Enter to send (Enter for new line)' },
          ]}
        />
      {/* UI Animations */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-gray-800 dark:text-gray-200">UI Animations</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Enable smooth button press feedback and subtle menu transitions. Turn off for instant, zero-motion responsiveness.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={uiAnimations}
          onClick={handleUiAnimationsToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            uiAnimations ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
          }`}
          title={uiAnimations ? 'Disable UI Animations' : 'Enable UI Animations'}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
              uiAnimations ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>

    {/* App Version */}
    <div className="pt-4 border-t border-gray-200/80 dark:border-[#2a3038]">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[13.5px] font-semibold text-gray-900 dark:text-[#e6edf3]">
          Mika AI v1.0.0
        </span>
        <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
          Open Source
        </span>
      </div>
    </div>
    </div>
  );
}
