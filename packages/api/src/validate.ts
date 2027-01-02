/**
 * Lightweight, zero-dependency runtime boundary guards for catalog API JSON responses.
 * Rejects malformed or proxy/captive-portal payloads at the API seam with a typed ApiError
 * instead of letting `undefined` propagate deep into UI or sync state.
 */
import { ARCHS, FEATURES, GPU_APIS, LOCAL_PLAYERS, MP_MODES, ONLINE_PLAYERS, PORT_KINDS, SORTS } from "./catalog-filters";
import { ApiError, type RemovedApp } from "./errors";
import { hostOf, parseRepository, providerForHost } from "./providers/registry";
import type { DeveloperProfile, Facets, GameDetail, Page, PortSetupFile, Readme, SharedList } from "./index";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(label: string): never {
  throw new ApiError(502, `Unexpected catalog response (${label})`);
}

/** A public website's name: no scheme, port, path, account or IP address. */
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/i;
/** "owner/name", or a GitLab project in its groups; no "." or "..", which lead elsewhere. */
const REPOSITORY = /^(?!(?:.*\/)?\.+(?:\/|$))[\w.-]+(?:\/[\w.-]+)+$/;

/**
 * A removed app's project, when it's one the catalog can have (the site's repositoryHosts.ts): on GitHub or GitLab
 * themselves, or on the named host of a Forgejo or Gitea site. It becomes a link labelled with its provider, so one
 * that's off in any way is no project at all.
 */
function removedProject(data: unknown): RemovedApp["project"] | undefined {
  if (!isRecord(data)) return undefined;
  const { provider, host, repository } = data;
  if (typeof repository !== "string" || !REPOSITORY.test(repository)) return undefined;
  let project: RemovedApp["project"];
  if (provider === "gitea") {
    if (typeof host !== "string" || !HOST.test(host) || (providerForHost(host)?.id ?? provider) !== provider) return undefined;
    project = { provider, host, repository };
  } else if ((provider === "github" || provider === "gitlab") && host === undefined) project = { provider, repository };
  else return undefined;
  // Whole as the launcher reads an address: the project itself, not a page of it.
  return parseRepository(`https://${hostOf(project)}/${repository}`, provider)?.repository === repository ? project : undefined;
}

/** The most the site sends of a reason (its removedAppRules.ts). */
const REASON_MAX = 500;
/** A removed app's reason as plain text: no control characters but line breaks, and no marks that turn text around. */
function removedReason(data: unknown): string | undefined {
  if (typeof data !== "string") return undefined;
  const text = data
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/(?!\n)\p{Cc}/gu, " ")
    .replace(/[^\S\n]*\n[^\S\n]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Cut by what's read as one character, so none is left half.
  return (text.length > REASON_MAX ? text.slice(0, REASON_MAX).replace(/[\ud800-\udbff]$/, "").trimEnd() : text) || undefined;
}

/** An app's address in the catalog. */
const SLUG = /^[a-z0-9]+(?:-+[a-z0-9]+)*$/;
const NAME_MAX = 200;
/**
 * The app that replaced a removed one, whole or not at all: an id, an address in the catalog, and a name of one line
 * with no marks that turn text around.
 */
function removedReplacement(data: unknown, removed: string): RemovedApp["replacement"] | undefined {
  if (!isRecord(data)) return undefined;
  const { id, slug, name } = data;
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id) || id === removed) return undefined;
  if (typeof slug !== "string" || slug.length > NAME_MAX || !SLUG.test(slug) || typeof name !== "string") return undefined;
  const shown = name.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\p{Cc}\s]+/gu, " ").trim();
  return shown && shown.length <= NAME_MAX ? { id, slug, name: shown } : undefined;
}

/** `removed` in an app's 404: undefined when it isn't there, or has nothing to show. Each part is read on its own. */
export function removedApp(data: unknown): RemovedApp | undefined {
  if (!isRecord(data) || !isRecord(data.removed) || typeof data.removed.id !== "string") return undefined;
  const project = removedProject(data.removed.project);
  const reason = removedReason(data.removed.reason);
  const replacement = removedReplacement(data.removed.replacement, data.removed.id);
  if (!project && !reason && !replacement) return undefined;
  return { id: data.removed.id, ...(project ? { project } : {}), ...(reason ? { reason } : {}), ...(replacement ? { replacement } : {}) };
}

export function expectPage<T>(data: unknown, label: string): Page<T> {
  if (!isRecord(data) || !Array.isArray(data.items)) invalid(label);
  if (data.nextCursor !== null && data.nextCursor !== undefined && typeof data.nextCursor !== "string") invalid(label);
  return data as Page<T>;
}

export function expectItems<T>(data: unknown, label: string): T[] {
  if (!isRecord(data) || !Array.isArray(data.items)) invalid(label);
  return data.items as T[];
}

export function expectFacets(data: unknown): Facets {
  if (!isRecord(data) || typeof data.total !== "number" || !Array.isArray(data.consoles)) invalid("facets");
  const { architectures, portKinds, features, sorts, vr, dualScreen, gpuApis, localPlayerBuckets, onlinePlayerBuckets, mpModes, ...rest } = data;
  // Only the ones known here: an older site says neither, and a newer one may say more.
  const known = <T extends string | number>(all: readonly T[], said: unknown) => (Array.isArray(said) ? all.filter((v) => said.includes(v)) : undefined);
  const said = {
    architectures: known(ARCHS, architectures), portKinds: known(PORT_KINDS, portKinds), features: known(FEATURES, features), sorts: known(SORTS, sorts),
    vr: known(["supported"], vr), dualScreen: known(["supported"], dualScreen),
    gpuApis: known(GPU_APIS, gpuApis), localPlayerBuckets: known(LOCAL_PLAYERS, localPlayerBuckets), onlinePlayerBuckets: known(ONLINE_PLAYERS, onlinePlayerBuckets), mpModes: known(MP_MODES, mpModes),
  };
  return { ...rest, ...Object.fromEntries(Object.entries(said).filter(([, values]) => values)) } as Facets;
}

export function expectReadme(data: unknown): Readme {
  if (!isRecord(data) || typeof data.markdown !== "string") invalid("readme");
  return data as Readme;
}

export function expectSetupFile(data: unknown): PortSetupFile {
  if (!isRecord(data) || typeof data.text !== "string" || typeof data.changedAt !== "number") invalid("setup-file");
  return data as PortSetupFile;
}

export function expectGameDetail(data: unknown): GameDetail {
  if (!isRecord(data) || !isRecord(data.game) || typeof data.game.slug !== "string" || !Array.isArray(data.entries)) invalid("game");
  return data as GameDetail;
}

export function expectSharedList(data: unknown): SharedList {
  if (!isRecord(data) || typeof data.slug !== "string" || !Array.isArray(data.items)) invalid("shared-list");
  return data as SharedList;
}

export function expectDeveloper(data: unknown): DeveloperProfile {
  if (!isRecord(data) || typeof data.key !== "string" || typeof data.name !== "string") invalid("developer");
  return data as DeveloperProfile;
}
