// Logic for PDF Editor Page
import { createIcons, icons } from 'lucide';
import { showAlert, showLoader, hideLoader } from '../ui.js';
import { formatBytes, downloadFile } from '../utils/helpers.js';
import { tabName } from '../utils/deduplicate-filename.js';
import {
  arreterTraductionEditeur,
  traduireLibellesEditeur,
} from '../utils/editor-labels.js';
import { batchDecryptIfNeeded } from '../utils/password-prompt.js';
import { getEditorDisabledCategories } from '../utils/disabled-tools.js';
import { editorFontFallback } from '../config/editor-fonts.js';
import { viewerTheme } from '../config/viewer-theme.js';
import { needsFontEmbedding } from '../utils/freetext-script.js';
import {
  installerComplementsEditeur,
  type AnnotationCapabilityLite,
  type CommandsCapabilityLite,
  type UiCapabilityLite,
} from '../utils/editor-extras.js';
import {
  enregistrerNom,
  lireNomDuCompte,
  nomEnregistre,
} from '../utils/editor-author.js';

const embedPdfWasmUrl = new URL(
  'bentopdf-pdfium/editcore.wasm',
  import.meta.url
).href;

import type { EmbedPdfContainer } from 'bentopdf-viewer';
import type {
  ActiveDocumentSource,
  AnnotationPluginLite,
  AppliedRedactionTracker,
  DocManagerPlugin,
  FreeTextSystemFontAnnotation,
  ViewerCommandsPlugin,
  RedactionPluginLite,
} from '@/types';

import { trText, onPageReady } from '../i18n/i18n.js';
import { consumeLaunchedFiles, isPdfFile } from '../utils/launch-queue.js';
import i18next from 'i18next';

const FREETEXT_SUBTYPE = 3;

// l'éditeur embarque ses propres traductions (dont le français)
// mais démarrait toujours en anglais ; on suit la langue de l'application.
const EDITOR_LOCALES = ['en', 'de', 'nl', 'fr', 'es', 'sv', 'ja'];
export function editorLocale(language: string | undefined): string {
  const lang = (language || 'en').split('-')[0];
  if (lang === 'zh') return 'zh-CN';
  return EDITOR_LOCALES.includes(lang) ? lang : 'en';
}

export function trackAppliedRedactions(
  redaction: RedactionPluginLite
): AppliedRedactionTracker {
  const pendingByDoc = new Map<string, Map<string, string | undefined>>();
  const appliedByDoc = new Map<string, Map<string, string | undefined>>();
  const lastLeftPendingByDoc = new Map<string, string[]>();
  const markTextByDoc = new Map<string, Map<string, string>>();
  const getAppliedRedactions = (documentId: string) => {
    let applied = appliedByDoc.get(documentId);
    if (!applied) {
      applied = new Map();
      appliedByDoc.set(documentId, applied);
    }
    return applied;
  };

  redaction.onPendingChange(({ documentId, pending }) => {
    const previous = pendingByDoc.get(documentId) ?? new Map();
    const next = new Map<string, string | undefined>();
    const markText = markTextByDoc.get(documentId);
    for (const items of Object.values(pending)) {
      for (const item of items) {
        next.set(
          item.id,
          item.text ?? previous.get(item.id) ?? markText?.get(item.id)
        );
      }
    }
    const applied = getAppliedRedactions(documentId);
    const leftPending: string[] = [];
    for (const [id, text] of previous) {
      if (!next.has(id)) {
        applied.set(id, text);
        leftPending.push(id);
      }
    }
    for (const id of next.keys()) applied.delete(id);
    pendingByDoc.set(documentId, next);
    lastLeftPendingByDoc.set(documentId, leftPending);
  });

  redaction.onRedactionEvent((event) => {
    const applied = appliedByDoc.get(event.documentId);
    if (event.type === 'remove' && event.id) {
      applied?.delete(event.id);
    } else if (event.type === 'clear') {
      for (const id of lastLeftPendingByDoc.get(event.documentId) ?? []) {
        applied?.delete(id);
      }
    }
  });

  return {
    setMarkText: (documentId, markId, text) => {
      let texts = markTextByDoc.get(documentId);
      if (!texts) {
        texts = new Map();
        markTextByDoc.set(documentId, texts);
      }
      texts.set(markId, text);
    },
    appliedTexts: (documentId) => [
      ...(appliedByDoc.get(documentId)?.values() ?? []),
    ],
    forget: (documentId) => {
      pendingByDoc.delete(documentId);
      appliedByDoc.delete(documentId);
      lastLeftPendingByDoc.delete(documentId);
      markTextByDoc.delete(documentId);
    },
  };
}

export function redactionScrubTerms(
  texts: Iterable<string | undefined>
): string[] {
  const terms = new Map<string, string>();
  for (const text of texts) {
    for (const line of text?.split(/[\r\n]+/) ?? []) {
      const term = line.trim();
      const key = term.toLowerCase();
      if (term && !terms.has(key)) terms.set(key, term);
    }
  }
  return [...terms.values()].sort((a, b) => b.length - a.length);
}

export async function scrubRedactedText(
  bytes: Uint8Array,
  terms: string[]
): Promise<Uint8Array> {
  const { redactDocumentData } =
    await import('../utils/redact-document-data.js');
  return redactDocumentData(bytes, terms, { stripMetadata: true });
}

function confirmChoice(
  title: string,
  message: string,
  confirmLabel: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const previousActive = document.activeElement as HTMLElement | null;
    const overlay = document.createElement('div');
    overlay.className =
      'fixed inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center z-50';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'edit-pdf-confirm-title');

    const panel = document.createElement('div');
    panel.className =
      'bg-gray-800 rounded-lg shadow-xl p-6 max-w-sm w-full border border-gray-700';

    const heading = document.createElement('h3');
    heading.id = 'edit-pdf-confirm-title';
    heading.className = 'text-xl font-bold text-white mb-2';
    heading.textContent = title;

    const body = document.createElement('p');
    body.className = 'text-gray-300 mb-6';
    body.textContent = message;

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className =
      'flex-1 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 rounded-lg transition-colors duration-200';
    cancelBtn.textContent = trText('Cancel');

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className =
      'flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors duration-200';
    confirmBtn.textContent = confirmLabel;

    const actions = document.createElement('div');
    actions.className = 'flex gap-3';
    actions.append(cancelBtn, confirmBtn);
    panel.append(heading, body, actions);
    overlay.append(panel);

    const close = (result: boolean) => {
      overlay.remove();
      document.removeEventListener('keydown', onKeydown);
      previousActive?.focus();
      resolve(result);
    };
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };

    cancelBtn.addEventListener('click', () => close(false));
    confirmBtn.addEventListener('click', () => close(true));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close(false);
    });
    document.addEventListener('keydown', onKeydown);
    document.body.append(overlay);
    cancelBtn.focus();
  });
}

/** Demande une fois le nom à afficher sur les annotations. */
function demanderNom(): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className =
      'fixed inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center z-50';
    const form = document.createElement('form');
    form.id = 'editor-author-form';
    form.className =
      'bg-gray-800 rounded-lg shadow-xl p-6 max-w-sm w-full border border-gray-700';
    form.setAttribute('role', 'dialog');
    form.setAttribute('aria-modal', 'true');
    form.setAttribute('aria-labelledby', 'editor-author-title');
    const titre = document.createElement('h3');
    titre.id = 'editor-author-title';
    titre.className = 'text-xl font-bold text-white mb-2';
    titre.textContent = trText('Your name');
    const aide = document.createElement('p');
    aide.className = 'text-gray-300 mb-4';
    aide.textContent = trText(
      'It will appear on your comments and annotations. You will only be asked once.'
    );
    const champ = document.createElement('input');
    champ.type = 'text';
    champ.required = true;
    champ.maxLength = 80;
    champ.autocomplete = 'name';
    champ.setAttribute('aria-labelledby', 'editor-author-title');
    champ.className =
      'w-full bg-gray-700 text-white border border-gray-600 rounded-lg px-3 py-2 mb-4';
    const actions = document.createElement('div');
    actions.className = 'flex gap-3';
    const tard = document.createElement('button');
    tard.type = 'button';
    tard.className =
      'flex-1 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 rounded-lg';
    tard.textContent = trText('Later');
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.className =
      'flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-4 rounded-lg';
    ok.textContent = trText('Save');
    actions.append(tard, ok);
    form.append(titre, aide, champ, actions);
    overlay.append(form);
    const fermer = (nom: string | null) => {
      overlay.remove();
      resolve(nom);
    };
    tard.addEventListener('click', () => fermer(null));
    form.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') fermer(null);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (champ.value.trim()) fermer(champ.value.trim());
    });
    document.body.append(overlay);
    champ.focus();
  });
}

function collectAllFreeTexts(
  annotationPlugin: AnnotationPluginLite | null
): FreeTextSystemFontAnnotation[] {
  if (!annotationPlugin) return [];
  try {
    const state = annotationPlugin.getState();
    const out: FreeTextSystemFontAnnotation[] = [];
    for (const tracked of Object.values(state.byUid)) {
      const obj = tracked.object;
      if (obj.type !== FREETEXT_SUBTYPE) continue;
      if (obj.intent === 'FreeTextCallout') continue;
      if (!obj.id || obj.pageIndex == null || !obj.rect) continue;
      out.push({
        id: obj.id,
        pageIndex: obj.pageIndex,
        contents: obj.contents ?? '',
        fontSize: obj.fontSize ?? 12,
        fontColor: obj.fontColor ?? '#000000',
        textAlign: obj.textAlign ?? 0,
        verticalAlign: obj.verticalAlign ?? 0,
        opacity: obj.opacity ?? 1,
        backgroundColor: obj.color ?? obj.backgroundColor,
        rect: obj.rect,
        fontPostScriptName: obj.fontPostScriptName ?? '',
        rotation: obj.rotation ?? 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

let viewerInstance: EmbedPdfContainer | null = null;
let docManagerPlugin: DocManagerPlugin | null = null;
let isViewerInitialized = false;
let retirerComplements: (() => void) | null = null;
let currentFileName = 'document.pdf';
const fileEntryMap = new Map<string, HTMLElement>();
// nom du fichier de chaque onglet, pour le téléchargement (nom d'onglet -> fichier,
// puis identifiant du document -> fichier)
const nomParOnglet = new Map<string, string>();
const nomParDocument = new Map<string, string>();
const documentsOuverts = new Set<string>();
// ouvertures traitées l'une après l'autre : deux « Ouvrir avec » rapprochés ne
// doivent pas créer deux éditeurs dans la même page
let ouverturesEnCours: Promise<void> = Promise.resolve();
// documents modifiés (annotation, caviardage, pages) et pas encore téléchargés
const nonTelecharges = new Set<string>();

/** Demande confirmation avant de perdre des modifications non téléchargées. */
async function accepterPerte(nb = nonTelecharges.size): Promise<boolean> {
  if (nb === 0) return true;
  return confirmChoice(
    trText('Leave without downloading?'),
    trText(
      'Your changes have not been downloaded yet. If you leave, they will be lost.'
    ),
    trText('Leave')
  );
}

async function retourAuxOutils() {
  if (!(await accepterPerte())) return;
  nonTelecharges.clear();
  window.location.href = import.meta.env.BASE_URL;
}

/** Ferme un document, après confirmation s'il a été modifié. */
async function fermerDocument(id: string) {
  if (nonTelecharges.has(id) && !(await accepterPerte(1))) return;
  nonTelecharges.delete(id);
  docManagerPlugin?.closeDocument(id);
}

// croix d'un onglet de l'éditeur. Seul l'onglet actif en a une : le document visé est
// donc le document actif (deux onglets peuvent porter le même nom).
export function surveillerFermetureOnglet(
  racine: ShadowRoot,
  documentActif: () => string | null,
  fermer: (id: string) => void
): () => void {
  const surClic = (e: Event) => {
    const bouton = (e.target as Element | null)?.closest?.('button');
    const onglet = bouton?.parentElement?.closest('[role="tab"]');
    if (onglet?.getAttribute('aria-selected') !== 'true') return;
    const id = documentActif();
    if (!id) return;
    e.stopPropagation();
    e.preventDefault();
    fermer(id);
  };
  racine.addEventListener('click', surClic, true);
  return () => racine.removeEventListener('click', surClic, true);
}
let retirerSurveillanceOnglets: (() => void) | null = null;

// « Organiser » : toute opération sur les pages (suppression, ordre, rotation, insertion,
// scission…) recharge le document dans la visionneuse par cette action
const ACTION_PAGES_MODIFIEES = 'REFRESH_DOCUMENT';
const EVENEMENT_NUMEROS_DE_PAGE = 'bento:page-labels-changed';
let retirerSuiviPages: (() => void) | null = null;

interface StoreLite {
  subscribe(
    cb: (action: { type: string; payload?: unknown }) => void
  ): () => void;
}

export function suivreModificationsPages(
  store: StoreLite,
  modifie: (documentId: string) => void
): () => void {
  const noter = (d: unknown) => {
    const id = (d as { documentId?: unknown } | null | undefined)?.documentId;
    if (typeof id === 'string') modifie(id);
  };
  const desabonner = store.subscribe((action) => {
    if (action.type === ACTION_PAGES_MODIFIEES) noter(action.payload);
  });
  const surNumeros = (e: Event) => noter((e as CustomEvent).detail);
  window.addEventListener(EVENEMENT_NUMEROS_DE_PAGE, surNumeros);
  return () => {
    desabonner();
    window.removeEventListener(EVENEMENT_NUMEROS_DE_PAGE, surNumeros);
  };
}

interface SearchHit {
  pageIndex: number;
  rects: {
    origin: { x: number; y: number };
    size: { width: number; height: number };
  }[];
}
interface EditorRegistry {
  getPlugin(id: string): { provides(): unknown } | null;
}

/**
 * Barre « Masquer un texte partout » sous l'éditeur : recherche le texte
 * collé (IBAN, nom, e-mail) dans toutes les pages et marque chaque occurrence
 * pour caviardage. L'utilisateur vérifie les marques puis les applique.
 */
function installTextRedactionBar(
  wrapper: HTMLElement,
  downloadBtn: HTMLElement,
  registry: EditorRegistry,
  documentActif: () => string | null,
  tracker: AppliedRedactionTracker | null
) {
  if (document.getElementById('redact-text-bar')) return;
  const row = document.createElement('div');
  row.id = 'editor-actions';
  const form = document.createElement('form');
  form.id = 'redact-text-bar';
  const label = document.createElement('label');
  label.htmlFor = 'redact-text-input';
  label.textContent = trText('Hide a text everywhere:');
  const input = document.createElement('input');
  input.id = 'redact-text-input';
  input.type = 'text';
  input.autocomplete = 'off';
  input.placeholder = trText('Paste the IBAN, name or e-mail to hide');
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = trText('Mark for redaction');
  const status = document.createElement('span');
  status.id = 'redact-text-status';
  status.setAttribute('role', 'status');
  form.append(label, input, submit, status);
  row.append(form);
  downloadBtn.before(row);
  row.append(downloadBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    const search = registry.getPlugin('search')?.provides() as
      | {
          searchAllPages(q: string): {
            toPromise(): Promise<{ results: SearchHit[] }>;
          };
        }
      | undefined;
    const redaction = registry.getPlugin('redaction')?.provides() as
      | { addPending(items: unknown[]): void }
      | undefined;
    if (!search || !redaction) {
      status.textContent = trText('Search is not available in this document.');
      return;
    }
    status.textContent = trText('Searching...');
    try {
      const { results } = await search.searchAllPages(query).toPromise();
      const items = results
        .filter((hit) => hit.rects.length > 0)
        .map((hit) => {
          const x0 = Math.min(...hit.rects.map((r) => r.origin.x));
          const y0 = Math.min(...hit.rects.map((r) => r.origin.y));
          const x1 = Math.max(
            ...hit.rects.map((r) => r.origin.x + r.size.width)
          );
          const y1 = Math.max(
            ...hit.rects.map((r) => r.origin.y + r.size.height)
          );
          return {
            id: crypto.randomUUID(),
            kind: 'text',
            page: hit.pageIndex,
            rect: {
              origin: { x: x0, y: y0 },
              size: { width: x1 - x0, height: y1 - y0 },
            },
            rects: hit.rects,
          };
        });
      if (items.length === 0) {
        status.textContent = trText(
          '"{{text}}" was not found in this document.',
          {
            text: query,
          }
        );
        return;
      }
      // la visionneuse ne garde pas le texte des marques : on le retient pour l'effacer
      // aussi des signets, commentaires et pièces jointes au téléchargement
      const documentId = documentActif();
      if (documentId)
        for (const { id } of items) tracker?.setMarkText(documentId, id, query);
      redaction.addPending(items);
      status.textContent = trText(
        '{{count}} occurrence(s) marked in red. Check them, then apply in the Redact tab.',
        { count: items.length }
      );
    } catch (error) {
      console.error('Text redaction search failed:', error);
      status.textContent = trText('Search is not available in this document.');
    }
  });
}

// un PDF ouvert occupe toute la fenêtre (titre, zone de dépôt,
// liste des fichiers, barre et pied masqués ; voir styles.css).
const WORKSPACE_CLASS = 'ap-espace';
function enterWorkspace() {
  document.body.classList.add(WORKSPACE_CLASS);
  window.scrollTo(0, 0);
}

/** Remet la page dans son état de départ (zone de dépôt visible). */
function viderEditeur() {
  const pdfWrapper = document.getElementById('embed-pdf-wrapper');
  const pdfContainer = document.getElementById('embed-pdf-container');
  const downloadBtn = document.getElementById('download-edited-pdf');
  const fileDisplayArea = document.getElementById('file-display-area');
  const fileInput = document.getElementById('file-input') as HTMLInputElement;
  if (pdfContainer) pdfContainer.textContent = '';
  if (pdfWrapper) pdfWrapper.classList.add('hidden');
  document.body.classList.remove(WORKSPACE_CLASS);
  if (downloadBtn) downloadBtn.classList.add('hidden');
  if (fileDisplayArea) fileDisplayArea.innerHTML = '';
  if (fileInput) fileInput.value = '';
  arreterTraductionEditeur();
  retirerComplements?.();
  retirerComplements = null;
  viewerInstance = null;
  docManagerPlugin = null;
  isViewerInitialized = false;
  fileEntryMap.clear();
  nomParOnglet.clear();
  nomParDocument.clear();
  nonTelecharges.clear();
  documentsOuverts.clear();
  retirerSurveillanceOnglets?.();
  retirerSurveillanceOnglets = null;
  retirerSuiviPages?.();
  retirerSuiviPages = null;
}

function resetViewer() {
  const avaitEditeur = viewerInstance !== null;
  viderEditeur();
  // la visionneuse n'a pas de fonction d'arrêt : ses moteurs resteraient en
  // mémoire. Une page neuve les libère (sans relancer un fichier ouvert depuis Windows).
  if (avaitEditeur) window.location.replace(window.location.pathname);
}

function removeFileEntry(documentId: string) {
  const entry = fileEntryMap.get(documentId);
  if (entry) {
    entry.remove();
    fileEntryMap.delete(documentId);
  }
  // plus aucun document ouvert (y compris ceux ouverts par le « + » de l'éditeur)
  if (documentsOuverts.size === 0) {
    resetViewer();
  }
}

onPageReady(initializePage);

function initializePage() {
  createIcons({ icons });

  const fileInput = document.getElementById('file-input') as HTMLInputElement;
  const dropZone = document.getElementById('drop-zone');

  if (fileInput) {
    fileInput.addEventListener('change', handleFileUpload);
  }

  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('border-indigo-500');
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('border-indigo-500');
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('border-indigo-500');
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        handleFiles(files);
      }
    });

    fileInput?.addEventListener('click', () => {
      if (fileInput) fileInput.value = '';
    });
  }

  document
    .getElementById('back-to-tools')
    ?.addEventListener('click', () => void retourAuxOutils());

  // fermeture de la fenêtre ou de l'onglet du navigateur
  window.addEventListener('beforeunload', (e) => {
    if (nonTelecharges.size === 0) return;
    e.preventDefault();
    e.returnValue = '';
  });

  // PDF ouvert depuis Windows (application installee par defaut)
  consumeLaunchedFiles(
    (files) => handleFiles(files),
    undefined,
    () => showAlert('Invalid File', 'Please upload a valid PDF file.')
  );
}

async function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.files && input.files.length > 0) {
    await handleFiles(input.files);
  }
}

function handleFiles(files: FileList | File[]): Promise<void> {
  const suite = ouverturesEnCours.then(() => ouvrirFichiers(files));
  ouverturesEnCours = suite.catch((): void => undefined);
  return suite;
}

async function ouvrirFichiers(files: FileList | File[]) {
  const pdfFiles = Array.from(files).filter(isPdfFile);
  if (pdfFiles.length === 0) {
    showAlert('Invalid File', 'Please upload a valid PDF file.');
    return;
  }

  showLoader('Loading PDF Editor...');

  try {
    const pdfWrapper = document.getElementById('embed-pdf-wrapper');
    const pdfContainer = document.getElementById('embed-pdf-container');
    const fileDisplayArea = document.getElementById('file-display-area');

    if (!pdfWrapper || !pdfContainer || !fileDisplayArea) return;

    hideLoader();
    const decryptedFiles = await batchDecryptIfNeeded(pdfFiles);
    showLoader('Loading PDF Editor...');

    if (decryptedFiles.length === 0) {
      hideLoader();
      return;
    }

    if (!isViewerInitialized) {
      const firstFile = decryptedFiles[0];
      currentFileName = firstFile.name;
      const firstBuffer = await firstFile.arrayBuffer();

      pdfContainer.textContent = '';
      pdfWrapper.classList.remove('hidden');
      enterWorkspace();

      const { default: EmbedPDF } = await import('bentopdf-viewer');
      viewerInstance = EmbedPDF.init({
        // pas d'onglet « Affichage » : l'éditeur s'ouvre sur « Annoter »
        disabledCategories: [...getEditorDisabledCategories(), 'mode-view'],
        type: 'container',
        target: pdfContainer,
        worker: true,
        wasmUrl: embedPdfWasmUrl,
        fontFallback: editorFontFallback,
        theme: viewerTheme,
        export: {
          defaultFileName: firstFile.name,
        },
        documentManager: {
          maxDocuments: 10,
        },
        tabBar: 'always',
        // pointeur à l'ouverture (et non « main ») : un clic sélectionne une annotation
        // ou du texte ; la molette fait défiler dans les deux cas
        pan: { defaultMode: 'never' },
        // ouverture à 100 %, réduite si la page dépasse la largeur. Pas de niveau
        // chiffré ici : la visionneuse n'afficherait jamais la page.
        // 'automatic' = ZoomMode.Automatic (la visionneuse est chargée à la demande)
        zoom: { defaultZoomLevel: 'automatic' as never },
        i18n: { defaultLocale: editorLocale(i18next.language) },
      });

      const registry = await viewerInstance.registry;
      // libellés codés en dur en anglais dans l'éditeur (hors dictionnaire)
      const hoteEditeur = Array.from(pdfContainer.querySelectorAll('*')).find(
        (e) => e.shadowRoot
      );
      traduireLibellesEditeur(
        hoteEditeur?.shadowRoot
          ? [hoteEditeur.shadowRoot, document.body]
          : document.body,
        i18next.language
      );
      docManagerPlugin = registry
        .getPlugin('document-manager')
        .provides() as unknown as DocManagerPlugin;
      const activeDocuments =
        docManagerPlugin as unknown as ActiveDocumentSource;

      const annotationCap = registry
        .getPlugin('annotation')
        ?.provides() as unknown as AnnotationCapabilityLite | undefined;
      const commandesCap = registry
        .getPlugin('commands')
        ?.provides() as unknown as CommandsCapabilityLite | undefined;
      const compte = lireNomDuCompte();
      const nommer = (nom: string | null) =>
        annotationCap?.setAnnotationAuthor(nom || trText('User'));
      nommer(nomEnregistre());
      void compte.then((nom) => nom && nommer(nom));
      if (annotationCap && hoteEditeur?.shadowRoot) {
        retirerComplements = installerComplementsEditeur({
          racine: hoteEditeur.shadowRoot,
          annotation: annotationCap,
          ui: (registry.getPlugin('ui')?.provides() ??
            null) as unknown as UiCapabilityLite | null,
          commandes: commandesCap ?? null,
          documentActif: () => activeDocuments.getActiveDocumentId(),
          premierOutil: async () => {
            if ((await compte) || nomEnregistre()) return true;
            const nom = await demanderNom();
            if (!nom) return false;
            enregistrerNom(nom);
            nommer(nom);
            return true;
          },
        });
      }

      annotationCap?.onAnnotationEvent((e) => {
        if (['create', 'update', 'delete'].includes(e.type))
          nonTelecharges.add(e.documentId);
      });
      if (hoteEditeur?.shadowRoot)
        retirerSurveillanceOnglets = surveillerFermetureOnglet(
          hoteEditeur.shadowRoot,
          () => activeDocuments.getActiveDocumentId(),
          (id) => void fermerDocument(id)
        );
      retirerSuiviPages = suivreModificationsPages(
        registry.getStore() as unknown as StoreLite,
        (id) => nonTelecharges.add(id)
      );

      let redactionPlugin: RedactionPluginLite | null = null;
      try {
        redactionPlugin = registry
          .getPlugin('redaction')
          .provides() as unknown as RedactionPluginLite;
      } catch {
        redactionPlugin = null;
      }
      const redactionTracker = redactionPlugin
        ? trackAppliedRedactions(redactionPlugin)
        : null;
      redactionPlugin?.onPendingChange(({ documentId, pending }) => {
        if (Object.values(pending).some((l) => l.length > 0))
          nonTelecharges.add(documentId);
      });

      // la visionneuse transmet l'identifiant seul (et non { id })
      docManagerPlugin.onDocumentClosed((data: { id?: string } | string) => {
        const docId = (typeof data === 'string' ? data : data?.id) || '';
        documentsOuverts.delete(docId);
        redactionTracker?.forget(docId);
        nomParDocument.delete(docId);
        nonTelecharges.delete(docId);
        removeFileEntry(docId);
      });

      docManagerPlugin.onDocumentOpened(
        (data: { id?: string; name?: string }) => {
          const docId = data?.id;
          const docKey = data?.name;
          if (!docId) return;
          documentsOuverts.add(docId);
          if (docKey)
            nomParDocument.set(docId, nomParOnglet.get(docKey) ?? docKey);
          // après l'affichage du document, sinon l'onglet n'est pas marqué actif
          setTimeout(() => commandesCap?.execute('mode:annotate', docId), 0);
          const pendingEntry = fileDisplayArea.querySelector(
            `[data-pending-name="${CSS.escape(docKey)}"]`
          ) as HTMLElement;
          if (pendingEntry) {
            pendingEntry.removeAttribute('data-pending-name');
            fileEntryMap.set(docId, pendingEntry);
            const removeBtn = pendingEntry.querySelector(
              '[data-remove-btn]'
            ) as HTMLElement;
            if (removeBtn) {
              removeBtn.onclick = () => void fermerDocument(docId);
            }
          }
        }
      );

      addFileEntries(fileDisplayArea, decryptedFiles);
      decryptedFiles.forEach((f, i) =>
        nomParOnglet.set(tabName(i, decryptedFiles), f.name)
      );

      docManagerPlugin.openDocumentBuffer({
        buffer: firstBuffer,
        name: tabName(0, decryptedFiles),
        autoActivate: true,
      });

      for (let i = 1; i < decryptedFiles.length; i++) {
        const buffer = await decryptedFiles[i].arrayBuffer();
        docManagerPlugin.openDocumentBuffer({
          buffer,
          name: tabName(i, decryptedFiles),
          autoActivate: false,
        });
      }

      isViewerInitialized = true;

      let downloadBtn = document.getElementById('download-edited-pdf');
      if (!downloadBtn) {
        downloadBtn = document.createElement('button');
        downloadBtn.id = 'download-edited-pdf';
        downloadBtn.className = 'btn-gradient w-full mt-6';
        downloadBtn.textContent = trText('Download Edited PDF');
        pdfWrapper.appendChild(downloadBtn);
      }
      downloadBtn.classList.remove('hidden');
      installTextRedactionBar(
        pdfWrapper,
        downloadBtn,
        registry,
        () => activeDocuments.getActiveDocumentId(),
        redactionTracker
      );

      const downloadEditedPdf = async () => {
        try {
          const documentId = activeDocuments.getActiveDocumentId();
          const pendingCount = redactionPlugin?.getState().pendingCount ?? 0;
          if (redactionPlugin && pendingCount > 0) {
            const shouldApply = await confirmChoice(
              trText('Apply redactions?'),
              pendingCount === 1
                ? trText(
                    "This document has 1 redaction mark that hasn't been applied. Until a mark is applied, the content under it is still in the file. Apply all marks and download?"
                  )
                : trText(
                    "This document has {{count}} redaction marks that haven't been applied. Until a mark is applied, the content under it is still in the file. Apply all marks and download?",
                    { count: pendingCount }
                  ),
              trText('Apply and download')
            );
            if (!shouldApply) return;
            try {
              await redactionPlugin.commitAllPending().toPromise();
            } catch (err) {
              console.error('Applying redactions failed:', err);
            }
            if (redactionPlugin.getState().pendingCount > 0) {
              showAlert(
                'Redaction Failed',
                'Some redaction marks could not be applied, so the file was not downloaded. Apply or remove them in the editor and try again.'
              );
              return;
            }
          }
          const exportPlugin = registry.getPlugin('export').provides();
          const arrayBuffer = await exportPlugin.saveAsCopy().toPromise();
          let outBytes = new Uint8Array(arrayBuffer);
          let annotationPlugin: AnnotationPluginLite | null = null;
          try {
            annotationPlugin = registry
              .getPlugin('annotation')
              .provides() as unknown as AnnotationPluginLite;
          } catch {
            annotationPlugin = null;
          }
          const allFreeTexts = collectAllFreeTexts(annotationPlugin);
          let pending = allFreeTexts;
          if (pending.length > 0) {
            try {
              const { flattenFreeTextToPageText } =
                await import('../utils/freetext-flatten.js');
              const res = await flattenFreeTextToPageText(outBytes, pending);
              if (res.flattened > 0) {
                outBytes = res.bytes;
                pending = [];
              }
            } catch (err) {
              console.error('Flatten pass failed:', err);
            }
          }
          const customFontAnnots = pending.filter(
            (a) =>
              a.fontPostScriptName.trim() !== '' ||
              needsFontEmbedding(a.contents)
          );
          if (customFontAnnots.length > 0) {
            try {
              const { embedFreeTextSystemFonts } =
                await import('../utils/freetext-font-embed.js');
              outBytes = await embedFreeTextSystemFonts(
                outBytes,
                customFontAnnots
              );
            } catch (err) {
              console.error('Font embed pass failed:', err);
            }
          }
          const appliedTexts =
            documentId && redactionTracker
              ? redactionTracker.appliedTexts(documentId)
              : [];
          if (appliedTexts.length > 0) {
            const { PDFDocument } = await import('pdf-lib');
            const exported = await PDFDocument.load(outBytes, {
              ignoreEncryption: true,
              updateMetadata: false,
            });
            if (exported.isEncrypted) {
              const shouldDownload = await confirmChoice(
                trText('Encrypted file'),
                trText(
                  "Your redactions are applied to the pages, but this file is encrypted, so BentoPDF can't also remove copies of the redacted text from its properties, bookmarks, and attachments. For a full cleanup, redact an unencrypted copy and add a password afterwards with Protect PDF. Download anyway?"
                ),
                trText('Download anyway')
              );
              if (!shouldDownload) return;
            } else {
              showLoader('Removing redacted text from document data...');
              try {
                outBytes = await scrubRedactedText(
                  outBytes,
                  redactionScrubTerms(appliedTexts)
                );
              } catch (err) {
                console.error('Redaction cleanup failed:', err);
                showAlert(
                  'Error',
                  'Could not remove the redacted text from the document data, so the file was not downloaded.'
                );
                return;
              } finally {
                hideLoader();
              }
            }
          }
          const blob = new Blob([new Uint8Array(outBytes)], {
            type: 'application/pdf',
          });
          downloadFile(
            blob,
            (documentId && nomParDocument.get(documentId)) || currentFileName,
            { direct: true }
          );
          if (documentId) nonTelecharges.delete(documentId);
        } catch (err) {
          console.error('Error downloading PDF:', err);
          showAlert('Error', 'Failed to download the edited PDF.');
        }
      };
      downloadBtn.onclick = downloadEditedPdf;

      const commands = registry.getPlugin('commands')?.provides() as unknown as
        | ViewerCommandsPlugin
        | undefined;
      commands?.unregisterCommand('document:export');
      commands?.registerCommand({
        id: 'document:export',
        labelKey: 'document.export',
        icon: 'download',
        categories: ['document', 'document-export'],
        action: () => void downloadEditedPdf(),
      });
      // menu « Fermer le document » et Ctrl+W : même confirmation que la croix de l'onglet
      commands?.unregisterCommand('document:close');
      commands?.registerCommand({
        id: 'document:close',
        labelKey: 'document.close',
        icon: 'x',
        shortcuts: ['Ctrl+W', 'Meta+W'],
        categories: ['document', 'document-close'],
        action: ({ documentId }) => void fermerDocument(documentId),
      });

      const backBtn = document.getElementById('back-to-tools');
      if (backBtn) {
        const newBackBtn = backBtn.cloneNode(true);
        backBtn.parentNode?.replaceChild(newBackBtn, backBtn);

        newBackBtn.addEventListener('click', () => void retourAuxOutils());
      }
    } else {
      addFileEntries(fileDisplayArea, decryptedFiles);
      decryptedFiles.forEach((f, i) =>
        nomParOnglet.set(tabName(i, decryptedFiles), f.name)
      );

      for (let i = 0; i < decryptedFiles.length; i++) {
        const buffer = await decryptedFiles[i].arrayBuffer();
        docManagerPlugin.openDocumentBuffer({
          buffer,
          name: tabName(i, decryptedFiles),
          autoActivate: true,
        });
      }
    }
  } catch (error) {
    console.error('Error loading PDF Editor:', error);
    // l'éditeur n'a pas démarré : on rend la zone de dépôt et le bouton Retour
    if (!isViewerInitialized) viderEditeur();
    showAlert('Error', 'Failed to load the PDF Editor.');
  } finally {
    hideLoader();
  }
}

function addFileEntries(fileDisplayArea: HTMLElement, files: File[]) {
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const fileDiv = document.createElement('div');
    fileDiv.className =
      'flex items-center justify-between bg-gray-700 p-3 rounded-lg';
    fileDiv.setAttribute('data-pending-name', tabName(i, files));

    const infoContainer = document.createElement('div');
    infoContainer.className = 'flex flex-col flex-1 min-w-0';

    const nameSpan = document.createElement('div');
    nameSpan.className = 'truncate font-medium text-gray-200 text-sm mb-1';
    nameSpan.textContent = file.name;

    const metaSpan = document.createElement('div');
    metaSpan.className = 'text-xs text-gray-400';
    metaSpan.textContent = formatBytes(file.size);

    infoContainer.append(nameSpan, metaSpan);

    const removeBtn = document.createElement('button');
    removeBtn.className = 'ml-4 text-red-400 hover:text-red-300 flex-shrink-0';
    removeBtn.innerHTML = '<i data-lucide="trash-2" class="w-4 h-4"></i>';
    removeBtn.setAttribute('data-remove-btn', 'true');
    removeBtn.onclick = () => {
      fileDiv.remove();
      if (fileDisplayArea.children.length === 0) {
        resetViewer();
      }
    };

    fileDiv.append(infoContainer, removeBtn);
    fileDisplayArea.appendChild(fileDiv);
  }

  createIcons({ icons });
}
