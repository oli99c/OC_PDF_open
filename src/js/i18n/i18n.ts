import i18next from 'i18next';
import HttpBackend from 'i18next-http-backend';
import { setStoredItem } from '../utils/safe-storage.js';
import { fillPlaceholders } from './placeholders.js';
import enCommon from '../../../public/locales/en/common.json';
import enTools from '../../../public/locales/en/tools.json';

// Supported languages
const allLanguages = [
  'en',
  'ar',
  'be',
  'ru',
  'fr',
  'de',
  'es',
  'zh',
  'zh-TW',
  'vi',
  'tr',
  'id',
  'it',
  'pt',
  'pl',
  'nl',
  'da',
  'sv',
  'ko',
  'ja',
  'uk',
  'sk',
  'ca',
  'fa',
] as const;
export type SupportedLanguage = (typeof allLanguages)[number];

// VITE_ENABLED_LANGUAGES (ex. "fr,en") limite les langues proposées.
// L'anglais reste toujours actif (langue de repli). Vide = toutes les langues.
const enabledLanguagesEnv: string =
  import.meta.env.VITE_ENABLED_LANGUAGES || '';
export const supportedLanguages: readonly SupportedLanguage[] =
  enabledLanguagesEnv.trim()
    ? allLanguages.filter(
        (lang) =>
          lang === 'en' ||
          enabledLanguagesEnv
            .split(',')
            .map((l) => l.trim())
            .includes(lang)
      )
    : allLanguages;

export const languageNames: Record<SupportedLanguage, string> = {
  en: 'English',
  ar: 'العربية',
  be: 'Беларуская',
  ru: 'Русский',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  zh: '中文',
  'zh-TW': '繁體中文（台灣）',
  vi: 'Tiếng Việt',
  tr: 'Türkçe',
  id: 'Bahasa Indonesia',
  it: 'Italiano',
  pt: 'Português',
  pl: 'Polski',
  nl: 'Nederlands',
  da: 'Dansk',
  sv: 'Svenska',
  ko: '한국어',
  ja: '日本語',
  uk: 'Українська',
  sk: 'Slovenčina',
  ca: 'Català',
  fa: 'فارسی',
};

export const getLanguageFromUrl = (): SupportedLanguage => {
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
  let path = window.location.pathname;

  if (basePath && basePath !== '/' && path.startsWith(basePath)) {
    path = path.slice(basePath.length) || '/';
  }

  if (!path.startsWith('/')) {
    path = '/' + path;
  }

  const langMatch = path.match(
    /^\/(en|ar|fr|es|de|zh|zh-TW|vi|tr|id|it|pt|nl|be|da|ko|sv|ru|ja|uk|sk|ca|fa)(?:\/|$)/
  );
  if (
    langMatch &&
    supportedLanguages.includes(langMatch[1] as SupportedLanguage)
  ) {
    return langMatch[1] as SupportedLanguage;
  }

  return 'en';
};

export const LANGUAGE_CHOICE_KEY = 'bentopdf-language';

let initPromise: Promise<typeof i18next> | null = null;

const runInit = async (): Promise<typeof i18next> => {
  const currentLang = getLanguageFromUrl();
  // mémorise la langue de la page : les liens sans préfixe (retour à
  // l'accueil, BASE_URL) sont alors redirigés vers cette langue par
  // language-redirect.js au lieu de retomber sur l'anglais.
  if (currentLang !== 'en') setStoredItem(LANGUAGE_CHOICE_KEY, currentLang);

  await i18next.use(HttpBackend).init({
    lng: currentLang,
    fallbackLng: 'en',
    supportedLngs: supportedLanguages as unknown as string[],
    ns: currentLang === 'en' ? ['common', 'tools'] : ['common', 'tools', 'ui'],
    defaultNS: 'common',
    preload: [currentLang],
    partialBundledLanguages: true,
    resources: {
      en: {
        common: enCommon,
        tools: enTools,
        ui: {},
      },
    },
    backend: {
      loadPath: `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}locales/{{lng}}/{{ns}}.json`,
    },
    interpolation: {
      escapeValue: false,
    },
  });

  await i18next.loadNamespaces('tools');
  if (currentLang !== 'en') {
    try {
      await i18next.loadNamespaces('ui');
    } catch (error) {
      console.warn('[i18n] Could not load interface messages:', error);
    }
  }

  return i18next;
};

export const initI18n = (): Promise<typeof i18next> => {
  initPromise ??= runInit();
  return initPromise;
};

const domReady = (): Promise<void> =>
  document.readyState === 'loading'
    ? new Promise((resolve) =>
        document.addEventListener('DOMContentLoaded', () => resolve(), {
          once: true,
        })
      )
    : Promise.resolve();

const I18N_READY_TIMEOUT_MS = 5000;

// Fichiers déposés ou choisis avant que la page soit prête : gardés, puis
// transmis à l'outil (#file-input) une fois toutes les initialisations faites.
let earlyFiles: File[] | null = null;
let earlyInputChange = false;
let pendingReady = 0;

const holdDrop = (event: DragEvent) => {
  event.preventDefault();
  const files = event.dataTransfer?.files;
  if (event.type === 'drop' && files && files.length > 0) {
    earlyFiles = Array.from(files);
  }
};
const holdChange = (event: Event) => {
  if ((event.target as HTMLElement | null)?.id === 'file-input') {
    earlyInputChange = true;
  }
};

const replayEarlyFiles = (): void => {
  const dropped = earlyFiles;
  const changed = earlyInputChange;
  earlyFiles = null;
  earlyInputChange = false;
  const zone = document.getElementById('drop-zone');
  const input = document.getElementById('file-input');
  if (dropped?.length) {
    // rejoue le dépôt tel que l'utilisateur l'a fait, sur la zone de l'outil
    if (zone) {
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', {
        value: { files: dropped, types: ['Files'] },
      });
      zone.dispatchEvent(drop);
      return;
    }
    if (!(input instanceof HTMLInputElement) || typeof DataTransfer === 'undefined')
      return;
    const transfer = new DataTransfer();
    (input.multiple ? dropped : dropped.slice(0, 1)).forEach((f) =>
      transfer.items.add(f)
    );
    input.files = transfer.files;
  } else if (
    !changed ||
    !(input instanceof HTMLInputElement) ||
    !input.files?.length
  ) {
    return;
  }
  input!.dispatchEvent(new Event('change', { bubbles: true }));
};

export const onPageReady = (callback: () => void | Promise<void>): void => {
  const i18nReady = Promise.race([
    initI18n().then(
      (): void => undefined,
      (): void => undefined
    ),
    new Promise<void>((resolve) => setTimeout(resolve, I18N_READY_TIMEOUT_MS)),
  ]);
  if (pendingReady === 0) {
    window.addEventListener('dragover', holdDrop);
    window.addEventListener('drop', holdDrop);
    window.addEventListener('change', holdChange, true);
  }
  pendingReady++;
  void Promise.all([domReady(), i18nReady]).then(() => {
    // La page est prête : on cesse de retenir dépôts et choix de fichier dès
    // maintenant. Attendre la fin des initialisations (certaines chargent un
    // moteur pendant de longues secondes) ferait rejouer un fichier choisi
    // entre-temps, et l'outil le traiterait deux fois.
    window.removeEventListener('dragover', holdDrop);
    window.removeEventListener('drop', holdDrop);
    window.removeEventListener('change', holdChange, true);
    try {
      return callback();
    } finally {
      pendingReady--;
      // les outils branchent leurs écouteurs dans la partie synchrone de
      // leur initialisation : le fichier retenu leur est remis juste après
      if (pendingReady === 0) setTimeout(replayEarlyFiles, 0);
    }
  });
};

export const t = (key: string, options?: Record<string, unknown>): string => {
  return i18next.t(key, options);
};

export const hasKey = (key: string): boolean => i18next.exists(key);

export const trText = (
  text: string,
  params?: Record<string, string | number>
): string => {
  const language = i18next.language;
  let template = text;
  if (i18next.isInitialized && language && language !== 'en') {
    const translated = i18next.getResource(language, 'ui', text, {
      keySeparator: false,
    });
    if (typeof translated === 'string' && translated) template = translated;
  }
  return fillPlaceholders(template, params);
};

const escapeForHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const trHtml = (
  text: string,
  params?: Record<string, string | number>
): string => escapeForHtml(trText(text, params));

export const changeLanguage = (lang: SupportedLanguage): void => {
  if (!supportedLanguages.includes(lang)) return;
  setStoredItem(LANGUAGE_CHOICE_KEY, lang);

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
  let relativePath = window.location.pathname;

  if (basePath && basePath !== '/' && relativePath.startsWith(basePath)) {
    relativePath = relativePath.slice(basePath.length) || '/';
  }

  if (!relativePath.startsWith('/')) {
    relativePath = '/' + relativePath;
  }

  let pagePathWithoutLang = relativePath;
  const langPrefixMatch = relativePath.match(
    /^\/(en|ar|fr|es|de|zh|zh-TW|vi|tr|id|it|pt|nl|be|da|ko|sv|ru|ja|uk|sk|ca|fa)(\/.*)?$/
  );
  if (langPrefixMatch) {
    pagePathWithoutLang = langPrefixMatch[2] || '/';
  }

  if (!pagePathWithoutLang.startsWith('/')) {
    pagePathWithoutLang = '/' + pagePathWithoutLang;
  }

  let newRelativePath: string;
  if (lang === 'en') {
    newRelativePath = pagePathWithoutLang;
  } else {
    newRelativePath =
      pagePathWithoutLang === '/'
        ? `/${lang}`
        : `/${lang}${pagePathWithoutLang}`;
  }

  let newPath: string;
  if (basePath && basePath !== '/') {
    newPath = basePath + newRelativePath;
  } else {
    newPath = newRelativePath;
  }

  newPath = newPath.replace(/\/+/g, '/');

  const newUrl = newPath + window.location.search + window.location.hash;
  window.location.href = newUrl;
};

// Apply translations to all elements with data-i18n attribute
export const applyTranslations = (): void => {
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.getAttribute('data-i18n');
    if (key) {
      const translation = t(key);
      if (translation && translation !== key) {
        element.textContent = translation;
      }
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const key = element.getAttribute('data-i18n-placeholder');
    if (key && element instanceof HTMLInputElement) {
      const translation = t(key);
      if (translation && translation !== key) {
        element.placeholder = translation;
      }
    }
  });

  document.querySelectorAll('[data-i18n-title]').forEach((element) => {
    const key = element.getAttribute('data-i18n-title');
    if (key) {
      const translation = t(key);
      if (translation && translation !== key) {
        (element as HTMLElement).title = translation;
      }
    }
  });

  // exemples de saisie écrits en anglais dans les pages, sans clé dédiée
  document
    .querySelectorAll<HTMLInputElement>(
      'input[placeholder]:not([data-i18n-placeholder])'
    )
    .forEach((input) => {
      const translated = trText(input.placeholder);
      if (translated) input.placeholder = translated;
    });

  document.documentElement.lang = i18next.language;
  document.documentElement.dir = ['ar', 'fa'].includes(i18next.language)
    ? 'rtl'
    : 'ltr';
};

export const rewriteLinks = (): void => {
  const currentLang = getLanguageFromUrl();
  if (currentLang === 'en') return;

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
  const links = document.querySelectorAll('a[href]');

  links.forEach((link) => {
    const href = link.getAttribute('href');
    if (!href) return;

    if (
      href.startsWith('http') ||
      href.startsWith('//') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('#') ||
      href.startsWith('javascript:') ||
      href.startsWith('data:') ||
      href.startsWith('vbscript:')
    ) {
      return;
    }

    if (href.includes('/assets/')) {
      return;
    }

    const pathOnly =
      basePath && basePath !== '/' && href.startsWith(`${basePath}/`)
        ? href.slice(basePath.length)
        : href;
    if (/^\/(blog|docs)(\/|$|[?#])/.test(pathOnly)) {
      return;
    }

    const langPrefixRegex = new RegExp(
      `^(${basePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})?/?(en|ar|fr|es|de|zh|zh-TW|vi|tr|id|it|pt|nl|be|da|ko|sv|ru|ja|uk|sk|ca|fa)(/|$|[?#])`
    );
    if (langPrefixRegex.test(href)) {
      return;
    }

    let newHref: string;
    if (basePath && basePath !== '/' && href.startsWith(basePath)) {
      const pathAfterBase = href.slice(basePath.length);
      newHref = `${basePath}/${currentLang}${pathAfterBase}`;
    } else if (href.startsWith('/')) {
      if (basePath && basePath !== '/') {
        newHref = `${basePath}/${currentLang}${href}`;
      } else {
        newHref = `/${currentLang}${href}`;
      }
    } else if (href === '' || href === 'index.html') {
      if (basePath && basePath !== '/') {
        newHref = `${basePath}/${currentLang}/`;
      } else {
        newHref = `/${currentLang}/`;
      }
    } else {
      newHref = `/${currentLang}/${href}`;
    }

    newHref = newHref
      .replace(/([^:])\/+/g, '$1/')
      .replace(/^([^?#]*[^/?#])\/(?=$|[?#])/, '$1');

    link.setAttribute('href', newHref);
  });
};

export default i18next;
