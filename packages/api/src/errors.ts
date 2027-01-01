/**
 * What the site still says of an app that left the catalog, with its 404: where its project lives, why it went and the
 * app that replaced it, each only when Quiver staff chose to show it. The site never says that one was held back.
 */
export type RemovedApp = {
  /** The app's id: check it's the app asked about before using the rest. */
  id: string;
  /** `host` for a Forgejo or Gitea site. */
  project?: { provider: string; host?: string; repository: string };
  /** Why it went, as staff wrote it: plain text that may have line breaks, never HTML or Markdown. */
  reason?: string;
  /**
   * The app that took its place, while it's in the catalog. `id` is an entry's, as `RemovedApp.id` is. The answer can be
   * minutes old: read the app at `slug` and check its id before acting on it.
   */
  replacement?: { id: string; slug: string; name: string };
};

/** A request the catalog, or a repository host, refused; the status and the message for the player. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** With the 404 of an app that left the catalog, when the site has something to say of it. */
    readonly removed?: RemovedApp,
  ) {
    super(message);
  }
}
