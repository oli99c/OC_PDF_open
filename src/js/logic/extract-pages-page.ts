import { createIcons, icons } from 'lucide';
import { showAlert, showLoader, hideLoader } from '../ui.js';
import {
  formatBytes,
  downloadFile,
  parsePageRanges,
  invalidPageRangeParts,
} from '../utils/helpers.js';
import { PDFDocument } from 'pdf-lib';
import { loadPdfWithPasswordPrompt } from '../utils/password-prompt.js';
import JSZip from 'jszip';
import { loadPdfDocument } from '../utils/load-pdf-document.js';

import { trText, onPageReady } from '../i18n/i18n.js';

interface ExtractState {
  file: File | null;
  pdfDoc: PDFDocument | null;
  totalPages: number;
}

const extractState: ExtractState = {
  file: null,
  pdfDoc: null,
  totalPages: 0,
};

onPageReady(initializePage);

function initializePage() {
  createIcons({ icons });

  const fileInput = document.getElementById('file-input') as HTMLInputElement;
  const dropZone = document.getElementById('drop-zone');
  const processBtn = document.getElementById('process-btn');

  if (fileInput) {
    fileInput.addEventListener('change', handleFileUpload);
  }

  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('bg-gray-700');
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('bg-gray-700');
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('bg-gray-700');
      const droppedFiles = e.dataTransfer?.files;
      if (droppedFiles && droppedFiles.length > 0) {
        handleFile(droppedFiles[0]);
      }
    });

    // Clear value on click to allow re-selecting the same file
    fileInput?.addEventListener('click', () => {
      if (fileInput) fileInput.value = '';
    });
  }

  if (processBtn) {
    processBtn.addEventListener('click', extractPages);
  }

  document.getElementById('back-to-tools')?.addEventListener('click', () => {
    window.location.href = import.meta.env.BASE_URL;
  });
}

function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.files && input.files.length > 0) {
    handleFile(input.files[0]);
  }
}

async function handleFile(file: File) {
  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    showAlert('Invalid File', 'Please select a PDF file.');
    return;
  }

  extractState.file = file;

  try {
    const result = await loadPdfWithPasswordPrompt(file);
    if (!result) {
      extractState.file = null;
      return;
    }
    showLoader('Loading PDF...');
    extractState.file = result.file;
    result.pdf.destroy();
    extractState.pdfDoc = await loadPdfDocument(result.bytes);
    extractState.totalPages = extractState.pdfDoc.getPageCount();

    updateFileDisplay();
    showOptions();
    hideLoader();
  } catch (error) {
    console.error('Error loading PDF:', error);
    hideLoader();
    showAlert('Error', 'Failed to load PDF file.');
  }
}

function updateFileDisplay() {
  const fileDisplayArea = document.getElementById('file-display-area');
  if (!fileDisplayArea || !extractState.file) return;

  fileDisplayArea.innerHTML = '';
  const fileDiv = document.createElement('div');
  fileDiv.className =
    'flex items-center justify-between bg-gray-700 p-3 rounded-lg';

  const infoContainer = document.createElement('div');
  infoContainer.className = 'flex flex-col flex-1 min-w-0';

  const nameSpan = document.createElement('div');
  nameSpan.className = 'truncate font-medium text-gray-200 text-sm mb-1';
  nameSpan.textContent = extractState.file.name;

  const metaSpan = document.createElement('div');
  metaSpan.className = 'text-xs text-gray-400';
  metaSpan.textContent = trText('{{size}} • {{totalPages}} pages', {
    size: formatBytes(extractState.file.size),
    totalPages: extractState.totalPages,
  });

  infoContainer.append(nameSpan, metaSpan);

  const removeBtn = document.createElement('button');
  removeBtn.className = 'ml-4 text-red-400 hover:text-red-300 flex-shrink-0';
  removeBtn.innerHTML = '<i data-lucide="trash-2" class="w-4 h-4"></i>';
  removeBtn.onclick = () => resetState();

  fileDiv.append(infoContainer, removeBtn);
  fileDisplayArea.appendChild(fileDiv);
  createIcons({ icons });
}

function showOptions() {
  const extractOptions = document.getElementById('extract-options');
  const totalPagesSpan = document.getElementById('total-pages');

  if (extractOptions) {
    extractOptions.classList.remove('hidden');
  }
  if (totalPagesSpan) {
    totalPagesSpan.textContent = extractState.totalPages.toString();
  }
  drawOutputChoice();
}

/** Sortie : un seul PDF des pages choisies (par défaut) ou un PDF par page en ZIP. */
function outputMode(): 'single' | 'zip' {
  const zip = document.getElementById(
    'extract-output-zip'
  ) as HTMLInputElement | null;
  return zip?.checked ? 'zip' : 'single';
}

function updateProcessLabel() {
  const processBtn = document.getElementById('process-btn');
  if (!processBtn) return;
  processBtn.textContent =
    outputMode() === 'zip'
      ? trText('Extract & Download ZIP')
      : trText('Extract pages');
}

function drawOutputChoice() {
  const processBtn = document.getElementById('process-btn');
  if (!processBtn || document.getElementById('extract-output')) {
    updateProcessLabel();
    return;
  }
  const box = document.createElement('fieldset');
  box.id = 'extract-output';
  box.className = 'mb-6';
  const legend = document.createElement('legend');
  legend.className = 'mb-2 text-sm font-medium text-gray-300';
  legend.textContent = trText('Output');
  box.append(legend);
  const choices: [string, string, boolean][] = [
    ['extract-output-single', trText('One PDF with the selected pages'), true],
    ['extract-output-zip', trText('One PDF per page (ZIP)'), false],
  ];
  for (const [id, label, checked] of choices) {
    const row = document.createElement('label');
    row.className = 'flex items-center gap-2 text-sm text-gray-200 mb-1';
    row.htmlFor = id;
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'extract-output';
    radio.id = id;
    radio.checked = checked;
    radio.addEventListener('change', updateProcessLabel);
    const span = document.createElement('span');
    span.textContent = label;
    row.append(radio, span);
    box.append(row);
  }
  processBtn.before(box);
  updateProcessLabel();
}

async function extractPages() {
  const pagesInput = document.getElementById(
    'pages-to-extract'
  ) as HTMLInputElement;
  if (!pagesInput || !pagesInput.value.trim()) {
    showAlert('No Pages', 'Please enter page numbers to extract.');
    return;
  }

  const invalid = invalidPageRangeParts(
    pagesInput.value,
    extractState.totalPages
  );
  if (invalid.length > 0) {
    showAlert(
      'Invalid Pages',
      trText(
        'This document has {{total}} pages: "{{parts}}" is not a page of it. Enter for example 2-4 or 1, 5, 8.',
        { total: extractState.totalPages, parts: invalid.join(', ') }
      )
    );
    return;
  }

  const pagesToExtract = parsePageRanges(
    pagesInput.value,
    extractState.totalPages
  ).map((i) => i + 1);
  if (pagesToExtract.length === 0) {
    showAlert('Invalid Pages', 'No valid page numbers found.');
    return;
  }

  showLoader('Extracting pages...');

  try {
    const baseName =
      extractState.file?.name.replace(/\.pdf$/i, '') || 'document';

    if (outputMode() === 'single') {
      const newPdf = await PDFDocument.create();
      const copied = await newPdf.copyPages(
        extractState.pdfDoc!,
        pagesToExtract.map((n) => n - 1)
      );
      copied.forEach((p) => newPdf.addPage(p));
      const bytes = await newPdf.save();
      downloadFile(
        new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
        `${baseName}.pdf`
      );
      hideLoader();
      showAlert(
        'Success',
        trText('Extracted {{length}} page(s) successfully!', {
          length: pagesToExtract.length,
        }),
        'success',
        () => {
          resetState();
        }
      );
      return;
    }

    const zip = new JSZip();
    for (const pageNum of pagesToExtract) {
      const newPdf = await PDFDocument.create();
      const [copiedPage] = await newPdf.copyPages(extractState.pdfDoc, [
        pageNum - 1,
      ]);
      newPdf.addPage(copiedPage);
      const pdfBytes = await newPdf.save();
      zip.file(`${baseName}_page_${pageNum}.pdf`, pdfBytes);
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadFile(zipBlob, `${baseName}_extracted_pages.zip`);

    hideLoader();
    showAlert(
      'Success',
      trText('Extracted {{length}} page(s) successfully!', {
        length: pagesToExtract.length,
      }),
      'success',
      () => {
        resetState();
      }
    );
  } catch (error) {
    console.error('Error extracting pages:', error);
    hideLoader();
    showAlert('Error', 'Failed to extract pages.');
  }
}

function resetState() {
  extractState.file = null;
  extractState.pdfDoc = null;
  extractState.totalPages = 0;

  const extractOptions = document.getElementById('extract-options');
  if (extractOptions) {
    extractOptions.classList.add('hidden');
  }

  const fileDisplayArea = document.getElementById('file-display-area');
  if (fileDisplayArea) {
    fileDisplayArea.innerHTML = '';
  }

  const pagesInput = document.getElementById(
    'pages-to-extract'
  ) as HTMLInputElement;
  if (pagesInput) {
    pagesInput.value = '';
  }
}
