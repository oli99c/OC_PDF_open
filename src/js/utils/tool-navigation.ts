// navigation entre outils sans repasser par l'accueil.
// Catalogue des outils gardés, favoris (même clé que l'accueil), outils
// récents, suggestions « Continuer avec ce fichier » et transmission du
// fichier produit à l'outil suivant (IndexedDB, reste dans le navigateur).

export interface OutilRapide {
  id: string;
  /** Nom français, repris dans la recherche ; l'affichage passe par cleDuNom(). */
  nom: string;
  icone: string;
  /** L'outil accepte un PDF en entrée (sinon Word, Excel ou images). */
  entreePdf: boolean;
}

export const OUTILS: readonly OutilRapide[] = [
  {
    id: 'edit-pdf',
    nom: 'Éditeur PDF',
    icone: 'ph-pencil-simple',
    entreePdf: true,
  },
  {
    id: 'merge-pdf',
    nom: 'Fusionner des PDF',
    icone: 'ph-browsers',
    entreePdf: true,
  },
  {
    id: 'split-pdf',
    nom: 'Scinder un PDF',
    icone: 'ph-scissors',
    entreePdf: true,
  },
  {
    id: 'compress-pdf',
    nom: 'Compresser un PDF',
    icone: 'ph-lightning',
    entreePdf: true,
  },
  {
    id: 'ocr-pdf',
    nom: 'Rendre un scan consultable (OCR)',
    icone: 'ph-barcode',
    entreePdf: true,
  },
  {
    id: 'organize-pdf',
    nom: 'Réorganiser les pages',
    icone: 'ph-files',
    entreePdf: true,
  },
  {
    id: 'extract-pages',
    nom: 'Extraire des pages',
    icone: 'ph-squares-four',
    entreePdf: true,
  },
  {
    id: 'delete-pages',
    nom: 'Retirer des pages',
    icone: 'ph-trash',
    entreePdf: true,
  },
  {
    id: 'rotate-pdf',
    nom: 'Faire pivoter un PDF',
    icone: 'ph-arrow-clockwise',
    entreePdf: true,
  },
  {
    id: 'page-numbers',
    nom: 'Numéros de page',
    icone: 'ph-list-numbers',
    entreePdf: true,
  },
  {
    id: 'remove-metadata',
    nom: 'Effacer les infos cachées',
    icone: 'ph-file-x',
    entreePdf: true,
  },
  {
    id: 'unlock-pdf',
    nom: 'Déverrouiller un PDF',
    icone: 'ph-lock-open',
    entreePdf: true,
  },
  {
    id: 'pdf-to-excel',
    nom: 'PDF vers Excel',
    icone: 'ph-microsoft-excel-logo',
    entreePdf: true,
  },
  {
    id: 'word-to-pdf',
    nom: 'Word vers PDF',
    icone: 'ph-microsoft-word-logo',
    entreePdf: false,
  },
  {
    id: 'excel-to-pdf',
    nom: 'Excel vers PDF',
    icone: 'ph-microsoft-excel-logo',
    entreePdf: false,
  },
  {
    id: 'image-to-pdf',
    nom: 'Images vers PDF',
    icone: 'ph-images',
    entreePdf: false,
  },
];

/**
 * Mots que tapent les utilisateurs (habitués de PDF24 notamment) et qui ne
 * figurent pas dans le nom de l'outil. Recherche sans accents ni casse.
 */
const MOTS_CLES: Record<string, string> = {
  'edit-pdf':
    'editer modifier annoter caviarder caviardage noircir masquer anonymiser iban rib surligner commenter signer signature texte',
  'merge-pdf': 'fusion combiner assembler joindre regrouper',
  'split-pdf': 'diviser decouper separer couper scission',
  'compress-pdf':
    'reduire alleger taille poids mail email envoyer portail optimiser',
  'ocr-pdf':
    'reconnaissance texte cherchable rechercher copier scan scanne numerise',
  'organize-pdf': 'organiser ordre reordonner deplacer trier pages dupliquer',
  'extract-pages': 'extraire garder selection pages',
  'delete-pages': 'supprimer enlever retirer effacer pages',
  'rotate-pdf': 'pivoter rotation tourner orientation paysage portrait',
  'page-numbers': 'numeroter numerotation pagination numero',
  'remove-metadata': 'metadonnees auteur proprietes nettoyer confidentialite',
  'unlock-pdf': 'deverrouiller mot de passe decrypter dechiffrer',
  'pdf-to-excel': 'tableau xlsx tableur convertir extraire',
  'word-to-pdf': 'docx doc convertir document',
  'excel-to-pdf': 'xlsx xls tableur classeur convertir',
  'image-to-pdf': 'jpg jpeg png photo scan image convertir',
};

/** Texte sans accents, en minuscules (« Décrypter » → « decrypter »). */
export const sansAccents = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * L'outil correspond-il à la recherche ? Chaque mot tapé doit commencer un
 * mot du nom, des mots-clés, de l'identifiant ou du texte affiché (« rotation »
 * ne doit pas trouver « numérotation »).
 */
export function correspond(
  o: OutilRapide,
  recherche: string,
  texteAffiche = ''
): boolean {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const vocab = sansAccents(
    `${o.nom} ${MOTS_CLES[o.id] || ''} ${o.id} ${texteAffiche}`
  )
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  // pluriel toléré : « mots de passe » trouve « mot de passe »
  const singulier = (m: string) => (m.length > 3 ? m.replace(/[sx]$/, '') : m);
  // chinois, japonais… : pas d'espace entre les mots, on cherche partout
  const sansEspaces = (m: string) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(m);
  return mots.every((m) =>
    vocab.some(
      (v) =>
        v.startsWith(m) ||
        v.startsWith(singulier(m)) ||
        (sansEspaces(m) && v.includes(m))
    )
  );
}

/** Clé de traduction du nom (tools.json), la même que sur l'accueil. */
export function cleDuNom(id: string): string {
  const cle =
    { 'edit-pdf': 'pdfEditor', 'organize-pdf': 'duplicateOrganize' }[id] ??
    id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  return `tools:${cle}.name`;
}

const PAR_ID = new Map(OUTILS.map((o) => [o.id, o]));
export const outil = (id: string): OutilRapide | undefined => PAR_ID.get(id);

/** Suites logiques par défaut pour un PDF produit, dans cet ordre. */
const SUITES_PDF = [
  'compress-pdf',
  'edit-pdf',
  'ocr-pdf',
  'page-numbers',
  'merge-pdf',
  'organize-pdf',
  'split-pdf',
  'remove-metadata',
];

export const CLE_FAVORIS = 'favoriteTools'; // partagée avec l'accueil
export const CLE_RECENTS = 'recentTools';
const MAX_RECENTS = 6;

export interface Stockage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function lireListe(s: Stockage, cle: string): string[] {
  try {
    const v: unknown = JSON.parse(s.getItem(cle) || '[]');
    return Array.isArray(v)
      ? [...new Set(v.filter((x): x is string => typeof x === 'string'))]
      : [];
  } catch {
    return [];
  }
}

function ecrire(s: Stockage, cle: string, liste: string[]) {
  try {
    s.setItem(cle, JSON.stringify(liste));
  } catch {
    /* stockage indisponible (navigation privée) : on ignore */
  }
}

export const favoris = (s: Stockage) =>
  lireListe(s, CLE_FAVORIS).filter((id) => PAR_ID.has(id));

export function basculerFavori(s: Stockage, id: string): boolean {
  const brut = lireListe(s, CLE_FAVORIS);
  const ajoute = !brut.includes(id);
  ecrire(s, CLE_FAVORIS, ajoute ? [...brut, id] : brut.filter((x) => x !== id));
  return ajoute;
}

export const recents = (s: Stockage) =>
  lireListe(s, CLE_RECENTS).filter((id) => PAR_ID.has(id));

export function noterUtilisation(s: Stockage, id: string) {
  if (!PAR_ID.has(id)) return;
  ecrire(
    s,
    CLE_RECENTS,
    [id, ...recents(s).filter((x) => x !== id)].slice(0, MAX_RECENTS)
  );
}

type Filtre = (id: string) => boolean;
const tous: Filtre = () => true;

/** Raccourcis de la barre : favoris d'abord, puis récents non favoris. */
export function raccourcis(
  s: Stockage,
  courant: string | null,
  max = 6,
  disponible: Filtre = tous
) {
  const fav = favoris(s).filter(disponible);
  const rec = recents(s).filter(
    (id) => disponible(id) && !fav.includes(id) && id !== courant
  );
  return {
    favoris: fav.slice(0, max),
    recents: rec.slice(0, Math.max(0, Math.min(3, max - fav.length))),
  };
}

export const estPdf = (nom: string, type = '') =>
  type === 'application/pdf' || /\.pdf$/i.test(nom);

/** Outils proposés après production d'un PDF : favoris PDF puis suites logiques. */
export function suggestions(
  s: Stockage,
  courant: string | null,
  max = 4,
  disponible: Filtre = tous
) {
  const fav = favoris(s).filter((id) => outil(id)?.entreePdf);
  return [...new Set([...fav, ...SUITES_PDF])]
    .filter((id) => id !== courant && disponible(id))
    .slice(0, max);
}

/** Suffixe ajouté au nom du fichier produit, quand l'outil garde le nom source. */
const SUFFIXES: Record<string, string> = {
  'compress-pdf': '_compresse',
  'ocr-pdf': '_ocr',
  'page-numbers': '_numerote',
  'rotate-pdf': '_pivote',
  'organize-pdf': '_organise',
  'delete-pages': '_pages-supprimees',
  'extract-pages': '_extrait',
  'split-pdf': '_scinde',
  'remove-metadata': '_sans-metadonnees',
  'unlock-pdf': '_deverrouille',
};

/** Nom proposé pour le fichier produit : « rapport.pdf » → « rapport_compresse.pdf ». */
export function nomDeSortie(nom: string, outilId: string | null): string {
  const suffixe = outilId ? SUFFIXES[outilId] : undefined;
  // un ZIP (plusieurs fichiers) garde le nom choisi par l'outil
  if (!suffixe || !estPdf(nom)) return nom;
  const m = /^(.*?)(\.[^.]+)?$/.exec(nom)!;
  const base = m[1] || 'document';
  if (base.endsWith(suffixe)) return nom;
  return `${base}${suffixe}${m[2] || ''}`;
}

/** Sépare « nom.pdf » en ["nom", ".pdf"]. */
export function separerExtension(nom: string): [string, string] {
  const i = nom.lastIndexOf('.');
  return i > 0 ? [nom.slice(0, i), nom.slice(i)] : [nom, ''];
}

/**
 * Nom saisi dans la carte « Résultat » → nom de fichier valide sous Windows :
 * extension retapée retirée (« rapport.pdf » ne donne pas « rapport.pdf.pdf »),
 * caractères interdits remplacés, points et espaces finaux retirés.
 */
export function nomSaisi(saisie: string, ext: string): string {
  let base = saisie.trim();
  if (ext && base.toLowerCase().endsWith(ext.toLowerCase()))
    base = base.slice(0, -ext.length);
  base = base
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return (base || 'document') + ext;
}

/** « a.pdf » déjà pris par un résultat en attente → « a (2).pdf », « a (3).pdf »… */
export function nomLibre(
  nom: string,
  pris: readonly { nom: string }[]
): string {
  const noms = new Set(pris.map((p) => p.nom.toLowerCase()));
  if (!noms.has(nom.toLowerCase())) return nom;
  const [base, ext] = separerExtension(nom);
  for (let i = 2; ; i++) {
    const n = `${base} (${i})${ext}`;
    if (!noms.has(n.toLowerCase())) return n;
  }
}

/**
 * Message de fin d'opération à reprendre dans la carte « Résultat » :
 * avertissements, informations, et messages chiffrés (gain de compression).
 * Les simples « Succès » sont absorbés (la carte les remplace).
 */
export function messageAGarder(type: string, message: string): boolean {
  if (type === 'warning' || type === 'info') return true;
  return /\d\s*(%|[KMG]i?B|[kKMG]o)(?!\w)/.test(message);
}

export function tailleLisible(octets: number, langue = 'fr'): string {
  const [o, ko, mo] = langue === 'fr' ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'];
  if (octets < 1024) return `${octets} ${o}`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ${ko}`;
  const n = (octets / 1024 / 1024).toFixed(1);
  return `${langue === 'fr' ? n.replace('.', ',') : n} ${mo}`;
}

export function urlOutil(id: string, base: string, langue: string): string {
  const b = base.endsWith('/') ? base : base + '/';
  return `${b}${langue && langue !== 'en' ? langue + '/' : ''}${id}.html`;
}

// --- Fichier à reprendre dans l'outil suivant (IndexedDB) ---------------

const BASE_IDB = 'pdftools-handoff';
const MAGASIN = 'reprise';
const CLE = 'fichier';
export const DUREE_REPRISE_MS = 15 * 60 * 1000;

interface Reprise {
  nom: string;
  type: string;
  blob: Blob;
  pour: string;
  le: number;
}

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE_IDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function requete<T>(
  mode: IDBTransactionMode,
  fn: (m: IDBObjectStore) => IDBRequest
): Promise<T> {
  const db = await ouvrir();
  try {
    // on attend la fin de la transaction (et pas seulement de la requête) :
    // une écriture n'est durable qu'à `complete`, et l'appelant navigue
    // aussitôt vers l'outil suivant.
    return await new Promise<T>((ok, ko) => {
      const tx = db.transaction(MAGASIN, mode);
      const r = fn(tx.objectStore(MAGASIN));
      tx.oncomplete = () => ok(r.result as T);
      tx.onerror = () => ko(tx.error || r.error);
      tx.onabort = () => ko(tx.error || new Error('transaction annulée'));
    });
  } finally {
    db.close();
  }
}

export async function deposerReprise(blob: Blob, nom: string, pour: string) {
  const r: Reprise = {
    nom,
    type: blob.type || 'application/pdf',
    blob,
    pour,
    le: Date.now(),
  };
  await requete<IDBValidKey>('readwrite', (m) => m.put(r, CLE));
}

async function effacerReprise() {
  try {
    await requete<undefined>('readwrite', (m) => m.delete(CLE));
  } catch {
    /* effacement impossible : sans conséquence, la reprise expire */
  }
}

/**
 * Rend le fichier destiné à cet outil, sinon null. `accepter` reçoit le
 * fichier et dit s'il a bien été remis à l'outil : l'entrée n'est effacée
 * qu'en cas de succès (sinon elle reste jusqu'à expiration).
 */
export async function reprendre(
  pour: string,
  maintenant = Date.now(),
  accepter: (f: File) => boolean | Promise<boolean> = () => true
): Promise<File | null> {
  let r: Reprise | undefined;
  try {
    r = await requete<Reprise | undefined>('readonly', (m) => m.get(CLE));
  } catch {
    return null;
  }
  if (!r) return null;
  if (maintenant - r.le > DUREE_REPRISE_MS) {
    await effacerReprise();
    return null;
  }
  // l'utilisateur est allé ailleurs que vers l'outil choisi : l'enchaînement
  // est abandonné, le document n'a pas à rester dans le navigateur
  if (r.pour !== pour) {
    await effacerReprise();
    return null;
  }
  const f = new File([r.blob], r.nom, { type: r.type });
  if (!(await accepter(f))) return null;
  await effacerReprise();
  return f;
}
