const DISCORD_AVATAR_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/**
 * Rewrites animated avatar URLs to a static still-frame image.
 * Animated avatars aren't allowed for any tier yet; Discord serves a static
 * frame-0 WebP when `.gif` is replaced with `.webp` (without `animated=true`).
 */
export function staticAvatarUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (!DISCORD_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) return url;
    let changed = false;
    if (/\.gif$/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/\.gif$/i, ".webp");
      changed = true;
    }
    if (parsed.searchParams.has("animated")) {
      parsed.searchParams.delete("animated");
      changed = true;
    }
    return changed ? parsed.toString() : url;
  } catch {
    return url;
  }
}
