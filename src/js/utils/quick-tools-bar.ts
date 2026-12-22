// barre d'outils rapide (favoris, récents, tous les outils) dans
// l'en-tête de chaque outil, et carte « Continuer avec ce fichier » après un
// téléchargement de PDF. Logique dans tool-navigation.ts.
import {
  getLanguageFromUrl,
  hasKey,
  onPageReady,
  t,
  trText,
} from '../i18n/i18n.js';
import {
  getToolIdFromPath,
  isToolDisabled,
  loadRuntimeConfig,
} from './disabled-tools.js';
import { saveBlob } from './save-blob.js';
import { zipper } from './zip-resultats.js';
import {
  OUTILS,
  basculerFavori,
  cleDuNom,
  correspond,
  deposerReprise,
  estPdf,
  favoris,
  messageAGarder,
  nomDeSortie,
  nomLibre,
  nomSaisi,
  noterUtilisation,
  outil,
  raccourcis,
  reprendre,
  separerExtension,
  suggestions,
  tailleLisible,
  urlOutil,
  type Stockage,
} from './tool-navigation.js';

const stockage: Stockage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignoré */
    }
  },
};

const courant = getToolIdFromPath();
const langue = getLanguageFromUrl();
const disponible = (id: string) => !isToolDisabled(id);
/** Nom de l'outil dans la langue de la page. */
const nomOutil = (id: string) =>
  hasKey(cleDuNom(id)) ? t(cleDuNom(id)) : (outil(id)?.nom ?? id);
const taille = (octets: number) => tailleLisible(octets, langue);
const lien = (id: string) =>
  urlOutil(id, import.meta.env.BASE_URL || '/', langue);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  texte = ''
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte) e.textContent = texte;
  return e;
}

function icone(nom: string) {
  const i = el('i', `ph ${nom}`);
  i.setAttribute('aria-hidden', 'true');
  return i;
}

// Fichiers produits en attente (carte « Résultat ») : rien n'est téléchargé
// sans clic, pour pouvoir enchaîner un autre outil avant de télécharger.
interface Resultat {
  blob: Blob;
  nom: string;
  telecharge: boolean;
  le: number;
  detail?: string;
}
let resultats: Resultat[] = [];
let depart = false; // navigation voulue (continuer) : pas d'avertissement
let derniereProduction = 0;

/** Dernier PDF produit : celui qu'on peut passer à un autre outil. */
const fichierProduit = () => {
  const r = resultats[resultats.length - 1];
  return r && estPdf(r.nom, r.blob.type) ? r : null;
};

async function continuerAvec(id: string) {
  const f = fichierProduit();
  if (f) {
    try {
      await deposerReprise(f.blob, f.nom, id);
    } catch {
      /* IndexedDB indisponible : on ouvre l'outil sans le fichier */
    }
  }
  depart = true;
  window.location.href = lien(id);
}

window.addEventListener('beforeunload', (e) => {
  if (depart || !resultats.some((r) => !r.telecharge)) return;
  e.preventDefault();
  e.returnValue = '';
});

// --- Barre dans l'en-tête ------------------------------------------------

function puce(id: string, genre: 'favori' | 'recent') {
  const nom = nomOutil(id);
  const a = el('a', `ap-puce${id === courant ? ' ap-puce-active' : ''}`);
  a.href = lien(id);
  a.title =
    genre === 'favori'
      ? trText('Favourite: {{name}}', { name: nom })
      : trText('Recent: {{name}}', { name: nom });
  a.append(
    icone(genre === 'favori' ? 'ph-star' : 'ph-clock-counter-clockwise')
  );
  a.append(el('span', '', nom));
  return a;
}

function construireBarre(): HTMLElement {
  const barre = el('div', 'ap-barre');
  barre.id = 'ap-barre';
  const zone = el('div', 'ap-raccourcis');
  const majRaccourcis = () => {
    zone.replaceChildren();
    const r = raccourcis(stockage, courant, undefined, disponible);
    r.favoris.forEach((id) => zone.append(puce(id, 'favori')));
    r.recents.forEach((id) => zone.append(puce(id, 'recent')));
  };
  majRaccourcis();

  const bouton = el('button', 'ap-tous');
  bouton.type = 'button';
  bouton.setAttribute('aria-haspopup', 'true');
  bouton.setAttribute('aria-expanded', 'false');
  bouton.append(
    icone('ph-squares-four'),
    el('span', '', trText('All tools')),
    icone('ph-caret-down')
  );

  const panneau = construirePanneau(majRaccourcis);
  panneau.id = 'ap-panneau';
  bouton.setAttribute('aria-controls', panneau.id);
  const ouvrir = (oui: boolean, rendreFocus = false) => {
    if (panneau.hidden === !oui) return;
    panneau.hidden = !oui;
    bouton.setAttribute('aria-expanded', String(oui));
    if (oui) (panneau.querySelector('input') as HTMLInputElement)?.focus();
    else if (rendreFocus) bouton.focus();
  };
  bouton.addEventListener('click', (e) => {
    e.stopPropagation();
    ouvrir(panneau.hidden);
  });
  document.addEventListener('click', (e) => {
    if (!panneau.hidden && !panneau.contains(e.target as Node)) ouvrir(false);
  });
  // Échap ferme le panneau ouvert et rend le focus au bouton ; ne touche à
  // rien quand le panneau est fermé (Échap sert aussi aux fenêtres des outils)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panneau.hidden) ouvrir(false, true);
  });
  // Tab hors du panneau : on le referme (pas de panneau orphelin ouvert)
  panneau.addEventListener('focusout', (e) => {
    const vers = e.relatedTarget as Node | null;
    if (vers && !panneau.contains(vers) && vers !== bouton) ouvrir(false);
  });
  (barre as HTMLElement & { ouvrirPanneau?: () => void }).ouvrirPanneau = () =>
    ouvrir(true);

  barre.append(zone, bouton, panneau);
  return barre;
}

function construirePanneau(majRaccourcis: () => void): HTMLElement {
  const p = el('div', 'ap-panneau');
  p.hidden = true;
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', trText('All tools'));
  const titre = el('div', 'ap-panneau-titre', trText('Go to a tool'));
  const recherche = el('input', 'ap-recherche') as HTMLInputElement;
  recherche.type = 'search';
  recherche.placeholder = trText('Search for a tool...');
  const liste = el('ul', 'ap-liste');

  const dessiner = () => {
    const fav = favoris(stockage);
    const q = recherche.value.trim().toLowerCase();
    const ordre = OUTILS.filter((o) => disponible(o.id)).sort(
      (a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id))
    );
    liste.replaceChildren();
    const fp = fichierProduit();
    titre.textContent = fp
      ? trText('Continue with "{{name}}" in:', { name: fp.nom })
      : trText('Go to a tool');
    for (const o of ordre) {
      const nom = nomOutil(o.id);
      if (q && !correspond(o, q, nom)) continue;
      if (fp && !o.entreePdf) continue;
      const li = el('li', 'ap-ligne');
      const a = el('a', `ap-lien${o.id === courant ? ' ap-lien-actif' : ''}`);
      a.href = lien(o.id);
      a.append(icone(o.icone), el('span', '', nom));
      a.addEventListener('click', (e) => {
        // Ctrl/Maj/clic milieu : ouverture normale dans un autre onglet
        if (!fichierProduit() || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.button !== 0) return;
        e.preventDefault();
        void continuerAvec(o.id);
      });
      const etoile = el(
        'button',
        `ap-etoile${fav.includes(o.id) ? ' ap-etoile-on' : ''}`
      );
      etoile.type = 'button';
      const estFav = fav.includes(o.id);
      etoile.setAttribute('aria-pressed', String(estFav));
      etoile.setAttribute(
        'aria-label',
        estFav
          ? trText('Remove {{name}} from favourites', { name: nom })
          : trText('Add {{name}} to favourites', { name: nom })
      );
      etoile.title = estFav
        ? trText('Remove from favourites')
        : trText('Add to favourites');
      etoile.append(icone(estFav ? 'ph-fill ph-star' : 'ph-star'));
      etoile.addEventListener('click', (e) => {
        e.stopPropagation();
        basculerFavori(stockage, o.id);
        dessiner();
        majRaccourcis();
      });
      li.append(a, etoile);
      liste.append(li);
    }
    if (!liste.children.length)
      liste.append(
        el(
          'li',
          'ap-vide',
          trText('No tool found. Try: compress, split, redact, password, Word.')
        )
      );
  };
  recherche.addEventListener('input', dessiner);
  recherche.addEventListener('keydown', (e) => {
    if (e.key === 'Enter')
      (liste.querySelector('a') as HTMLAnchorElement)?.click();
  });
  p.addEventListener('click', (e) => e.stopPropagation());
  (p as HTMLElement & { redessiner?: () => void }).redessiner = dessiner;
  dessiner();
  p.append(titre, recherche, liste);
  return p;
}

// --- Carte « Continuer avec ce fichier » --------------------------------

function telecharger(r: Resultat) {
  saveBlob(r.blob, r.nom);
  r.telecharge = true;
}

// plusieurs fichiers : une seule archive ZIP
async function telechargerTout(liste: Resultat[]) {
  if (liste.length === 1) return telecharger(liste[0]);
  try {
    saveBlob(
      await zipper(liste),
      `${trText('{{count}} files', { count: liste.length })}.zip`
    );
    liste.forEach((r) => (r.telecharge = true));
  } catch (e) {
    console.error('ZIP impossible', e);
    window.alert(
      trText(
        'The ZIP archive could not be created. Download the files one by one.'
      )
    );
  }
}

function fermerCarte() {
  if (
    resultats.some((r) => !r.telecharge) &&
    !window.confirm(trText('The file has not been downloaded. Close anyway?'))
  )
    return;
  resultats = [];
  document.getElementById('ap-carte')?.remove();
}

function boutonPrincipal(texte: string, ic: string, fn: () => void) {
  const b = el('button', 'ap-carte-principal');
  b.type = 'button';
  b.append(icone(ic), el('span', '', texte));
  b.addEventListener('click', fn);
  return b;
}

function dessinerCarte() {
  document.getElementById('ap-carte')?.remove();
  if (!resultats.length) return;
  const c = el('div', 'ap-carte');
  c.id = 'ap-carte';
  c.setAttribute('role', 'region');
  c.setAttribute('aria-label', trText('Result'));

  const fermer = el('button', 'ap-carte-fermer');
  fermer.type = 'button';
  fermer.setAttribute('aria-label', trText('Close'));
  fermer.title = trText('Close');
  fermer.append(icone('ph-x'));
  fermer.addEventListener('click', fermerCarte);
  const tete = el('div', 'ap-carte-tete');
  const plusieurs = resultats.length > 1;
  tete.append(
    icone('ph-check-circle'),
    el(
      'strong',
      '',
      plusieurs
        ? trText('{{count}} files ready', { count: resultats.length })
        : trText('File ready')
    ),
    fermer
  );
  c.append(tete);

  if (!plusieurs) {
    const r = resultats[0];
    // nom modifiable (extension gardée à part)
    const [base, ext] = separerExtension(r.nom);
    const ligne = el('label', 'ap-carte-nom');
    const champ = el('input') as HTMLInputElement;
    champ.type = 'text';
    champ.value = base;
    champ.spellcheck = false;
    champ.setAttribute('aria-label', trText('File name'));
    champ.addEventListener('input', () => {
      r.nom = nomSaisi(champ.value, ext);
    });
    champ.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        telecharger(r);
        dessinerCarte();
      }
    });
    ligne.append(champ, el('span', 'ap-carte-ext', ext));
    c.append(ligne);
    c.append(
      el(
        'div',
        'ap-carte-fichier',
        taille(r.blob.size) + (r.telecharge ? ` · ${trText('downloaded')}` : '')
      )
    );
    if (r.detail) c.append(el('div', 'ap-carte-detail', r.detail));
    c.append(
      r.telecharge
        ? boutonPrincipal(trText('Download again'), 'ph-download-simple', () =>
            telecharger(r)
          )
        : boutonPrincipal(trText('Download'), 'ph-download-simple', () => {
            telecharger(r);
            dessinerCarte();
          })
    );
  } else {
    const liste = el('ul', 'ap-carte-liste');
    for (const r of resultats) {
      const li = el('li');
      li.append(el('span', 'ap-carte-liste-nom', r.nom));
      li.append(el('span', 'ap-carte-liste-taille', taille(r.blob.size)));
      const b = el('button', 'ap-carte-liste-dl');
      b.type = 'button';
      b.title = r.telecharge ? trText('Downloaded') : trText('Download');
      b.setAttribute(
        'aria-label',
        trText('Download {{name}}', { name: r.nom })
      );
      b.append(icone(r.telecharge ? 'ph-check' : 'ph-download-simple'));
      b.addEventListener('click', () => {
        telecharger(r);
        dessinerCarte();
      });
      li.append(b);
      liste.append(li);
    }
    c.append(liste);
    const restants = resultats.filter((r) => !r.telecharge);
    if (restants.length)
      c.append(
        boutonPrincipal(
          trText('Download all as ZIP ({{count}})', {
            count: restants.length,
          }),
          'ph-file-zip',
          () => void telechargerTout(restants).then(() => dessinerCarte())
        )
      );
  }

  const fp = fichierProduit();
  if (fp) {
    const invite = el(
      'div',
      'ap-carte-invite',
      plusieurs
        ? trText('Or continue with "{{name}}":', { name: fp.nom })
        : trText('Or continue with this file:')
    );
    const boutons = el('div', 'ap-carte-boutons');
    for (const id of suggestions(stockage, courant, undefined, disponible)) {
      const o = outil(id)!;
      const b = el('button', 'ap-carte-bouton');
      b.type = 'button';
      b.append(icone(o.icone), el('span', '', nomOutil(id)));
      b.addEventListener('click', () => void continuerAvec(id));
      boutons.append(b);
    }
    const autre = el('button', 'ap-carte-autre', trText('Another tool...'));
    autre.type = 'button';
    autre.addEventListener('click', (e) => {
      e.stopPropagation();
      const barre = document.getElementById('ap-barre') as
        | (HTMLElement & { ouvrirPanneau?: () => void })
        | null;
      const panneau = barre?.querySelector('.ap-panneau') as
        | (HTMLElement & { redessiner?: () => void })
        | null;
      panneau?.redessiner?.();
      barre?.ouvrirPanneau?.();
    });
    c.append(invite, boutons, autre);
  }
  document.body.append(c);
}

// Zone d'annonce persistante : la carte est recréée à chaque rendu, un lecteur
// d'écran n'annoncerait pas son apparition sans cette région déjà en place.
function annoncer(texte: string) {
  let z = document.getElementById('ap-annonce');
  if (!z) {
    z = el('div', 'sr-only');
    z.id = 'ap-annonce';
    z.setAttribute('aria-live', 'polite');
    document.body.append(z);
  }
  z.textContent = '';
  setTimeout(() => {
    if (z) z.textContent = texte;
  }, 50);
}

window.addEventListener('pdftools:file-produced', (e) => {
  const d = (
    e as CustomEvent<{ blob: Blob; filename: string; direct?: boolean }>
  ).detail;
  if (!d) return;
  const maintenant = Date.now();
  // nouvelle opération : on ne garde que les fichiers pas encore téléchargés
  if (maintenant - derniereProduction > 3000)
    resultats = resultats.filter((r) => !r.telecharge);
  derniereProduction = maintenant;
  const r: Resultat = {
    blob: d.blob,
    nom: d.direct ? d.filename : nomDeSortie(d.filename, courant),
    telecharge: !!d.direct,
    le: maintenant,
  };
  // téléchargement direct demandé (bouton explicite) : rien à retenir, sauf
  // pour un PDF qu'on peut encore passer à un autre outil
  if (d.direct && !estPdf(d.filename, d.blob.type)) return;
  if (!d.direct) e.preventDefault(); // la carte prend le fichier en charge
  // relance de l'outil : la nouvelle version remplace l'ancienne de même nom
  // si celle-ci a déjà été téléchargée ; sinon on garde les deux (« (2) »)
  resultats = resultats.filter((x) => !(x.nom === r.nom && x.telecharge));
  r.nom = nomLibre(r.nom, resultats);
  resultats = [...resultats, r];
  if (resultats.length > 10) {
    // au-delà de 10, on garde les plus récents mais on télécharge ceux qui
    // sortent pour ne rien perdre sans le dire
    resultats.slice(0, -10).forEach((x) => x.telecharge || telecharger(x));
    resultats = resultats.slice(-10);
  }
  const panneau = document.querySelector('.ap-panneau') as
    | (HTMLElement & { redessiner?: () => void })
    | null;
  panneau?.redessiner?.();
  dessinerCarte();
  if (!d.direct)
    annoncer(
      resultats.length > 1
        ? trText('{{count}} files ready', { count: resultats.length })
        : trText('File ready: {{name}}', { name: r.nom })
    );
});

// L'alerte « Succès » qui suit la production d'un fichier fait doublon avec la
// carte : on la retire ; un avertissement utile (ex. compression) passe dans la
// carte.
window.addEventListener('pdftools:alert', (e) => {
  if (!resultats.length || Date.now() - derniereProduction > 2000) return;
  const d = (e as CustomEvent<{ message: string; type: string }>).detail;
  e.preventDefault();
  if (!d?.message) return;
  const message = trText(d.message);
  if (messageAGarder(d.type, message)) {
    resultats[resultats.length - 1].detail = message;
    dessinerCarte();
  }
});

// --- Reprise du fichier transmis par l'outil précédent -----------------

function deposerDansOutil(f: File): boolean {
  const input =
    (document.getElementById('file-input') as HTMLInputElement | null) ||
    (document.querySelector('input[type=file]') as HTMLInputElement | null);
  if (!input) return false;
  const dt = new DataTransfer();
  dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function noteReprise(nom: string) {
  const n = el('div', 'ap-carte ap-carte-courte');
  n.setAttribute('role', 'status');
  n.append(
    icone('ph-arrow-bend-down-right'),
    el('span', '', trText('File carried over: {{name}}', { name: nom }))
  );
  document.body.append(n);
  setTimeout(() => n.remove(), 4000);
}

// --- Démarrage --------------------------------------------------------

if (courant && outil(courant)) {
  // onglets distinguables : « Compresser un PDF - <marque> » (après la
  // traduction de la page, qui réécrit le titre)
  onPageReady(() => {
    const nom = nomOutil(courant);
    if (!document.title.includes(nom))
      document.title = `${nom} - ${document.title.split(' - ')[0]}`;
  });
  // la barre attend les traductions et la liste des outils désactivés
  onPageReady(async () => {
    await loadRuntimeConfig();
    if (disponible(courant)) noterUtilisation(stockage, courant);
    document
      .querySelector('nav[data-simple-nav] .container > div')
      ?.append(construireBarre());
  });
  onPageReady(() => {
    // laisser l'outil brancher ses propres écouteurs avant de lui donner le
    // fichier ; si son champ de fichier n'est pas encore là, on réessaie
    // jusqu'à 3 s. Le fichier n'est effacé de la reprise qu'une fois remis.
    const essayer = (reste: number) =>
      setTimeout(async () => {
        if (!document.querySelector('input[type=file]') && reste > 0) {
          essayer(reste - 1);
          return;
        }
        const f = await reprendre(courant, Date.now(), deposerDansOutil);
        if (f) noteReprise(f.name);
      }, 300);
    essayer(9);
  });
}

// Accueil ou autre page : un fichier en attente d'enchaînement est abandonné
if (!courant || !outil(courant)) void reprendre('');
