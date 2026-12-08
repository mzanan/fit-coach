"use client";

import { useUIMessages } from "@convex-dev/agent/react";
import { api } from "@convex/_generated/api";
import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useAiSetup } from "@/hooks/useAiSetup";
import type { ReasoningEffort } from "@/lib/ai/options";
import { cookieGrantsConsent } from "@/lib/consentCookie";
import { convexErrorText } from "@/lib/convexErrorText";
import { withLiveMessages } from "@/lib/coachLive";
import { coachChatView, THINKING_STATUS } from "@/lib/coachTurnView";
import { useAccountReady } from "@/hooks/useAccountReady";

export type { CoachBubble as ChatBubble } from "@/lib/coachTurnView";

const INITIAL_MESSAGES = 100;

export function useCoachChat() {
  const ready = useAccountReady();
  const authed = ready ? {} : "skip";
  const threadId = useQuery(api.coach.chat.thread, authed);
  const threadArgs = threadId ? { threadId } : "skip";
  const messages = useUIMessages(api.coach.chat.messages, threadArgs, {
    initialNumItems: INITIAL_MESSAGES,
    stream: true,
  });
  const turns = useQuery(api.coach.chat.turns, threadArgs);
  const live = useQuery(api.coach.chat.live, threadArgs);
  const approval = useQuery(api.coach.chat.approval, threadArgs);
  const serverBusy = useQuery(api.coach.chat.busy, authed);
  const status = useQuery(api.coach.chat.status, authed);
  const ai = useAiSetup();
  const sendTurn = useMutation(api.coach.chat.send);
  const decideTurn = useMutation(api.coach.chat.decide);
  const stopTurn = useMutation(api.coach.chat.stop);
  const clearChat = useMutation(api.coach.chat.clear);
  const updateEffort = useMutation(api.aiCredentials.updateReasoningEffort);
  const checkTools = useAction(api.coach.capability.toolsAvailable);

  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [tools, setTools] = useState<{ model: string; ready: boolean } | null>(
    null,
  );

  const view = useMemo(
    () =>
      coachChatView(
        threadId ? withLiveMessages(messages.results, live ?? []) : [],
        threadId ? (turns ?? []) : [],
        Boolean(approval),
      ),
    [threadId, messages.results, live, turns, approval],
  );
  const loading = sending || serverBusy === true || view.busy;
  const active = ai?.active ?? null;

  useEffect(() => {
    anchor?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [anchor, view.bubbles, loading, approval]);

  const activeModel = active ? `${active.provider}:${active.model}` : null;

  useEffect(() => {
    if (!activeModel) return;
    let cancelled = false;
    checkTools({})
      .then((ready) => {
        if (!cancelled) setTools({ model: activeModel, ready });
      })
      .catch(() => {
        if (!cancelled) setTools({ model: activeModel, ready: false });
      });
    return () => {
      cancelled = true;
    };
  }, [activeModel, checkTools]);

  const submit = useCallback(
    async (args: { question?: string; summary?: boolean }) => {
      setSending(true);
      try {
        await sendTurn({
          ...args,
          analyticsConsent: cookieGrantsConsent(document.cookie),
        });
      } catch (error) {
        if (args.question) setQuestion((current) => current || args.question!);
        toast.error(convexErrorText(error, "Could not reach the coach"));
      } finally {
        setSending(false);
      }
    },
    [sendTurn],
  );

  const ask = useCallback(
    async (text?: string) => {
      const asked = (text ?? question).trim();
      if (loading) return;
      if (!asked && view.bubbles.length) return;
      setQuestion("");
      await submit({ question: asked || undefined });
    },
    [question, loading, view.bubbles.length, submit],
  );

  const askSummary = useCallback(async () => {
    if (loading) return;
    await submit({ summary: true });
  }, [loading, submit]);

  const decide = useCallback(
    async (approved: boolean) => {
      if (!approval || sending) return;
      setSending(true);
      try {
        await decideTurn({ approved });
      } catch (error) {
        toast.error(convexErrorText(error, "Could not save the decision"));
      } finally {
        setSending(false);
      }
    },
    [approval, sending, decideTurn],
  );

  const stop = useCallback(() => {
    void stopTurn({}).catch(() => toast.error("Could not stop the answer"));
  }, [stopTurn]);

  const setEffort = useCallback(
    (next: ReasoningEffort) => {
      if (!active) return;
      void updateEffort({ provider: active.provider, effort: next }).catch(() =>
        toast.error("Could not change the effort"),
      );
    },
    [active, updateEffort],
  );

  const clear = useCallback(() => {
    setConfirmOpen(false);
    void clearChat({}).catch(() => toast.error("Could not clear the chat"));
  }, [clearChat]);

  const editLastUserMessage = useCallback(() => {
    const target = view.bubbles.find((bubble) => bubble.id === view.lastUserId);
    if (target) setQuestion(target.content);
  }, [view.bubbles, view.lastUserId]);

  return {
    bubbles: view.bubbles,
    question,
    setQuestion,
    loading,
    status: !loading ? null : view.busy ? view.status : THINKING_STATUS,
    pending: approval ?? null,
    ask,
    askSummary,
    decide,
    stop,
    setAnchor,
    confirmOpen,
    setConfirmOpen,
    effort: active?.reasoningEffort ?? null,
    setEffort,
    clear,
    lastUserId: view.lastUserId,
    editLastUserMessage,
    hasAi: ai === undefined ? null : Boolean(active),
    diningMode: status === undefined ? undefined : status.diningMode,
    weekDays:
      status && tools?.ready && tools.model === activeModel
        ? status.weekDays
        : null,
  };
}
