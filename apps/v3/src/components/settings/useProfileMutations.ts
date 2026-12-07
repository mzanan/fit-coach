"use client";

import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";

export function useProfileMutations() {
  return {
    updateSettings: useMutation(api.profile.updateSettings),
    updateTargets: useMutation(api.profile.updateTargets),
    updateCoachRules: useMutation(api.profile.updateCoachRules),
    updateSummaryRules: useMutation(api.profile.updateSummaryRules),
    updateChatLanguage: useMutation(api.profile.updateChatLanguage),
    updateDiningMode: useMutation(api.profile.updateDiningMode),
  };
}
