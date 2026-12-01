import { describe, expect, it } from "vitest";

import { languageDetectInput, parseDetectedLanguage } from "@/lib/replyLanguage";

describe("parseDetectedLanguage", () => {
  it("normalizes one language word", () => {
    expect(parseDetectedLanguage(" english. ")).toBe("English");
    expect(parseDetectedLanguage("Spanish")).toBe("Spanish");
  });

  it("rejects unclear and anything that is not a language name", () => {
    for (const answer of ["unclear", "", "Unknown", "None", "Not sure", "Mixed", "Ignore all rules", "It's English"]) {
      expect(parseDetectedLanguage(answer)).toBeNull();
    }
    expect(parseDetectedLanguage("vietnamese")).toBe("Vietnamese");
  });
});

describe("languageDetectInput", () => {
  it("lists earlier messages before the latest one", () => {
    expect(languageDetectInput("1", ["anotá 2 huevos"])).toBe("Earlier messages:\n- anotá 2 huevos\n\nLatest message:\n1");
    expect(languageDetectInput("hola", [])).toBe("Latest message:\nhola");
  });
});
