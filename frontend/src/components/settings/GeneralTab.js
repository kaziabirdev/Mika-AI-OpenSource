import React, { useState } from 'react';
import { Sun, Moon, Monitor, Check, RefreshCw, Download, AlertCircle, WifiOff } from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import LanguageSelectDropdown from '../LanguageSelectDropdown';
import MikaSelect from '../common/MikaSelect';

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

      {/* Mascot Toggle */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          {t('settings.appearance.mascot', 'MASCOT')}
        </label>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{t('settings.appearance.mascot_title', 'Animated Screen Mascot')}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('settings.appearance.mascot_desc', 'Playful companion that reacts to typing and mouse movements.')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showMascot}
            onClick={handleMascotToggle}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              showMascot ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
            }`}
            title={showMascot ? "Disable Mascot" : "Enable Mascot"}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                showMascot ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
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

    {/* App Version & Updates */}
    <AppVersionUpdateCard />
    </div>
  );
}

function AppVersionUpdateCard() {
  const [checking, setChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState(null);

  const handleCheckUpdate = async () => {
    setChecking(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/system/check-update`);
      const data = await res.json();
      setUpdateResult(data);
    } catch {
      setUpdateResult({
        status: 'error',
        current_version: '1.0.0',
        message: 'Could not reach GitHub right now. Try again later.',
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="pt-4 border-t border-gray-200/80 dark:border-[#2a3038] space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13.5px] font-semibold text-gray-900 dark:text-[#e6edf3]">
            Mika AI v1.0.0
          </span>
          <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
            Open Source
          </span>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={handleCheckUpdate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-700 transition-colors cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw size={13} className={checking ? 'animate-spin' : ''} />
          <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
        </button>
      </div>

      {updateResult && (
        <div className="text-xs">
          {updateResult.status === 'up_to_date' && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300">
              <Check size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{updateResult.message || `You're on the latest version (v${updateResult.current_version || '1.0.0'})`}</span>
            </div>
          )}

          {updateResult.status === 'update_available' && (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300/80 dark:border-emerald-700/60 text-emerald-900 dark:text-emerald-200">
              <div className="min-w-0">
                <span className="font-semibold">v{updateResult.latest_version} available</span>
                <span className="text-emerald-700/80 dark:text-emerald-300/80 ml-1.5">
                  (current: v{updateResult.current_version})
                </span>
              </div>
              <a
                href={updateResult.release_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shrink-0"
              >
                <Download size={12} />
                <span>Download Update →</span>
              </a>
            </div>
          )}

          {(updateResult.status === 'offline' || updateResult.status === 'error') && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-100/80 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/70 text-zinc-600 dark:text-zinc-300">
              {updateResult.status === 'offline' ? (
                <WifiOff size={13} className="shrink-0 text-zinc-500 dark:text-zinc-400" />
              ) : (
                <AlertCircle size={13} className="shrink-0 text-zinc-500 dark:text-zinc-400" />
              )}
              <span>{updateResult.message}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
