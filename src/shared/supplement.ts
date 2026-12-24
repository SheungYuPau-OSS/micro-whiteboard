import { lessonId, partIds, samples, stepNumbers, steps, type Part, type Sample, type Step } from "../content/lesson.ts";
import { choices, insetIds, type Inset } from "../content/insets.ts";

/** A reference labels a separate illustration. It cannot be used for navigation or state restoration. */
export type Reference = { step?: Step; part?: Part; sample?: Sample };
export type Supplement = {
  lesson: typeof lessonId; action: "illustrate"; topic: Inset; reference?: Reference; version: string;
};
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export function isInset(value: unknown): value is Inset {
  return insetIds.some(id => id === value);
}

export function validReference(value: unknown, topic: Inset): value is Reference {
  if (!object(value) || !Object.keys(value).length ||
      Object.keys(value).some(k => k !== "step" && k !== "part" && k !== "sample")) return false;
  const { step, part, sample } = value;
  if ("sample" in value && !samples.some(id => id === sample)) return false;
  if ("part" in value && !partIds.some(id => id === part && choices[id].includes(topic))) return false;
  if ("step" in value) {
    const current = stepNumbers.find(id => id === step);
    if (!current || !steps[current].visible.some(id => (!part || part === id) && choices[id].includes(topic))) return false;
  }
  return true;
}

export function parseSupplement(value: unknown, version: string): Supplement | null {
  if (!object(value) || value.action !== "illustrate" || value.lesson !== lessonId || value.version !== version ||
      Object.keys(value).some(k => !["action", "lesson", "version", "topic", "reference"].includes(k)) ||
      !isInset(value.topic)) return null;
  const result: Supplement = { action: "illustrate", lesson: lessonId, version, topic: value.topic };
  if ("reference" in value) {
    if (!validReference(value.reference, value.topic)) return null;
    result.reference = value.reference;
  }
  return result;
}
