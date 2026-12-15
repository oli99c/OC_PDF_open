import { trText } from '../i18n/i18n.js';

/**
 * Message lisible pour l'utilisateur à partir d'une erreur de moteur (pdf.js,
 * PDFium, PyMuPDF, LibreOffice…), dont le texte brut est technique et en anglais.
 */
export function userErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (/password|encrypt/i.test(raw))
    return trText('This PDF is protected by a password.');
  if (/conversion timeout/i.test(raw))
    return trText(
      'The conversion did not finish even after restarting the engine. Close other tabs and try again.'
    );
  if (/timeout/i.test(raw))
    return trText(
      'The conversion engine took too long to start. Close other tabs and try again.'
    );
  if (/empty/i.test(raw)) return trText('The file is empty.');
  if (
    /invalid pdf|structure|fpdf|xref|header|parse|corrupt|not a pdf|unexpected/i.test(
      raw
    )
  )
    return trText(
      'The file could not be read: it may be damaged or not a PDF.'
    );
  return trText('The file could not be processed.');
}
