/**
 * The player's own pictures for an app, one for each place the catalog has
 * one. Each is an https address or a file from this computer, which the
 * launcher keeps a copy of (custom_art.rs). Only a cover's address syncs: the
 * account has the one field for it.
 */
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { convertFileSrc } from "@tauri-apps/api/core";
import { i18n } from "@quiverlauncher/i18n";
import type { Entry } from "@quiverlauncher/api";
import { resolveCachedArt, type CachedArt } from "./library-art";

export type ArtSlot = "box" | "cover" | "banner" | "icon" | "logo";
export type Pictures = Partial<Record<ArtSlot, string>>;

/** A picture kept in the launcher's data folder, by this before its file's name. */
const FILE = "file:";
const isFile = (value: string) => value.startsWith(FILE);
/** A kept picture's value, from the name custom_art.rs gave its copy. */
export const artFile = (name: string) => `${FILE}${name}`;

/** The address to show a picture from, preferring a local cached copy for `https://` URLs when available. */
export const artSrc = (value: string, cached?: CachedArt) => (isFile(value) ? convertFileSrc(value.slice(FILE.length), "quiverart") : resolveCachedArt(value, cached));

export const isArtAddress = (value: string) => /^https:\/\/\S+$/.test(value);

/** The files `pictures` use, to keep. */
export const artFiles = (pictures: (Pictures | undefined)[]) =>
  pictures.flatMap((p) => Object.values(p ?? {}).flatMap((value) => (isFile(value) ? [value.slice(FILE.length)] : [])));

type Overrides = { cover?: string; pictures?: Pictures };

/**
 * The entry with the player's pictures. A cover also shows across the app's
 * page, unless they gave that a picture of its own.
 */
export function withPictures(entry: Entry, { cover: address, pictures: own = {} }: Overrides, cached?: CachedArt): Partial<Pick<Entry, "libraryArt" | "artwork">> {
  const src = (value?: string) => (value ? artSrc(value, cached) : undefined);
  const cover = src(own.cover ?? address);
  const [box, banner, logo, icon] = [src(own.box), src(own.banner), src(own.logo), src(own.icon)];
  const art = {
    ...(cover ? { header: cover, hero: cover } : {}),
    ...(box ? { capsule: box } : {}),
    ...(banner ? { hero: banner } : {}),
    ...(logo ? { logo } : {}),
  };
  return {
    ...(Object.keys(art).length ? { libraryArt: { ...entry.libraryArt, ...art } } : {}),
    ...(icon ? { artwork: icon } : {}),
  };
}

export const ART_SLOTS: { slot: ArtSlot; label: MessageDescriptor; address: MessageDescriptor; hint: MessageDescriptor; shape: string; catalog: (entry: Entry) => string | undefined }[] = [
  { slot: "box", label: msg`Box art`, address: msg`Box art address`, hint: msg`Portrait, about 600×900. The library's cards and TV mode.`, shape: "2 / 3", catalog: (e) => e.libraryArt?.capsule },
  { slot: "cover", label: msg`Cover`, address: msg`Cover address`, hint: msg`Wide, about 920×430. The Cover view, and anywhere there's no box art.`, shape: "920 / 430", catalog: (e) => e.libraryArt?.header },
  { slot: "banner", label: msg`Banner`, address: msg`Banner address`, hint: msg`Very wide, about 1920×620. Behind the app's page and Continue playing.`, shape: "1920 / 620", catalog: (e) => e.libraryArt?.hero },
  { slot: "icon", label: msg`Icon`, address: msg`Icon address`, hint: msg`Square, about 512×512. The app's page, the Icon view and its shortcuts.`, shape: "1", catalog: (e) => e.artwork },
  { slot: "logo", label: msg`Logo`, address: msg`Logo address`, hint: msg`A transparent PNG. For its Steam shortcut.`, shape: "16 / 9", catalog: (e) => e.libraryArt?.logo },
];
const SLOTS = ART_SLOTS;

/** A kind of picture's name, where it shows and how big it is, and its shape (a CSS aspect ratio), for a choice of where a picture goes. */
export function slotWords(slot: ArtSlot) {
  const field = SLOTS.find((f) => f.slot === slot)!;
  return { label: i18n._(field.label), hint: i18n._(field.hint), shape: field.shape };
}

/** What the form holds for a picture: an address being typed, or a file's name with FILE before it. */
export type ArtValues = Record<ArtSlot, string>;

export const artValues = ({ cover, pictures = {} }: Overrides): ArtValues => ({
  box: pictures.box ?? "",
  cover: pictures.cover ?? cover ?? "",
  banner: pictures.banner ?? "",
  icon: pictures.icon ?? "",
  logo: pictures.logo ?? "",
});

/** The form's pictures to save: a cover's address apart, as it syncs. */
export function fromArtValues(values: ArtValues): Required<Pick<Overrides, "pictures">> & Pick<Overrides, "cover"> {
  const pictures: Pictures = {};
  for (const { slot } of SLOTS) {
    const value = values[slot].trim();
    if (value && !(slot === "cover" && !isFile(value))) pictures[slot] = value;
  }
  const cover = values.cover.trim();
  return { pictures, cover: cover && !isFile(cover) ? cover : undefined };
}

/** Whether every picture is an address that can be used, or a file. */
export const artValuesOk = (values: ArtValues) => Object.values(values).every((value) => !value.trim() || isFile(value) || isArtAddress(value.trim()));
