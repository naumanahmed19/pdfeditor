import { createContext, useContext, useEffect, useRef, useState } from "react";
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
import { Trans, useTranslation } from "../../i18n";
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
import { isTauriMobile } from "../../lib/tauri";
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

type ToolFileConsumer = (files: File[], handles: DroppedHandlePromises) => Promise<void>;

/** Lets an empty tool screen's file picker open files the way a drop does. */
const ToolFilesContext = createContext<ToolFileConsumer | null>(null);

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
  const { t } = useTranslation();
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
      toast.error(t("toolScreens.drop.pdfOnly"));
      return;
    }
    if (skipped) {
      toast.error(t("toolScreens.drop.skippedNonPdf", { count: skipped }));
    }
    if (pdfs.length > 1) {
      toast.info(t("toolScreens.drop.firstFileOnly"));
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
        <ToolFilesContext.Provider value={consumeFiles}>{children}</ToolFilesContext.Provider>
      </ToolPageContainer>
    </div>
  );
}

function NeedsDocument() {
  const { t } = useTranslation();
  const consumeFiles = useContext(ToolFilesContext);
  const inputRef = useRef<HTMLInputElement>(null);

  // Opening from here keeps the user on this tool, unlike the title-bar Open
  // button, which goes to the viewer. Deep links (?tool=) land on this state.
  const choosePdf = async () => {
    if (!consumeFiles) return;
    const picker = (window as any).showOpenFilePicker;
    if (isTauriMobile || !picker) {
      inputRef.current?.click();
      return;
    }
    let handles: Array<{ getFile: () => Promise<File> }>;
    try {
      handles = await picker.call(window, {
        types: [
          {
            description: t("notifications.open.pickerPdfDocuments"),
            accept: { "application/pdf": [".pdf"] },
          },
        ],
      });
    } catch {
      return; // the user cancelled the picker
    }
    const files = await Promise.all(handles.map((handle) => handle.getFile()));
    await consumeFiles(files, handles.map((handle) => Promise.resolve(handle)));
  };

  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
      <p>{t("toolScreens.common.needsDocument")}</p>
      {consumeFiles && (
        <>
          <Button className="gap-2" onClick={() => void choosePdf()}>
            <FilePlus2 className="h-4 w-4" /> {t("toolScreens.common.choosePdf")}
          </Button>
          <p className="flex items-center gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            {t("toolScreens.common.staysOnDevice")}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            data-testid="tool-choose-pdf-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) void consumeFiles(files, files.map(() => Promise.resolve(null)));
            }}
          />
        </>
      )}
    </div>
  );
}

/* ---------------- Organize ---------------- */

export function OrganizeScreen() {
  const app = useApp();
  const { t } = useTranslation();
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [insertAt, setInsertAt] = useState("end");
  const insertRef = useRef<HTMLInputElement>(null);

  if (!app.pdf || !app.docBytes) {
    return (
      <ToolShell
        title={t("tools.organize.title")}
        description={t("toolScreens.organize.descriptionEmpty")}
      >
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
      ? t("toolScreens.organize.atBeginning")
      : insertIndex >= app.numPages
        ? t("toolScreens.organize.atEnd")
        : t("toolScreens.organize.betweenPages", { a: insertIndex, b: insertIndex + 1 });
  const insertOptions = [
    { value: "0", label: t("toolScreens.organize.optionAtBeginning") },
    ...Array.from({ length: Math.max(0, app.numPages - 1) }, (_, i) => ({
      value: String(i + 1),
      label: t("toolScreens.organize.optionBetweenPages", { a: i + 1, b: i + 2 }),
    })),
    { value: "end", label: t("toolScreens.organize.optionAtEnd") },
  ];

  return (
    <ToolShell
      title={t("tools.organize.title")}
      description={t("toolScreens.organize.description")}
    >
      <div className="mb-4 rounded-xl border bg-card p-3 shadow-shell">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">{t("toolScreens.organize.insertAt")}</span>
          <Select
            value={insertValue}
            onChange={(e) => setInsertAt(e.target.value)}
            aria-label={t("toolScreens.organize.insertionPosition")}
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
                t("toolScreens.organize.insertedBlank", { position: insertPositionText }),
              )
            }
          >
            <FilePlus2 className="h-4 w-4" /> {t("toolScreens.organize.blankPage")}
          </Button>
          <Button
            variant="outline"
            className="h-8 gap-2"
            onClick={() => insertRef.current?.click()}
          >
            <Import className="h-4 w-4" /> {t("toolScreens.organize.pagesFromPdf")}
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
                t("toolScreens.organize.insertedPages", {
                  name: f.name,
                  position: insertPositionText,
                }),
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
                  t("toolScreens.organize.movedTo", { from: dragFrom + 1, to: i + 1 }),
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
                title={t("toolScreens.organize.moveLeft")}
                disabled={i === 0}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => movePage(b, i, i - 1),
                    t("toolScreens.organize.moved", { page: i + 1 }),
                  )
                }
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.common.rotateLeft")}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => rotatePage(b, i, -90),
                    t("toolScreens.organize.rotated", { page: i + 1 }),
                  )
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.common.rotateRight")}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => rotatePage(b, i, 90),
                    t("toolScreens.organize.rotated", { page: i + 1 }),
                  )
                }
              >
                <RotateCw className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.organize.insertBlankAfter", { page: i + 1 })}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => insertBlankPage(b, i + 1),
                    t("toolScreens.organize.insertedBlankAfter", { page: i + 1 }),
                  )
                }
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.organize.duplicatePage")}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => duplicatePage(b, i),
                    t("toolScreens.organize.duplicated", { page: i + 1 }),
                  )
                }
              >
                <Copy className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.organize.deletePage")}
                disabled={app.numPages <= 1}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => deletePages(b, [i]),
                    t("toolScreens.organize.deleted", { page: i + 1 }),
                  )
                }
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </IconBtn>
              <IconBtn
                title={t("toolScreens.organize.moveRight")}
                disabled={i === app.numPages - 1}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => movePage(b, i, i + 1),
                    t("toolScreens.organize.moved", { page: i + 1 }),
                  )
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
          <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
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
  const { t } = useTranslation();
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
          t("toolScreens.merge.couldNotAdd", {
            name: f.name,
            reason: err instanceof Error ? err.message : t("toolScreens.merge.unreadableFile"),
          }),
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
          ? t("toolScreens.merge.acceptedTypes")
          : t("toolScreens.merge.skippedUnsupported", { count: skipped }),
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
      toast.error(t("toolScreens.merge.needMoreFiles"));
      return;
    }
    setBusy(true);
    setProgress(t("toolScreens.merge.preparing"));
    try {
      const merged = await mergeMixed(files, (next) => {
        setProgress(
          t("toolScreens.merge.progress", {
            file: next.inputIndex + 1,
            files: next.inputCount,
            page: next.completedPages,
            pages: next.totalPages,
          }),
        );
      });
      setProgress(t("toolScreens.merge.saving"));
      if (openAfter) {
        await app.openBytes(merged, "merged.pdf");
        toast.success(t("toolScreens.merge.opened"));
      } else {
        downloadBytes(merged, "merged.pdf");
        toast.success(t("toolScreens.merge.downloaded"));
      }
    } catch (err) {
      toast.error(
        t("toolScreens.merge.failed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <ToolShell
      title={t("tools.merge.title")}
      width="full"
      showIntro={false}
      onFilesDropped={addFiles}
      description={t("toolScreens.merge.description")}
      headerActions={
        files.length ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={toggleSelectAll}
            >
              {allFilesSelected
                ? t("toolScreens.common.clearSelection")
                : t("toolScreens.common.selectAll")}
            </Button>
            {selectedFileIds.size > 0 && (
              <>
                <span className="px-1 text-[11px] tabular-nums text-muted-foreground">
                  {t("toolScreens.common.selectedCount", { count: selectedFileIds.size })}
                </span>
                <Tip label={t("toolScreens.merge.rotateSelected")}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("toolScreens.merge.rotateSelected")}
                    className="h-7 w-7"
                    onClick={rotateSelected}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </Button>
                </Tip>
                <Tip label={t("toolScreens.merge.deleteSelected")}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("toolScreens.merge.deleteSelected")}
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
              {t("toolScreens.merge.mergeAndOpen")}
            </Button>
            <Button
              size="sm"
              disabled={busy}
              className="h-7 gap-1.5"
              onClick={() => void doMerge(false)}
            >
              <Download className="h-3.5 w-3.5" /> {t("toolScreens.merge.mergeAndDownload")}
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
          emptyText={t("toolScreens.merge.sidebarEmpty")}
          addLabel={t("toolScreens.merge.addFiles")}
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
        emptyTitle={t("toolScreens.merge.emptyTitle")}
        emptyDescription={t("toolScreens.merge.emptyDescription")}
        emptyActionLabel={t("toolScreens.merge.chooseFiles")}
        addMoreLabel={t("toolScreens.merge.addMore")}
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
              {t("toolScreens.merge.removeTitle", { count: pendingDeleteFiles.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteFiles.length === 1
                ? t("toolScreens.merge.removeOneDescription", {
                    name: pendingDeleteFiles[0]?.name ?? t("toolScreens.merge.thisFile"),
                  })
                : t("toolScreens.merge.removeManyDescription", {
                    count: pendingDeleteFiles.length,
                  })}
              {" "}
              {t("toolScreens.merge.originalsKept")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setPendingDeleteIds(null)}>
              {t("dialogs.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmRemove}>
              {pendingDeleteFiles.length === 1
                ? t("toolScreens.merge.removeFile")
                : t("toolScreens.merge.removeFiles")}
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
  const { t } = useTranslation();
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
      toast.error(t("toolScreens.split.pdfOnly"));
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await loadPdf(bytes);
      setSource({ name: file.name, bytes, pdf });
      clearPageSelection();
      toast.success(t("toolScreens.split.ready", { name: file.name }));
    } catch (err) {
      toast.error(
        t("toolScreens.split.couldNotOpen", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const addFiles = async (files: File[]) => {
    const pdfs = files.filter(isPdfFile);
    if (!pdfs.length) {
      toast.error(t("toolScreens.split.pdfOnly"));
      return;
    }
    if (pdfs.length > 1) {
      toast.info(t("toolScreens.split.firstFileOnly"));
    }
    await loadSource(pdfs[0]);
  };

  const extract = async (openAfter: boolean) => {
    if (!source || !selectedPages.size) return;
    const indexes = [...selectedPages].sort((a, b) => a - b);
    setBusy(true);
    setProgress(t("toolScreens.split.extracting", { done: 0, total: indexes.length }));
    try {
      const out = await extractPages(source.bytes, indexes, (next) => {
        setProgress(
          t("toolScreens.split.extracting", { done: next.completed, total: next.total }),
        );
      });
      setProgress(t("toolScreens.split.savingExtract"));
      if (openAfter) {
        await app.openBytes(out, `${name}-extract.pdf`);
        toast.success(t("toolScreens.split.extractedOpened"));
      } else {
        downloadBytes(out, `${name}-pages.pdf`);
        toast.success(t("toolScreens.split.extracted", { count: indexes.length }));
      }
    } catch (err) {
      toast.error(
        t("toolScreens.split.extractFailed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const splitAll = async () => {
    if (!source) return;
    setBusy(true);
    setProgress(t("toolScreens.split.splitting", { done: 0, total: pageCount }));
    try {
      await downloadGeneratedZip(
        `${name}-pages.zip`,
        async (addFile) => {
          await splitPdfPages(
            source.bytes,
            (pageBytes, pageIndex) => addFile(`${name}-p${pageIndex + 1}.pdf`, pageBytes),
            (next) => {
              if (next.completed === next.total || next.completed % 8 === 0) {
                setProgress(
                  t("toolScreens.split.splitting", { done: next.completed, total: next.total }),
                );
              }
            },
          );
          setProgress(t("toolScreens.split.creatingZip"));
        },
        (percent) =>
          setProgress(t("toolScreens.split.creatingZipPercent", { percent: Math.round(percent) })),
      );
      toast.success(t("toolScreens.split.splitDone", { count: pageCount }));
    } catch (err) {
      toast.error(
        t("toolScreens.split.splitFailed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <ToolShell
      title={t("tools.split.title")}
      width="full"
      showIntro={false}
      onFilesDropped={addFiles}
      description={t("toolScreens.split.description")}
      headerActions={
        source ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={() => inputRef.current?.click()}
            >
              {t("toolScreens.split.changePdf")}
            </Button>
            <Button variant="ghost" size="sm" className="h-7" onClick={toggleSelectAll}>
              {allSelected ? t("toolScreens.common.clearSelection") : t("toolScreens.common.selectAll")}
            </Button>
            {selectedPages.size > 0 && (
              <>
                <span className="px-1 text-[11px] tabular-nums text-muted-foreground">
                  {t("toolScreens.common.selectedCount", { count: selectedPages.size })}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="h-7"
                  onClick={() => void extract(true)}
                >
                  {t("toolScreens.split.openSelected")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  className="h-7 gap-1.5"
                  onClick={() => void extract(false)}
                >
                  <Download className="h-3.5 w-3.5" /> {t("toolScreens.split.extractSelected")}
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
              <Download className="h-3.5 w-3.5" /> {t("toolScreens.split.splitAll")}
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
            <span>{t("toolScreens.split.pageCount", { count: pageCount })}</span>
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
          aria-label={t("toolScreens.split.chooseToSplit")}
          onClick={() => inputRef.current?.click()}
          className="group mx-auto flex min-h-80 w-full max-w-3xl flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/20 px-6 py-12 text-center transition-all hover:border-primary/45 hover:bg-primary/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-96"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border bg-background text-muted-foreground shadow-sm transition-colors group-hover:text-primary">
            <Import className="h-5 w-5" />
          </span>
          <span className="pt-4 text-sm font-semibold text-foreground">
            {t("toolScreens.split.dropHere")}
          </span>
          <span className="max-w-md pt-1 text-xs leading-relaxed text-muted-foreground">
            {t("toolScreens.split.emptyDescription")}
          </span>
          <span className="mt-4 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium text-foreground shadow-sm transition-colors group-hover:border-primary/30">
            {t("toolScreens.split.choosePdf")}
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
  const { t } = useTranslation();
  const [previewPage, setPreviewPage] = useState(0);
  const [busy, setBusy] = useState<null | "text" | "html" | "docx" | "png" | "jpg">(null);

  const pdf = app.pdf;
  const numPages = app.numPages;
  const page = pdf && previewPage < numPages ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !app.docBytes || !page) {
    return (
      <ToolShell title={t("tools.export.title")} description={t("toolScreens.export.descriptionEmpty")}>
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
        toast.error(t("toolScreens.export.noText"));
        return;
      }
      downloadText(text, `${name}.txt`, "text/plain");
      toast.success(t("toolScreens.export.exportedText"));
    } catch (err) {
      toast.error(
        t("toolScreens.export.failed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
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
      toast.success(t("toolScreens.export.exportedHtml"));
    } catch (err) {
      toast.error(
        t("toolScreens.export.failed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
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
      toast.success(t("toolScreens.export.exportedWord"));
    } catch (err) {
      toast.error(
        t("toolScreens.export.failed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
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
      toast.success(t("toolScreens.export.exportedImages", { count: numPages }));
    } catch (err) {
      toast.error(
        t("toolScreens.export.failed", {
          reason: err instanceof Error ? err.message : t("toolScreens.common.unknownError"),
        }),
      );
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
        {icon} {disabled ? t("toolScreens.common.working") : label}
      </Button>
    </div>
  );

  return (
    <ToolShell
      title={t("tools.export.title")}
      description={t("toolScreens.export.description")}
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
            t("toolScreens.export.text.title"),
            t("toolScreens.export.text.description"),
            <FileText className="h-4 w-4" />,
            t("toolScreens.export.text.action"),
            () => void exportText(),
            busy === "text",
          )}
          {card(
            t("toolScreens.export.html.title"),
            t("toolScreens.export.html.description"),
            <FileCode2 className="h-4 w-4" />,
            t("toolScreens.export.html.action"),
            () => void exportHtml(),
            busy === "html",
          )}
          {card(
            t("toolScreens.export.docx.title"),
            t("toolScreens.export.docx.description"),
            <FileType2 className="h-4 w-4" />,
            t("toolScreens.export.docx.action"),
            () => void exportDocx(),
            busy === "docx",
          )}
          {card(
            t("toolScreens.export.png.title"),
            t("toolScreens.export.png.description"),
            <FileImage className="h-4 w-4" />,
            t("toolScreens.export.png.action"),
            () => void exportImages("png"),
            busy === "png",
          )}
          {card(
            t("toolScreens.export.jpg.title"),
            t("toolScreens.export.jpg.description"),
            <FileImage className="h-4 w-4" />,
            t("toolScreens.export.jpg.action"),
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
  const { t } = useTranslation();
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
      <ToolShell
        title={t("toolScreens.watermark.title")}
        description={t("toolScreens.watermark.descriptionEmpty")}
      >
        <NeedsDocument />
      </ToolShell>
    );
  }

  return (
    <ToolShell
      title={t("toolScreens.watermark.title")}
      description={t("toolScreens.watermark.description")}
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
            <p className="font-medium">{t("toolScreens.watermark.textWatermark")}</p>
            <div className="mt-3 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                {t("toolScreens.watermark.text")}
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t("toolScreens.watermark.textPlaceholder")}
                  className="text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center justify-between">
                  {t("toolScreens.watermark.opacity")}
                  <span className="tabular-nums text-foreground">{Math.round(opacity * 100)}%</span>
                </span>
                <Slider
                  value={opacity}
                  onValueChange={setOpacity}
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  aria-label={t("toolScreens.watermark.opacity")}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center justify-between">
                  {t("toolScreens.common.size")}
                  <span className="tabular-nums text-foreground">{size} pt</span>
                </span>
                <Slider
                  value={size}
                  onValueChange={setSize}
                  min={24}
                  max={120}
                  step={4}
                  aria-label={t("toolScreens.watermark.sizeLabel")}
                />
              </label>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <label className="flex items-center gap-2">
                  {t("toolScreens.common.color")}
                  <ColorSwatch
                    value={color}
                    onChange={setColor}
                    title={t("toolScreens.watermark.colorLabel")}
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-foreground">
                  <Checkbox
                    aria-label={t("toolScreens.watermark.diagonalLabel")}
                    checked={diagonal}
                    onCheckedChange={(v: boolean) => setDiagonal(v)}
                  />
                  {t("toolScreens.watermark.diagonal")}
                </label>
              </div>
              <Button
                disabled={!text.trim()}
                onClick={() =>
                  void app.applyBytesOp(
                    (b) => addWatermark(b, text.trim(), { opacity, fontSize: size, color, diagonal }),
                    t("toolScreens.watermark.added"),
                  )
                }
              >
                {t("toolScreens.watermark.apply")}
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
                t("toolScreens.pageNumbers.added"),
              )
            }
          />

          <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
            <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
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
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
      <p className="font-medium">{t("tools.pagenumbers.title")}</p>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          {t("toolScreens.common.size")}
          <Select
            value={fontSize}
            onChange={(e) => onFontSizeChange(Number(e.target.value))}
            aria-label={t("toolScreens.pageNumbers.sizeLabel")}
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
          {t("toolScreens.pageNumbers.position")}
          <Select
            value={position}
            onChange={(e) => onPositionChange(e.target.value as PageNumberPosition)}
            aria-label={t("toolScreens.pageNumbers.positionLabel")}
            className="w-full text-xs text-foreground"
          >
            <option value="bottom-center">{t("toolScreens.pageNumbers.bottomCenter")}</option>
            <option value="bottom-right">{t("toolScreens.pageNumbers.bottomRight")}</option>
          </Select>
        </label>
        <Button variant={primary ? "default" : "outline"} onClick={onApply}>
          {t("toolScreens.pageNumbers.add")}
        </Button>
      </div>
    </div>
  );
}

export function PageNumbersScreen() {
  const app = useApp();
  const { t } = useTranslation();
  const [previewPage, setPreviewPage] = useState(0);
  const [fontSize, setFontSize] = useState(10);
  const [position, setPosition] = useState<PageNumberPosition>("bottom-center");

  const pdf = app.pdf;
  const pageCount = app.numPages;
  const page = pdf && previewPage < pageCount ? pdf.page(previewPage) : null;
  const previewScale = page ? Math.min(480 / page.width, 560 / page.height) : 1;

  if (!pdf || !page) {
    return (
      <ToolShell
        title={t("tools.pagenumbers.title")}
        description={t("toolScreens.pageNumbers.descriptionEmpty")}
      >
        <NeedsDocument />
      </ToolShell>
    );
  }

  return (
    <ToolShell
      title={t("tools.pagenumbers.title")}
      description={t("toolScreens.pageNumbers.description")}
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
                t("toolScreens.pageNumbers.added"),
              )
            }
          />
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            <Trans
              i18nKey="toolScreens.pageNumbers.customFormatHint"
              t={t}
              components={{
                link: (
                  <button
                    type="button"
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                    onClick={() => app.setScreen("headerfooter")}
                  />
                ),
              }}
            />
          </p>
          <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
            <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
          </Button>
        </div>
      </div>
    </ToolShell>
  );
}

/* ---------------- Rotate pages ---------------- */

export function RotateScreen() {
  const app = useApp();
  const { t } = useTranslation();
  const pageCount = app.pdf ? app.numPages : 0;
  const pageKeys = Array.from({ length: pageCount }, (_, i) => i);
  const selection = useMultiSelection(pageKeys);

  if (!app.pdf || !app.docBytes) {
    return (
      <ToolShell
        title={t("tools.rotate.title")}
        description={t("toolScreens.rotate.descriptionEmpty")}
      >
        <NeedsDocument />
      </ToolShell>
    );
  }

  // Pages can disappear under the selection (undo, another tool), so only
  // ever act on indices that still exist.
  const selected = [...selection.selectedKeys].filter((i) => i < pageCount);
  const targets = selected.length ? selected : pageKeys;
  const scope = selected.length
    ? t("toolScreens.rotate.scopeSelected", { count: selected.length })
    : t("toolScreens.rotate.scopeAll", { count: pageCount });

  const rotate = (delta: number) =>
    void app.applyBytesOp(
      (b) => rotatePages(b, targets, delta),
      t("toolScreens.rotate.rotated", { scope }),
    );

  return (
    <ToolShell
      title={t("tools.rotate.title")}
      description={t("toolScreens.rotate.description")}
      width="full"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-shell">
        <Button variant="outline" className="h-8 gap-2" onClick={() => rotate(-90)}>
          <RotateCcw className="h-4 w-4" /> {t("toolScreens.common.rotateLeft")}
        </Button>
        <Button variant="outline" className="h-8 gap-2" onClick={() => rotate(90)}>
          <RotateCw className="h-4 w-4" /> {t("toolScreens.common.rotateRight")}
        </Button>
        <Button variant="outline" className="h-8" onClick={() => rotate(180)}>
          {t("toolScreens.rotate.flip")}
        </Button>
        <span className="px-1 text-xs text-muted-foreground" data-testid="rotate-scope">
          {t("toolScreens.rotate.appliesTo", { scope })}
        </span>
        <span className="flex-1" />
        <Button variant="ghost" className="h-8" onClick={selection.toggleAll}>
          {selection.allSelected
            ? t("toolScreens.common.clearSelection")
            : t("toolScreens.common.selectAll")}
        </Button>
        <Button className="h-8 gap-2" onClick={() => void app.downloadCurrent()}>
          <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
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
  const { t } = useTranslation();
  const [ownerPassword, setOwnerPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);

  if (!app.pdf) {
    return (
      <ToolShell
        title={t("tools.unlock.title")}
        description={t("toolScreens.unlock.descriptionEmpty")}
      >
        <div className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          {t("toolScreens.unlock.needsDocument")}
        </div>
      </ToolShell>
    );
  }

  const perms = app.docPermissions;
  const unlockRestrictions = async () => {
    if (!ownerPassword) return;
    if (await app.unlockPermissions(ownerPassword)) setOwnerPassword("");
    else toast.error(t("toolScreens.unlock.passwordRejected"));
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
      title={t("tools.unlock.title")}
      description={t("toolScreens.unlock.description")}
    >
      <div className="max-w-xl rounded-xl border bg-card p-5 text-sm shadow-shell" data-testid="unlock-panel">
        {app.activeProtected ? (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-2 font-medium">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              {app.activeWrapped
                ? t("toolScreens.unlock.lockedToApp")
                : perms.restricted
                  ? t("toolScreens.unlock.restricted")
                  : t("toolScreens.unlock.passwordProtected")}
            </p>
            {perms.restricted && (
              <>
                <ul className="flex flex-col gap-1 text-xs">
                  <UnlockPermRow ok={perms.print} label={t("toolScreens.unlock.permPrint")} />
                  <UnlockPermRow ok={perms.copy} label={t("toolScreens.unlock.permCopy")} />
                  <UnlockPermRow
                    ok={perms.modify || perms.annotate}
                    label={t("toolScreens.unlock.permEdit")}
                  />
                  <UnlockPermRow ok={perms.fillForms} label={t("toolScreens.unlock.permForms")} />
                </ul>
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  {t("toolScreens.unlock.liftRestrictions")}
                  <span className="flex gap-2">
                    <Input
                      type="password"
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder={t("toolScreens.unlock.permissionsPassword")}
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
                      {t("dialogs.unlock")}
                    </Button>
                  </span>
                </label>
              </>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("toolScreens.unlock.ownerRightsNote")}
            </p>
            <Button className="gap-2 self-start" disabled={busy} onClick={() => void removeProtection()}>
              <LockOpen className="h-4 w-4" /> {busy ? t("toolScreens.common.working") : t("toolScreens.unlock.removeProtection")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-2 font-medium">
              <LockOpen className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              {removed
                ? t("toolScreens.unlock.removed")
                : t("toolScreens.unlock.notProtected")}
            </p>
            <div className="flex flex-wrap gap-2">
              {removed && (
                <Button className="gap-2" onClick={() => void app.downloadCurrent()}>
                  <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
                </Button>
              )}
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => app.setSecurityModalOpen(true)}
              >
                <ShieldCheck className="h-4 w-4" /> {t("toolScreens.unlock.protect")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}

function UnlockPermRow({ ok, label }: { ok: boolean; label: string }) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-2">
      <span className={ok ? "text-green-600" : "text-destructive"}>{ok ? "✓" : "✕"}</span>
      {label}
      {!ok && <span className="text-muted-foreground">{t("toolScreens.unlock.notAllowed")}</span>}
    </li>
  );
}

/* ---------------- Compress / optimize ---------------- */

export function CompressScreen() {
  const app = useApp();
  const { t } = useTranslation();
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
      <ToolShell
        title={t("tools.compress.title")}
        description={t("toolScreens.compress.descriptionEmpty")}
      >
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
      }, t("toolScreens.compress.compressed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      title={t("tools.compress.title")}
      description={t("toolScreens.compress.description", {
        name: app.docName ?? t("toolScreens.compress.theDocument"),
      })}
    >
      <div className="rounded-xl border bg-card p-4 shadow-shell">
        <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            {t("toolScreens.compress.imageQuality")}
            <Slider
              value={quality}
              onValueChange={setQuality}
              min={0.4}
              max={0.95}
              step={0.05}
              aria-label={t("toolScreens.compress.imageQuality")}
              className="w-28"
            />
            <span className="w-8 tabular-nums">{Math.round(quality * 100)}%</span>
          </div>
          <label className="flex items-center gap-2">
            {t("toolScreens.compress.maxResolution")}
            <Select
              value={dpi}
              onChange={(e) => setDpi(Number(e.target.value))}
              aria-label={t("toolScreens.compress.targetResolution")}
              className="h-7 w-36 px-2 text-xs"
            >
              <option value={72}>{t("toolScreens.compress.dpiScreen")}</option>
              <option value={96}>96 dpi</option>
              <option value={150}>{t("toolScreens.compress.dpiEbook")}</option>
              <option value={200}>200 dpi</option>
              <option value={300}>{t("toolScreens.compress.dpiPrint")}</option>
            </Select>
          </label>
          <Button size="sm" className="gap-2" disabled={busy} onClick={() => void run()}>
            <Minimize2 className="h-3.5 w-3.5" />
            {busy ? t("toolScreens.compress.compressing") : t("toolScreens.compress.compress")}
          </Button>
        </div>
        <p className="pt-3 text-xs text-muted-foreground">
          {t("toolScreens.compress.currentSize", { size: formatBytes(app.docBytes.length) })}
        </p>
        {result && (
          <p className="pt-1 text-xs">
            {result.images === 0 ? (
              <span className="text-muted-foreground">
                {t("toolScreens.compress.noImages")}
              </span>
            ) : (
              <span>
                <Trans
                  i18nKey="toolScreens.compress.result"
                  t={t}
                  count={result.images}
                  values={{
                    before: formatBytes(result.before),
                    after: formatBytes(result.after),
                    change:
                      result.after < result.before
                        ? `−${Math.round((1 - result.after / result.before) * 100)}%`
                        : t("toolScreens.compress.noGain"),
                  }}
                  components={{ b: <b /> }}
                />
              </span>
            )}
          </p>
        )}
      </div>
      <div className="pt-5">
        <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
          <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
        </Button>
      </div>
    </ToolShell>
  );
}

/* ---------------- Crop pages ---------------- */

export function CropScreen() {
  const app = useApp();
  const { t } = useTranslation();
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
      <ToolShell title={t("tools.crop.title")} description={t("toolScreens.crop.descriptionEmpty")}>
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
      toast.error(t("toolScreens.common.invalidPages", { count: pageCount }));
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
      t("toolScreens.crop.cropped", { count: pageIndexes.length }),
    );
  };

  const handle = "absolute h-3 w-3 rounded-sm border border-white bg-blue-500";
  return (
    <ToolShell
      title={t("tools.crop.title")}
      description={t("toolScreens.crop.description")}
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
            <IconBtn
              title={t("toolScreens.crop.previousPage")}
              disabled={previewPage === 0}
              onClick={() => setPreviewPage((p) => p - 1)}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </IconBtn>
            {t("toolScreens.crop.pageOf", { page: previewPage + 1, total: pageCount })}
            <IconBtn
              title={t("toolScreens.crop.nextPage")}
              disabled={previewPage >= pageCount - 1}
              onClick={() => setPreviewPage((p) => p + 1)}
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        </div>

        <div className="flex min-w-56 flex-1 flex-col gap-3">
          <div className="rounded-xl border bg-card p-4 text-sm shadow-shell">
            <p className="pb-2 font-medium">{t("toolScreens.crop.applyTo")}</p>
            <RadioGroup
              value={scope}
              onValueChange={(v) => setScope(v as "all" | "page" | "range")}
              className="text-xs"
            >
              <Radio value="all">{t("toolScreens.crop.allPages")}</Radio>
              <Radio value="page">{t("toolScreens.crop.thisPage")}</Radio>
              <div className="flex items-center gap-2">
                <Radio value="range">{t("toolScreens.common.pages")}</Radio>
                <Input
                  value={range}
                  onChange={(e) => {
                    setRange(e.target.value);
                    setScope("range");
                  }}
                  placeholder={t("toolScreens.crop.rangePlaceholder")}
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
                {t("toolScreens.crop.permanent")}
              </span>
            </label>
            <div className="pt-3">
              <Button className="gap-2" onClick={apply}>
                <Crop className="h-4 w-4" /> {t("toolScreens.crop.apply")}
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("toolScreens.crop.keeping", {
              width: Math.round(frac.w * page.width),
              height: Math.round(frac.h * page.height),
              pageWidth: Math.round(page.width),
              pageHeight: Math.round(page.height),
            })}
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
  const { t } = useTranslation();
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
      <ToolShell
        title={t("tools.headerfooter.title")}
        description={t("toolScreens.headerFooter.descriptionEmpty")}
      >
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
      toast.error(t("toolScreens.headerFooter.fillOneSlot"));
      return;
    }
    let pageIndexes: number[] | null = null;
    if (range.trim()) {
      pageIndexes = parsePageRanges(range, pageCount);
      if (!pageIndexes.length) {
        toast.error(t("toolScreens.common.invalidPages", { count: pageCount }));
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
      t("toolScreens.headerFooter.added"),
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
      title={t("tools.headerfooter.title")}
      description={t("toolScreens.headerFooter.description")}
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
              {t("toolScreens.headerFooter.notInRange")}
            </span>
          )}
        </PdfPagePreviewCard>

        <div
          className="flex min-w-56 flex-1 flex-col gap-3"
          data-testid="header-footer-controls"
        >
          <div className="rounded-xl border bg-card p-4 shadow-shell">
        <p className="pb-2 text-sm font-medium">{t("toolScreens.headerFooter.header")}</p>
        <div className="grid grid-cols-3 gap-3">
          {slotInput("headerLeft", t("toolScreens.headerFooter.left"))}
          {slotInput("headerCenter", t("toolScreens.headerFooter.center"))}
          {slotInput("headerRight", t("toolScreens.headerFooter.right"))}
        </div>
        <p className="pb-2 pt-4 text-sm font-medium">{t("toolScreens.headerFooter.footer")}</p>
        <div className="grid grid-cols-3 gap-3">
          {slotInput("footerLeft", t("toolScreens.headerFooter.left"))}
          {slotInput("footerCenter", t("toolScreens.headerFooter.center"))}
          {slotInput("footerRight", t("toolScreens.headerFooter.right"))}
        </div>
        <p className="pt-2 text-[11px] text-muted-foreground">
          {t("toolScreens.headerFooter.tokenHint", { defaultValue: HF_TOKEN_HINT })}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t pt-4 text-xs text-muted-foreground">
          <label className="flex items-center gap-2">
            {t("toolScreens.common.size")}
            <Select
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              aria-label={t("toolScreens.headerFooter.fontSize")}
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
            {t("toolScreens.common.color")}
            <ColorSwatch
              value={color}
              onChange={setColor}
              title={t("toolScreens.headerFooter.textColor")}
            />
          </label>
          <label className="flex items-center gap-2">
            {t("toolScreens.headerFooter.topBottomMargin")}
            <Input
              type="number"
              value={margin}
              onChange={(e) => setMargin(Math.max(4, Number(e.target.value) || 24))}
              className="h-7 w-16 px-2 text-xs"
            />
            pt
          </label>
          <label className="flex items-center gap-2">
            {t("toolScreens.headerFooter.sideMargin")}
            <Input
              type="number"
              value={sideMargin}
              onChange={(e) => setSideMargin(Math.max(4, Number(e.target.value) || 36))}
              className="h-7 w-16 px-2 text-xs"
            />
            pt
          </label>
          <label className="flex items-center gap-2">
            {t("toolScreens.common.pages")}
            <Input
              value={range}
              onChange={(e) => setRange(e.target.value)}
              placeholder={t("toolScreens.headerFooter.allPlaceholder")}
              className="h-7 w-28 px-2 text-xs"
            />
          </label>
        </div>
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-shell">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <Checkbox
            aria-label={t("toolScreens.headerFooter.enableBates")}
            checked={batesOn}
            onCheckedChange={(v: boolean) => setBatesOn(v)}
          />
          {t("toolScreens.headerFooter.bates")}
        </label>
        <p className="pb-3 pt-1 text-xs text-muted-foreground">
          {t("toolScreens.headerFooter.batesHint")}
        </p>
        {batesOn && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              {t("toolScreens.headerFooter.prefix")}
              <Input
                value={batesPrefix}
                onChange={(e) => setBatesPrefix(e.target.value)}
                placeholder="ACME-"
                className="h-7 w-24 px-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-2">
              {t("toolScreens.headerFooter.startAt")}
              <Input
                type="number"
                min={0}
                value={batesStart}
                onChange={(e) => setBatesStart(Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-20 px-2 text-xs"
              />
            </label>
            <label className="flex items-center gap-2">
              {t("toolScreens.headerFooter.digits")}
              <Select
                value={batesDigits}
                onChange={(e) => setBatesDigits(Number(e.target.value))}
                aria-label={t("toolScreens.headerFooter.batesDigits")}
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
              {t("toolScreens.headerFooter.suffix")}
              <Input
                value={batesSuffix}
                onChange={(e) => setBatesSuffix(e.target.value)}
                className="h-7 w-24 px-2 text-xs"
              />
            </label>
            <span>
              {t("toolScreens.headerFooter.preview")}{" "}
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
            <Button onClick={apply}>{t("toolScreens.headerFooter.apply")}</Button>
            <Button variant="outline" className="gap-2" onClick={() => void app.downloadCurrent()}>
              <Download className="h-4 w-4" /> {t("toolScreens.common.savePdf")}
            </Button>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
