import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLE_FAVORIS,
  OUTILS,
  basculerFavori,
  cleDuNom,
  correspond,
  noterUtilisation,
  raccourcis,
  recents,
  suggestions,
  urlOutil,
  nomDeSortie,
  nomSaisi,
  nomLibre,
  messageAGarder,
  separerExtension,
  tailleLisible,
  type Stockage,
} from '../js/utils/tool-navigation';

describe('langue et outils désactivés', () => {
  it('chaque outil a un nom traduit ; en français, celui du catalogue', () => {
    const lire = (l: string) =>
      JSON.parse(readFileSync(`public/locales/${l}/tools.json`, 'utf8'));
    const [fr, en] = [lire('fr'), lire('en')];
    for (const o of OUTILS) {
      const cle = cleDuNom(o.id).replace(/^tools:|\.name$/g, '');
      expect(fr[cle]?.name, o.id).toBe(o.nom);
      expect(en[cle]?.name, o.id).toBeTruthy();
    }
  });
  it('recherche aussi dans le texte affiché, au début des mots', () => {
    const edit = OUTILS.find((o) => o.id === 'edit-pdf')!;
    const carte = 'PDF Editor Annotate, highlight, redact 编辑文件';
    expect(correspond(edit, 'redact')).toBe(false);
    expect(correspond(edit, 'highlight pdf', carte)).toBe(true);
    expect(correspond(edit, '文件', carte)).toBe(true);
    expect(correspond(edit, 'light', carte)).toBe(false);
  });
  it('écarte les outils désactivés, sans réduire le nombre proposé', () => {
    const s: Stockage = {
      getItem: () => JSON.stringify(['ocr-pdf', 'merge-pdf']),
      setItem: () => {},
    };
    const dispo = (id: string) => id !== 'ocr-pdf';
    expect(raccourcis(s, null, 6, dispo).favoris).toEqual(['merge-pdf']);
    const sug = suggestions(s, null, 4, dispo);
    expect(sug).toHaveLength(4);
    expect(sug).not.toContain('ocr-pdf');
  });
});

describe('fichier produit', () => {
  it('ajoute le suffixe de l’outil au nom source', () => {
    expect(nomDeSortie('rapport.pdf', 'compress-pdf')).toBe(
      'rapport_compresse.pdf'
    );
    expect(nomDeSortie('rapport_compresse.pdf', 'compress-pdf')).toBe(
      'rapport_compresse.pdf'
    );
    expect(nomDeSortie('merged.pdf', 'merge-pdf')).toBe('merged.pdf');
    expect(nomDeSortie('a.b.pdf', 'ocr-pdf')).toBe('a.b_ocr.pdf');
    expect(nomDeSortie('x.pdf', null)).toBe('x.pdf');
  });
  it('résultat en attente de même nom : « (2) » plutôt qu’écraser', () => {
    expect(nomLibre('a.pdf', [])).toBe('a.pdf');
    expect(nomLibre('a.pdf', [{ nom: 'A.pdf' }])).toBe('a (2).pdf');
    expect(nomLibre('a.pdf', [{ nom: 'a.pdf' }, { nom: 'a (2).pdf' }])).toBe(
      'a (3).pdf'
    );
  });
  it('ne suffixe pas un ZIP de plusieurs fichiers', () => {
    expect(nomDeSortie('compressed-pdfs.zip', 'compress-pdf')).toBe(
      'compressed-pdfs.zip'
    );
  });
  it('nom saisi : extension retapée, caractères interdits, fin en point', () => {
    expect(nomSaisi('rapport.pdf', '.pdf')).toBe('rapport.pdf');
    expect(nomSaisi('Rapport.PDF', '.pdf')).toBe('Rapport.pdf');
    expect(nomSaisi('a/b:c*?', '.pdf')).toBe('a_b_c__.pdf');
    expect(nomSaisi('fin. ', '.pdf')).toBe('fin.pdf');
    expect(nomSaisi('   ', '.pdf')).toBe('document.pdf');
    expect(nomSaisi('v1.2 final', '.pdf')).toBe('v1.2 final.pdf');
  });
  it('recherche : synonymes PDF24, sans accents ni casse, tous les mots', () => {
    const ids = (q: string) =>
      OUTILS.filter((o) => correspond(o, q)).map((o) => o.id);
    expect(ids('diviser')).toEqual(['split-pdf']);
    expect(ids('Réduire')).toEqual(['compress-pdf']);
    expect(ids('caviarder')).toEqual(['edit-pdf']);
    expect(ids('mot de passe')).toEqual(['unlock-pdf']);
    expect(ids('mots de passe')).toEqual(['unlock-pdf']);
    expect(ids('photos')).toEqual(['image-to-pdf']);
    expect(ids('jpg')).toEqual(['image-to-pdf']);
    expect(ids('rotation')).toEqual(['rotate-pdf']);
    expect(ids('metadonnees')).toEqual(['remove-metadata']);
    expect(ids('')).toHaveLength(OUTILS.length);
    expect(ids('zzz')).toEqual([]);
  });
  it('message de fin repris dans la carte : chiffré, avertissement, info', () => {
    expect(messageAGarder('success', 'Compressed 45% smaller')).toBe(true);
    expect(messageAGarder('success', 'Saved 12.3%).')).toBe(true);
    expect(messageAGarder('success', '11,9 Mo → 4,4 Mo')).toBe(true);
    expect(messageAGarder('success', 'Reduced by 2 MB')).toBe(true);
    expect(messageAGarder('warning', 'Already optimized')).toBe(true);
    expect(messageAGarder('info', 'No changes needed')).toBe(true);
    expect(messageAGarder('success', 'PDF merged successfully!')).toBe(false);
    expect(messageAGarder('success', 'Split into 3 files')).toBe(false);
  });
  it('sépare l’extension et lit la taille', () => {
    expect(separerExtension('a.b.pdf')).toEqual(['a.b', '.pdf']);
    expect(separerExtension('sansext')).toEqual(['sansext', '']);
    expect(tailleLisible(500)).toBe('500 o');
    expect(tailleLisible(2048)).toBe('2 Ko');
    expect(tailleLisible(4.4 * 1024 * 1024)).toBe('4,4 Mo');
  });
});

function memoire(init: Record<string, string> = {}): Stockage {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('navigation entre outils', () => {
  it('catalogue = les 16 outils gardés, sans doublon', () => {
    expect(OUTILS).toHaveLength(16);
    expect(new Set(OUTILS.map((o) => o.id)).size).toBe(16);
  });

  it('récents : plus récent en tête, sans doublon, 6 au plus, outils connus seuls', () => {
    const s = memoire();
    for (const id of [
      'merge-pdf',
      'compress-pdf',
      'merge-pdf',
      'inconnu',
      'ocr-pdf',
      'split-pdf',
      'rotate-pdf',
      'edit-pdf',
      'page-numbers',
    ])
      noterUtilisation(s, id);
    expect(recents(s)).toEqual([
      'page-numbers',
      'edit-pdf',
      'rotate-pdf',
      'split-pdf',
      'ocr-pdf',
      'merge-pdf',
    ]);
  });

  it('favoris partagés avec l’accueil (même clé), bascule ajout/retrait', () => {
    const s = memoire({
      [CLE_FAVORIS]: JSON.stringify(['ocr-pdf', 'sign-pdf']),
    });
    expect(basculerFavori(s, 'merge-pdf')).toBe(true);
    expect(JSON.parse(s.getItem(CLE_FAVORIS)!)).toEqual([
      'ocr-pdf',
      'sign-pdf',
      'merge-pdf',
    ]);
    expect(basculerFavori(s, 'ocr-pdf')).toBe(false);
  });

  it('raccourcis : favoris puis récents hors favoris et hors outil courant', () => {
    const s = memoire({ [CLE_FAVORIS]: JSON.stringify(['edit-pdf']) });
    ['compress-pdf', 'edit-pdf', 'merge-pdf'].forEach((id) =>
      noterUtilisation(s, id)
    );
    expect(raccourcis(s, 'merge-pdf')).toEqual({
      favoris: ['edit-pdf'],
      recents: ['compress-pdf'],
    });
  });

  it('suggestions après un PDF : favoris acceptant un PDF d’abord, jamais l’outil courant', () => {
    const s = memoire({
      [CLE_FAVORIS]: JSON.stringify(['word-to-pdf', 'page-numbers']),
    });
    expect(suggestions(s, 'compress-pdf')).toEqual([
      'page-numbers',
      'edit-pdf',
      'ocr-pdf',
      'merge-pdf',
    ]);
  });

  it('stockage illisible : listes vides sans erreur', () => {
    const s = memoire({
      [CLE_FAVORIS]: '{cassé',
      recentTools: '"x"',
    });
    expect(raccourcis(s, null)).toEqual({ favoris: [], recents: [] });
  });

  it('URL de l’outil selon la langue de la page', () => {
    expect(urlOutil('ocr-pdf', '/', 'fr')).toBe('/fr/ocr-pdf.html');
    expect(urlOutil('ocr-pdf', '/app', 'en')).toBe('/app/ocr-pdf.html');
  });
});
