// Compléments à l'éditeur EmbedPDF, branchés sur ses API publiques :
// suppression au clavier, couleur libre et pipette, panneau de style ouvert
// avec l'outil, mode Annoter à l'ouverture, retour depuis l'organisation.
import { trText } from '../i18n/i18n.js';

interface AnnotationSelection {
  object: { id: string; pageIndex: number };
}
export interface AnnotationScopeLite {
  getSelectedAnnotations(): AnnotationSelection[];
  setSelection(ids: string[]): void;
  deleteAnnotations(items: { pageIndex: number; id: string }[]): void;
  getActiveTool(): { id: string } | null;
  setActiveTool(id: string | null): void;
}
export interface AnnotationCapabilityLite {
  forDocument(id: string): AnnotationScopeLite;
  addColorPreset(color: string): void;
  getColorPresets(): string[];
  setAnnotationAuthor(name: string): void;
  onActiveToolChange(
    cb: (e: { documentId: string; tool: { id: string } | null }) => void
  ): unknown;
  onStateChange(cb: (e: { documentId: string }) => void): unknown;
  onAnnotationEvent(
    cb: (e: { type: string; documentId: string }) => void
  ): unknown;
}
export interface UiCapabilityLite {
  forDocument(id: string): {
    getActiveSidebar(placement: string, slot: string): unknown;
    setActiveSidebar(placement: string, slot: string, id: string): void;
    isSidebarOpen(placement: string, slot: string, id?: string): boolean;
  };
}
export interface CommandsCapabilityLite {
  execute(id: string, documentId?: string): void;
  onCommandExecuted(cb: (e: { commandId: string }) => void): unknown;
}

const CLASSE_BARRE_ORGANISER = '[class*="grid-cols-[1fr_auto_1fr]"]';

const STYLES = `
/* Onglet « Caviarder » en dernier : l'usage le plus courant est d'annoter. */
[data-epdf-i="mode-tabs"] > [data-epdf-i="redact-mode"] {
  order: 1;
}
[data-epdf-i="mode-tabs"] > [data-epdf-i="overflow-tabs-button"] {
  order: 2;
}
/* Organiser : avec des libellés plus longs que l'anglais, la colonne centrale
   passait sous les boutons de droite (« Scinder » non cliquable). */
${CLASSE_BARRE_ORGANISER} {
  display: flex !important;
  flex-wrap: wrap !important;
  height: auto !important;
  padding-block: 8px !important;
}
${CLASSE_BARRE_ORGANISER} > div {
  order: 0 !important;
  width: auto !important;
  flex: 0 0 auto !important;
  gap: 2px !important;
}
${CLASSE_BARRE_ORGANISER} button {
  padding-inline: 6px;
}
/* remplacée par le bouton « Retour », plus visible */
${CLASSE_BARRE_ORGANISER} > div:last-of-type > button:last-child {
  display: none;
}
.ed-retour {
  order: -1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px !important;
  border: 1px solid currentColor;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.ed-retour:hover { opacity: 0.75; }
.ed-couleur {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.ed-couleur > * {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border: 1px solid rgba(128, 128, 128, 0.45);
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
}
.ed-couleur > *:hover { border-color: currentColor; }
.ed-couleur > *:focus-within,
.ed-couleur > button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.ed-couleur > .ed-couleur-aide {
  border: 0;
  padding: 0;
  cursor: default;
  flex-basis: 100%;
  font-size: 12px;
  opacity: 0.85;
}
.ed-couleur-aide:empty { display: none; }
.ed-couleur input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.ed-couleur i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
}
`;

/** Saisie en cours : Suppr doit effacer un caractère, pas l'annotation. */
export function estZoneDeSaisie(cible: EventTarget | null | undefined) {
  if (!(cible instanceof HTMLElement)) return false;
  return (
    /^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName) ||
    cible.isContentEditable ||
    !!cible.closest('[contenteditable]:not([contenteditable="false"])')
  );
}

/** Suppr / Retour arrière : supprime les éléments sélectionnés. */
export function traiterSuppression(
  e: KeyboardEvent,
  scope: AnnotationScopeLite | null
): boolean {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return false;
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (!scope || estZoneDeSaisie(e.composedPath()[0])) return false;
  const choix = scope.getSelectedAnnotations();
  if (!choix.length) return false;
  e.preventDefault();
  scope.deleteAnnotations(
    choix.map(({ object }) => ({ pageIndex: object.pageIndex, id: object.id }))
  );
  return true;
}

type PipetteCtor = new () => { open(): Promise<{ sRGBHex: string }> };

function ajouterCouleurLibre(
  grille: HTMLElement,
  annotation: AnnotationCapabilityLite,
  redessiner: () => void
) {
  const section = grille.parentElement;
  if (!section || section.querySelector(':scope > .ed-couleur')) return;

  const trouver = (hex: string) =>
    Array.from(grille.querySelectorAll<HTMLButtonElement>('button')).find(
      (x) => x.title.toLowerCase() === hex.toLowerCase()
    );
  const rangee = document.createElement('div');
  rangee.className = 'ed-couleur';
  const aide = document.createElement('span');
  aide.className = 'ed-couleur-aide';
  aide.setAttribute('role', 'status');
  // la couleur rejoint la palette, puis on « clique » sa pastille : elle est
  // appliquée par le panneau lui-même (sélection, outil, annulation compris)
  const appliquer = (hex: string) => {
    if (!trouver(hex)) {
      annotation.addColorPreset(hex.toUpperCase());
      redessiner();
    }
    let essais = 0;
    const tenter = () => {
      const pastille = trouver(hex);
      if (pastille) {
        pastille.click();
        aide.textContent = '';
      } else if (++essais < 60) requestAnimationFrame(tenter);
      else {
        aide.textContent = trText(
          'Choose a tool or select an annotation first, then pick the colour.'
        );
        setTimeout(() => (aide.textContent = ''), 6000);
      }
    };
    tenter();
  };

  const libre = document.createElement('label');
  const saisie = document.createElement('input');
  saisie.type = 'color';
  saisie.setAttribute('aria-label', trText('Other colour'));
  saisie.addEventListener('change', () => appliquer(saisie.value));
  libre.append(document.createElement('i'), trText('Other colour'), saisie);
  rangee.append(libre);

  const Pipette = (window as unknown as { EyeDropper?: PipetteCtor })
    .EyeDropper;
  if (Pipette) {
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'ed-pipette';
    bouton.title = trText('Pick a colour on the screen');
    bouton.textContent = trText('Eyedropper');
    bouton.addEventListener('click', async () => {
      try {
        appliquer((await new Pipette().open()).sRGBHex);
      } catch {
        /* pipette annulée (Échap) */
      }
    });
    rangee.append(bouton);
  }
  rangee.append(aide);
  section.append(rangee);
}

function ajouterRetour(barre: HTMLElement) {
  if (barre.querySelector(':scope > .ed-retour')) return;
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'ed-retour';
  bouton.title = trText('Back to the document');
  bouton.textContent = `← ${trText('Go back')}`;
  // la croix de fermeture est le dernier bouton de la barre d'origine
  bouton.addEventListener('click', () => {
    const groupes = barre.querySelectorAll<HTMLElement>(':scope > div');
    const boutons = groupes[groupes.length - 1]?.querySelectorAll('button');
    boutons?.[boutons.length - 1]?.click();
  });
  barre.append(bouton);
}

/** Palette de couleurs : grille dont chaque pastille porte sa couleur en titre. */
const estPalette = (g: Element) => {
  const b = g.querySelector<HTMLButtonElement>(':scope > button');
  return !!b && /^(#[0-9a-f]{3,8}|transparent|rgba?\()/i.test(b.title);
};

const SANS_STYLE = /stamp|redact|link/i;
const LARGEUR_MIN_PANNEAU = 900;

export function installerComplementsEditeur(opts: {
  racine: ShadowRoot;
  annotation: AnnotationCapabilityLite;
  ui: UiCapabilityLite | null;
  commandes: CommandsCapabilityLite | null;
  documentActif: () => string | null;
  /** Appelé au premier outil choisi dans un document (demande du nom si
   *  nécessaire) ; true quand le nom est connu : on ne redemande plus. */
  premierOutil?: () => Promise<boolean>;
}): () => void {
  const { racine, annotation, ui, commandes, documentActif } = opts;

  const style = document.createElement('style');
  style.textContent = STYLES;
  racine.append(style);

  // le panneau ne relit la palette qu'à un changement d'état : on réaffirme la sélection
  // ou, à défaut, l'outil en cours
  const redessiner = () => {
    const id = documentActif();
    if (!id) return;
    const scope = annotation.forDocument(id);
    const choix = scope.getSelectedAnnotations().map((a) => a.object.id);
    if (choix.length) {
      scope.setSelection([]);
      scope.setSelection(choix);
      return;
    }
    const outil = scope.getActiveTool()?.id;
    if (!outil) return;
    scope.setActiveTool(null);
    scope.setActiveTool(outil);
  };

  const completer = () => {
    racine
      .querySelectorAll<HTMLElement>('.grid.grid-cols-6')
      .forEach(
        (g) => estPalette(g) && ajouterCouleurLibre(g, annotation, redessiner)
      );
    racine
      .querySelectorAll<HTMLElement>(CLASSE_BARRE_ORGANISER)
      .forEach(ajouterRetour);
  };
  let prevu = false;
  const obs = new MutationObserver(() => {
    if (prevu) return;
    prevu = true;
    requestAnimationFrame(() => {
      prevu = false;
      completer();
    });
  });
  obs.observe(racine, { childList: true, subtree: true });
  completer();

  const auClavier = (e: KeyboardEvent) => {
    // dans « Organiser », Suppr concerne les pages
    if (racine.querySelector(CLASSE_BARRE_ORGANISER)) return;
    const id = documentActif();
    traiterSuppression(e, id ? annotation.forDocument(id) : null);
  };
  document.addEventListener('keydown', auClavier);

  // Le panneau de style s'ouvre avec l'outil, sauf si l'utilisateur l'a fermé.
  let ferme = false;
  let nomConnu = false;
  const documentsVus = new Set<string>();
  commandes?.onCommandExecuted(({ commandId }) => {
    if (commandId !== 'annotation:toggle-annotation-style') return;
    const id = documentActif();
    if (id && ui)
      ferme = !ui
        .forDocument(id)
        .isSidebarOpen('left', 'main', 'annotation-panel');
  });
  annotation.onActiveToolChange(({ documentId, tool }) => {
    if (!tool || SANS_STYLE.test(tool.id)) return;
    if (!nomConnu && !documentsVus.has(documentId)) {
      documentsVus.add(documentId);
      void opts.premierOutil?.().then((ok) => (nomConnu ||= ok));
    }
    if (ferme || !ui || window.innerWidth < LARGEUR_MIN_PANNEAU) return;
    const u = ui.forDocument(documentId);
    if (!u.getActiveSidebar('left', 'main'))
      u.setActiveSidebar('left', 'main', 'annotation-panel');
  });

  return () => {
    obs.disconnect();
    document.removeEventListener('keydown', auClavier);
  };
}
