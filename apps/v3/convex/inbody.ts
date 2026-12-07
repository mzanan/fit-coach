"use node";

import { ConvexError, v } from "convex/values";
import type { Segmental } from "@/lib/constants";
import { isHeic, toModelDataUrl } from "@/lib/imageNormalize";
import { verifyScan } from "@/lib/inbodyChecks";
import {
  INBODY_PROMPT,
  INBODY_SYSTEM,
  countFields,
  friendlyExtractionError,
  inbodyExtraction,
  mergeSecondLook,
  missingKeys,
  secondLookPrompt,
  takenAtOf,
  toScanInput,
  type InbodyExtraction,
} from "@/lib/inbody/extraction";
import {
  chatJsonVision,
  visionConfigOf,
  type VisionConfig,
} from "@/lib/inbody/vision";
import type { FunctionReturnType } from "convex/server";
import type { ScanInput } from "@/lib/bodyInputs";
import type { ScanVerification } from "@/lib/inbodyChecks";
import { api, internal } from "./_generated/api";
import { userAction } from "./functions";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

type CommitResult = FunctionReturnType<typeof api.bodyScans.commit>;
type DuplicateCommit = Extract<CommitResult, { status: "duplicate" }>;

export interface SavedScan {
  takenAt: string;
  fieldCount: number;
  checksPassed: number;
  weightKg: number | null;
  bodyFatPct: number | null;
  skeletalMuscleKg: number | null;
  inbodyScore: number | null;
}

export type InbodyImportResult =
  | { status: "saved"; saved: SavedScan }
  | {
      status: "duplicate";
      pending: ScanInput;
      existing: DuplicateCommit["existing"];
      checksPassed: number;
    }
  | {
      status: "review";
      extraction: InbodyExtraction;
      preview: string | null;
      verification: ScanVerification;
      reason: string;
    };

async function extract(
  config: VisionConfig,
  image: string,
): Promise<InbodyExtraction> {
  const first = inbodyExtraction.parse(
    await chatJsonVision<unknown>(
      config,
      INBODY_SYSTEM,
      INBODY_PROMPT,
      image,
      3000,
    ),
  );
  const missing = missingKeys(first);
  if (!missing.length) return first;
  try {
    const second = await chatJsonVision<unknown>(
      config,
      INBODY_SYSTEM,
      secondLookPrompt(missing),
      image,
      800,
    );
    return mergeSecondLook(first, missing, second);
  } catch {
    return first;
  }
}

export const importScan = userAction({
  args: {
    storageId: v.id("_storage"),
    fileName: v.string(),
    contentType: v.string(),
  },
  handler: async (
    ctx,
    { storageId, fileName, contentType },
  ): Promise<InbodyImportResult> => {
    const size = await ctx.runMutation(internal.uploads.claim, { storageId });
    const blob =
      size > MAX_IMAGE_BYTES ? null : await ctx.storage.get(storageId);
    await ctx.runMutation(internal.uploads.drop, { storageId });
    if (size > MAX_IMAGE_BYTES) {
      throw new ConvexError("Image too large (max 8 MB)");
    }
    if (!blob) throw new ConvexError("No image received");
    const config = visionConfigOf(process.env);
    if (!config) throw new ConvexError("AI key is not configured");
    const heic = isHeic(contentType, fileName);
    const image = await toModelDataUrl(
      new File([blob], fileName, { type: contentType }),
    );
    let extraction: InbodyExtraction;
    try {
      extraction = await extract(config, image);
    } catch (error) {
      throw new ConvexError(friendlyExtractionError(error));
    }
    const verification = verifyScan(
      extraction as unknown as Record<string, number | null | undefined>,
      (extraction.segmental as Segmental | null) ?? null,
    );
    const preview = heic ? image : null;
    const takenAt = takenAtOf(extraction);
    if (!takenAt) {
      return {
        status: "review",
        extraction,
        preview,
        verification,
        reason: "The scan date could not be read, so nothing was saved yet.",
      };
    }
    if (!verification.ok) {
      return {
        status: "review",
        extraction,
        preview,
        verification,
        reason: verification.failed.length
          ? `These values do not add up: ${verification.failed.map((check) => check.label).join("; ")}.`
          : "Not enough values could be cross-checked, so please confirm them.",
      };
    }
    const scan = toScanInput(extraction, takenAt);
    const checksPassed = verification.passed.length;
    const committed: CommitResult = await ctx.runMutation(
      api.bodyScans.commit,
      { scan },
    );
    if (committed.status === "duplicate") {
      return {
        status: "duplicate",
        pending: scan,
        existing: committed.existing,
        checksPassed,
      };
    }
    return {
      status: "saved",
      saved: {
        takenAt: scan.taken_at,
        fieldCount: countFields(scan),
        checksPassed,
        weightKg: scan.weight_kg,
        bodyFatPct: scan.body_fat_pct,
        skeletalMuscleKg: scan.skeletal_muscle_kg,
        inbodyScore: scan.inbody_score,
      },
    };
  },
});
