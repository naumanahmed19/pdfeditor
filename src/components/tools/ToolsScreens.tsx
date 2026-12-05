import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Crop,
  Download,
  FileCode2,
  FileImage,
  FilePlus2,
  FileText,
  FileType2,
  Import,
  Lock,
  LockOpen,
  Minimize2,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../store";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { ColorSwatch } from "../ui/color-swatch";
import { Input } from "../ui/input";
import { Radio, RadioGroup } from "../ui/radio";
import { Select } from "../ui/select";
import { Slider } from "../ui/slider";
import { Tip } from "../ui/tooltip";
import { Thumbnail } from "../layout/Sidebar";
import {
  addHeadersFooters,
  addPageNumbers,
  addWatermark,
  cropPages,
  deletePages,
  duplicatePage,
  extractPages,
  insertBlankPage,
  insertPdfPages,
  mergeMixed,
  movePage,
  rotatePage,
  rotatePages,
  splitPdfPages,
  type MergeInput,
} from "../../lib/pdftools";
import { loadPdf, renderPageToCanvas, type PdfDoc } from "../../lib/pdf";
import {
  downloadBlob,
  downloadBytes,
  downloadGeneratedZip,
  downloadZip,
  formatBytes,
  parsePageRanges,
} from "../../lib/utils";
import { cn } from "../../lib/utils";
import {
  isJpegFile,
  isPdfFile,
  isPngFile,
  useToolFileDrop,
  type DroppedHandlePromises,
} from "./useToolFileDrop";
import { FileCollectionView } from "./FileCollectionView";
import {
  ToolPageContainer,
  ToolPageHeader,
  type ToolPageWidth,
} from "./ToolPageHeader";
import { ToolFileSidebar, ToolSidebarPortal } from "./ToolFileSidebar";
import { PdfPagePreviewCard } from "./PdfPagePreviewCard";
import { PdfPageSelectionGrid } from "./PdfPageSelectionGrid";
import { useMultiSelection } from "./useMultiSelection";

function ToolShell({
  title,
  description,
  children,
  onFilesDropped,
  headerActions,
  width = "standard",
  showIntro = true,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  onFilesDropped?: (files: File[]) => void | Promise<void>;
  headerActions?: React.ReactNode;
  width?: ToolPageWidth;
  showIntro?: boolean;
}) {
  const app = useApp();
  const toolScreen = app.screen;
  const consumeFiles = async (files: File[], handles: DroppedHandlePromises) => {
    if (onFilesDropped) {
      await onFilesDropped(files);
      return;
    }

    const pdfs = files.flatMap((file, index) =>
      isPdfFile(file) ? [{ file, index }] : [],
    );
    const skipped = files.length - pdfs.length;
    if (!pdfs.length) {
      toast.error("This tool accepts PDF files");
      return;
    }
    if (skipped) {
      toast.error(`Skipped ${skipped} non-PDF file${skipped === 1 ? "" : "s"}`);
    }
    if (pdfs.length > 1) {
      toast.info("This tool works with one PDF at a time; using the first file");
    }

    const [{ file, index }] = pdfs;
    const resolvedHandles = await Promise.all(handles);
    const handle = resolvedHandles[index] as { kind?: string } | null | undefined;
    const opened = await app.openFile(file, handle?.kind === "file" ? handle : undefined);
    if (opened) app.setScreen(toolScreen);
  };
  const { dragOver, dropHandlers } = useToolFileDrop(consumeFiles);

  return (
    <div
      {...dropHandlers}
      data-testid="tool-drop-surface"
      className={cn(
        "scrollbar-soft h-full overflow-y-auto p-6 transition-shadow",
        dragOver && "ring-2 ring-inset ring-blue-500/60",
      )}
    >
      <ToolPageContainer width={width}>
        <ToolPageHeader
          title={title}
          description={description}
          actions={headerActions}
          showIntro={showIntro}
        />
        {children}
      </ToolPageContainer>
    </div>
  );
}

function NeedsDocument() {
  return (
    <div className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
      Open a PDF first (title bar → Open PDF) to use this tool.
    </div>
  );
}

/* ---------------- Organize ---------------- */

export function OrganizeScreen() {
  const app = useApp();
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [insertAt, setInsertAt] = useState("end");
  const insertRef = useRef<HTMLInputElement>(null);

  if (!app.pdf || !app.docBytes) {
    return (
      <ToolShell title="Organize pages" description="Reorder, rotate, delete and extract pages.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  const requestedInsertIndex = insertAt === "end" ? app.numPages : Number(insertAt);
  const insertIndex = Number.isFinite(requestedInsertIndex)
    ? Math.max(0, Math.min(Math.floor(requestedInsertIndex), app.numPages))
    : app.numPages;
  const insertValue = insertAt === "end" || insertIndex >= app.numPages ? "end" : String(insertIndex);
  const insertPositionText =
    insertIndex === 0
      ? "at beginning"
      : insertIndex >= app.numPages
        ? "at end"
        : `between pages ${insertIndex} and ${insertIndex + 1}`;
  const insertOptions = [
    { value: "0", label: "At beginning" },
    ...Array.from({ length: Math.max(0, app.numPages - 1) }, (_, i) => ({
      value: String(i + 1),
      label: `Between pages ${i + 1} and ${i + 2}`,
    })),
    { value: "end", label: "At end" },
  ];

  return (
    <ToolShell
      title="Organize pages"
      description="Drag pages to reorder — or use the buttons to rotate, duplicate, delete and insert. Changes apply to the open document."
    >
      <div className="mb-4 rounded-xl border bg-card p-3 shadow-shell">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Insert at</span>
          <Select
            value={insertValue}
            onChange={(e) => setInsertAt(e.target.value)}
            aria-label="Insertion position"
            className="h-8 w-56 px-2 text-xs"
          >
            {insertOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            className="h-8 gap-2"
            onClick={() =>
              void app.applyBytesOp(
                (b) => insertBlankPage(b, insertIndex),
                `Inserted blank page ${insertPositionText}`,
              )
            }
          >
            <FilePlus2 className="h-4 w-4" /> Blank page
          </Button>
          <Button
            variant="outline"
            className="h-8 gap-2"
            onClick={() => insertRef.current?.click()}
          >
            <Import className="h-4 w-4" /> Pages from PDF...
          </Button>
          <input
            ref={insertRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const other = new Uint8Array(await f.arrayBuffer());
              void app.applyBytesOp(
                (b) => insertPdfPages(b, other, insertIndex),
                `Inserted pages from ${f.name} ${insertPositionText}`,
              );
            }}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: app.numPages }, (_, i) => (
          <div
            key={`${app.docVersion}-${i}`}
            draggable
            onDragStart={() => setDragFrom(i)}
            onDragEnd={() => {
              setDragFrom(null);
              setDragOver(null);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragFrom !== null && dragFrom !== i) {
                void app.applyBytesOp(
                  (b) => movePage(b, dragFrom, i),
                  `Moved page ${dragFrom + 1} to position ${i + 1}`,
                );
              }
              setDragFrom(null);
              setDragOver(null);
            }}
            className={cn(
              "flex cursor-grab flex-col gap-1.5 rounded-xl border bg-card p-2 shadow-shell transition-colors active:cursor-grabbing",
              dragOver === i && dragFrom !== i && "border-blue-500 ring-1 ring-blue-500/50",
            )}
          >
            <Thumbnail pdf={app.pdf!} pageIndex={i} width={160} />
            <div className="flex items-center justify-center gap-0.5">
              <IconBtn
                title="Move left"
                disabled={i === 0}
                onClick={() =>
                  void app.applyBytesOp((b) => movePage(b, i, i - 1), `Moved page ${i + 1}`)
                }
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title="Rotate left"
                onClick={() =>
                  void app.applyBytesOp((b) => rotatePage(b, i, -90), `Rotated page ${i + 1}`)
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title="Rotate right"
                onClick={() =>
                  void app.applyBytesOp((b) => rotatePage(b, i, 90), `Rotated page ${i + 1}`)
                }
              >
                <RotateCw className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={`Insert blank page after page ${i + 1}`}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => insertBlankPage(b, i + 1),
                    `Inserted blank page after page ${i + 1}`,
                  )
                }
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title="Duplicate page"
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => duplicatePage(b, i),
                    `Duplicated page ${i + 1}`,
                  )
                }
              >
                <Copy className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title="Delete page"
                disabled={app.numPages <= 1}
                onClick={() =>
                  void app.applyBytesOp((b) => deletePages(b, [i]), `Deleted page ${i + 1}`)
                }
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </IconBtn>
              <IconBtn
                title="Move right"
                disabled={i === app.numPages - 1}
                onClick={() =>
                  void app.applyBytesOp((b) => movePage(b, i, i + 1), `Moved page ${i + 1}`)
                }
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </IconBtn>
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 pt-5">
        <Button onClick={() => void app.downloadCurrent()} className="gap-2">
          <Download className="h-4 w-4" /> Save PDF
        </Button>
      </div>
    </ToolShell>
  );
}

function IconBtn({
  children,
  title,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Tip label={title}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={title}
        disabled={disabled}
        onClick={onClick}
        className="h-6 w-6 rounded text-muted-foreground hover:text-foreground disabled:opacity-40"
      >
        {children}
      </Button>
    </Tip>
  );
}

/* ---------------- Merge ---------------- */

interface MergeFile {
  id: string;
  name: string;
  bytes: Uint8Array;
  kind: MergeInput["kind"];
  rotation: 0 | 90 | 180 | 270;
  preview:
    | { kind: "pdf"; pdf: PdfDoc }
    | { kind: "image"; url: string };
}

let mergeFileSequence = 0;
const nextMergeFileId = () => `merge-file-${++mergeFileSequence}`;

export function MergeScreen() {
  const app = useApp();
  const [files, setFiles] = useState<MergeFile[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    allSelected: allFilesSelected,
    selectedKeys: selectedFileIds,
    setSelectedKeys: setSelectedFileIds,
    selectWithModifiers: selectFileWithModifiers,
    toggle: toggleFileSelection,
    toggleAll: toggleSelectAll,
  } = useMultiSelection(
    files.map((file) => file.id),
    { onDelete: (ids) => setPendingDeleteIds(new Set(ids)) },
  );
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(
    () => () => {
      for (const file of filesRef.current) {
        if (file.preview.kind === "image") URL.revokeObjectURL(file.preview.url);
      }
    },
    [],
  );

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list) return;
    const next: MergeFile[] = [];
    let skipped = 0;
    for (const f of Array.from(list)) {
      if (!isPdfFile(f) && !isPngFile(f) && !isJpegFile(f)) {
        skipped++;
        continue;
      }
      const kind: MergeInput["kind"] =
        isPngFile(f)
          ? "image/png"
          : isJpegFile(f)
            ? "image/jpeg"
            : "pdf";
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const preview: MergeFile["preview"] =
          kind === "pdf"
            ? { kind: "pdf", pdf: await loadPdf(bytes) }
            : { kind: "image", url: URL.createObjectURL(f) };
        next.push({ id: nextMergeFileId(), name: f.name, bytes, kind, rotation: 0, preview });
      } catch (err) {
        skipped++;
        toast.error(
          `Couldn't add ${f.name}: ${err instanceof Error ? err.message : "unreadable file"}`,
        );
      }
    }
    if (next.length) {
      setFiles((prev) => [...prev, ...next]);
      setSelectedFileIds((current) =>
        current.size ? current : new Set([next[0].id]),
      );
    }
    if (skipped) {
      toast.error(
        skipped === list.length
          ? "Merge accepts PDF, PNG, and JPEG files"
          : `Skipped ${skipped} unsupported file${skipped === 1 ? "" : "s"}`,
      );
    }
  };

  const reorder = (from: number, to: number) => {
    setFiles((prev) => {
      if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const duplicate = (index: number) => {
    setFiles((prev) => {
      const source = prev[index];
      if (!source) return prev;
      const preview: MergeFile["preview"] =
        source.preview.kind === "pdf"
          ? source.preview
          : {
              kind: "image",
              url: URL.createObjectURL(
                new Blob([source.bytes.slice().buffer as ArrayBuffer], { type: source.kind }),
              ),
            };
      const copy: MergeFile = { ...source, id: nextMergeFileId(), preview };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const rotate = (index: number) => {
    setFiles((prev) =>
      prev.map((file, itemIndex) =>
        itemIndex === index
          ? { ...file, rotation: ((file.rotation + 90) % 360) as MergeFile["rotation"] }
          : file,
      ),
    );
  };

  const toggleSelection = (file: MergeFile, selected: boolean) => {
    toggleFileSelection(file.id, selected);
  };

  const selectWithModifiers = (
    file: MergeFile,
    index: number,
    modifiers: { toggle: boolean; range: boolean },
  ) => {
    selectFileWithModifiers(file.id, index, modifiers);
  };

  const rotateSelected = () => {
    if (!selectedFileIds.size) return;
    setFiles((prev) =>
      prev.map((file) =>
        selectedFileIds.has(file.id)
          ? { ...file, rotation: ((file.rotation + 90) % 360) as MergeFile["rotation"] }
          : file,
      ),
    );
  };

  const removeFiles = (ids: ReadonlySet<string>) => {
    if (!ids.size) return;
    const remaining: MergeFile[] = [];
    for (const file of files) {
      if (ids.has(file.id)) {
        if (file.preview.kind === "image") URL.revokeObjectURL(file.preview.url);
      } else {
        remaining.push(file);
      }
    }
    setFiles(remaining);
    setSelectedFileIds((current) => {
      const next = new Set([...current].filter((id) => !ids.has(id)));
      if (!next.size && remaining[0]) next.add(remaining[0].id);
      return next;
    });
  };

  const requestRemoveSelected = () => {
    if (selectedFileIds.size) setPendingDeleteIds(new Set(selectedFileIds));
  };

  const confirmRemove = () => {
    if (pendingDeleteIds) removeFiles(pendingDeleteIds);
    setPendingDeleteIds(null);
  };

  const requestRemove = (index: number) => {
    const file = files[index];
    if (file) setPendingDeleteIds(new Set([file.id]));
  };

  const renderMergePreview = (file: MergeFile) => (
    <div
      data-testid="merge-file-preview"
      data-rotation={file.rotation}
      className="flex h-full w-full items-center justify-center transition-transform duration-200"
      style={{
        transform: `rotate(${file.rotation}deg) scale(${file.rotation % 180 === 0 ? 1 : 0.75})`,
      }}
    >
      {file.preview.kind === "pdf" ? (
        <Thumbnail pdf={file.preview.pdf} pageIndex={0} width={128} />
      ) : (
        <img
          src={file.preview.url}
          alt=""
          loading="lazy"
          decoding="async"
          className="max-h-full max-w-full rounded object-contain"
        />
      )}
    </div>
  );
  const getMergeMeta = (file: MergeFile) =>
    `${formatBytes(file.bytes.length)} · ${
      file.kind === "pdf" ? "PDF" : file.kind === "image/png" ? "PNG" : "JPEG"
    }${file.rotation ? ` · ${file.rotation}°` : ""}`;
  const pendingDeleteFiles = pendingDeleteIds
    ? files.filter((file) => pendingDeleteIds.has(file.id))
    : [];

  const doMerge = async (openAfter: boolean) => {
    if (files.length < 1 || (files.length < 2 && files[0].kind === "pdf")) {
      toast.error("Add at least two PDFs, or one or more images");
      return;
    }
    setBusy(true);
    setProgress("Preparing merge…");
    try {
      const merged = await mergeMixed(files, (next) => {
        setProgress(
          `File ${next.inputIndex + 1}/${next.inputCount} · page ${next.completedPages}/${next.totalPages}`,
        );
      });
      setProgress("Saving merged PDF…");
      if (openAfter) {
        await app.openBytes(merged, "merged.pdf");
        toast.success("Merged document opened");
      } else {
        downloadBytes(merged, "merged.pdf");
        toast.success("Merged PDF downloaded");
      }
    } catch (err) {
      toast.error(`Merge failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <ToolShell
      title="Merge PDFs"
      width="full"
      showIntro={false}
      onFilesDropped={addFiles}
      description="Combine PDFs — and PNG/JPG images, each becoming a page — into a single document, in the order listed."
      headerActions={
        files.length ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={toggleSelectAll}
            >
              {allFilesSelected ? "Clear selection" : "Select all"}
            </Button>
            {selectedFileIds.size > 0 && (
              <>
                <span className="px-1 text-[11px] tabular-nums text-muted-foreground">
                  {selectedFileIds.size} selected
                </span>
                <Tip label="Rotate selected files">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Rotate selected files"
                    className="h-7 w-7"
                    onClick={rotateSelected}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </Button>
                </Tip>
                <Tip label="Delete selected files">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete selected files"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={requestRemoveSelected}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </Tip>
              </>
            )}
            {busy && progress && (
              <span className="hidden px-1 text-[11px] tabular-nums text-muted-foreground lg:inline">
                {progress}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              className="h-7"
              onClick={() => void doMerge(true)}
            >
              Merge & open here
            </Button>
            <Button
              size="sm"
              disabled={busy}
              className="h-7 gap-1.5"
              onClick={() => void doMerge(false)}
            >
              <Download className="h-3.5 w-3.5" /> Merge & download
            </Button>
          </>
        ) : undefined
      }
    >
      <ToolSidebarPortal>
        <ToolFileSidebar
          items={files}
          getKey={(file) => file.id}
          getName={(file) => file.name}
          getMeta={getMergeMeta}
          getFileType={(file) =>
            file.kind === "pdf" ? "pdf" : file.kind === "image/png" ? "png" : "jpeg"
          }
          emptyText="No merge files yet. Add or drop PDFs and images to begin."
          addLabel="Add merge files"
          onAdd={() => inputRef.current?.click()}
          onReorder={reorder}
          onDuplicate={duplicate}
          onRotate={rotate}
          onRemove={requestRemove}
          selectedKeys={selectedFileIds}
          onSelect={selectWithModifiers}
          onToggleSelect={toggleSelection}
        />
      </ToolSidebarPortal>
      <FileCollectionView
        items={files}
        getKey={(file) => file.id}
        getName={(file) => file.name}
        getMeta={getMergeMeta}
        renderPreview={renderMergePreview}
        emptyTitle="Drop PDFs or images here"
        emptyDescription="Add multiple PDF, PNG, or JPEG files. They will be merged in the order shown."
        emptyActionLabel="Choose files"
        addMoreLabel="Add more PDFs or images"
        onEmptyAction={() => inputRef.current?.click()}
        onReorder={reorder}
        onDuplicate={duplicate}
        onRotate={rotate}
        onRemove={requestRemove}
        selectedKeys={selectedFileIds}
        onSelect={selectWithModifiers}
        onToggleSelect={toggleSelection}
      />

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <AlertDialog
        open={pendingDeleteIds !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteIds(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeleteFiles.length === 1
                ? "Remove this file?"
                : `Remove ${pendingDeleteFiles.length} files?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteFiles.length === 1
                ? `“${pendingDeleteFiles[0]?.name ?? "This file"}” will be removed from the merge queue.`
                : `The selected ${pendingDeleteFiles.length} files will be removed from the merge queue.`}
              {" "}Your original files will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setPendingDeleteIds(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmRemove}>
              {pendingDeleteFiles.length === 1 ? "Remove file" : "Remove files"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ToolShell>
  );
}

/* ---------------- Split ---------------- */

export function SplitScreen() {
  const app = useApp();
  const [source, setSource] = useState<{
    name: string;
    bytes: Uint8Array;
    pdf: PdfDoc;
  } | null>(() =>
    app.pdf && app.docBytes
      ? {
          name: app.docName ?? "document.pdf",
          bytes: app.docBytes,
          pdf: app.pdf,
        }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const pageCount = source?.pdf.numPages ?? 0;
  const name = (source?.name ?? "document.pdf").replace(/\.pdf$/i, "");
  const {
    allSelected,
    clear: clearPageSelection,
    selectedKeys: selectedPages,
    selectWithModifiers: selectPageWithModifiers,
    toggle: togglePage,
    toggleAll: toggleSelectAll,
  } = useMultiSelection(Array.from({ length: pageCount }, (_, index) => index));

  const loadSource = async (file: File) => {
    if (!isPdfFile(file)) {
      toast.error("Split & extract accepts PDF files");
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await loadPdf(bytes);
      setSource({ name: file.name, bytes, pdf });
      clearPageSelection();
      toast.success(`${file.name} ready to split`);
    } catch (err) {
      toast.error(`Couldn't open that PDF: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const addFiles = async (files: File[]) => {
    const pdfs = files.filter(isPdfFile);
    if (!pdfs.length) {
      toast.error("Split & extract accepts PDF files");
      return;
    }
    if (pdfs.length > 1) {
      toast.info("Split & extract uses one PDF at a time; using the first file");
    }
    await loadSource(pdfs[0]);
  };

  const extract = async (openAfter: boolean) => {
    if (!source || !selectedPages.size) return;
    const indexes = [...selectedPages].sort((a, b) => a - b);
    setBusy(true);
    setProgress(`Extracting 0/${indexes.length}`);
    try {
      const out = await extractPages(source.bytes, indexes, (next) => {
        setProgress(`Extracting ${next.completed}/${next.total}`);
      });
      setProgress("Saving extracted PDF…");
      if (openAfter) {
        await app.openBytes(out, `${name}-extract.pdf`);
        toast.success("Extracted pages opened");
      } else {
        downloadBytes(out, `${name}-pages.pdf`);
        toast.success(`Extracted ${indexes.length} page(s)`);
      }
    } catch (err) {
      toast.error(`Extract failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const splitAll = async () => {
    if (!source) return;
    setBusy(true);
    setProgress(`Splitting 0/${pageCount}`);
    try {
      await downloadGeneratedZip(
        `${name}-pages.zip`,
        async (addFile) => {
          await splitPdfPages(
            source.bytes,
            (pageBytes, pageIndex) => addFile(`${name}-p${pageIndex + 1}.pdf`, pageBytes),
            (next) => {
              if (next.completed === next.total || next.completed % 8 === 0) {
                setProgress(`Splitting ${next.completed}/${next.total}`);
              }
            },
          );
          setProgress("Creating ZIP…");
        },
        (percent) => setProgress(`Creating ZIP ${Math.round(percent)}%`),
      );
      toast.success(`Split into ${pageCount} files (zip)`);
    } catch (err) {
      toast.error(`Split failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <ToolShell
      title="Split & extract"
      width="full"
      showIntro={false}
      onFilesDropped={addFiles}
      description="Choose a PDF, select pages visually, or split every page into its own PDF."
      headerActions={
        source ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={() => inputRef.current?.click()}
            >
              Change PDF
            </Button>
            <Button variant="ghost" size="sm" className="h-7" onClick={toggleSelectAll}>
              {allSelected ? "Clear selection" : "Select all"}
            </Button>
            {selectedPages.size > 0 && (
              <>
                <span className="px-1 text-[11px] tabular-nums text-muted-foreground">
                  {selectedPages.size} selected
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="h-7"
                  onClick={() => void extract(true)}
                >
                  Open selected
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  className="h-7 gap-1.5"
                  onClick={() => void extract(false)}
                >
                  <Download className="h-3.5 w-3.5" /> Extract selected
                </Button>
              </>
            )}
            {busy && progress && (
              <span className="hidden px-1 text-[11px] tabular-nums text-muted-foreground lg:inline">
                {progress}
              </span>
            )}
            <Button
              size="sm"
              disabled={busy}
              className="h-7 gap-1.5"
              onClick={() => void splitAll()}
            >
              <Download className="h-3.5 w-3.5" /> Split all
            </Button>
          </>
        ) : undefined
      }
    >
      {source ? (
        <div data-testid="split-workspace">
          <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground">{source.name}</span>
            <span>·</span>
            <span>{pageCount} pages</span>
          </div>
          <PdfPageSelectionGrid
            pdf={source.pdf}
            pageCount={pageCount}
            selectedPages={selectedPages}
            onSelect={(pageIndex, modifiers) =>
              selectPageWithModifiers(pageIndex, pageIndex, modifiers)
            }
            onToggle={togglePage}
          />
        </div>
      ) : (
        <button
          type="button"
          data-testid="split-empty"
          aria-label="Choose a PDF to split"
          onClick={() => inputRef.current?.click()}
          className="group mx-auto flex min-h-80 w-full max-w-3xl flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/20 px-6 py-12 text-center transition-all hover:border-primary/45 hover:bg-primary/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-96"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border bg-background text-muted-foreground shadow-sm transition-colors group-hover:text-primary">
            <Import className="h-5 w-5" />
          </span>
          <span className="pt-4 text-sm font-semibold text-foreground">Drop a PDF here</span>
          <span className="max-w-md pt-1 text-xs leading-relaxed text-muted-foreground">
            Select pages visually to extract them, or split every page into a separate PDF.
          </span>
          <span className="mt-4 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium text-foreground shadow-sm transition-colors group-hover:border-primary/30">
            Choose PDF
          </span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void loadSource(file);
        }}
      />
    </ToolShell>
  );
}

/* ---------------- Export (text / HTML / images) ---------------- */

const JPEG_EXPORT_QUALITY = 0.92;

export function ExportScreen() {
  const app = useApp();
  const [previewPage, setPreviewPage] = useState(0);
  const [busy, setBusy] = useState<null | "text" | "html" | "docx" | "png" | "jpg">(null);

  const pdf = app.pdf;
  const numPages = app.numPages;
  const page = pdf && previewPage < numPages ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !app.docBytes || !page) {
    return (
      <ToolShell title="Export" description="Export the document as text, HTML or page images.">
        <NeedsDocument />
      </ToolShell>
    );
  }
  const bytes = app.docBytes;
  const name = (app.docName ?? "document.pdf").replace(/\.pdf$/i, "");

  const exportText = async () => {
    setBusy("text");
    try {
      const { toPlainText } = await import("../../lib/export");
      const { downloadText } = await import("../../lib/utils");
      const text = await toPlainText(bytes, numPages);
      if (!text.trim()) {
        toast.error("No extractable text — this may be a scanned PDF. Try Tools → Make searchable (OCR) first.");
        return;
      }
      downloadText(text, `${name}.txt`, "text/plain");
      toast.success("Exported text");
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(null);
    }
  };

  const exportHtml = async () => {
    setBusy("html");
    try {
      const { toHtml } = await import("../../lib/export");
      const { downloadText } = await import("../../lib/utils");
      const html = await toHtml(bytes, numPages, name);
      downloadText(html, `${name}.html`, "text/html");
      toast.success("Exported HTML");
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(null);
    }
  };

  const exportDocx = async () => {
    setBusy("docx");
    try {
      const { toDocx } = await import("../../lib/export");
      const { downloadBlob } = await import("../../lib/utils");
      const blob = await toDocx(bytes, numPages);
      downloadBlob(blob, `${name}.docx`);
      toast.success("Exported Word document");
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(null);
    }
  };

  const exportImages = async (format: "png" | "jpg") => {
    setBusy(format);
    try {
      const mime = format === "png" ? "image/png" : "image/jpeg";
      const images: Array<{ name: string; data: Blob }> = [];
      for (let i = 0; i < numPages; i++) {
        const canvas = document.createElement("canvas");
        await renderPageToCanvas(app.pdf!, i, canvas, 2);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("render failed"))),
            mime,
            JPEG_EXPORT_QUALITY,
          ),
        );
        images.push({ name: `${name}-p${i + 1}.${format}`, data: blob });
      }
      // A one-page document downloads as the image itself, not a one-file zip.
      if (images.length === 1) downloadBlob(images[0].data, `${name}.${format}`);
      else await downloadZip(images, `${name}-${format === "png" ? "images" : "jpg"}.zip`);
      toast.success(`Exported ${numPages} page image(s)`);
    } catch (err) {
      toast.error(`Export failed: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setBusy(null);
    }
  };

  const card = (
    title: string,
    desc: string,
    icon: React.ReactNode,
    label: string,
    onClick: () => void,
    disabled: boolean,
  ) => (
    <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
      <p className="pb-1 text-sm font-medium">{title}</p>
      <p className="pb-3 text-xs leading-relaxed text-muted-foreground">{desc}</p>
      <Button
        variant="outline"
        disabled={!!busy}
        className="w-full gap-2"
        onClick={onClick}
      >
        {icon} {disabled ? "Working…" : label}
      </Button>
    </div>
  );

  return (
    <ToolShell
      title="Export"
      description="Convert the document to plain text, HTML, a Word document, or PNG / JPG page images."
    >
      <div className="flex flex-wrap gap-6" data-testid="export-workspace">
        <PdfPagePreviewCard
          pdf={pdf}
          page={page}
          pageIndex={previewPage}
          pageCount={numPages}
          scale={previewScale}
          docVersion={app.docVersion}
          onPageChange={setPreviewPage}
          testId="export-page-preview"
        />

        <div className="flex min-w-56 flex-1 flex-col gap-3" data-testid="export-controls">
          {card(
            "Plain text (.txt)",
            "Extracts text in reading order, with document pages separated in the output.",
            <FileText className="h-4 w-4" />,
            "Export text",
            () => void exportText(),
            busy === "text",
          )}
          {card(
            "HTML (.html)",
            "Creates a styled web page with approximate headings, paragraphs, and spacing.",
            <FileCode2 className="h-4 w-4" />,
            "Export HTML",
            () => void exportHtml(),
            busy === "html",
          )}
          {card(
            "Word (.docx)",
            "Creates an editable Word document with detected headings and page breaks.",
            <FileType2 className="h-4 w-4" />,
            "Export Word",
            () => void exportDocx(),
            busy === "docx",
          )}
          {card(
            "Page images (.png, zip)",
            "Renders every page as a high-resolution PNG and downloads them together as a zip.",
            <FileImage className="h-4 w-4" />,
            "Export PNGs (zip)",
            () => void exportImages("png"),
            busy === "png",
          )}
          {card(
            "JPG images (.jpg, zip)",
            "Renders every page as a high-resolution JPG — smaller files, best for sharing and photos.",
            <FileImage className="h-4 w-4" />,
            "Export JPGs (zip)",
            () => void exportImages("jpg"),
            busy === "jpg",
          )}
        </div>
      </div>
    </ToolShell>
  );
}

/* ---------------- Watermark & page numbers ---------------- */

export function WatermarkScreen() {
  const app = useApp();
  const [previewPage, setPreviewPage] = useState(0);
  const [text, setText] = useState("CONFIDENTIAL");
  const [opacity, setOpacity] = useState(0.15);
  const [size, setSize] = useState(64);
  const [color, setColor] = useState("#dc2626");
  const [diagonal, setDiagonal] = useState(true);
  const [numSize, setNumSize] = useState(10);
  const [numPos, setNumPos] = useState<PageNumberPosition>("bottom-center");

  const pdf = app.pdf;
  const pageCount = app.numPages;
  const page = pdf && previewPage < pageCount ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !page) {
    return (
      <ToolShell title="Watermark & page numbers" description="Stamp every page with a watermark or add page numbers.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  return (
    <ToolShell
      title="Watermark & page numbers"
      description="Preview your watermark and page numbers, then apply them to the open document."
    >
      <div className="flex flex-wrap gap-6" data-testid="watermark-workspace">
        <PdfPagePreviewCard
          pdf={pdf}
          page={page}
          pageIndex={previewPage}
          pageCount={pageCount}
          scale={previewScale}
          docVersion={app.docVersion}
          onPageChange={setPreviewPage}
          testId="watermark-page-preview"
        >
          {text.trim() && (
            <span
              data-testid="watermark-preview-text"
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-[90%] whitespace-nowrap font-bold leading-none"
              style={{
                color,
                fontSize: size * previewScale,
                opacity,
                transform: `translate(-50%, -50%) rotate(${diagonal ? -45 : 0}deg)`,
              }}
            >
              {text.trim()}
            </span>
          )}
          <PageNumberPreview
            pageIndex={previewPage}
            pageCount={pageCount}
            scale={previewScale}
            fontSize={numSize}
            position={numPos}
          />
        </PdfPagePreviewCard>

        <div className="flex min-w-56 flex-1 flex-col gap-3" data-testid="watermark-controls">
          <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
            <p className="font-medium">Text watermark</p>
            <div className="mt-3 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                Text
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Watermark text"
                  className="text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center justify-between">
                  Opacity
                  <span className="tabular-nums text-foreground">{Math.round(opacity * 100)}%</span>
                </span>
                <Slider
                  value={opacity}
                  onValueChange={setOpacity}
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  aria-label="Opacity"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center justify-between">
                  Size
                  <span className="tabular-nums text-foreground">{size} pt</span>
                </span>
                <Slider
                  value={size}
                  onValueChange={setSize}
                  min={24}
                  max={120}
                  step={4}
                  aria-label="Watermark size"
                />
              </label>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <label className="flex items-center gap-2">
                  Color
                  <ColorSwatch value={color} onChange={setColor} title="Watermark color" />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-foreground">
                  <Checkbox
                    aria-label="Diagonal watermark"
                    checked={diagonal}
                    onCheckedChange={(v: boolean) => setDiagonal(v)}
                  />
                  Diagonal
                </label>
              </div>
              <Button
                disabled={!text.trim()}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => addWatermark(b, text.trim(), { opacity, fontSize: size, color, diagonal }),
                    "Watermark added",
                  )
                }
              >
                Apply watermark
              </Button>
            </div>
          </div>

          <PageNumbersCard
            fontSize={numSize}
            position={numPos}
            onFontSizeChange={setNumSize}
            onPositionChange={setNumPos}
            onApply={() =>
              void app.applyBytesOp(
                (b) => addPageNumbers(b, { fontSize: numSize, position: numPos }),
                "Page numbers added",
              )
            }
          />

          <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
            <Download className="h-4 w-4" /> Save PDF
          </Button>
        </div>
      </div>
    </ToolShell>
  );
}

/* ---------------- Page numbers ---------------- */

type PageNumberPosition = "bottom-center" | "bottom-right";

/** Live "n / total" overlay matching where addPageNumbers will draw. */
function PageNumberPreview({
  pageIndex,
  pageCount,
  scale,
  fontSize,
  position,
}: {
  pageIndex: number;
  pageCount: number;
  scale: number;
  fontSize: number;
  position: PageNumberPosition;
}) {
  return (
    <span
      data-testid="page-number-preview-text"
      aria-hidden="true"
      className="pointer-events-none absolute whitespace-nowrap leading-none text-neutral-500"
      style={{
        bottom: 24 * scale,
        fontSize: fontSize * scale,
        ...(position === "bottom-center"
          ? { left: "50%", transform: "translateX(-50%)" }
          : { right: 36 * scale }),
      }}
    >
      {pageIndex + 1} / {pageCount}
    </span>
  );
}

function PageNumbersCard({
  fontSize,
  position,
  onFontSizeChange,
  onPositionChange,
  onApply,
  primary = false,
}: {
  fontSize: number;
  position: PageNumberPosition;
  onFontSizeChange: (size: number) => void;
  onPositionChange: (position: PageNumberPosition) => void;
  onApply: () => void;
  primary?: boolean;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
      <p className="font-medium">Page numbers</p>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          Size
          <Select
            value={fontSize}
            onChange={(e) => onFontSizeChange(Number(e.target.value))}
            aria-label="Page number size"
            className="w-full text-xs text-foreground"
          >
            {[8, 9, 10, 11, 12, 14].map((s) => (
              <option key={s} value={s}>
                {s} pt
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          Position
          <Select
            value={position}
            onChange={(e) => onPositionChange(e.target.value as PageNumberPosition)}
            aria-label="Page number position"
            className="w-full text-xs text-foreground"
          >
            <option value="bottom-center">Bottom center</option>
            <option value="bottom-right">Bottom right</option>
          </Select>
        </label>
        <Button variant={primary ? "default" : "outline"} onClick={onApply}>
          Add page numbers
        </Button>
      </div>
    </div>
  );
}

export function PageNumbersScreen() {
  const app = useApp();
  const [previewPage, setPreviewPage] = useState(0);
  const [fontSize, setFontSize] = useState(10);
  const [position, setPosition] = useState<PageNumberPosition>("bottom-center");

  const pdf = app.pdf;
  const pageCount = app.numPages;
  const page = pdf && previewPage < pageCount ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !page) {
    return (
      <ToolShell title="Page numbers" description="Number every page of the document.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  return (
    <ToolShell
      title="Page numbers"
      description="Preview the numbering, then add it to every page of the open document."
    >
      <div className="flex flex-wrap gap-6" data-testid="pagenumbers-workspace">
        <PdfPagePreviewCard
          pdf={pdf}
          page={page}
          pageIndex={previewPage}
          pageCount={pageCount}
          scale={previewScale}
          docVersion={app.docVersion}
          onPageChange={setPreviewPage}
          testId="pagenumbers-page-preview"
        >
          <PageNumberPreview
            pageIndex={previewPage}
            pageCount={pageCount}
            scale={previewScale}
            fontSize={fontSize}
            position={position}
          />
        </PdfPagePreviewCard>

        <div className="flex min-w-56 flex-1 flex-col gap-3" data-testid="pagenumbers-controls">
          <PageNumbersCard
            primary
            fontSize={fontSize}
            position={position}
            onFontSizeChange={setFontSize}
            onPositionChange={setPosition}
            onApply={() =>
              void app.applyBytesOp(
                (b) => addPageNumbers(b, { fontSize, position }),
                "Page numbers added",
              )
            }
          />
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            Need a custom format, a date, or Bates numbers?{" "}
            <button
              type="button"
              className="font-medium text-foreground underline-offset-2 hover:underline"
              onClick={() => app.setScreen("headerfooter")}
            >
              Use Headers &amp; footers
            </button>
            .
          </p>
          <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
            <Download className="h-4 w-4" /> Save PDF
          </Button>
        </div>
      </div>
    </ToolShell>
  );
}

/* ---------------- Rotate pages ---------------- */

export function RotateScreen() {
  const app = useApp();
  const pageCount = app.pdf ? app.numPages : 0;
  const pageKeys = Array.from({ length: pageCount }, (_, i) => i);
  const selection = useMultiSelection(pageKeys);

  if (!app.pdf || !app.docBytes) {
    return (
      <ToolShell title="Rotate pages" description="Turn pages left, right, or upside down.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  // Pages can disappear under the selection (undo, another tool), so only
  // ever act on indices that still exist.
  const selected = [...selection.selectedKeys].filter((i) => i < pageCount);
  const targets = selected.length ? selected : pageKeys;
  const scope = selected.length
    ? `${selected.length} selected page${selected.length === 1 ? "" : "s"}`
    : `all ${pageCount} page${pageCount === 1 ? "" : "s"}`;

  const rotate = (delta: number) =>
    void app.applyBytesOp((b) => rotatePages(b, targets, delta), `Rotated ${scope}`);

  return (
    <ToolShell
      title="Rotate pages"
      description="Click pages to pick which ones to turn — with nothing selected, the whole document rotates."
      width="full"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-shell">
        <Button variant="outline" className="h-8 gap-2" onClick={() => rotate(-90)}>
          <RotateCcw className="h-4 w-4" /> Rotate left
        </Button>
        <Button variant="outline" className="h-8 gap-2" onClick={() => rotate(90)}>
          <RotateCw className="h-4 w-4" /> Rotate right
        </Button>
        <Button variant="outline" className="h-8" onClick={() => rotate(180)}>
          Flip 180°
        </Button>
        <span className="px-1 text-xs text-muted-foreground" data-testid="rotate-scope">
          Applies to {scope}
        </span>
        <span className="flex-1" />
        <Button variant="ghost" className="h-8" onClick={selection.toggleAll}>
          {selection.allSelected ? "Clear selection" : "Select all"}
        </Button>
        <Button className="h-8 gap-2" onClick={() => void app.downloadCurrent()}>
          <Download className="h-4 w-4" /> Save PDF
        </Button>
      </div>
      <PdfPageSelectionGrid
        key={app.docVersion}
        pdf={app.pdf}
        pageCount={pageCount}
        selectedPages={selection.selectedKeys}
        onSelect={(pageIndex, modifiers) =>
          // Plain clicks toggle here: picking several pages to turn is the
          // whole point, so it shouldn't need a modifier key.
          modifiers.range
            ? selection.selectWithModifiers(pageIndex, pageIndex, modifiers)
            : selection.toggle(pageIndex)
        }
        onToggle={(pageIndex, isSelected) => selection.toggle(pageIndex, isSelected)}
      />
    </ToolShell>
  );
}

/* ---------------- Unlock ---------------- */

export function UnlockScreen() {
  const app = useApp();
  const [ownerPassword, setOwnerPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);

  if (!app.pdf) {
    return (
      <ToolShell
        title="Unlock PDF"
        description="Remove a password or editing restrictions from a PDF."
      >
        <div className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          Open the protected PDF first (title bar → Open PDF, or drop it here). You'll be asked
          for its password, then you can remove the protection.
        </div>
      </ToolShell>
    );
  }

  const perms = app.docPermissions;
  const unlockRestrictions = async () => {
    if (!ownerPassword) return;
    if (await app.unlockPermissions(ownerPassword)) setOwnerPassword("");
    else toast.error("That permissions password wasn't accepted");
  };
  const removeProtection = async () => {
    setBusy(true);
    try {
      await app.removePassword();
      setRemoved(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      title="Unlock PDF"
      description="Remove the password and restrictions from the open document. Nothing is uploaded — it all happens on this device."
    >
      <div className="max-w-xl rounded-xl border bg-card p-5 text-sm shadow-shell" data-testid="unlock-panel">
        {app.activeProtected ? (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-2 font-medium">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              {app.activeWrapped
                ? "This document is locked to PickPDF."
                : perms.restricted
                  ? "This document is encrypted and restricts what you may do."
                  : "This document is password-protected."}
            </p>
            {perms.restricted && (
              <>
                <ul className="flex flex-col gap-1 text-xs">
                  <UnlockPermRow ok={perms.print} label="Printing" />
                  <UnlockPermRow ok={perms.copy} label="Copying text & images" />
                  <UnlockPermRow ok={perms.modify || perms.annotate} label="Editing & annotating" />
                  <UnlockPermRow ok={perms.fillForms} label="Filling form fields" />
                </ul>
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  Lift the restrictions with the permissions password
                  <span className="flex gap-2">
                    <Input
                      type="password"
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Permissions password"
                      className="text-foreground"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void unlockRestrictions();
                      }}
                    />
                    <Button
                      variant="outline"
                      disabled={!ownerPassword}
                      onClick={() => void unlockRestrictions()}
                    >
                      Unlock
                    </Button>
                  </span>
                </label>
              </>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Removing protection needs owner rights — you'll be asked for the permissions
              password if the one you opened the file with isn't enough. The file on disk stays
              protected until you save.
            </p>
            <Button className="gap-2 self-start" disabled={busy} onClick={() => void removeProtection()}>
              <LockOpen className="h-4 w-4" /> {busy ? "Working…" : "Remove protection"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-2 font-medium">
              <LockOpen className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              {removed
                ? "Protection removed. Save to write the unlocked file."
                : "This document has no password or restrictions."}
            </p>
            <div className="flex flex-wrap gap-2">
              {removed && (
                <Button className="gap-2" onClick={() => void app.downloadCurrent()}>
                  <Download className="h-4 w-4" /> Save PDF
                </Button>
              )}
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => app.setSecurityModalOpen(true)}
              >
                <ShieldCheck className="h-4 w-4" /> Protect this PDF…
              </Button>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}

function UnlockPermRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className={ok ? "text-green-600" : "text-destructive"}>{ok ? "✓" : "✕"}</span>
      {label}
      {!ok && <span className="text-muted-foreground">(not allowed)</span>}
    </li>
  );
}

/* ---------------- Compress / optimize ---------------- */

export function CompressScreen() {
  const app = useApp();
  const [quality, setQuality] = useState(0.75);
  const [dpi, setDpi] = useState(150);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    before: number;
    after: number;
    images: number;
  } | null>(null);

  if (!app.pdf || !app.docBytes) {
    return (
      <ToolShell title="Compress" description="Reduce file size by downsampling and re-encoding images.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      // The compressor lives in the lazily-loaded PDFium module (~5 MB wasm).
      const { compressImages } = await import("../../lib/pdfium");
      await app.applyBytesOp(async (b) => {
        const res = await compressImages(b, { quality, targetDpi: dpi });
        setResult({ before: res.before, after: res.after, images: res.imagesProcessed });
        return res.bytes;
      }, "Document compressed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      title="Compress"
      description={`Shrink “${app.docName ?? "the document"}” by downsampling oversized images and re-encoding them. Text and vector content stay sharp.`}
    >
      <div className="rounded-xl border bg-card p-4 shadow-shell">
        <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            Image quality
            <Slider
              value={quality}
              onValueChange={setQuality}
              min={0.4}
              max={0.95}
              step={0.05}
              aria-label="Image quality"
              className="w-28"
            />
            <span className="w-8 tabular-nums">{Math.round(quality * 100)}%</span>
          </div>
          <label className="flex items-center gap-2">
            Max resolution
            <Select
              value={dpi}
              onChange={(e) => setDpi(Number(e.target.value))}
              aria-label="Target image resolution"
              className="h-7 w-36 px-2 text-xs"
            >
              <option value={72}>72 dpi (screen)</option>
              <option value={96}>96 dpi</option>
              <option value={150}>150 dpi (ebook)</option>
              <option value={200}>200 dpi</option>
              <option value={300}>300 dpi (print)</option>
            </Select>
          </label>
          <Button size="sm" className="gap-2" disabled={busy} onClick={() => void run()}>
            <Minimize2 className="h-3.5 w-3.5" />
            {busy ? "Compressing…" : "Compress document"}
          </Button>
        </div>
        <p className="pt-3 text-xs text-muted-foreground">
          Current size: {formatBytes(app.docBytes.length)}
        </p>
        {result && (
          <p className="pt-1 text-xs">
            {result.images === 0 ? (
              <span className="text-muted-foreground">
                No images needed recompression at these settings — the file is unchanged.
              </span>
            ) : (
              <span>
                Recompressed {result.images} image{result.images === 1 ? "" : "s"}:{" "}
                {formatBytes(result.before)} → <b>{formatBytes(result.after)}</b>{" "}
                ({result.after < result.before
                  ? `−${Math.round((1 - result.after / result.before) * 100)}%`
                  : "no gain"})
              </span>
            )}
          </p>
        )}
      </div>
      <div className="pt-5">
        <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
          <Download className="h-4 w-4" /> Save PDF
        </Button>
      </div>
    </ToolShell>
  );
}

/* ---------------- Crop pages ---------------- */

export function CropScreen() {
  const app = useApp();
  const [previewPage, setPreviewPage] = useState(0);
  // Crop rectangle as fractions of the page (survives page switches / zoom).
  const [frac, setFrac] = useState({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const [scope, setScope] = useState<"page" | "all" | "range">("all");
  const [range, setRange] = useState("");
  const [permanent, setPermanent] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    mode: "move" | "nw" | "ne" | "sw" | "se";
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  } | null>(null);

  const pdf = app.pdf;
  const pageCount = app.numPages;
  const page = pdf && previewPage < pageCount ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  useEffect(() => {
    if (!pdf || !canvasRef.current || !page) return;
    void renderPageToCanvas(pdf, previewPage, canvasRef.current, previewScale);
  }, [pdf, previewPage, previewScale, app.docVersion, page]);

  if (!pdf || !app.docBytes || !page) {
    return (
      <ToolShell title="Crop pages" description="Trim page margins or cut a page down to a region.">
        <NeedsDocument />
      </ToolShell>
    );
  }

  const previewW = page.width * previewScale;
  const previewH = page.height * previewScale;

  const beginDrag = (e: React.PointerEvent, mode: "move" | "nw" | "ne" | "sw" | "se") => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = { mode, startX: e.clientX, startY: e.clientY, orig: { ...frac } };
    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (ev.clientX - d.startX) / previewW;
      const dy = (ev.clientY - d.startY) / previewH;
      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      setFrac(() => {
        const o = d.orig;
        if (d.mode === "move") {
          return {
            ...o,
            x: clamp(o.x + dx, 0, 1 - o.w),
            y: clamp(o.y + dy, 0, 1 - o.h),
          };
        }
        let { x, y, w, h } = o;
        if (d.mode === "nw" || d.mode === "sw") {
          const nx = clamp(o.x + dx, 0, o.x + o.w - 0.05);
          w = o.w + (o.x - nx);
          x = nx;
        } else {
          w = clamp(o.w + dx, 0.05, 1 - o.x);
        }
        if (d.mode === "nw" || d.mode === "ne") {
          const ny = clamp(o.y + dy, 0, o.y + o.h - 0.05);
          h = o.h + (o.y - ny);
          y = ny;
        } else {
          h = clamp(o.h + dy, 0.05, 1 - o.y);
        }
        return { x, y, w, h };
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      drag.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const apply = () => {
    const pageIndexes =
      scope === "page"
        ? [previewPage]
        : scope === "range"
          ? parsePageRanges(range, pageCount)
          : Array.from({ length: pageCount }, (_, i) => i);
    if (!pageIndexes.length) {
      toast.error(`Enter valid pages, e.g. "1-3, 5" (document has ${pageCount} pages)`);
      return;
    }
    // Fractions → display points of the previewed page (annotation space).
    const rect = {
      x: frac.x * page.width,
      y: frac.y * page.height,
      w: frac.w * page.width,
      h: frac.h * page.height,
    };
    void app.applyBytesOp(
      (b) => cropPages(b, pageIndexes, rect, permanent),
      `Cropped ${pageIndexes.length} page${pageIndexes.length === 1 ? "" : "s"}`,
    );
  };

  const handle = "absolute h-3 w-3 rounded-sm border border-white bg-blue-500";
  return (
    <ToolShell
      title="Crop pages"
      description="Drag the box over the area to keep, then apply it to this page, a range, or the whole document."
    >
      <div className="flex flex-wrap gap-6">
        <div className="relative select-none self-start rounded-lg border bg-card p-2 shadow-shell">
          <div className="relative" style={{ width: previewW, height: previewH }}>
            <canvas ref={canvasRef} className="absolute inset-0" />
            {/* dimmed outside area */}
            <div
              className="absolute inset-0"
              style={{
                background: "rgba(15, 23, 42, 0.45)",
                clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${frac.y * 100}%, ${frac.x * 100}% ${frac.y * 100}%, ${frac.x * 100}% ${(frac.y + frac.h) * 100}%, ${(frac.x + frac.w) * 100}% ${(frac.y + frac.h) * 100}%, ${(frac.x + frac.w) * 100}% ${frac.y * 100}%, 0 ${frac.y * 100}%)`,
              }}
            />
            <div
              ref={boxRef}
              className="absolute cursor-move border-2 border-blue-500"
              style={{
                left: frac.x * previewW,
                top: frac.y * previewH,
                width: frac.w * previewW,
                height: frac.h * previewH,
                touchAction: "none",
              }}
              onPointerDown={(e) => beginDrag(e, "move")}
            >
              <div className={cn(handle, "-left-1.5 -top-1.5 cursor-nwse-resize")} onPointerDown={(e) => beginDrag(e, "nw")} />
              <div className={cn(handle, "-right-1.5 -top-1.5 cursor-nesw-resize")} onPointerDown={(e) => beginDrag(e, "ne")} />
              <div className={cn(handle, "-bottom-1.5 -left-1.5 cursor-nesw-resize")} onPointerDown={(e) => beginDrag(e, "sw")} />
              <div className={cn(handle, "-bottom-1.5 -right-1.5 cursor-nwse-resize")} onPointerDown={(e) => beginDrag(e, "se")} />
            </div>
          </div>
          <div className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground">
            <IconBtn title="Previous page" disabled={previewPage === 0} onClick={() => setPreviewPage((p) => p - 1)}>
              <ArrowLeft className="h-3.5 w-3.5" />
            </IconBtn>
            Page {previewPage + 1} / {pageCount}
            <IconBtn
              title="Next page"
              disabled={previewPage >= pageCount - 1}
              onClick={() => setPreviewPage((p) => p + 1)}
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        </div>

        <div className="flex min-w-56 flex-1 flex-col gap-3">
          <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
            <p className="pb-2 font-medium">Apply to</p>
            <RadioGroup
              value={scope}
              onValueChange={(v) => setScope(v as "all" | "page" | "range")}
              className="text-xs"
            >
              <Radio value="all">All pages</Radio>
              <Radio value="page">This page only</Radio>
              <div className="flex items-center gap-2">
                <Radio value="range">Pages</Radio>
                <Input
                  value={range}
                  onChange={(e) => {
                    setRange(e.target.value);
                    setScope("range");
                  }}
                  placeholder={`e.g. 1-3, 5`}
                  className="h-7 w-32 px-2 text-xs"
                />
              </div>
            </RadioGroup>
            <label className="mt-3 flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
              <Checkbox
                className="mt-0.5"
                checked={permanent}
                onCheckedChange={(v: boolean) => setPermanent(v)}
              />
              <span>
                Rewrite the page boundaries so all viewers show only the cropped area (content
                outside remains in the file either way — cropping never deletes it)
              </span>
            </label>
            <div className="pt-3">
              <Button className="gap-2" onClick={apply}>
                <Crop className="h-4 w-4" /> Apply crop
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Keeping {Math.round(frac.w * page.width)} × {Math.round(frac.h * page.height)} pt of{" "}
            {Math.round(page.width)} × {Math.round(page.height)} pt.
          </p>
        </div>
      </div>
    </ToolShell>
  );
}

/* ---------------- Headers & footers (+ Bates) ---------------- */

const HF_TOKEN_HINT = "Tokens: {page} {pages} {date} {bates}";

export function HeaderFooterScreen() {
  const app = useApp();
  const [previewPage, setPreviewPage] = useState(0);
  const [slots, setSlots] = useState({
    headerLeft: "",
    headerCenter: "",
    headerRight: "",
    footerLeft: "",
    footerCenter: "{page} / {pages}",
    footerRight: "",
  });
  const [fontSize, setFontSize] = useState(10);
  const [color, setColor] = useState("#404040");
  const [margin, setMargin] = useState(24);
  const [sideMargin, setSideMargin] = useState(36);
  const [range, setRange] = useState("");
  const [batesOn, setBatesOn] = useState(false);
  const [batesPrefix, setBatesPrefix] = useState("");
  const [batesSuffix, setBatesSuffix] = useState("");
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);

  const pdf = app.pdf;
  const pageCount = app.numPages;
  const page = pdf && previewPage < pageCount ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !app.docBytes || !page) {
    return (
      <ToolShell title="Headers & footers" description="Stamp text, dates, page numbers and Bates numbers.">
        <NeedsDocument />
      </ToolShell>
    );
  }
  const effectiveSlots = { ...slots };
  if (batesOn && !Object.values(slots).some((slot) => slot.includes("{bates}"))) {
    const implicitBatesSlot = !slots.footerRight.trim() ? "footerRight" : "footerLeft";
    effectiveSlots[implicitBatesSlot] = "{bates}";
  }
  const previewTargets = range.trim()
    ? parsePageRanges(range, pageCount)
    : Array.from({ length: pageCount }, (_, index) => index);
  const previewTargetIndex = previewTargets.indexOf(previewPage);
  const previewIsIncluded = previewTargetIndex >= 0;
  const previewDate = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const previewBates = batesOn
    ? `${batesPrefix}${String(batesStart + Math.max(0, previewTargetIndex)).padStart(batesDigits, "0")}${batesSuffix}`
    : "";
  const expandPreviewText = (template: string) =>
    template
      .split("{page}").join(String(previewPage + 1))
      .split("{pages}").join(String(pageCount))
      .split("{date}").join(previewDate)
      .split("{bates}").join(previewBates)
      .trim();

  const apply = () => {
    const anyText = Object.values(slots).some((s) => s.trim());
    if (!anyText) {
      toast.error("Fill in at least one header or footer slot");
      return;
    }
    let pageIndexes: number[] | null = null;
    if (range.trim()) {
      pageIndexes = parsePageRanges(range, pageCount);
      if (!pageIndexes.length) {
        toast.error(`Enter valid pages, e.g. "1-3, 5" (document has ${pageCount} pages)`);
        return;
      }
    }
    void app.applyBytesOp(
      (b) =>
        addHeadersFooters(b, {
          slots: effectiveSlots,
          fontSize,
          color,
          margin,
          sideMargin,
          pageIndexes,
          bates: batesOn
            ? { prefix: batesPrefix, suffix: batesSuffix, start: batesStart, digits: batesDigits }
            : undefined,
        }),
      "Headers / footers added",
    );
  };

  const slotInput = (key: keyof typeof slots, label: string) => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        value={slots[key]}
        onChange={(e) => setSlots((s) => ({ ...s, [key]: e.target.value }))}
        className="h-8 px-2 text-xs"
        placeholder="—"
      />
    </label>
  );

  const previewSlot = (
    key: keyof typeof slots,
    vertical: "top" | "bottom",
    horizontal: "left" | "center" | "right",
  ) => {
    const text = previewIsIncluded ? expandPreviewText(effectiveSlots[key]) : "";
    if (!text) return null;
    const horizontalStyle =
      horizontal === "left"
        ? { left: sideMargin * previewScale, textAlign: "left" as const }
        : horizontal === "center"
          ? { left: "50%", textAlign: "center" as const, transform: "translateX(-50%)" }
          : { right: sideMargin * previewScale, textAlign: "right" as const };
    return (
      <span
        key={key}
        data-testid={`header-footer-preview-${key}`}
        aria-hidden="true"
        className="pointer-events-none absolute max-w-[42%] overflow-hidden text-ellipsis whitespace-nowrap font-sans leading-none"
        style={{
          color,
          fontSize: fontSize * previewScale,
          ...(vertical === "top"
            ? { top: margin * previewScale }
            : { bottom: margin * previewScale }),
          ...horizontalStyle,
        }}
      >
        {text}
      </span>
    );
  };

  return (
    <ToolShell
      title="Headers & footers"
      description="Stamp up to six text slots on every page — free text plus {page}, {pages}, {date} and Bates {bates} tokens."
    >
      <div className="flex flex-wrap gap-6" data-testid="header-footer-workspace">
        <PdfPagePreviewCard
          pdf={pdf}
          page={page}
          pageIndex={previewPage}
          pageCount={pageCount}
          scale={previewScale}
          docVersion={app.docVersion}
          onPageChange={setPreviewPage}
          testId="header-footer-page-preview"
        >
          {previewSlot("headerLeft", "top", "left")}
          {previewSlot("headerCenter", "top", "center")}
          {previewSlot("headerRight", "top", "right")}
          {previewSlot("footerLeft", "bottom", "left")}
          {previewSlot("footerCenter", "bottom", "center")}
          {previewSlot("footerRight", "bottom", "right")}
          {range.trim() && !previewIsIncluded && (
            <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-muted/90 px-2 py-1 text-[10px] font-medium text-muted-foreground shadow-sm">
              Not included in page range
            </span>
          )}
        </PdfPagePreviewCard>

        <div
          className="flex min-w-56 flex-1 flex-col gap-3"
          data-testid="header-footer-controls"
        >
          <div className="rounded-xl border bg-card p-4 shadow-shell">
        <p className="pb-2 text-sm font-medium">Header</p>
        <div className="grid grid-cols-3 gap-3">
          {slotInput("headerLeft", "Left")}
          {slotInput("headerCenter", "Center")}
          {slotInput("headerRight", "Right")}
        </div>
        <p className="pb-2 pt-4 text-sm font-medium">Footer</p>
        <div className="grid grid-cols-3 gap-3">
          {slotInput("footerLeft", "Left")}
          {slotInput("footerCenter", "Center")}
          {slotInput("footerRight", "Right")}
        </div>
        <p className="pt-2 text-[11px] text-muted-foreground">{HF_TOKEN_HINT}</p>

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t pt-4 text-xs text-muted-foreground">
          <label className="flex items-center gap-2">
            Size
            <Select
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              aria-label="Font size"
              className="h-7 w-16 px-2 text-xs"
            >
              {[8, 9, 10, 11, 12, 14].map((s) => (
                <option key={s} value={s}>
                  {s}pt
                </option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-2">
            Color
            <ColorSwatch value={color} onChange={setColor} title="Text color" />
          </label>
          <label className="flex items-center gap-2">
            Top/bottom margin
            <Input
              type="number"
              value={margin}
              onChange={(e) => setMargin(Math.max(4, Number(e.target.value) || 24))}
              className="h-7 w-16 px-2 text-xs"
            />
            pt
          </label>
          <label className="flex items-center gap-2">
            Side margin
            <Input
              type="number"
              value={sideMargin}
              onChange={(e) => setSideMargin(Math.max(4, Number(e.target.value) || 36))}
              className="h-7 w-16 px-2 text-xs"
            />
            pt
          </label>
          <label className="flex items-center gap-2">
            Pages
            <Input
              value={range}
              onChange={(e) => setRange(e.target.value)}
              placeholder="all"
              className="h-7 w-28 px-2 text-xs"
            />
          </label>
        </div>
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-shell">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <Checkbox
            aria-label="Enable Bates numbering"
            checked={batesOn}
            onCheckedChange={(v: boolean) => setBatesOn(v)}
          />
          Bates numbering
        </label>
        <p className="pb-3 pt-1 text-xs text-muted-foreground">
          A sequential stamp (e.g. ACME-000001) advancing on every stamped page. Placed where a
          slot contains {"{bates}"} — or in a free footer corner automatically.
        </p>
        {batesOn && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              Prefix
              <Input
                value={batesPrefix}
                onChange={(e) => setBatesPrefix(e.target.value)}
                placeholder="ACME-"
                className="h-7 w-24 px-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-2">
              Start at
              <Input
                type="number"
                min={0}
                value={batesStart}
                onChange={(e) => setBatesStart(Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-20 px-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-2">
              Digits
              <Select
                value={batesDigits}
                onChange={(e) => setBatesDigits(Number(e.target.value))}
                aria-label="Bates digits"
                className="h-7 w-16 px-2 text-xs"
              >
                {[4, 5, 6, 7, 8].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex items-center gap-2">
              Suffix
              <Input
                value={batesSuffix}
                onChange={(e) => setBatesSuffix(e.target.value)}
                className="h-7 w-24 px-2 text-xs"
              />
            </label>
            <span>
              Preview:{" "}
              <b className="text-foreground">
                {batesPrefix}
                {String(batesStart).padStart(batesDigits, "0")}
                {batesSuffix}
              </b>
            </span>
          </div>
        )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button onClick={apply}>Apply to document</Button>
            <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
              <Download className="h-4 w-4" /> Save PDF
            </Button>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
