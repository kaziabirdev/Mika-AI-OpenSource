import React, { useState, useRef } from 'react';
import { Trash2, Check, Download, Upload } from 'lucide-react';

export default function DataTab({
  t,
  storageStats = { conversations: 0, messages: 0, sizeKb: '0' },
  handleExportChats,
  showClearConfirm = false,
  setShowClearConfirm,
  handleConfirmClearAllChats,
  clearSuccess = false,
  showResetConfirm = false,
  setShowResetConfirm,
  handleResetSettings,
  resetSuccess = false
}) {
  const [startOffline, setStartOffline] = useState(() => {
    try {
      return localStorage.getItem('mika_start_offline') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleStartOffline = () => {
    const next = !startOffline;
    setStartOffline(next);
    try {
      localStorage.setItem('mika_start_offline', String(next));
      window.dispatchEvent(new Event('mika_settings_changed'));
    } catch {}
  };

  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const backupInputRef = useRef(null);

  const notify = (message, type = 'success') => {
    window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message, type } }));
  };

  const handleExportFullBackup = async () => {
    setIsExportingBackup(true);
    try {
      const res = await fetch('/api/backup/export');
      if (!res.ok) throw new Error('Failed to export backup');
      const data = await res.json();

      let localChats = [];
      try {
        localChats = JSON.parse(localStorage.getItem('mika_chats') || '[]');
      } catch {}

      const merged = {
        ...data,
        chats: Array.isArray(localChats) && localChats.length > 0 ? localChats : (data.chats || []),
        ui_preferences: {
          theme: localStorage.getItem('mika_theme') || 'system',
          language: localStorage.getItem('mika_language') || 'en',
          mika_send_with_ctrl_enter: localStorage.getItem('mika_send_with_ctrl_enter') === 'true',
          mika_start_offline: localStorage.getItem('mika_start_offline') === 'true',
        },
      };

      const blob = new Blob([JSON.stringify(merged, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mika-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Full backup downloaded');
    } catch {
      notify('Failed to export full backup', 'error');
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleImportFullBackup = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImportingBackup(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(result.error || 'Invalid or corrupted backup file');
      }

      if (Array.isArray(parsed.chats) && parsed.chats.length > 0) {
        try {
          const existing = JSON.parse(localStorage.getItem('mika_chats') || '[]');
          const seen = new Set(existing.map((c) => String(c.id)));
          const merged = [...existing];
          parsed.chats.forEach((c) => {
            if (c && c.id != null && !seen.has(String(c.id))) {
              merged.push(c);
              seen.add(String(c.id));
            }
          });
          localStorage.setItem('mika_chats', JSON.stringify(merged));
        } catch {}
      }

      if (parsed.ui_preferences && typeof parsed.ui_preferences === 'object') {
        const prefs = parsed.ui_preferences;
        if (prefs.theme) localStorage.setItem('mika_theme', prefs.theme);
        if (prefs.language) localStorage.setItem('mika_language', prefs.language);
        if (typeof prefs.mika_send_with_ctrl_enter === 'boolean') {
          localStorage.setItem('mika_send_with_ctrl_enter', String(prefs.mika_send_with_ctrl_enter));
        }
        if (typeof prefs.mika_start_offline === 'boolean') {
          localStorage.setItem('mika_start_offline', String(prefs.mika_start_offline));
        }
        window.dispatchEvent(new Event('mika_settings_changed'));
      }

      notify(`Restored ${result.imported_chats || 0} chats and ${result.imported_memories || 0} memories`);
    } catch (err) {
      notify(err.message || 'Invalid or corrupted backup file', 'error');
    } finally {
      setIsImportingBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Storage */}
      <div>
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          STORAGE
        </label>
        <p className="text-xs text-gray-700 dark:text-gray-300 font-medium">
          {storageStats.conversations} conversations · {storageStats.messages} messages · {storageStats.sizeKb} KB
        </p>
        <p className="text-[11px] text-gray-400 mt-1">
          Stored locally in your browser. No conversation data leaves your device.
        </p>
      </div>

      {/* Privacy & Connectivity */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-gray-800 dark:text-gray-200">Start in Offline Mode</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Always launch Mika AI disconnected from the internet (local models only). You can still toggle Online mode anytime from the top bar.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={startOffline}
          onClick={handleToggleStartOffline}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            startOffline ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
          }`}
          title={startOffline ? 'Disable Start in Offline Mode' : 'Enable Start in Offline Mode'}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
              startOffline ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Full Backup & Restore */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-3">
        <div>
          <p className="text-xs font-medium text-gray-800 dark:text-gray-200">Full Backup &amp; Restore</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Includes chats, memories, instructions, and preferences. API keys are excluded for security.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportFullBackup}
            disabled={isExportingBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download size={13} />
            {isExportingBackup ? 'Exporting…' : 'Export Full Backup'}
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            disabled={isImportingBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-emerald-500/40 text-xs font-semibold text-gray-800 dark:text-gray-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Upload size={13} />
            {isImportingBackup ? 'Restoring…' : 'Import / Restore Backup'}
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFullBackup}
            className="hidden"
          />
        </div>
      </div>

      {/* Export */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-gray-800 dark:text-gray-200">Export conversations</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Download a JSON backup of all chats and messages.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportChats}
          className="px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
        >
          Export JSON
        </button>
      </div>

      {/* Chat History */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          {t('settings.data.clear_all_chats', 'CHAT HISTORY')}
        </label>
        {showClearConfirm ? (
          <div className="p-3 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl space-y-2">
            <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">{t('settings.data.clear_all_chats', 'Clear all chat history?')}</p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {t('settings.data.clear_all_chats_desc', 'This will permanently delete all conversations on this device.')}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAllChats}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer flex items-center gap-1"
              >
                <Trash2 size={12} /> {t('common.delete', 'Delete')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{t('settings.data.clear_all_chats', 'Clear all chat history')}</p>
                {clearSuccess && (
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950 font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Check size={10} /> Cleared
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                {t('settings.data.clear_all_chats_desc', 'Permanently erase all conversation threads.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-red-700 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors cursor-pointer"
            >
              {t('settings.data.clear_chats_btn', 'Clear chats')}
            </button>
          </div>
        )}
      </div>

      {/* Reset Preferences */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          {t('settings.data.reset_all_settings', 'RESET')}
        </label>
        {showResetConfirm ? (
          <div className="p-3 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl space-y-2">
            <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">{t('settings.data.reset_all_settings', 'Reset settings to defaults?')}</p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {t('settings.data.reset_all_settings_desc', 'This will revert theme, model, voice, and wallpaper settings. Chat history is preserved.')}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleResetSettings}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-gray-900 hover:bg-black transition-colors cursor-pointer"
              >
                {t('settings.data.reset_settings_btn', 'Reset')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{t('settings.data.reset_all_settings', 'Restore default settings')}</p>
                {resetSuccess && (
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950 font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                    <Check size={10} /> Restored
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                {t('settings.data.reset_all_settings_desc', 'Reset preferences back to factory defaults.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors cursor-pointer"
            >
              {t('settings.data.reset_settings_btn', 'Reset preferences')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
