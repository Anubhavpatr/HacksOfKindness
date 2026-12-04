import type { Isbar, IsbarKey } from "./validation";

const labels: Record<string, IsbarKey> = {
  i: "identification", identification: "identification",
  s: "situation", situation: "situation",
  b: "background", background: "background",
  a: "assessment", assessment: "assessment",
  r: "recommendation", recommendation: "recommendation",
};

export function extractDemoHandover(source: string): Isbar {
  const handover: Isbar = { identification: null, situation: null, background: null, assessment: null, recommendation: null };
  for (const line of source.split(/\r\n|\n|\r/)) {
    const match = /^[\t ]*(identification|situation|background|assessment|recommendation|[isbar])[\t ]*:[\t ]*(.*)$/i.exec(line);
    if (!match) continue;
    const key = labels[match[1].toLowerCase()];
    const quote = match[2].trim();
    // Never merge disjoint quotations or infer from unlabeled continuation lines.
    if (quote && handover[key] === null) handover[key] = quote;
  }
  return handover;
}
