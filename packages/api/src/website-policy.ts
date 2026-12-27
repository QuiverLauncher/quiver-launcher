/**
 * Policy for external project website / homepage URLs shown in App Details and
 * stored in the catalog. Competing game/recomp launchers, Quiver itself, and
 * app-store/launcher hubs must never be linked as a project's official website.
 *
 * Kept in lockstep with `quiverlauncher.com/convex/websitePolicy.ts`.
 */
export const BLOCKED_WEBSITE_HOSTS = [
  // Recomp / PC port launchers & catalogs
  "recomplauncher.com",
  "recompstore.com",
  "quiverlauncher.com",
  "portmaster.games",
  "emudeck.com",
  "retrodeck.net",
  // Third-party game launchers & multi-game frontends
  "lutris.net",
  "heroicgameslauncher.com",
  "playnite.link",
  "launchbox-app.com",
  "pegasus-frontend.org",
  "es-de.org",
  "usebottles.com",
  "bottles.app",
  "hydralauncher.gg",
  "prismlauncher.org",
  "atlauncher.com",
  "multimc.org",
  "obtainium.imranr.dev",
  "f-droid.org",
  "flathub.org",
  "snapcraft.io",
  // Commercial game launchers & app stores
  "steampowered.com",
  "epicgames.com",
  "gog.com",
  "ea.com",
  "origin.com",
  "ubisoftconnect.com",
  "battle.net",
  "play.google.com",
  "apps.apple.com",
  "apps.microsoft.com",
] as const;

const BLOCKED_WEBSITE_HOST_PATTERNS: readonly RegExp[] = [
  /recomplauncher\./i,
  /recomp[-_]?store\./i,
  /quiver[-_]?launcher\./i,
  /(recomp|decomp|port|game|rom|emu)s?[-_]?launcher\./i,
];

function parseWebsiteUrl(raw: string): URL | undefined {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  try {
    return new URL(trimmed);
  } catch {
    if (trimmed.includes("://")) return undefined;
    try {
      return new URL(`https://${trimmed}`);
    } catch {
      return undefined;
    }
  }
}

/** Returns true when `url` points to a blocked launcher, storefront, or Quiver itself. */
export function isBlockedWebsiteUrl(url?: string | null): boolean {
  if (!url) return false;
  const parsed = parseWebsiteUrl(url);
  if (!parsed) return false;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  const host = parsed.hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.+$/, "");
  if (!host) return false;
  if (BLOCKED_WEBSITE_HOSTS.some((site) => host === site || host.endsWith(`.${site}`))) {
    return true;
  }
  if (BLOCKED_WEBSITE_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return true;
  }
  if (host === "github.com" && /^\/recomplauncher(\/|$)/i.test(parsed.pathname)) {
    return true;
  }
  return false;
}

/**
 * Returns the trimmed website URL when it is a valid HTTP(S) URL and not a
 * blocked launcher/storefront host; otherwise returns `undefined`.
 */
export function cleanWebsiteUrl(url?: string | null, options?: { httpsOnly?: boolean }): string | undefined {
  const trimmed = url?.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (options?.httpsOnly ? parsed.protocol !== "https:" : parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return undefined;
  }
  if (isBlockedWebsiteUrl(trimmed)) return undefined;
  return trimmed;
}
