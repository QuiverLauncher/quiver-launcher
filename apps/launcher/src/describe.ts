import { t } from "@lingui/core/macro";

/**
 * An app's description, split as a player would read it: the words that say what it is, and the lists in it (its
 * features, its controls…) taken out, each a section with a name and its items, shown under it as tabs of pills.
 * A section is "- Name: a, b, c" (anywhere in it), or a "Name: a, b, c" line of three or more short items.
 */
export type DescSection = { title: string; items: string[] };
const BULLET = "-*•·▪►✓✔★➤→";
/** Items, split at commas, semicolons, bullets and new lines, but not inside brackets: "(DualSense, Switch Pro)". */
function descItems(text: string) {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === ";" || ch === "\n" || "•·▪►✓✔★➤→".includes(ch))) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out
    .map((x) => x.trim().replace(new RegExp(`^[${BULLET}]\\s*`), "").replace(/^(?:and|or)\s+/i, "").replace(/[.;,]+$/, "").trim())
    .filter((x) => x.length > 1);
}
export function describe(text: string): { intro: string; sections: DescSection[] } {
  const all = text.replace(/\r\n/g, "\n");
  // "- Name:" anywhere, after a space or a new line.
  const marks = [...all.matchAll(new RegExp(`(?:^|\\s)[${BULLET}]\\s+([^:\\n.!?]{2,40}):\\s*`, "g"))];
  if (marks.length) {
    const sections = marks.map((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].index : all.length;
      return { title: m[1].trim(), items: descItems(all.slice(m.index + m[0].length, end)) };
    });
    return { intro: all.slice(0, marks[0].index).trim(), sections: sections.filter((s) => s.items.length) };
  }
  // "Name: a, b, c" lines, and lists of bullets with no name (Features).
  const sections: DescSection[] = [];
  const kept: string[] = [];
  const loose: string[] = [];
  for (const line of all.split("\n")) {
    const named = line.match(/^\s*([^:\n/]{2,40}):\s*(.+)$/);
    const items = named ? descItems(named[2]) : [];
    if (named && items.length >= 3 && !/[.!?]\s+\S/.test(named[2]) && items.every((x) => x.length <= 80)) sections.push({ title: named[1].trim(), items });
    else if (new RegExp(`^\\s*[${BULLET}]\\s+`).test(line)) loose.push(...descItems(line));
    else kept.push(line);
  }
  if (loose.length) sections.push({ title: t({ message: "Features", comment: "Name of the list taken out of an app's description, when it had none" }), items: loose });
  return { intro: kept.join("\n").trim(), sections };
}
