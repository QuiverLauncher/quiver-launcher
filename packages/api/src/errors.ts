/**
 * What the site still says of an app that left the catalog, with its 404: where its project lives, only when Quiver
 * staff chose to keep that link. The site never says why an app went, nor that a link was held back.
 */
export type RemovedApp = {
  /** The app's id: check it's the app asked about before using the rest. */
  id: string;
  /** `host` for a Forgejo or Gitea site. */
  project: { provider: string; host?: string; repository: string };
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
