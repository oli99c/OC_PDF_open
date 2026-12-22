/**
 * LibreOffice WASM Converter Wrapper
 *
 * Uses @matbee/libreoffice-converter package for document conversion.
 * Handles progress tracking and provides simpler API.
 */

import { WorkerBrowserConverter } from '@matbee/libreoffice-converter/browser';
import type { InputFormat } from '@matbee/libreoffice-converter/browser';

import { trText } from '../i18n/i18n.js';

const LIBREOFFICE_LOCAL_PATH = import.meta.env.BASE_URL + 'libreoffice-wasm/';

export interface LoadProgress {
  phase: 'loading' | 'initializing' | 'converting' | 'complete' | 'ready';
  percent: number;
  message: string;
}

export type ProgressCallback = (progress: LoadProgress) => void;

// Singleton for converter instance
let converterInstance: LibreOfficeConverter | null = null;

/**
 * Démarrage sans aucune progression pendant ce délai = calé. La compilation du
 * moteur (147 Mo) ne signale rien et peut durer sur un poste chargé : on reste
 * patient jusqu'à l'initialisation de LibreOfficeKit, qui prend 1 à 4 s.
 */
const COMPILE_STALL_MS = 90_000;
const INIT_STALL_MS = 20_000;
const INIT_STAGE = /LibreOfficeKit/;
const MAX_ATTEMPTS = 4;
/**
 * Conversion sans réponse au-delà de 3 min + 30 s par Mo = sans doute bloquée. Le moteur
 * ne signale aucune progression et un petit fichier peut donner des milliers de pages :
 * les relances reçoivent 4 fois plus de temps, pour qu'une conversion longue aboutisse.
 */
const CONVERT_BASE_MS = 180_000;
const CONVERT_PER_MB_MS = 30_000;
const CONVERT_RETRY_FACTOR = 4;
const MAX_CONVERT_ATTEMPTS = 3;

/** Arrête un moteur calé sans attendre indéfiniment sa réponse. */
async function stopQuietly(converter: WorkerBrowserConverter | null) {
  if (!converter) return;
  try {
    await Promise.race([
      converter.destroy(),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  } catch {
    /* moteur déjà hors service */
  }
  // destroy() attend une réponse du moteur avant de terminer son worker : un
  // moteur calé ne répond pas, on termine le worker nous-mêmes.
  const inner = converter as unknown as { worker?: Worker | null };
  try {
    inner.worker?.terminate();
  } catch {
    /* déjà terminé */
  }
  inner.worker = null;
}

const GZIP_MAGIC_FIRST = 0x1f;
const GZIP_MAGIC_SECOND = 0x8b;

async function fetchAsDecompressedUrl(
  url: string,
  mimeType: string
): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      trText('Failed to fetch {{url}}: HTTP {{status}}', {
        url,
        status: response.status,
      })
    );
  }

  let blob = await response.blob();
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] === GZIP_MAGIC_FIRST && head[1] === GZIP_MAGIC_SECOND) {
    const decompressed = blob
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    blob = await new Response(decompressed).blob();
  }

  return URL.createObjectURL(new Blob([blob], { type: mimeType }));
}

export class LibreOfficeConverter {
  private converter: WorkerBrowserConverter | null = null;
  private initialized = false;
  private initializing = false;
  private basePath: string;

  constructor(basePath?: string) {
    this.basePath = basePath || LIBREOFFICE_LOCAL_PATH;
  }

  async initialize(onProgress?: ProgressCallback): Promise<void> {
    if (this.initialized) return;

    if (this.initializing) {
      while (this.initializing) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return;
    }

    this.initializing = true;
    let progressCallback = onProgress; // Store original callback

    try {
      progressCallback?.({
        phase: 'loading',
        percent: 0,
        message: trText('Loading conversion engine...'),
      });

      const [sofficeWasmUrl, sofficeDataUrl] = await Promise.all([
        fetchAsDecompressedUrl(
          `${this.basePath}soffice.wasm.gz`,
          'application/wasm'
        ),
        fetchAsDecompressedUrl(
          `${this.basePath}soffice.data.gz`,
          'application/octet-stream'
        ),
      ]);

      // Les deux blocages connus sont corrigés dans le moteur (voir
      // public/libreoffice-wasm/PATCHES.md). Filet de sécurité : sans
      // progression, on le détruit et on le relance, jusqu'à MAX_ATTEMPTS.
      for (let attempt = 1; ; attempt++) {
        let lastActivity = Date.now();
        let stallMs = COMPILE_STALL_MS;
        this.converter = new WorkerBrowserConverter({
          sofficeJs: `${this.basePath}soffice.js`,
          sofficeWasm: sofficeWasmUrl,
          sofficeData: sofficeDataUrl,
          sofficeWorkerJs: `${this.basePath}soffice.worker.js`,
          browserWorkerJs: `${this.basePath}browser.worker.global.js`,
          verbose: false,
          onProgress: (info: {
            phase: string;
            percent: number;
            message: string;
          }) => {
            lastActivity = Date.now();
            if (INIT_STAGE.test(info.message)) stallMs = INIT_STALL_MS;
            if (progressCallback && !this.initialized) {
              const simplifiedMessage = trText(
                'Loading conversion engine ({{percent}}%)...',
                { percent: Math.round(info.percent) }
              );
              progressCallback({
                phase: info.phase as LoadProgress['phase'],
                percent: info.percent,
                message: simplifiedMessage,
              });
            }
          },
          onReady: () => {
            console.log('[LibreOffice] Ready!');
          },
          onError: (error: Error) => {
            console.error('[LibreOffice] Error:', error);
          },
        });

        let watchdog: ReturnType<typeof setInterval> | undefined;
        const stalled = new Promise<'stalled'>((resolve) => {
          watchdog = setInterval(() => {
            if (Date.now() - lastActivity > stallMs) resolve('stalled');
          }, 1000);
        });
        try {
          const outcome = await Promise.race([
            this.converter.initialize().then(() => 'ready' as const),
            stalled,
          ]);
          if (outcome === 'ready') break;
        } finally {
          clearInterval(watchdog);
        }

        console.warn(`[LibreOffice] Engine stalled (attempt ${attempt})`);
        await stopQuietly(this.converter);
        this.converter = null;
        if (attempt >= MAX_ATTEMPTS)
          throw new Error('WASM initialization timeout');
        progressCallback?.({
          phase: 'loading',
          percent: 0,
          message: trText(
            'The conversion engine is not responding, trying again ({{n}}/{{max}})...',
            { n: attempt + 1, max: MAX_ATTEMPTS }
          ),
        });
      }
      this.initialized = true;

      // Call completion message
      progressCallback?.({
        phase: 'ready',
        percent: 100,
        message: trText('Conversion engine ready!'),
      });

      // Null out the callback to prevent any late-firing progress updates
      progressCallback = undefined;
    } finally {
      this.initializing = false;
    }
  }

  isReady(): boolean {
    return this.initialized && this.converter !== null;
  }

  async convertToPdf(file: File): Promise<Blob> {
    if (!this.converter) {
      throw new Error(trText('Converter not initialized'));
    }

    console.log(`[LibreOffice] Converting ${file.name} to PDF...`);
    console.log(
      `[LibreOffice] File type: ${file.type}, Size: ${file.size} bytes`
    );

    try {
      console.log(`[LibreOffice] Reading file as ArrayBuffer...`);
      const arrayBuffer = await file.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      console.log(`[LibreOffice] File loaded, ${uint8Array.length} bytes`);

      console.log(`[LibreOffice] Calling converter.convert() with buffer...`);
      const startTime = Date.now();

      // Detect input format - critical for CSV to apply import filters
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      console.log(`[LibreOffice] Detected format from extension: ${ext}`);

      // La conversion peut aussi rester sans réponse (vu en recette). Passé
      // un délai proportionné à la taille, le moteur est redémarré et la
      // conversion relancée.
      const limitMs =
        CONVERT_BASE_MS + (uint8Array.length / 1_048_576) * CONVERT_PER_MB_MS;
      let result: Awaited<ReturnType<WorkerBrowserConverter['convert']>>;
      for (let attempt = 1; ; attempt++) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const attemptMs =
          attempt === 1 ? limitMs : limitMs * CONVERT_RETRY_FACTOR;
        const outcome = await Promise.race([
          this.converter!.convert(
            uint8Array.slice(),
            {
              outputFormat: 'pdf',
              inputFormat: ext as InputFormat,
            },
            file.name
          ),
          new Promise<'timeout'>((r) => {
            timer = setTimeout(() => r('timeout'), attemptMs);
          }),
        ]).finally(() => clearTimeout(timer));
        if (outcome !== 'timeout') {
          result = outcome;
          break;
        }
        console.warn(`[LibreOffice] Conversion stalled (attempt ${attempt})`);
        await stopQuietly(this.converter);
        this.converter = null;
        this.initialized = false;
        if (attempt >= MAX_CONVERT_ATTEMPTS)
          throw new Error('Conversion timeout');
        await this.initialize();
      }

      const duration = Date.now() - startTime;
      console.log(
        `[LibreOffice] Conversion complete! Duration: ${duration}ms, Size: ${result.data.length} bytes`
      );

      // Create a copy to avoid SharedArrayBuffer type issues
      const data = new Uint8Array(result.data);
      return new Blob([data], { type: result.mimeType });
    } catch (error) {
      console.error(`[LibreOffice] Conversion FAILED for ${file.name}:`, error);
      console.error(`[LibreOffice] Error details:`, {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      throw error;
    }
  }

  async wordToPdf(file: File): Promise<Blob> {
    return this.convertToPdf(file);
  }

  async pptToPdf(file: File): Promise<Blob> {
    return this.convertToPdf(file);
  }

  async excelToPdf(file: File): Promise<Blob> {
    return this.convertToPdf(file);
  }

  async destroy(): Promise<void> {
    if (this.converter) {
      await this.converter.destroy();
    }
    this.converter = null;
    this.initialized = false;
  }
}

export function getLibreOfficeConverter(
  basePath?: string
): LibreOfficeConverter {
  if (!converterInstance) {
    converterInstance = new LibreOfficeConverter(basePath);
  }
  return converterInstance;
}
