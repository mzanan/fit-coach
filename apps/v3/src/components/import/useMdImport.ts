"use client";

import { api } from "@convex/_generated/api";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  sourcesBytes,
  type ImportedMeal,
  type MdExtraction,
} from "@/lib/ai/mdExtraction";
import { convexErrorText } from "@/lib/convexErrorText";
import { IMPORT_MAX_BYTES, IMPORT_TOO_LARGE } from "@/lib/constants";
import { uploadImportSource } from "@/lib/importUpload";
import {
  IMPORT_CANCELLED,
  IMPORT_STOPPED,
  importProgressLabel,
  messageOf,
  PASTED_SOURCE_NAME,
  uniqueSourceNames,
  type ImportFileStatus,
} from "@/lib/mdImportStatus";
import {
  toPreviewBodyScans,
  toPreviewCatalogItems,
  toPreviewDays,
  toPreviewRules,
  withoutInclude,
  type PreviewBodyScan,
  type PreviewCatalogItem,
  type PreviewDay,
  type PreviewRule,
} from "@/lib/importPreview";

export type {
  PreviewBodyScan,
  PreviewCatalogItem,
  PreviewDay,
  PreviewMeal,
  PreviewRule,
  PreviewWorkout,
} from "@/lib/importPreview";
import { useAccountReady } from "@/hooks/useAccountReady";

export interface Attachment {
  id: string;
  name: string;
  text: string;
}

const NO_FILES: ImportFileStatus[] = [];

export function useMdImport() {
  const router = useRouter();
  const convex = useConvex();
  const [pending, startTransition] = useTransition();
  const [mdText, setMdText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [days, setDays] = useState<PreviewDay[] | null>(null);
  const [catalogItems, setCatalogItems] = useState<PreviewCatalogItem[]>([]);
  const [rules, setRules] = useState<PreviewRule[]>([]);
  const [bodyScans, setBodyScans] = useState<PreviewBodyScan[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const handledRun = useRef<string | null>(null);

  const ready = useAccountReady();
  const run = useQuery(api.mdImport.current, ready ? {} : "skip");
  const files = useQuery(api.importFiles.list, ready ? {} : "skip") ?? NO_FILES;
  const generateUploadUrl = useMutation(api.mdImport.generateUploadUrl);
  const startRun = useMutation(api.mdImport.start);
  const forgetRun = useMutation(api.mdImport.forget);
  const clearImports = useMutation(api.mdImport.clear);
  const commitMdImport = useAction(api.mdImportCommit.commit);

  const runActive = run?.status === "running";
  const running = sending || runActive;
  const progress = sending
    ? "Sending your files"
    : runActive
      ? importProgressLabel(run.files, files)
      : null;
  const runError =
    run?.status === "error"
      ? (run.error ?? IMPORT_STOPPED)
      : run?.status === "cancelled"
        ? IMPORT_CANCELLED
        : null;
  const error = localError ?? runError;

  const applyExtraction = useCallback((result: MdExtraction) => {
    setDays(toPreviewDays(result));
    setCatalogItems(toPreviewCatalogItems(result));
    setRules(toPreviewRules(result));
    setBodyScans(toPreviewBodyScans(result));
    setWarnings(result.warnings);
  }, []);

  const dropRun = useCallback(
    (runId: NonNullable<typeof run>["runId"]) => {
      handledRun.current = runId;
      void forgetRun({ runId }).catch((failed) =>
        console.error("md import: forget failed", failed),
      );
    },
    [forgetRun],
  );

  useEffect(() => {
    if (!run || run.status === "running") return;
    if (handledRun.current === run.runId) return;
    handledRun.current = run.runId;
    if (run.status !== "done") {
      toast.error(runError ?? IMPORT_STOPPED);
      return;
    }
    const runId = run.runId;
    void convex
      .query(api.mdImport.extraction, { runId })
      .then((result) => {
        if (!result) throw new Error(IMPORT_STOPPED);
        applyExtraction(result);
        dropRun(runId);
      })
      .catch((failed) => {
        const message = messageOf(failed, "Extraction failed");
        setLocalError(message);
        toast.error(message);
      });
  }, [run, runError, convex, applyExtraction, dropRun]);

  function retryConnection() {
    setLocalError(null);
    if (run && run.status !== "running") dropRun(run.runId);
  }

  function extract() {
    startTransition(async () => {
      setLocalError(null);
      setSending(true);
      try {
        const sources = uniqueSourceNames([
          ...attachments.map((file) => ({ name: file.name, text: file.text })),
          ...(mdText.trim()
            ? [{ name: PASTED_SOURCE_NAME, text: mdText }]
            : []),
        ]);
        const uploaded = await Promise.all(
          sources.map(async (source) => ({
            name: source.name,
            storageId: await uploadImportSource(
              await generateUploadUrl(),
              source.text,
            ),
          })),
        );
        const started = await startRun({ files: uploaded });
        if ("error" in started) throw new Error(started.error);
      } catch (e) {
        const message = messageOf(e, "Extraction failed");
        setLocalError(message);
        toast.error(message);
      } finally {
        setSending(false);
      }
    });
  }

  function openSaved() {
    startTransition(async () => {
      setLocalError(null);
      try {
        const saved = await convex.query(api.mdImport.saved, {});
        if (!saved) {
          toast.error("There are no saved results to review yet");
          return;
        }
        applyExtraction(saved);
      } catch (e) {
        toast.error(messageOf(e, "Could not load the saved results"));
      }
    });
  }

  async function attachFiles(files: File[]) {
    const loaded = await Promise.all(
      files.map(async (file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}`,
        name: file.name,
        text: (await file.text()).trim(),
      })),
    );
    const kept = loaded.filter((file) => file.text.length > 0);
    if (!kept.length) {
      toast.error("Those files are empty");
      return;
    }
    if (kept.length < loaded.length) {
      toast(`${loaded.length - kept.length} empty file(s) skipped`);
    }
    if (sourcesBytes([...attachments, ...kept]) > IMPORT_MAX_BYTES) {
      toast.error(IMPORT_TOO_LARGE);
      return;
    }
    setAttachments((current) => [
      ...current,
      ...kept.filter((file) => !current.some((a) => a.id === file.id)),
    ]);
  }

  function removeAttachment(id: string) {
    setAttachments((current) => current.filter((file) => file.id !== id));
  }

  function cancelExtraction() {
    if (run) dropRun(run.runId);
  }

  function updateMeal(day: string, key: string, values: Partial<ImportedMeal>) {
    setDays(
      (prev) =>
        prev?.map((d) =>
          d.day === day
            ? {
                ...d,
                meals: d.meals.map((m) =>
                  m.key === key ? { ...m, ...values } : m,
                ),
              }
            : d,
        ) ?? null,
    );
  }

  function toggleMeal(day: string, key: string, include: boolean) {
    updateMeal(day, key, { include } as Partial<ImportedMeal>);
  }

  function toggleWorkout(day: string, include: boolean) {
    setDays(
      (prev) =>
        prev?.map((d) =>
          d.day === day && d.workout
            ? { ...d, workout: { ...d.workout, include } }
            : d,
        ) ?? null,
    );
  }

  function toggleCatalogItem(key: string, include: boolean) {
    setCatalogItems((prev) =>
      prev.map((c) => (c.key === key ? { ...c, include } : c)),
    );
  }

  function toggleRule(key: string, include: boolean) {
    setRules((prev) =>
      prev.map((r) => (r.key === key ? { ...r, include } : r)),
    );
  }

  function toggleBodyScan(takenAt: string, include: boolean) {
    setBodyScans((prev) =>
      prev.map((s) => (s.taken_at === takenAt ? { ...s, include } : s)),
    );
  }

  function reset() {
    setDays(null);
    setCatalogItems([]);
    setRules([]);
    setBodyScans([]);
    setWarnings([]);
    setLocalError(null);
    if (run) dropRun(run.runId);
  }

  function commit() {
    if (!days) return;
    startTransition(async () => {
      try {
        const payload = {
          days: days
            .map((d) => ({
              day: d.day,
              meals: d.meals
                .filter((m) => m.include)
                .map((m) => ({
                  category: m.category,
                  name: m.name,
                  place: m.place,
                  fat_quality: m.fat_quality,
                  protein_g: m.protein_g,
                  fat_g: m.fat_g,
                  carbs_g: m.carbs_g,
                })),
              workout: d.workout?.include ? d.workout.workout : null,
            }))
            .filter((d) => d.meals.length || d.workout),
          catalog_items: catalogItems
            .filter((c) => c.include)
            .map((c) => ({
              name: c.name,
              place: c.place,
              fat_quality: c.fat_quality,
              notes: c.notes,
              protein_g: c.protein_g,
              fat_g: c.fat_g,
              carbs_g: c.carbs_g,
            })),
          rules: rules
            .filter((r) => r.include)
            .map((r) => ({ key: r.key, value: r.value })),
          body_scans: bodyScans.filter((s) => s.include).map(withoutInclude),
          warnings: [],
        };
        const result = await commitMdImport({ payload });
        const skipped = result.skippedDuplicates + result.skippedCatalogItems;
        toast.success(
          `Imported ${result.meals} meals, ${result.workouts} workouts, ${result.catalogItems} catalog items, ${result.rules} rules, ${result.bodyScans} body scans${
            skipped ? `. ${skipped} already there, skipped` : ""
          }`,
        );
        await clearImports({}).catch((failed) =>
          console.error("md import: clear failed", failed),
        );
        router.push("/");
      } catch (e) {
        toast.error(convexErrorText(e, messageOf(e, "Import failed")));
      }
    });
  }

  const included = days
    ? {
        meals: days.reduce(
          (n, d) => n + d.meals.filter((m) => m.include).length,
          0,
        ),
        workouts: days.filter((d) => d.workout?.include).length,
        catalogItems: catalogItems.filter((c) => c.include).length,
        rules: rules.filter((r) => r.include).length,
        bodyScans: bodyScans.filter((s) => s.include).length,
      }
    : null;

  const savedCount = files.filter((file) => file.status === "done").length;

  return {
    pending,
    running,
    mdText,
    setMdText,
    attachFiles,
    attachments,
    files,
    savedCount,
    openSaved,
    progress,
    error,
    retryConnection,
    cancelExtraction,
    removeAttachment,
    extract,
    days,
    catalogItems,
    rules,
    bodyScans,
    warnings,
    included,
    updateMeal,
    toggleMeal,
    toggleWorkout,
    toggleCatalogItem,
    toggleRule,
    toggleBodyScan,
    reset,
    commit,
  };
}
