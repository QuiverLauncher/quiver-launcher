/**
 * README and release-notes rendering, shared by Quiver Launcher and
 * quiverlauncher.com. The site's Worker renders it too, bundled by Wrangler
 * rather than Vite, so nothing here may use Lingui's macros or
 * @quiverlauncher/i18n: the pages pass in translated text (alertTitles).
 */
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type ExtraProps } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { GoAlert, GoInfo, GoLightBulb, GoReport, GoStop } from "react-icons/go";

const alignable = ["div", "p", "h1", "h2", "h3", "h4", "img", "td", "th"];
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    ...Object.fromEntries(
      alignable.map((tag) => [
        tag,
        [...(defaultSchema.attributes?.[tag] ?? []), "align"],
      ]),
    ),
    img: [...(defaultSchema.attributes?.img ?? []), "align", "width", "height"],
    // A list's folded rest, from a page that folds them (the launcher's README).
    details: [...(defaultSchema.attributes?.details ?? []), ["className", "md-more"]],
  },
};

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: { className?: unknown; [key: string]: unknown };
  children?: HastNode[];
};

const LIGHT_ONLY = "#gh-light-mode-only";
const DARK_ONLY = "#gh-dark-mode-only";
/** The first URL in a srcset, whichever way the parser stored it. */
function firstSrc(srcSet: unknown) {
  const text = Array.isArray(srcSet) ? srcSet.join(",") : String(srcSet ?? "");
  return text.split(",")[0]?.trim().split(/\s+/)[0] ?? "";
}
const isDarkSource = (node: HastNode) =>
  node.type === "element" &&
  node.tagName === "source" &&
  /prefers-color-scheme:\s*dark/i.test(String(node.properties?.media ?? ""));

/**
 * READMEs often show a logo twice, one for GitHub's light theme and one for
 * its dark theme, and GitHub hides the one that doesn't match. This site is
 * always dark, so keep only the dark one: drop images marked
 * #gh-light-mode-only, and give a <picture> its dark-scheme source.
 */
function rehypeDarkThemeImages() {
  const visit = (node: HastNode): HastNode | null => {
    if (node.type === "element" && node.tagName === "img") {
      const src = String(node.properties?.src ?? "");
      if (src.endsWith(LIGHT_ONLY)) return null;
      if (src.endsWith(DARK_ONLY))
        node.properties = {
          ...node.properties,
          src: src.slice(0, -DARK_ONLY.length),
        };
      return node;
    }
    if (node.type === "element" && node.tagName === "picture") {
      const img = node.children?.find(
        (c) => c.type === "element" && c.tagName === "img",
      );
      if (!img) return null;
      const dark = node.children?.find(isDarkSource);
      const src = dark && firstSrc(dark.properties?.srcSet);
      // The picture becomes its image, showing the dark source if it has one.
      return {
        ...img,
        properties: { ...img.properties, ...(src ? { src } : {}) },
      };
    }
    if (node.children)
      node.children = node.children
        .map(visit)
        .filter((c): c is HastNode => c !== null);
    return node;
  };
  return (tree: HastNode) => {
    visit(tree);
  };
}

/**
 * Sites whose "Get it on…" or "Verified on…" badges a README may carry: game
 * launchers and app stores, this one included. The app's page already says
 * how to get it, so those badges are left out; the README's text, and its
 * plain links to them, stay as written. The full README is a link away.
 */
export const STORE_BADGE_HOSTS = [
  "quiverlauncher.com",
  "recomplauncher.com",
  "recompstore.com",
  "store.steampowered.com",
  "gog.com",
  "store.epicgames.com",
  "itch.io",
  "flathub.org",
  "snapcraft.io",
  "play.google.com",
  "apps.apple.com",
  "apps.microsoft.com",
];

/** Whether a link goes to one of those sites (or a subdomain of one). */
export function isStoreLink(href: unknown) {
  try {
    const host = new URL(String(href ?? "")).hostname.toLowerCase().replace(/^www\./, "");
    return STORE_BADGE_HOSTS.some((site) => host === site || host.endsWith(`.${site}`));
  } catch {
    return false; // A relative link: it's the project's own.
  }
}

/** A link that shows only images: a badge, rather than words. */
function isImageLink(node: HastNode) {
  if (node.type !== "element" || node.tagName !== "a") return false;
  const images = (node.children ?? []).filter((c) => !isBlank(c));
  return (
    images.length > 0 &&
    images.every(
      (c) =>
        c.type === "element" &&
        (c.tagName === "img" ||
          (c.tagName === "picture" &&
            (c.children ?? []).some((i) => i.tagName === "img"))),
    )
  );
}

/** Drops store and launcher badges, and a paragraph or block they leave empty. */
function rehypeHideStoreBadges() {
  const isSpacing = (node: HastNode) =>
    isBlank(node) || (node.type === "element" && node.tagName === "br");
  const visit = (node: HastNode): HastNode | null => {
    if (isImageLink(node) && isStoreLink(node.properties?.href)) return null;
    if (!node.children?.length) return node;
    const kept = node.children
      .map(visit)
      .filter((c): c is HastNode => c !== null);
    const lost = kept.length < node.children.length;
    node.children = kept;
    // A row that held only badges: nothing left to show.
    if (
      lost &&
      node.type === "element" &&
      ["p", "div", "span"].includes(node.tagName!) &&
      kept.every(isSpacing)
    )
      return null;
    return node;
  };
  return (tree: HastNode) => {
    visit(tree);
  };
}

/**
 * READMEs sit under the page's own h1 and section h2, so their headings start
 * at h3, and each is at most one level deeper than the one before it. That
 * keeps the page outline in order even when an author jumps from # to ###.
 * The md-hN class keeps each heading's original look.
 */
const isBlank = (node: HastNode) =>
  node.type === "text" && !String((node as { value?: unknown }).value).trim();
const hasAlign = (node?: HastNode) => !!node?.properties?.align;

/**
 * Centres an image that stands alone in a paragraph, on its own or as a
 * link. Big README images are capped narrower than the panel, so left-aligned
 * they look stranded. Rows of badges, images in text and anything the author
 * aligned themselves are left as they are.
 */
/** The image a node shows on its own: an image, or a link around just one. */
function loneImage(node: HastNode | null | undefined) {
  if (node?.type !== "element") return undefined;
  if (node.tagName === "img") return node;
  const inner = (node.children ?? []).filter((c) => !isBlank(c));
  return node.tagName === "a" &&
    inner.length === 1 &&
    inner[0]?.tagName === "img"
    ? inner[0]
    : undefined;
}
function rehypeCentreLoneImages() {
  return (tree: HastNode) => {
    // An <img> on its own line is an HTML block, not in a paragraph: give it
    // one, so it centres like a Markdown image.
    tree.children = tree.children?.map((child) => {
      const image = loneImage(child);
      return image && !hasAlign(image) && !hasAlign(child)
        ? {
            type: "element",
            tagName: "p",
            properties: { className: ["md-lone-image"] },
            children: [child],
          }
        : child;
    });
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "p" && !hasAlign(node)) {
        const content = (node.children ?? []).filter((c) => !isBlank(c));
        const image = content.length === 1 ? loneImage(content[0]) : undefined;
        if (image && !hasAlign(image)) {
          const existing = node.properties?.className;
          node.properties = {
            ...node.properties,
            className: [
              ...(Array.isArray(existing) ? existing : []),
              "md-lone-image",
            ],
          };
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

/** Each alert's icon and English heading. */
const alerts = {
  note: { icon: GoInfo, title: "Note" },
  tip: { icon: GoLightBulb, title: "Tip" },
  important: { icon: GoReport, title: "Important" },
  warning: { icon: GoAlert, title: "Warning" },
  caution: { icon: GoStop, title: "Caution" },
};
export type AlertKind = keyof typeof alerts;
const ALERT_MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i;

/**
 * GitHub's alerts: a blockquote whose first line is [!NOTE], [!TIP],
 * [!IMPORTANT], [!WARNING] or [!CAUTION] becomes a coloured callout with a
 * heading, from `titles` or else in English. The heading's icon is drawn by
 * the `p` component below.
 */
function rehypeAlerts(titles: Partial<Record<AlertKind, string>> = {}) {
  const walk = (node: HastNode) => {
    node.children?.forEach(walk);
    if (node.type !== "element" || node.tagName !== "blockquote") return;
    const first = node.children?.find((c) => !isBlank(c));
    const text = first?.tagName === "p" ? first.children?.[0] : undefined;
    const value = text?.type === "text" ? String((text as { value?: unknown }).value) : "";
    const match = ALERT_MARKER.exec(value);
    if (!first || !text || !match?.[1]) return;
    const kind = match[1].toLowerCase() as AlertKind;
    (text as { value?: string }).value = value.slice(match[0].length);
    // A marker on a paragraph of its own leaves that paragraph empty.
    if (!(first.children ?? []).some((c) => !isBlank(c)))
      node.children = node.children?.filter((c) => c !== first);
    node.tagName = "div";
    node.properties = { className: ["md-alert", `md-alert-${kind}`] };
    node.children = [
      {
        type: "element",
        tagName: "p",
        properties: { className: ["md-alert-title"], dataAlert: kind },
        children: [{ type: "text", value: titles[kind] ?? alerts[kind].title } as HastNode],
      },
      ...(node.children ?? []),
    ];
  };
  return (tree: HastNode) => {
    walk(tree);
  };
}

function rehypeNestHeadings() {
  return (tree: HastNode) => {
    // The open sections: each author heading level and the level it became.
    const open: { original: number; level: number }[] = [];
    const walk = (node: HastNode) => {
      const match = node.type === "element" && /^h([1-6])$/.exec(node.tagName!);
      if (match) {
        const original = Number(match[1]);
        while (open.length && (open[open.length - 1]?.original ?? 0) >= original)
          open.pop();
        const level = Math.min((open[open.length - 1]?.level ?? 2) + 1, 6);
        node.tagName = `h${level}`;
        const existing = node.properties?.className;
        node.properties = {
          ...node.properties,
          className: [
            ...(Array.isArray(existing) ? existing : []),
            `md-h${original}`,
          ],
        };
        open.push({ original, level });
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

const GITHUB_BLOB = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/;

/** Resolves README-relative URLs: images against the raw file host, links against the web view. Unsafe schemes are dropped. */
export function resolveUrl(
  url: string,
  key: string,
  bases: { rawBase?: string; htmlBase?: string },
) {
  const safe = defaultUrlTransform(url);
  if (!safe || safe.startsWith("#")) return safe;
  const isImage = key === "src";
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(safe)) {
    const blob = isImage ? GITHUB_BLOB.exec(safe) : null;
    return blob
      ? `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`
      : safe;
  }
  const base = isImage ? bases.rawBase : bases.htmlBase;
  if (!base) return safe;
  try {
    return new URL(safe.replace(/^\/+/, ""), base).href;
  } catch {
    return "";
  }
}

/**
 * The pictures a README shows, by the addresses they resolve to (as `resolveUrl` resolves them): its Markdown images,
 * its HTML `<img>`s and the dark-theme pictures of its `<picture>`s. For keeping a copy to show offline.
 */
export function readmeImages(text: string, bases: { rawBase?: string; htmlBase?: string }): string[] {
  const found = [
    ...text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g),
    ...text.matchAll(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/gi),
    ...text.matchAll(/<source\b[^>]*?\ssrcset\s*=\s*["']([^"'\s,]+)/gi),
  ].map((m) => resolveUrl(m[1] ?? "", "src", bases));
  return [...new Set(found.filter((url) => /^https?:\/\//i.test(url)))];
}

/** Links: one within the README stays in the page; any other opens in the browser. */
function MarkdownLink({ node: _node, href, ...props }: ComponentProps<"a"> & ExtraProps) {
  return href?.startsWith("#") ? <a href={href} {...props} /> : <a href={href} target="_blank" rel="noreferrer" {...props} />;
}

/** A paragraph, with its alert's icon when it's one (rehypeAlerts). */
function MarkdownParagraph({ node, children, ...props }: ComponentProps<"p"> & ExtraProps) {
  const kind = node?.properties?.dataAlert as AlertKind | undefined;
  const Icon = kind && alerts[kind]?.icon;
  return (
    <p {...props}>
      {Icon && <Icon aria-hidden className="md-alert-icon" />}
      {children}
    </p>
  );
}

const textOf = (node: HastNode): string => (node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join(""));
const addClass = (node: HastNode, name: string) => {
  const existing = node.properties?.className;
  const list = Array.isArray(existing) ? existing : existing ? [existing] : [];
  node.properties = { ...node.properties, className: [...list, name] };
};

type Mark = { title: string; lead: boolean; apply: () => void };

/** A title without its closing colon, wherever in it that is (inside bold words, say). */
function dropColon(nodes: HastNode[]): boolean {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (!node) continue;
    if (node.type !== "text") {
      if (dropColon(node.children ?? [])) return true;
    } else if ((node.value ?? "").trim()) {
      node.value = (node.value ?? "").replace(/\s*:\s*$/, "");
      return true;
    }
  }
  return false;
}

/** An item's title, its words up to its colon ("Widescreen: …"): what it says, and how to put them in a span of their own. */
function leadOf(item: HastNode): Mark | undefined {
  const itemChildren = item.children ?? [];
  const first = itemChildren.find((c) => c.type !== "text" || (c.value ?? "").trim());
  const holder = first?.tagName === "p" ? first : item;
  const holderChildren = holder.children ?? [];
  const colon = /:(?=\s|$)/;
  let length = 0;
  for (let i = 0; i < holderChildren.length; i++) {
    const child = holderChildren[i];
    if (!child) continue;
    if (child.tagName && ["ul", "ol", "p", "pre", "table", "br"].includes(child.tagName)) return;
    const text = textOf(child);
    const at = text.search(colon);
    length += at < 0 ? text.length : at;
    if (length > 60) return;
    if (at < 0) continue;
    const title = holderChildren.slice(0, i).map(textOf).join("") + text.slice(0, at);
    const apply = () => {
      const lead = holderChildren.slice(0, i);
      const rest = holderChildren.slice(i + 1);
      if (child.type === "text") {
        lead.push({ type: "text", value: text.slice(0, at + 1) });
        rest.unshift({ type: "text", value: text.slice(at + 1) });
      } else lead.push(child);
      dropColon(lead);
      holder.children = [{ type: "element", tagName: "span", properties: { className: ["md-lead"] }, children: lead }, ...rest];
    };
    return { title, lead: true, apply };
  }
}

/** A short item with no title of its own ("Windows"): all of it as one, so it can have an icon too. */
function termOf(item: HastNode): Mark | undefined {
  const text = textOf(item).trim();
  const children = item.children ?? [];
  const plain = children.every((c) => !c.tagName || !["ul", "ol", "p", "pre", "table", "span", "input"].includes(c.tagName));
  if (!plain || !text || text.length > 40) return;
  return { title: text, lead: false, apply: () => (item.children = [{ type: "element", tagName: "span", properties: { className: ["md-term"] }, children }]) };
}

/**
 * Lists' "titles", for a page to style: each item's words before its colon, and a line ending in a colon right above the
 * list. All or nothing: a list is left as written unless every item of it can be done (in a bulleted one, with an icon;
 * in a numbered one, with a title).
 */
function rehypeListTitles(icon: (title: string) => ReactNode) {
  const walk = (node: HastNode) => {
    let before: HastNode | undefined;
    for (const child of node.children ?? []) {
      if (child.type !== "element") continue;
      walk(child);
      if (child.tagName === "ul" || child.tagName === "ol") {
        const items = (child.children ?? []).filter((c) => c.tagName === "li");
        const marks: (Mark | undefined)[] = items.map((item) => {
          const mark = leadOf(item) ?? termOf(item);
          return mark && (child.tagName === "ol" ? mark.lead : icon(mark.title)) ? mark : undefined;
        });
        const all = marks.every(Boolean);
        if (all) for (const mark of marks) mark?.apply();
        if ((all || !marks.some(Boolean)) && before && /:\s*$/.test(textOf(before))) {
          addClass(before, "md-list-title");
          dropColon(before.children ?? []);
        }
      }
      before = child;
    }
  };
  return walk;
}

/**
 * A README drawn. Drawn again only when what it shows changes, not with each render of the page around it: its parts
 * (links, pictures, paragraphs) are the same components each time, so React keeps them rather than building them
 * anew, with every picture loading again.
 */
/** A paragraph of only pictures (one or more, maybe linked, maybe with line breaks between). */
function picturesOnly(node: HastNode) {
  if (node.type !== "element" || node.tagName !== "p") return false;
  const content = (node.children ?? []).filter((c) => !isBlank(c) && !(c.type === "element" && c.tagName === "br"));
  return content.length > 0 && content.every((c) => loneImage(c));
}
/**
 * Pictures one under another (two paragraphs of them or more, in a row) side by side instead, in a strip that scrolls
 * across: a README's screenshots, before-and-afters, set in a row rather than a tall column.
 */
function rehypeImageStrips() {
  return (tree: HastNode) => {
    const walk = (node: HastNode) => {
      const kids = node.children;
      if (!kids) return;
      const out: HastNode[] = [];
      let run: HastNode[] = [];
      let gap: HastNode[] = [];
      const flush = () => {
        if (run.length >= 2) out.push({ type: "element", tagName: "div", properties: { className: ["md-image-strip"] }, children: run.flatMap((p) => p.children ?? []).filter((c) => !isBlank(c) && !(c.type === "element" && c.tagName === "br")) });
        else out.push(...run);
        out.push(...gap);
        run = [];
        gap = [];
      };
      for (const child of kids) {
        if (picturesOnly(child)) {
          run.push(child);
          gap = [];
        } else if (isBlank(child) && run.length) gap.push(child);
        else {
          flush();
          walk(child);
          out.push(child);
        }
      }
      flush();
      node.children = out;
    };
    walk(tree);
  };
}

/** A strip of pictures, scrolled across with its arrows (shown only where there's more that way). */
function ImageStrip({ children, labels }: { children: ReactNode; labels: { previous: string; next: string } }) {
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const check = () => {
      const start = el.scrollLeft < 4;
      const end = el.scrollLeft + el.clientWidth > el.scrollWidth - 4;
      setEnds((was) => (was.start === start && was.end === end ? was : { start, end }));
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    const sized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    sized?.observe(el);
    // Its pictures come in after it's drawn, and only then is it wide.
    el.addEventListener("load", check, true);
    return () => {
      el.removeEventListener("scroll", check);
      el.removeEventListener("load", check, true);
      sized?.disconnect();
    };
  }, []);
  const by = (way: number) => strip.current?.scrollBy({ left: way * strip.current.clientWidth * 0.85, behavior: "smooth" });
  const arrow = (d: string) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
  return (
    <div className="md-image-strip-wrap">
      <div ref={strip} className="md-image-strip">
        {children}
      </div>
      {!ends.start && (
        <button type="button" className="md-image-strip-arrow" data-way="previous" aria-label={labels.previous} onClick={() => by(-1)}>
          {arrow("M15 18l-6-6 6-6")}
        </button>
      )}
      {!ends.end && (
        <button type="button" className="md-image-strip-arrow" data-way="next" aria-label={labels.next} onClick={() => by(1)}>
          {arrow("M9 18l6-6-6-6")}
        </button>
      )}
    </div>
  );
}

export function Markdown({
  text,
  rawBase,
  htmlBase,
  className = "",
  alertTitles,
  images,
  listIcon,
  imageStrip,
}: {
  text: string;
  rawBase?: string;
  htmlBase?: string;
  className?: string;
  /** The alerts' headings in the page's language (alertTitles in index.tsx); English without. */
  alertTitles?: Partial<Record<AlertKind, string>>;
  /** Pictures to show in place of the ones the README links to, by their resolved addresses: a copy kept offline. */
  images?: Record<string, string>;
  /** An icon for a list item's title, by its words. The same function each render. */
  listIcon?: (title: string) => ReactNode;
  /** Pictures one under another set side by side in a strip that scrolls across, its arrows named so. Without, as written. */
  imageStrip?: { previous: string; next: string };
}) {
  // A new object with each render where it's worked out (alertTitles()): the same headings are the same.
  const titles = JSON.stringify(alertTitles ?? {});
  return useMemo(
    () => (
      <div className={`markdown ${className}`}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[
            rehypeRaw,
            // Before sanitising, while a <picture> badge is still whole.
            rehypeHideStoreBadges,
            // Before sanitising, which drops <picture> and <source>.
            rehypeDarkThemeImages,
            [rehypeSanitize, schema],
            rehypeNestHeadings,
            // After sanitising, so their classes aren't stripped.
            rehypeCentreLoneImages,
            ...(imageStrip ? [rehypeImageStrips] : []),
            [rehypeAlerts, JSON.parse(titles) as Partial<Record<AlertKind, string>>],
            // Only for a page that styles them (the launcher's README).
            ...(listIcon ? [[rehypeListTitles, listIcon] as [typeof rehypeListTitles, typeof listIcon]] : []),
          ]}
          urlTransform={(url, key) => resolveUrl(url, key, { rawBase, htmlBase })}
          components={{
            a: MarkdownLink,
            img: ({ node: _node, alt, src, ...props }) => (
              <img alt={alt ?? ""} loading="lazy" {...props} src={(typeof src === "string" && images?.[src]) || src} />
            ),
            p: MarkdownParagraph,
            div: ({ node: _node, className, children, ...props }) =>
              imageStrip && /\bmd-image-strip\b/.test(className ?? "") ? (
                <ImageStrip labels={imageStrip}>{children}</ImageStrip>
              ) : (
                <div className={className} {...props}>
                  {children}
                </div>
              ),
            span: ({ node, children, className, ...props }) => (
              <span className={className} {...props}>
                {/\bmd-(lead|term)\b/.test(className ?? "") && node && listIcon?.(textOf(node as HastNode))}
                {children}
              </span>
            ),
          }}
        >
          {text}
        </ReactMarkdown>
      </div>
    ),
    [text, rawBase, htmlBase, className, titles, images, listIcon, imageStrip?.previous, imageStrip?.next],
  );
}
