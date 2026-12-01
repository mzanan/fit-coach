export const REPLY_LANGUAGE_CONTEXT = 3;
export const REPLY_LANGUAGE_MAX_TOKENS = 10;
export const REPLY_LANGUAGE_TIMEOUT_MS = 3000;
const UNCLEAR = "unclear";

export const LANGUAGE_DETECT_SYSTEM = `You identify the language a chat message is written in. Answer with one English word naming the language (English, Spanish, Vietnamese, Portuguese...), nothing else. Food and restaurant names in another language do not change the language of the sentence around them. If the latest message is too short or has no clear language (a number, "ok", an emoji), answer with the language of the earlier messages. If there is still no signal, answer: ${UNCLEAR}.`;

export function languageDetectInput(latest: string, earlier: readonly string[]): string {
  const before = earlier.length ? `Earlier messages:\n${earlier.map((text) => `- ${text}`).join("\n")}\n\n` : "";
  return `${before}Latest message:\n${latest}`;
}

function languageNames(): ReadonlyMap<string, string> {
  const display = new Intl.DisplayNames(["en"], { type: "language" });
  const names = new Map<string, string>();
  for (let first = 97; first <= 122; first += 1) {
    for (let second = 97; second <= 122; second += 1) {
      const code = String.fromCharCode(first, second);
      const name = display.of(code);
      if (name && name !== code) names.set(name.toLowerCase(), name);
    }
  }
  return names;
}

const LANGUAGE_NAMES = languageNames();

export function parseDetectedLanguage(answer: string): string | null {
  const word = answer.trim().replace(/[.\s]+$/u, "").toLowerCase();
  return LANGUAGE_NAMES.get(word) ?? null;
}
