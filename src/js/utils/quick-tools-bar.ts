// barre d'outils rapide (favoris, récents, tous les outils) dans
// l'en-tête de chaque outil, et carte « Continuer avec ce fichier » après un
// téléchargement de PDF. Logique dans tool-navigation.ts.
import { getLanguageFromUrl, onPageReady, trText } from '../i18n/i18n.js';
import { getToolIdFromPath } from './disabled-tools.js';
import { saveBlob } from './save-blob.js';
import {
  OUTILS,
  basculerFavori,
  deposerReprise,
  estPdf,
  favoris,
  nomDeSortie,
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
const lien = (id: string) =>
  urlOutil(id, import.meta.env.BASE_URL || '/', getLanguageFromUrl());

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
  const o = outil(id)!;
  const a = el('a', `ap-puce${id === courant ? ' ap-puce-active' : ''}`);
  a.href = lien(id);
  a.title = genre === 'favori' ? `Favori : ${o.nom}` : `Récent : ${o.nom}`;
  a.append(
    icone(genre === 'favori' ? 'ph-star' : 'ph-clock-counter-clockwise')
  );
  a.append(el('span', '', o.nom));
  return a;
}

function construireBarre(): HTMLElement {
  const barre = el('div', 'ap-barre');
  barre.id = 'ap-barre';
  const zone = el('div', 'ap-raccourcis');
  const majRaccourcis = () => {
    zone.replaceChildren();
    const r = raccourcis(stockage, courant);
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
    el('span', '', 'Tous les outils'),
    icone('ph-caret-down')
  );

  const panneau = construirePanneau(majRaccourcis);
  const ouvrir = (oui: boolean) => {
    panneau.hidden = !oui;
    bouton.setAttribute('aria-expanded', String(oui));
    if (oui) (panneau.querySelector('input') as HTMLInputElement)?.focus();
  };
  bouton.addEventListener('click', (e) => {
    e.stopPropagation();
    ouvrir(panneau.hidden);
  });
  document.addEventListener('click', (e) => {
    if (!panneau.hidden && !panneau.contains(e.target as Node)) ouvrir(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ouvrir(false);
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
  p.setAttribute('aria-label', 'Tous les outils');
  const titre = el('div', 'ap-panneau-titre', 'Aller à un outil');
  const recherche = el('input', 'ap-recherche') as HTMLInputElement;
  recherche.type = 'search';
  recherche.placeholder = 'Rechercher un outil…';
  const liste = el('ul', 'ap-liste');

  const dessiner = () => {
    const fav = favoris(stockage);
    const q = recherche.value.trim().toLowerCase();
    const ordre = [...OUTILS].sort(
      (a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id))
    );
    liste.replaceChildren();
    const fp = fichierProduit();
    titre.textContent = fp
      ? `Continuer avec « ${fp.nom} » dans :`
      : 'Aller à un outil';
    for (const o of ordre) {
      if (q && !o.nom.toLowerCase().includes(q)) continue;
      if (fp && !o.entreePdf) continue;
      const li = el('li', 'ap-ligne');
      const a = el('a', `ap-lien${o.id === courant ? ' ap-lien-actif' : ''}`);
      a.href = lien(o.id);
      a.append(icone(o.icone), el('span', '', o.nom));
      a.addEventListener('click', (e) => {
        if (!fichierProduit()) return;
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
        estFav ? `Retirer ${o.nom} des favoris` : `Ajouter ${o.nom} aux favoris`
      );
      etoile.title = estFav ? 'Retirer des favoris' : 'Ajouter aux favoris';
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
      liste.append(el('li', 'ap-vide', 'Aucun outil trouvé'));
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

function fermerCarte() {
  if (
    resultats.some((r) => !r.telecharge) &&
    !window.confirm(
      'Le fichier produit n’a pas été téléchargé. Fermer quand même ?'
    )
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
  c.setAttribute('aria-label', 'Résultat');

  const fermer = el('button', 'ap-carte-fermer');
  fermer.type = 'button';
  fermer.setAttribute('aria-label', 'Fermer');
  fermer.title = 'Fermer';
  fermer.append(icone('ph-x'));
  fermer.addEventListener('click', fermerCarte);
  const tete = el('div', 'ap-carte-tete');
  const plusieurs = resultats.length > 1;
  tete.append(
    icone('ph-check-circle'),
    el(
      'strong',
      '',
      plusieurs ? `${resultats.length} fichiers prêts` : 'Fichier prêt'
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
    champ.setAttribute('aria-label', 'Nom du fichier');
    champ.addEventListener('input', () => {
      r.nom = (champ.value.trim() || 'document') + ext;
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
        tailleLisible(r.blob.size) + (r.telecharge ? ' · téléchargé' : '')
      )
    );
    if (r.detail) c.append(el('div', 'ap-carte-detail', r.detail));
    c.append(
      r.telecharge
        ? boutonPrincipal('Télécharger à nouveau', 'ph-download-simple', () =>
            telecharger(r)
          )
        : boutonPrincipal('Télécharger', 'ph-download-simple', () => {
            telecharger(r);
            dessinerCarte();
          })
    );
  } else {
    const liste = el('ul', 'ap-carte-liste');
    for (const r of resultats) {
      const li = el('li');
      li.append(el('span', 'ap-carte-liste-nom', r.nom));
      li.append(
        el('span', 'ap-carte-liste-taille', tailleLisible(r.blob.size))
      );
      const b = el('button', 'ap-carte-liste-dl');
      b.type = 'button';
      b.title = r.telecharge ? 'Téléchargé' : 'Télécharger';
      b.setAttribute('aria-label', `Télécharger ${r.nom}`);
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
          `Tout télécharger (${restants.length})`,
          'ph-download-simple',
          () => {
            restants.forEach(telecharger);
            dessinerCarte();
          }
        )
      );
  }

  const fp = fichierProduit();
  if (fp) {
    const invite = el(
      'div',
      'ap-carte-invite',
      plusieurs
        ? `Ou continuer avec « ${fp.nom} » :`
        : 'Ou continuer avec ce fichier :'
    );
    const boutons = el('div', 'ap-carte-boutons');
    for (const id of suggestions(stockage, courant)) {
      const o = outil(id)!;
      const b = el('button', 'ap-carte-bouton');
      b.type = 'button';
      b.append(icone(o.icone), el('span', '', o.nom));
      b.addEventListener('click', () => void continuerAvec(id));
      boutons.append(b);
    }
    const autre = el('button', 'ap-carte-autre', 'Autre outil…');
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
  resultats = [...resultats, r].slice(-10);
  const panneau = document.querySelector('.ap-panneau') as
    | (HTMLElement & { redessiner?: () => void })
    | null;
  panneau?.redessiner?.();
  dessinerCarte();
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
  // garder les avertissements et les messages chiffrés (gain de compression)
  if (d.type === 'warning' || /\d\s*(%|[KMG]i?B|[kKMG]o)\b/.test(message)) {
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
    el('span', '', `Fichier repris : ${nom}`)
  );
  document.body.append(n);
  setTimeout(() => n.remove(), 4000);
}

// --- Démarrage --------------------------------------------------------

if (courant && outil(courant)) {
  noterUtilisation(stockage, courant);
  const zoneNav = document.querySelector(
    'nav[data-simple-nav] .container > div'
  );
  if (zoneNav) zoneNav.append(construireBarre());
  onPageReady(() => {
    // laisser l'outil brancher ses propres écouteurs avant de lui donner le fichier
    setTimeout(async () => {
      const f = await reprendre(courant);
      if (f && deposerDansOutil(f)) noteReprise(f.name);
    }, 300);
  });
}
