/**
 * The account's saved catalog filters ("Save as my default" on the website, account.tsx's CatalogDefaults) as the
 * catalog's query: Browse starts from them, and TV mode's Discover asks with them. What an older or newer site saves
 * that the launcher doesn't know is left out.
 */
import { GENRES, RELEASE_FORMATS, VERDICTS, type AppQuery, type Genre, type ProjectType, type ReleaseFormat, type Sort, type Verdict } from "@quiverlauncher/api";
import type { CatalogDefaults } from "./account";

/** The kinds of project the catalog has (App.tsx's PROJECT_TYPES names them). */
export const PROJECT_TYPE_IDS: readonly ProjectType[] = ["port", "tool", "emulator", "game"];
/** The catalog's own orders. */
export const CATALOG_SORTS = ["added", "updated", "rating", "name"] as const satisfies readonly Sort[];

/** What narrows the catalog: kinds of project, AI, Easy setup, player reports, download formats, and genres. Not its order or console. */
export const savedNarrowing = (d?: CatalogDefaults): Pick<AppQuery, "projectTypes" | "ai" | "setup" | "verdicts" | "formats" | "genres"> => {
  const projectTypes = PROJECT_TYPE_IDS.filter((type) => d?.projectTypes?.includes(type));
  const verdicts = VERDICTS.filter((v): v is Verdict => Boolean(d?.verdicts?.includes(v)));
  const formats = RELEASE_FORMATS.filter((f): f is ReleaseFormat => Boolean(d?.formats?.includes(f)));
  const genres = GENRES.filter((g): g is Genre => Boolean(d?.genres?.includes(g)));
  return {
    ...(projectTypes.length && projectTypes.length < PROJECT_TYPE_IDS.length ? { projectTypes } : {}),
    ...(d?.ai === "no-generated" || d?.ai === "no-ai" ? { ai: d.ai } : {}),
    ...(d?.setup === "easy" ? { setup: "easy" as const } : {}),
    ...(verdicts.length && verdicts.length < VERDICTS.length ? { verdicts } : {}),
    ...(formats.length && formats.length < RELEASE_FORMATS.length ? { formats } : {}),
    ...(genres.length && genres.length < GENRES.length ? { genres } : {}),
  };
};

/** The saved order, when it's one of the catalog's. */
export const savedSort = (d?: CatalogDefaults): (typeof CATALOG_SORTS)[number] | undefined => CATALOG_SORTS.find((s) => s === d?.sort);
