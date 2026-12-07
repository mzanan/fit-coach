import {
  mdExtraction,
  mergeExtractions,
  type MdExtraction,
} from "@/lib/ai/mdExtraction";

export interface FileStop {
  reason: string;
  total: number;
}

export function parseStoredExtraction(json: string): MdExtraction | null {
  try {
    const parsed = mdExtraction.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function fileExtraction(
  name: string,
  parts: MdExtraction[],
  stop?: FileStop,
): MdExtraction {
  const merged = mergeExtractions(parts);
  const warnings = merged.warnings.map((warning) => `${name}: ${warning}`);
  if (stop) {
    warnings.push(
      `${name}: stopped after ${parts.length} of ${stop.total} parts: ${stop.reason}`,
    );
  }
  return { ...merged, warnings };
}

export function mergedOrNull(parts: MdExtraction[]): MdExtraction | null {
  return parts.length ? mergeExtractions(parts) : null;
}
