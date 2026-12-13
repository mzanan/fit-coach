"use client";

import { api } from "@convex/_generated/api";
import { useAction, useMutation } from "convex/react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import type { ModelInfo } from "@/lib/ai/modelCatalog";
import {
  isAiProvider,
  isKeyedProvider,
  PROVIDER_LABEL as LABEL,
  type AiProvider,
  type KeyedProvider,
} from "@/lib/ai/options";
import { canLogMeals } from "@/lib/ai/writeGate";
import type { AiActionResult, AiSetupView } from "@/types/aiSetup";

const VISIBLE_LIMIT = 30;

export interface ModelList {
  models: ModelInfo[] | null;
  failed: boolean;
}

export function useAiSettings(setup: AiSetupView) {
  const saveKeyAction = useAction(api.aiKeys.saveKey);
  const listSavedModels = useAction(api.aiKeys.listProviderModels);
  const listTypedModels = useAction(api.aiKeys.listModelsWithKey);
  const loadOpenRouterModels = useAction(api.aiKeys.openRouterModels);
  const updateModelAction = useAction(api.aiKeys.updateModel);
  const activateMutation = useMutation(api.aiCredentials.activate);
  const removeMutation = useMutation(api.aiCredentials.remove);

  const [pending, startTransition] = useTransition();
  const [provider, setProvider] = useState<AiProvider>(
    setup.active?.provider ?? "openrouter",
  );
  const [apiKey, setApiKey] = useState("");
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typedModels, setTypedModels] = useState<ModelInfo[] | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<AiProvider, string>>>({});
  const [openrouter, setOpenrouter] = useState<ModelList | null>(null);
  const [keyedLists, setKeyedLists] = useState<
    Partial<Record<KeyedProvider, ModelList>>
  >({});
  const requested = useRef(new Set<AiProvider>());
  const listedKey = useRef<string | null>(null);

  const savedFor = (target: AiProvider) =>
    setup.saved.find((credential) => credential.provider === target) ?? null;

  const saved = savedFor(provider);
  const hasSaved = Boolean(saved);
  const isActive = setup.active?.provider === provider;
  const selected = saved?.model ?? drafts[provider] ?? null;

  useEffect(() => {
    if (provider !== "openrouter" || openrouter) return;
    if (requested.current.has(provider)) return;
    requested.current.add(provider);
    loadOpenRouterModels({})
      .then((models) => setOpenrouter({ models, failed: models === null }))
      .catch(() => setOpenrouter({ models: null, failed: true }))
      .finally(() => requested.current.delete("openrouter"));
  }, [provider, openrouter, loadOpenRouterModels]);

  useEffect(() => {
    if (!isKeyedProvider(provider) || !hasSaved || keyedLists[provider]) return;
    if (requested.current.has(provider)) return;
    requested.current.add(provider);
    const target = provider;
    listSavedModels({ provider: target })
      .then((result) =>
        setKeyedLists((current) => ({
          ...current,
          [target]:
            result.status === "ok"
              ? { models: result.models, failed: false }
              : { models: null, failed: true },
        })),
      )
      .catch(() =>
        setKeyedLists((current) => ({
          ...current,
          [target]: { models: null, failed: true },
        })),
      )
      .finally(() => requested.current.delete(target));
  }, [provider, hasSaved, keyedLists, listSavedModels]);

  function clearDraft(target: AiProvider) {
    setDrafts((current) => {
      const next = { ...current };
      delete next[target];
      return next;
    });
  }

  function forgetList(target: AiProvider) {
    if (!isKeyedProvider(target)) return;
    setKeyedLists((current) => {
      const next = { ...current };
      delete next[target];
      return next;
    });
  }

  function exec(
    fn: () => Promise<AiActionResult>,
    success: string,
    onDone?: () => void,
  ) {
    startTransition(async () => {
      try {
        const result = await fn();
        if (result.error) {
          toast.error(result.error);
          return;
        }
        toast.success(success);
        onDone?.();
      } catch {
        toast.error("Something went wrong. Try again.");
      }
    });
  }

  const currentList = isKeyedProvider(provider)
    ? keyedLists[provider]
    : openrouter;

  const models = useMemo(() => {
    if (!isKeyedProvider(provider)) return openrouter?.models ?? [];
    return keyedLists[provider]?.models ?? typedModels ?? [];
  }, [provider, openrouter, keyedLists, typedModels]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return models;
    return models.filter(
      (model) =>
        model.id.toLowerCase().includes(query) ||
        model.name.toLowerCase().includes(query),
    );
  }, [models, search]);

  const ordered = useMemo(() => {
    const usable = filtered.filter(canLogMeals);
    const index = selected
      ? usable.findIndex((model) => model.id === selected)
      : -1;
    if (index <= 0) return usable;
    const copy = [...usable];
    const [current] = copy.splice(index, 1);
    return [current, ...copy];
  }, [filtered, selected]);

  const visible = ordered.slice(0, VISIBLE_LIMIT);
  const hiddenCount = ordered.length - visible.length;
  const keyedWithoutSave = isKeyedProvider(provider) && !saved;
  const listLoading = !keyedWithoutSave && !currentList;
  const listFailed = !keyedWithoutSave && Boolean(currentList?.failed);
  const needsKeyToList = keyedWithoutSave && typedModels === null;
  const canSave = Boolean(apiKey.trim() && selected);
  const selectedModel = models.find((model) => model.id === selected) ?? null;
  const selectedUnusable = Boolean(
    selectedModel && !canLogMeals(selectedModel),
  );

  function switchProvider(next: string) {
    if (next === provider) return;
    if (!isAiProvider(next)) return;

    const previous = provider;
    setProvider(next);
    setApiKey("");
    setSearch("");
    setTypedModels(null);
    listedKey.current = null;
    if (!savedFor(next) || setup.active?.provider === next) return;

    startTransition(async () => {
      try {
        const switched = await activateMutation({ provider: next });
        if (!switched) {
          toast.error("Add a key for that provider first.");
          setProvider(previous);
          return;
        }
        toast.success(`Coach now runs on ${LABEL[next]}`);
      } catch {
        toast.error("Could not switch provider. Try again.");
        setProvider(previous);
      }
    });
  }

  function loadModels(typed: string = apiKey) {
    if (!isKeyedProvider(provider)) return;
    const key = typed.trim();
    if (!key || listedKey.current === key) return;
    listedKey.current = key;
    const target = provider;
    startTransition(async () => {
      try {
        const result = await listTypedModels({ provider: target, apiKey: key });
        if (result.error) {
          listedKey.current = null;
          toast.error(result.error);
          return;
        }
        setTypedModels(result.models ?? []);
      } catch {
        listedKey.current = null;
        toast.error("Could not load the model list. Try again.");
      }
    });
  }

  function pick(model: string) {
    if (saved) {
      exec(() => updateModelAction({ provider, model }), "Model updated");
      return;
    }
    setDrafts((current) => ({ ...current, [provider]: model }));
  }

  function save() {
    if (!canSave || !selected) return;
    const target = provider;
    exec(
      async () => {
        const result = await saveKeyAction({
          provider: target,
          apiKey: apiKey.trim(),
          model: selected,
        });
        if (!result.error && result.models && isKeyedProvider(target)) {
          const models = result.models;
          setKeyedLists((current) => ({
            ...current,
            [target]: { models, failed: false },
          }));
        }
        return result;
      },
      "AI enabled",
      () => {
        setApiKey("");
        setTypedModels(null);
        listedKey.current = null;
        clearDraft(target);
      },
    );
  }

  function removeKey() {
    const target = provider;
    exec(
      async () => {
        await removeMutation({ provider: target });
        return {};
      },
      "AI key removed",
      () => {
        setConfirmOpen(false);
        setTypedModels(null);
        listedKey.current = null;
        clearDraft(target);
        forgetList(target);
      },
    );
  }

  return {
    pending,
    provider,
    switchProvider,
    saved,
    isActive,
    apiKey,
    setApiKey,
    selected,
    selectedModel,
    selectedUnusable,
    search,
    setSearch,
    confirmOpen,
    setConfirmOpen,
    visible,
    hiddenCount,
    needsKeyToList,
    listLoading,
    listFailed,
    loadModels,
    canSave,
    pick,
    save,
    removeKey,
  };
}
