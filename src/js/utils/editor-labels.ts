// Traduction des libellés de l'éditeur EmbedPDF écrits en dur en anglais
// (hors de son dictionnaire i18n : « Open File », « Hide magnifier »…).
// Remplacement à l'affichage, par correspondance exacte, des attributs
// aria-label / title / placeholder et des textes des contrôles (boutons,
// libellés, options, titres) — jamais du texte du document.
import fr from './editor-labels-fr.json';

type Dico = { exact: Map<string, string>; prefixes: [string, string][] };

const DICOS: Record<string, Dico> = {
  fr: (() => {
    const { _prefixes, ...exact } = fr as Record<string, unknown> & {
      _prefixes?: Record<string, string>;
    };
    return {
      exact: new Map(
        Object.entries(exact).filter(
          (e): e is [string, string] => typeof e[1] === 'string'
        )
      ),
      prefixes: Object.entries(_prefixes || {}),
    };
  })(),
};

const ATTRIBUTS = ['aria-label', 'title', 'placeholder'];
const CONTROLES =
  'button, label, option, legend, h1, h2, h3, h4, [role="menuitem"], [role="tab"], [role="dialog"] header';

export function traduireLibelle(texte: string, d: Dico): string | null {
  const t = texte.trim();
  if (!t) return null;
  // remplaçant en fonction : un « $& » ou « $1 » dans une traduction reste littéral
  const v = d.exact.get(t);
  if (v !== undefined) return texte.replace(t, () => v);
  for (const [en, tr] of d.prefixes)
    if (t.startsWith(en) && en !== tr) return texte.replace(en, () => tr);
  return null;
}

// racines déjà surveillées par l'observateur courant (shadow roots compris)
let surveiller: ((racine: Node) => void) | null = null;

function traduireNoeud(n: Node, d: Dico) {
  if (n.nodeType === Node.TEXT_NODE) {
    const parent = n.parentElement;
    if (!parent?.closest(CONTROLES)) return;
    const v = traduireLibelle(n.nodeValue || '', d);
    if (v !== null && v !== n.nodeValue) n.nodeValue = v;
    return;
  }
  if (!(n instanceof Element)) return;
  for (const a of ATTRIBUTS) {
    const val = n.getAttribute(a);
    if (val === null) continue;
    const v = traduireLibelle(val, d);
    if (v !== null && v !== val) n.setAttribute(a, v);
  }
  if (n.shadowRoot) {
    // un shadow root n'est pas couvert par subtree : on l'observe aussi
    surveiller?.(n.shadowRoot);
    traduireArbre(n.shadowRoot, d);
  }
  for (const c of Array.from(n.childNodes)) traduireNoeud(c, d);
}

function traduireArbre(racine: Node, d: Dico) {
  for (const c of Array.from(racine.childNodes)) traduireNoeud(c, d);
}

let observateur: MutationObserver | null = null;

/** Arrête la surveillance (fermeture de l'éditeur). */
export function arreterTraductionEditeur(): void {
  observateur?.disconnect();
  observateur = null;
  surveiller = null;
}

/**
 * Traduit et surveille les libellés d'une ou plusieurs racines, y compris
 * les shadow roots rencontrés en chemin. Un seul observateur actif à la
 * fois : un nouvel appel remplace le précédent (pas d'accumulation quand
 * l'éditeur est fermé puis rouvert).
 */
export function traduireLibellesEditeur(
  racines: Node | Node[],
  langue: string
): MutationObserver | null {
  arreterTraductionEditeur();
  const d = DICOS[langue.split('-')[0]];
  if (!d) return null;
  const obs = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'childList')
        m.addedNodes.forEach((n) => traduireNoeud(n, d));
      else traduireNoeud(m.target, d);
    }
  });
  const vues = new WeakSet<Node>();
  surveiller = (racine) => {
    if (vues.has(racine)) return;
    vues.add(racine);
    obs.observe(racine, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRIBUTS,
    });
  };
  observateur = obs;
  for (const r of Array.isArray(racines) ? racines : [racines]) {
    surveiller(r);
    traduireArbre(r, d);
  }
  return obs;
}
