import { PDFDocument } from "pdf-lib";
import {
  BrandingError,
  loadDocument,
  setDocumentProperties,
  type DocumentProperties,
} from "./draw";

/** Write the firm's details into the document's properties. */
export async function applyDocumentProperties(
  bytes: Uint8Array,
  props: DocumentProperties,
): Promise<Uint8Array> {
  if (!Object.values(props).some((value) => value?.trim())) {
    throw new BrandingError("Fill in at least one property.");
  }
  const doc = await loadDocument(bytes);
  setDocumentProperties(doc, props);
  return doc.save();
}

/** A one-page PDF holding just `pageIndex`, for fast previews of big files. */
export async function extractSinglePage(bytes: Uint8Array, pageIndex: number): Promise<Uint8Array> {
  const source = await loadDocument(bytes);
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(source, [pageIndex]);
  out.addPage(page);
  return out.save();
}
