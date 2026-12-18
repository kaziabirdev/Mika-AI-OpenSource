import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Globe,
  ChevronDown,
  Check,
  Search,
  X
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../i18n/languages';

export default function LanguageSelectDropdown({
  selectedLanguage = 'en',
  onSelectLanguage,
  hasWallpaper = false,
  className = ''
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Auto-focus search input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearchQuery('');
    }
  }, [isOpen]);

  // Find currently selected language metadata
  const currentLang = useMemo(() => {
    return SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage) || SUPPORTED_LANGUAGES[0];
  }, [selectedLanguage]);

  // Filtered languages based on search input
  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(l => (
      l.name.toLowerCase().includes(q) ||
      l.native.toLowerCase().includes(q) ||
      l.region.toLowerCase().includes(q) ||
      l.code.toLowerCase().includes(q)
    ));
  }, [searchQuery]);

  const handleSelect = (langCode) => {
    if (onSelectLanguage) {
      onSelectLanguage(langCode);
    }
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* TRIGGER BUTTON */}
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className={`w-full p-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer shadow-xs border ${
          hasWallpaper
            ? 'bg-white/90 dark:bg-black/40 hover:bg-white dark:hover:bg-black/50 text-gray-900 dark:text-white border-gray-200/80 dark:border-white/20 backdrop-blur-md'
            : 'bg-white dark:bg-gray-800 hover:bg-gray-50/80 dark:hover:bg-gray-750 text-gray-800 dark:text-gray-100 border-gray-200 dark:border-gray-700'
        } ${
          isOpen
            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
            : 'focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500'
        }`}
        title="Select application language"
      >
        <div className="flex items-center gap-2.5 min-w-0 pr-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 text-sm">
            {currentLang.flag ? (
              <span className="text-base leading-none select-none">{currentLang.flag}</span>
            ) : (
              <Globe size={14} />
            )}
          </div>

          <div className="flex flex-col text-left min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-gray-900 dark:text-[#e6edf3] text-xs truncate">
                {currentLang.name}
              </span>
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.2 rounded border border-emerald-200/60 dark:border-emerald-800/60 shrink-0">
                {currentLang.native}
              </span>
            </div>
            <span className="text-[11px] text-gray-400 dark:text-[#8b949e] truncate">
              {currentLang.region}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            {currentLang.code.toUpperCase()}
          </span>
          <ChevronDown
            size={15}
            className={`text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {/* POPOVER DROPDOWN MENU */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className={`absolute z-50 text-left overflow-hidden rounded-2xl shadow-2xl border flex flex-col top-full left-0 right-0 mt-1.5 max-h-[340px] ${
              hasWallpaper
                ? 'bg-white/95 dark:bg-gray-900/95 backdrop-blur-2xl border-gray-200/90 dark:border-white/15 text-gray-900 dark:text-white'
                : 'bg-white/95 dark:bg-[#1c2128]/95 backdrop-blur-xl border-gray-200/90 dark:border-[#2a3038] text-gray-900 dark:text-[#e6edf3]'
            }`}
          >
            {/* Search Input */}
            <div className={`p-2.5 pb-2 border-b shrink-0 ${hasWallpaper ? "border-gray-100 dark:border-white/10" : "border-gray-100 dark:border-[#2a3038]"}`}>
              <div className="relative flex items-center">
                <Search size={14} className="absolute left-2.5 text-gray-400 dark:text-gray-500 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search languages..."
                  className={`w-full pl-8 pr-7 py-1.5 text-xs rounded-xl outline-none transition-all ${
                    hasWallpaper
                      ? 'bg-gray-50/90 dark:bg-white/10 border border-gray-200/80 dark:border-white/15 text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-emerald-500 dark:focus:border-white/30'
                      : 'bg-gray-50 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/80 text-gray-900 dark:text-[#e6edf3] placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 p-0.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Language Options List */}
            <div className="overflow-y-auto flex-1 p-2 space-y-1 modal-custom-scroll">
              {filteredLanguages.length === 0 ? (
                <div className="px-3 py-3 text-xs text-gray-400 text-center italic">
                  No languages match &quot;{searchQuery}&quot;
                </div>
              ) : (
                filteredLanguages.map(lang => {
                  const isSelected = selectedLanguage === lang.code;

                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => handleSelect(lang.code)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all cursor-pointer group ${
                        isSelected
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 border border-emerald-500/30 shadow-2xs'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-800/60 text-gray-800 dark:text-gray-200 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-2">
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border text-sm select-none ${
                          isSelected
                            ? 'bg-emerald-100 dark:bg-emerald-900/60 border-emerald-300 dark:border-emerald-700'
                            : 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                        }`}>
                          {lang.flag ? (
                            <span className="text-base leading-none">{lang.flag}</span>
                          ) : (
                            <Globe size={13} />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3] truncate">
                              {lang.name}
                            </span>
                            <span className={`text-[11px] font-medium px-1.5 py-0.2 rounded shrink-0 ${
                              isSelected
                                ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300/60 dark:border-emerald-700/60'
                                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200/50 dark:border-gray-700/50'
                            }`}>
                              {lang.native}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-400 dark:text-[#8b949e] mt-0.5 truncate">
                            {lang.region}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                            <Check size={12} strokeWidth={2.5} />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
