// OCR : langue cochée d'office (celle de l'interface) et noms de langues
// affichés dans la langue de l'interface (« français » plutôt que « French »).

const ISO1_VERS_TESSERACT: Record<string, string> = {
  fr: 'fra',
  en: 'eng',
  de: 'deu',
  es: 'spa',
  it: 'ita',
  nl: 'nld',
  pt: 'por',
  pl: 'pol',
  sv: 'swe',
  da: 'dan',
  ru: 'rus',
  uk: 'ukr',
  tr: 'tur',
  ar: 'ara',
  fa: 'fas',
  id: 'ind',
  vi: 'vie',
  ko: 'kor',
  ja: 'jpn',
  sk: 'slk',
  ca: 'cat',
  be: 'bel',
};

/** Code Tesseract à cocher par défaut pour la langue de l'interface, sinon null. */
export function langueOcrParDefaut(
  langueAppli: string | undefined,
  disponibles: readonly string[]
): string | null {
  const iso1 = (langueAppli || 'en').split('-')[0].toLowerCase();
  const code = ISO1_VERS_TESSERACT[iso1];
  return code && disponibles.includes(code) ? code : null;
}

/** Nom de la langue dans la langue de l'interface ; nom anglais en repli. */
export function nomLangueOcr(
  code: string,
  nomAnglais: string,
  langueAppli: string | undefined
): string {
  // codes composés (chi_sim, chi_tra…) : le nom anglais est plus précis
  if (!langueAppli || langueAppli.startsWith('en') || code.includes('_'))
    return nomAnglais;
  try {
    const nom = new Intl.DisplayNames([langueAppli], { type: 'language' }).of(
      code
    );
    if (!nom || nom === code) return nomAnglais;
    return nom.charAt(0).toLocaleUpperCase(langueAppli) + nom.slice(1);
  } catch {
    return nomAnglais;
  }
}
