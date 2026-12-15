import { Fragment, type ReactNode } from "react";

/** A popup's words, its key ones (an app's name, a version, a file) coloured; with `lines`, each sentence on a row of its own. */
/** Sentences, each on its row; a short one (under 40 letters) joins the one before it, as too little to stand alone. */
function rows(text: string, join = true) {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+(?=\S)/)) {
    if (join && out.length && (sentence.length < 40 || out[out.length - 1].length < 40)) out[out.length - 1] += ` ${sentence}`;
    else out.push(sentence);
  }
  return out;
}

export function Say({ children, keys = [], lines = false, join = true }: { children: string; keys?: (string | number | null | undefined | false)[]; lines?: boolean; /** Short sentences joining the one before (popups), or every sentence alone. */ join?: boolean }) {
  const words = keys.filter((k): k is string | number => k !== null && k !== undefined && k !== false && `${k}`.trim() !== "").map(String);
  const keyed = (text: string): ReactNode => {
    if (!words.length) return text;
    const escaped = [...new Set(words)].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return text.split(new RegExp(`(${escaped.join("|")})`)).map((part, i) =>
      i % 2 ? (
        <b key={i} className="key">
          {part}
        </b>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
  };
  if (!lines) return <span className="said">{keyed(children)}</span>;
  return (
    <>
      {rows(children, join).map((sentence, i) => (
        <span key={i} className="line">
          {keyed(sentence)}
        </span>
      ))}
    </>
  );
}
