import React from 'react';
import { Heart, Mail, RefreshCw } from 'lucide-react';
import defaultLogo from '../../assets/logo.png';

export default function AboutTab({
  t,
  appVersion = '1.0.0',
  logo = defaultLogo,
  onCoffeeClick,
  checkUpdate,
  updateStatus = 'Check for Updates'
}) {
  return (
    <div className="space-y-5">
      <div className="text-center">
        <img src={logo} className="w-14 h-14 mx-auto mb-2.5 rounded-xl shadow-xs" alt="Mika Logo" />
        <h3 className="font-bold text-base text-gray-900 dark:text-gray-100">Mika AI</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('settings.about.version', 'Version')} {appVersion} · Minimalist Local AI</p>
      </div>

      <div className="p-4 bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-700 rounded-xl space-y-2">
        <h4 className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">About the Project</h4>
        <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
          Developed by <strong className="text-gray-900 dark:text-gray-100 font-medium">Kazi Abir</strong> as an independent student project. Optimized to run locally and smoothly on consumer PCs without requiring heavy enterprise GPU clusters.
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">
          "Infinite within Limits" — building accessible, intelligent tools for everyone.
        </p>
        <div className="pt-2">
          <button 
            type="button"
            onClick={onCoffeeClick} 
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg transition-colors cursor-pointer"
          >
            <Heart size={12} className="text-gray-500 dark:text-gray-400" /> {t('settings.about.coffee_btn', 'Support Development')}
          </button>
        </div>
      </div>

      {/* Safety policy & terms in plain gray text */}
      <div className="p-4 bg-gray-50 dark:bg-gray-800/60 border border-gray-200/80 dark:border-gray-700 rounded-xl space-y-2 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
        <h4 className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wider">Terms & Safety</h4>
        <p>
          Mika AI is provided for personal, responsible use. Generation of illegal, harmful, or abusive content is strictly prohibited. This software is provided "as is" without warranties of any kind.
        </p>
      </div>

      <div className="text-center text-xs text-gray-500 dark:text-gray-400 pt-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full text-xs text-gray-600 dark:text-gray-300">
          <Mail size={12} /> trndggamers@gmail.com
        </div>
      </div>

      <button 
        type="button"
        onClick={checkUpdate} 
        className="w-full flex items-center justify-center gap-2 py-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl text-xs font-semibold text-gray-800 dark:text-gray-200 border border-transparent dark:border-gray-700 transition-colors cursor-pointer"
      >
        <RefreshCw size={14} className={updateStatus.includes("Checking") ? "animate-spin" : ""} /> {updateStatus === "Check for Updates" ? t('settings.about.check_updates', 'Check for Updates') : updateStatus}
      </button>
    </div>
  );
}
