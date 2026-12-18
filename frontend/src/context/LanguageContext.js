import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { SUPPORTED_LANGUAGES, normalizeLanguageCode, getLanguageByCode } from '../i18n/languages';
import enTranslations from '../i18n/translations/en.json';
import bnTranslations from '../i18n/translations/bn.json';
import esTranslations from '../i18n/translations/es.json';
import frTranslations from '../i18n/translations/fr.json';
import deTranslations from '../i18n/translations/de.json';
import jaTranslations from '../i18n/translations/ja.json';
import zhTranslations from '../i18n/translations/zh.json';

const TRANSLATIONS = {
  en: enTranslations,
  bn: bnTranslations,
  es: esTranslations,
  fr: frTranslations,
  de: deTranslations,
  ja: jaTranslations,
  zh: zhTranslations,
};

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_language');
      return normalizeLanguageCode(saved || 'en');
    } catch {
      return 'en';
    }
  });

  const setLanguage = useCallback((newLang) => {
    const norm = normalizeLanguageCode(newLang);
    setLanguageState(norm);
    try {
      localStorage.setItem('mika_language', norm);
    } catch (e) {
      console.warn('Failed saving language to localStorage:', e);
    }
    window.dispatchEvent(new CustomEvent('languageChanged', { detail: { language: norm } }));
  }, []);

  // Listen to cross-tab storage changes and custom events
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'mika_language' && e.newValue) {
        setLanguageState(normalizeLanguageCode(e.newValue));
      }
    };
    const handleCustom = (e) => {
      if (e?.detail?.language) {
        setLanguageState(normalizeLanguageCode(e.detail.language));
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('languageChanged', handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('languageChanged', handleCustom);
    };
  }, []);

  // Translation helper: t('settings.appearance.theme', 'THEME')
  const t = useCallback((key, fallback = '') => {
    if (!key) return '';
    const currentDict = TRANSLATIONS[language] || TRANSLATIONS.en;
    const fallbackDict = TRANSLATIONS.en;

    const lookup = (dict, path) => {
      if (!dict) return undefined;
      const parts = path.split('.');
      let cur = dict;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in cur) {
          cur = cur[p];
        } else {
          return undefined;
        }
      }
      return typeof cur === 'string' ? cur : undefined;
    };

    const res = lookup(currentDict, key);
    if (res !== undefined) return res;

    const fb = lookup(fallbackDict, key);
    if (fb !== undefined) return fb;

    return fallback || key;
  }, [language]);

  const currentLanguageMeta = useMemo(() => {
    return getLanguageByCode(language);
  }, [language]);

  const value = useMemo(() => ({
    language,
    setLanguage,
    t,
    currentLanguageMeta,
    supportedLanguages: SUPPORTED_LANGUAGES
  }), [language, setLanguage, t, currentLanguageMeta]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}

export function useTranslation() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    // Fallback if rendered outside provider during test or SSR
    return {
      t: (key, fallback = '') => fallback || key,
      language: 'en',
      setLanguage: () => {},
      currentLanguageMeta: SUPPORTED_LANGUAGES[0],
      supportedLanguages: SUPPORTED_LANGUAGES
    };
  }
  return {
    t: ctx.t,
    language: ctx.language,
    setLanguage: ctx.setLanguage,
    currentLanguageMeta: ctx.currentLanguageMeta,
    supportedLanguages: ctx.supportedLanguages
  };
}

export default LanguageContext;
