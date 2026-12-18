export const SUPPORTED_LANGUAGES = [
  {
    code: 'en',
    name: 'English',
    native: 'English',
    region: 'United States',
    flag: '🇺🇸',
    direction: 'ltr'
  },
  {
    code: 'bn',
    name: 'Bengali',
    native: 'বাংলা',
    region: 'Bangladesh / India',
    flag: '🇧🇩',
    direction: 'ltr'
  },
  {
    code: 'es',
    name: 'Spanish',
    native: 'Español',
    region: 'Spain / Latin America',
    flag: '🇪🇸',
    direction: 'ltr'
  },
  {
    code: 'fr',
    name: 'French',
    native: 'Français',
    region: 'France',
    flag: '🇫🇷',
    direction: 'ltr'
  },
  {
    code: 'de',
    name: 'German',
    native: 'Deutsch',
    region: 'Germany',
    flag: '🇩🇪',
    direction: 'ltr'
  },
  {
    code: 'ja',
    name: 'Japanese',
    native: '日本語',
    region: 'Japan',
    flag: '🇯🇵',
    direction: 'ltr'
  },
  {
    code: 'zh',
    name: 'Chinese (Simplified)',
    native: '简体中文',
    region: 'China',
    flag: '🇨🇳',
    direction: 'ltr'
  }
];

export const normalizeLanguageCode = (code) => {
  if (!code) return 'en';
  const c = String(code).toLowerCase().trim();
  if (c.startsWith('bn')) return 'bn';
  if (c.startsWith('es')) return 'es';
  if (c.startsWith('fr')) return 'fr';
  if (c.startsWith('de')) return 'de';
  if (c.startsWith('ja')) return 'ja';
  if (c.startsWith('zh')) return 'zh';
  return 'en';
};

export const getLanguageByCode = (code) => {
  const norm = normalizeLanguageCode(code);
  return SUPPORTED_LANGUAGES.find(l => l.code === norm) || SUPPORTED_LANGUAGES[0];
};

export const formatLanguageLabel = (lang) => {
  if (!lang) return 'English';
  if (lang.native && lang.native !== lang.name) {
    return `${lang.name} (${lang.native})`;
  }
  return lang.name;
};
