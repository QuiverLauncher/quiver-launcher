import { t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import type { Detail, Entry } from "@quiverlauncher/api";
import { ChevronDown, Heart, Rocket, Sparkles, Telescope, Users } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { native } from "./native";
import { useAppLinks } from "./detail";
import { HealthGlance } from "./feedback";

/**
 * At a glance, at the top right of an app's page: one thing at a time, fading into the next, said as a person would:
 * what players think, who made it and where to find them, what else they made, how alive it is.
 */

const DAY = 24 * 60 * 60 * 1000;
/** How long each shows: what players think, longer. */
const EVERY = 6000;
const HEALTH_EVERY = 10000;
const FOLD_KEY = "app-hero-info-folded";

/** "3 days ago", "2 months ago", in the player's language. */
function ago(ms: number) {
  const fmt = new Intl.RelativeTimeFormat(i18n.locale, { numeric: "auto" });
  const days = Math.round((ms - Date.now()) / DAY);
  if (Math.abs(days) < 30) return fmt.format(days, "day");
  if (Math.abs(days) < 365) return fmt.format(Math.round(days / 30), "month");
  return fmt.format(Math.round(days / 365), "year");
}

type Card = { id: string; long?: boolean; node: ReactNode };

/** One of them: its icon in a soft circle, a line or two, and what to do about it. */
function Say({ icon, title, children, action }: { icon: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="glance-say">
      <span className="glance-say-icon">{icon}</span>
      <p className="glance-say-title">{title}</p>
      {children && <p className="glance-say-text">{children}</p>}
      {action && <div className="glance-say-actions">{action}</div>}
    </div>
  );
}

export function HeroInfo({
  entry,
  detail,
  releases,
  others,
  onOpenApp,
}: {
  entry: Entry;
  detail: Detail | null | undefined;
  releases?: { version: string; releasedAt: number }[];
  /** Other apps by the same developer, in the catalog. */
  others: Entry[];
  onOpenApp: (entry: Entry) => void;
}) {
  const links = useAppLinks(entry, detail);
  const dev = entry.developer?.name;
  const newest = releases?.[0]?.releasedAt ?? entry.verified?.releasedAt;
  const lately = releases?.filter((r) => Date.now() - r.releasedAt < 90 * DAY).length ?? 0;

  const cards: Card[] = [];
  // What players think, as Overall health says it (its bubbles too).
  if ((entry.recommended ?? 0) + (entry.reportIssues ?? 0) + (entry.reportBroken ?? 0) > 0) cards.push({ id: "health", long: true, node: <HealthGlance entry={entry} /> });
  // Who made it, and where to say hello: a community first (Discord, Reddit…), else their site.
  const meet = links.find((l) => ["discord", "reddit", "bluesky", "mastodon", "x", "twitch", "youtube"].includes(l.kind));
  const support = links.find((l) => ["kofi", "patreon", "coffee", "sponsors", "paypal"].includes(l.kind));
  const site = links.find((l) => ["website", "wiki", "docs"].includes(l.kind));
  const go = meet ?? site;
  if (dev && go)
    cards.push({
      id: "meet",
      node: (
        <Say
          icon={<Users size={20} />}
          title={t({ message: `Made by ${dev}`, comment: "At a glance, on an app's page: who made it" })}
          action={
            <button type="button" className="glance-link" onClick={() => void native.openUrl(go.url)}>
              <go.Icon size={14} /> {meet ? t`Say hi on their ${go.name}` : t`Visit their ${go.name.toLowerCase()}`}
            </button>
          }
        >
          {meet ? t({ message: "They have a community where players hang out, share tips and get help.", comment: "At a glance: the app's developer has a Discord or the like" }) : t`Find out more about the project on their site.`}
        </Say>
      ),
    });
  if (dev && support)
    cards.push({
      id: "support",
      node: (
        <Say
          icon={<Heart size={20} />}
          title={t({ message: `Enjoying it? ${dev} accepts tips`, comment: "At a glance: the app's developer can be supported (Ko-fi, Patreon…)" })}
          action={
            <button type="button" className="glance-link" onClick={() => void native.openUrl(support.url)}>
              <support.Icon size={14} /> {t`Support them on ${support.name}`}
            </button>
          }
        >
          {t`Projects like this are often made for free, in people's spare time.`}
        </Say>
      ),
    });
  // What else they made.
  if (dev && others.length > 0)
    cards.push({
      id: "others",
      node: (
        <Say
          icon={<Sparkles size={20} />}
          title={t({ message: `More from ${dev}`, comment: "At a glance: other apps by the same developer" })}
          action={
            <span className="glance-apps">
              {others.slice(0, 3).map((o) => (
                <button key={o.id} type="button" className="glance-link" onClick={() => onOpenApp(o)}>
                  {o.name}
                </button>
              ))}
            </span>
          }
        >
          {others.length === 1 ? t`They made one other project you might like.` : t`They've made ${others.length} other projects you might like.`}
        </Say>
      ),
    });
  // How alive it is, in words.
  if (newest)
    cards.push({
      id: "alive",
      node: (
        <Say
          icon={<Rocket size={20} />}
          title={
            lately >= 3
              ? t({ message: "Very active right now", comment: "At a glance: the app had several releases lately" })
              : Date.now() - newest < 180 * DAY
                ? t({ message: "Still being worked on", comment: "At a glance: the app had a release in the last six months" })
                : t({ message: "Finished and stable", comment: "At a glance: the app hasn't had a release in a long while" })
          }
        >
          {lately >= 3 ? t`${lately} updates in the last 3 months. The last one came out ${ago(newest)}.` : t`The last update came out ${ago(newest)}.`}
        </Say>
      ),
    });

  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === "1");
  const fold = (on: boolean) => {
    setFolded(on);
    localStorage.setItem(FOLD_KEY, on ? "1" : "0");
  };
  const shown = cards[at % Math.max(cards.length, 1)];
  useEffect(() => {
    if (held || folded || cards.length < 2) return;
    const next = setTimeout(() => setAt((i) => (i + 1) % cards.length), shown?.long ? HEALTH_EVERY : EVERY);
    return () => clearTimeout(next);
  }, [at, held, folded, cards.length, shown?.long]);

  if (!shown) return null;
  const name = t({ message: "At a glance", comment: "Info box at the top right of an app's page: a few friendly facts about it" });
  if (folded)
    return (
      <button type="button" className="hero-info-folded" aria-expanded={false} onClick={() => fold(false)}>
        <Telescope size={15} aria-hidden="true" />
        {name}
      </button>
    );
  return (
    <aside className="hero-info" aria-label={name} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <button type="button" className="hero-info-head" aria-expanded onClick={() => fold(true)} title={t`Fold`}>
        <Telescope size={15} aria-hidden="true" />
        <span>{name}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div className="hero-info-slide" key={shown.id} data-card={shown.id}>
        {shown.node}
      </div>
    </aside>
  );
}
