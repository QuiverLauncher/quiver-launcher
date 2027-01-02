/**
 * An installed app's Saves area (embedded inside Manage → Saves):
 * - Zone 1: Compact Save Folder strip with inline Choose folder action and collapsed uncreated region/slot folders.
 * - Zone 2: Unified Tabbed Backup Hub (This PC / Cloud / Sync folder) with primary Back up now button,
 *   cloud quota meter, scrollable bounded lists, and inline Restore confirmations.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  CircleCheck,
  Cloud,
  CloudDownload,
  CloudUpload,
  Folder,
  FolderInput,
  FolderKey,
  FolderOpen,
  FolderSearch,
  FolderSync,
  HardDrive,
  RotateCcw,
  Settings,
  Trash2,
  Undo2,
} from "lucide-react";
import { i18n } from "@lingui/core";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { sizeLabel } from "./downloads";
import { native, type SaveBackup, type SavesFolder, type SavesInfo, type SavesLook } from "./native";
import { restoreFromFolder } from "./sync-folder";
import { onSavesChanged, reportSaveWarning, savesOf, savesOnComputer } from "./saves";
import { telemetryChoice } from "./telemetry";
import { correctionOf, type SaveCorrection } from "./save-correction";
import { SaveCorrectionForm } from "./save-correction-form";
import { notConfirmedLabel, confirmFolderLabel } from "./save-folder-ask";
import { fetchCopy, lastSent, restoreBackup, sendBackup, sendConfirmed, type CloudCopy, type CloudMine } from "./cloud-saves";
import { useAccount } from "./account";
import { isLocal } from "./custom";
import { useLauncher } from "./store";
import { SETTINGS_SWITCH_CLASS } from "./settings-heading";

const NOTHING: SavesInfo = { places: [], from: "none", backups: [], keep: 10 };

type BackupTab = "local" | "cloud" | "sync";

const SAVE_ROW_CLASS =
  "save-row flex min-h-[42px] items-center gap-2.5 rounded-lg border border-line bg-bg/50 px-3 py-2 text-xs transition-colors hover:border-line-strong/80 max-[520px]:has-[.save-button.primary]:flex-wrap max-[520px]:has-[.save-button.primary]:[&_.save-main]:basis-full";
const SAVE_MAIN_CLASS = "save-main flex min-w-0 flex-1 flex-col gap-0.5";
const SAVE_BUTTON_CLASS =
  "save-button inline-flex h-7 flex-none items-center gap-1.5 rounded-md border border-line bg-field px-2.5 text-xs font-medium whitespace-nowrap text-fg transition-colors hover:enabled:border-line-strong hover:enabled:bg-field-hover hover:enabled:text-strong disabled:opacity-45";
const SAVE_BUTTON_ICON_CLASS =
  "save-button inline-flex size-7 flex-none items-center justify-center rounded-md border border-line bg-field text-muted transition-colors hover:enabled:border-danger/45 hover:enabled:bg-danger/10 hover:enabled:text-danger disabled:opacity-45";
const SAVE_BUTTON_PRIMARY_CLASS =
  "save-button primary inline-flex h-7 flex-none items-center justify-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-semibold whitespace-nowrap text-on-accent transition-colors hover:enabled:bg-accent-hover disabled:opacity-45";
const SAVE_LOOK_CLASS =
  "save-look grid gap-1.5 rounded-lg border border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] bg-field/80 px-3 py-2.5";

/** Why a backup was made, as its row says. */
function reasonLabel(reason: string) {
  if (reason === "played") return t({ message: "After playing", comment: "Why a save backup was made" });
  if (reason === "update") return t({ message: "Before an update", comment: "Why a save backup was made" });
  if (reason === "uninstall") return t({ message: "Before uninstalling", comment: "Why a save backup was made" });
  if (reason === "restore") return t({ message: "Before a restore", comment: "Why a save backup was made: it holds what was there before another backup was put back" });
  return t({ message: "Made by you", comment: "Why a save backup was made: the player pressed Back up now" });
}

/** Why a backup looks like more than saves, in words: the strongest sign. */
export function lookText(look: SavesLook) {
  if (look.reasons.includes("tooBig")) return t`This folder is too big to back up, so it likely holds more than saves, such as the game's own files.`;
  const size = sizeLabel(look.bytes);
  if (look.reasons.includes("big")) return t`The files in this app's newest backup add up to ${size} before it's zipped. Saves are usually under 1 MB, so it may hold files that aren't saves.`;
  const files = look.files;
  if (look.reasons.includes("many")) return t`This app's newest backup has ${files} files. Saves are usually a few files, so it may hold files that aren't saves.`;
  return t`This app's newest backup is mostly pictures, so it may hold screenshots or textures rather than saves.`;
}

export const SYSTEM_NAMES: Record<string, string> = { windows: "Windows", linux: "Linux", macos: "macOS", android: "Android" };

/**
 * A save place on Android, as the player would find it: a folder of the device's storage, or one inside the folder
 * they picked. The path Quiver reads it by there is its own copy's, which would tell them nothing.
 */
export function androidPlace(template: string, picked?: string | null) {
  const [root, ...rest] = template.split("/");
  const path = rest.join("/");
  if (root === "storage") return t({ message: `Device storage › ${path}`, comment: "Android: where an app's saves are, a folder in the phone's own storage. {path} is the folder, like SOH/Save" });
  const folder = picked || t({ message: "The app's own folder", comment: "Android: the folder an app offers in the file picker, before the player picked it" });
  return path ? `${folder} › ${path}` : folder;
}

export const when = (at: number) => new Date(at).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });

export function SavesTab({
  entry,
  embedded = false,
  onOpenSyncSettings,
}: {
  entry: Entry;
  embedded?: boolean;
  /** Jumps directly to Settings → Apps → Saves (Sync folder). */
  onOpenSyncSettings?: () => void;
}) {
  const { installs, catalog, settings, cloudSavesFor, cloudCatchUp, confirmSavePlaces, saveFolderSettled, client, config } = useLauncher();
  /** Android keeps an app's files from other apps: the player lets Quiver reach them here first (`info.device`). */
  const android = config.os === "android";
  const account = useAccount();
  const install = installs[entry.id];
  const known = catalog[entry.id] ?? entry;
  /** The app as Android's file picker lists it: by the app's own name, not its game's. */
  const pickName = known.projectName || known.name;
  // Named afresh only when something it's named by changes, so the tab doesn't read its backups again on every render.
  const key = JSON.stringify(install ? savesOf(entry.id, install, known) : null);
  const of = useMemo(() => (install ? savesOf(entry.id, install, known) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [info, setInfo] = useState<SavesInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<BackupTab>("local");
  const [showMissingPlaces, setShowMissingPlaces] = useState(false);
  /** The backup Restore asks about before it goes ahead. */
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; error?: true } | null>(null);
  /** What the player can tell Quiver about the suggestion the folder they just chose replaced. */
  const [correction, setCorrection] = useState<SaveCorrection | null>(null);
  useEffect(() => setCorrection(null), [entry.id]);
  const failed = (e: unknown) => setSaid({ text: String(e), error: true });
  /** The account's copies of this app's saves; null signed out, or while the account can't be reached. */
  const [cloud, setCloud] = useState<CloudMine | null>(null);
  /** The cloud copy Restore asks about. */
  const [askingCloud, setAskingCloud] = useState<string | null>(null);
  /** What the cloud part says after something was done there. */
  const [cloudSaid, setCloudSaid] = useState<{ text: string; error?: true } | null>(null);
  const api = cloudSavesFor(entry.id);
  /** The player's sync folder, and its backups of this app (sync-folder.ts); null while they're read. */
  const folder = savesOnComputer(config.os) ? settings.syncFolder : undefined;
  const [kept, setKept] = useState<SavesFolder | null>(null);
  /** The folder's backup Restore asks about. */
  const [askingKept, setAskingKept] = useState<string | null>(null);
  const [keptSaid, setKeptSaid] = useState<{ text: string; error?: true } | null>(null);
  /** Shows the player a folder a backup names that this computer hasn't kept the app's saves in, before anything goes there. */
  const confirm = confirmSavePlaces(known.projectName);

  const load = useCallback(() => {
    if (!of) return;
    native.savesInfo(of).then((i) => setInfo(i ?? NOTHING), failed);
    if (api)
      api.mine(entry.id).then(setCloud, () => setCloud(null));
    else setCloud(null);
    if (folder) native.savesFolderState(of, folder).then(setKept, () => setKept(null));
    else setKept(null);
  }, [of, Boolean(api), entry.id, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
    return onSavesChanged((id) => id === entry.id && load());
  }, [load, entry.id]);
  // A backup made meanwhile (after playing, say) answers "No saves found yet" and the like: what went wrong is past.
  const backups = info?.backups.length;
  useEffect(() => setSaid((now) => (now?.error ? null : now)), [backups]);
  if (!of || !info) return null;

  /** One thing at a time: its buttons wait, and what it says replaces the last message. */
  const run = (work: () => Promise<string | null>) => {
    setBusy(true);
    setSaid(null);
    setCloudSaid(null);
    setAsking(null);
    setAskingCloud(null);
    setAskingKept(null);
    setKeptSaid(null);
    work()
      .then((text) => text && setSaid({ text }), failed)
      .finally(() => (setBusy(false), load()));
  };
  const cloudOn = Boolean(api && cloud?.on && cloud.allowed && !info.cloudOff);
  const backUp = () =>
    run(async () => {
      const made = await native.savesBackup(of, "manual");
      // Sent to the account too unless a flagged auto-found folder is waiting for the player to confirm it.
      if (made && api && cloudOn) {
        const state = await native.savesCloud(of).catch(() => null);
        if (!state?.hold) await sendBackup(of, entry.id, made, { api, native, manual: true });
      }
      // And kept in the sync folder; how that went shows in its part.
      if (made && folder && !made.unconfirmed) await native.savesFolderPut(of, folder, made.name).catch((e) => setKeptSaid({ text: String(e), error: true }));
      return made ? t({ message: "Backed up.", comment: "Said after a save backup was made" }) : t`Nothing changed since the last backup.`;
    });
  /** Something done with the account's copies: what it says goes in the cloud part. */
  const runCloud = (work: () => Promise<string | null>) =>
    run(() =>
      work().then(
        (text) => (text && setCloudSaid({ text }), null),
        (e) => (setCloudSaid({ text: typeof e === "string" ? e : t`Couldn't reach your cloud saves. Check your connection and try again.`, error: true }), null),
      ),
    );
  const restoreCloud = (copy: CloudCopy) =>
    runCloud(async () => {
      if (!api) return null;
      if (!(await fetchCopy(of, copy, { api, native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });
  const removeCloud = (copy: CloudCopy) =>
    runCloud(async () => {
      await api?.remove({ id: copy.id });
      cloudCatchUp();
      return null;
    });
  const setCloudOff = (off: boolean) =>
    runCloud(async () => {
      await native.savesCloudOff(of, off);
      return null;
    });
  /** Sends the newest backup now: after switching cloud saves on, or once there's room again. */
  const sendNewest = () =>
    runCloud(async () => {
      const newest = info.backups.find((b) => b.reason !== "restore") ?? info.backups[0];
      if (!api || !newest) return null;
      const how = await sendBackup(of, entry.id, newest, { api, native, manual: true });
      return how === "sent" ? t`Sent to your cloud saves.` : null;
    });
  /** Something done with the sync folder's backups: what it says goes in its part. */
  const runKept = (work: () => Promise<string | null>) =>
    run(() =>
      work().then(
        (text) => (text && setKeptSaid({ text }), null),
        (e) => (setKeptSaid({ text: String(e), error: true }), null),
      ),
    );
  const restoreKept = (backup: SaveBackup) =>
    runKept(async () => {
      if (!folder || !(await restoreFromFolder(of, folder, backup, { native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });
  /** Copies the newest backup in now: after choosing the folder, or once its drive is back. */
  const putNewest = () =>
    runKept(async () => {
      const newest = info.backups.find((b) => b.reason !== "restore") ?? info.backups[0];
      if (!folder || !newest) return null;
      await native.savesFolderPut(of, folder, newest.name);
      return t`Copied to your sync folder.`;
    });
  const restore = (backup: SaveBackup) =>
    run(async () => {
      if (!(await restoreBackup(of, backup.name, { native, confirm }))) return null;
      return t({ message: "Restored.", comment: "Said after a save backup was put back" });
    });
  const remove = (backup: SaveBackup) =>
    run(async () => {
      await native.savesRemove(of.id, backup.name);
      return null;
    });
  /** Android: the folder is picked in Android's own file picker, which an app can offer its files in. */
  const pick = () =>
    run(async () => {
      await native.savesPick(of).catch((e) => {
        if (e !== "cancelled") throw e;
      });
      return null;
    });
  const allowFiles = () =>
    run(async () => {
      await native.savesFilesAsk(of);
      return null;
    });
  const choose = () =>
    run(async () => {
      const path = await native.pickFolder(t`Choose where this app saves`, info.from === "you" ? info.places.find((p) => p.exists)?.path : undefined, install ? [install.folder, install.dir] : undefined);
      if (!path) return null;
      setCorrection(correctionOf(entry.id, known, await native.savesChoose(of, path), config.os));
      // Where Quiver asks first, this is the player's answer: the saves go where backups go.
      if (settings.askSaveFolder) await saveFolderSettled(entry.id);
      return null;
    });
  /** "Use this folder": the places as they're shown here, and no others. */
  const confirmFolder = () =>
    run(async () => {
      const now = await native.savesConfirm(of, info.places.map((p) => p.template));
      if (!now?.waiting) await saveFolderSettled(entry.id);
      return null;
    });
  /** The player says the places hold their saves: the note goes, staff are told, and any held cloud upload goes up. */
  const fine = () =>
    run(async () => {
      await native.savesFine(of);
      if (known.slug && !isLocal(entry.id) && telemetryChoice().enabled && savesOnComputer(config.os))
        void reportSaveWarning(of, known, { warning: native.savesWarning, warned: native.savesWarned, send: (app, report) => client.saveWarning(app, report) }).catch(() => {});
      // Never over another computer's newer copy: Play asks about that one.
      if (api && cloudOn) await sendConfirmed(of, known, { api, native });
      return null;
    });
  const unchoose = () =>
    run(async () => {
      await native.savesChoose(of);
      setCorrection(null);
      return null;
    });
  /**
   * Whether the player says if this app's saves load on any system: only when the catalog doesn't say (yes or no), and
   * cloud saves or a sync folder could bring them a copy made on another system.
   */
  const asksAnywhere = !android && known.launcher?.saves?.crossPlatform === undefined && (cloudOn || Boolean(folder));
  const setAnywhere = (anywhere: boolean) =>
    run(async () => {
      await native.savesAnywhere(of, anywhere);
      return null;
    });

  const keep = info.keep;
  const source =
    info.from === "you"
      ? // By the player, or by a move to another listing, which keeps the folders the saves were in (saves_move.rs).
        t`Chosen for this app.`
      : info.from === "catalog"
        ? t`From Quiver's catalog.`
        : info.from === "found"
          ? t`Quiver saw the app save here.`
          : android
            ? t`Quiver doesn't know where this app saves yet. Choose its save folder, if the app offers one.`
            : t`Quiver doesn't know where this app saves yet. Play it once, or choose the folder.`;

  // Separate existing save locations from uncreated region/slot folders so uncreated paths don't bloat the card.
  const existingPlaces = android ? info.places : info.places.filter((p) => p.exists);
  const missingPlaces = android ? [] : info.places.filter((p) => !p.exists);
  const inlinePlaces = existingPlaces.length > 0 ? existingPlaces : missingPlaces.slice(0, 1);
  const collapsedMissing = existingPlaces.length > 0 ? missingPlaces : missingPlaces.slice(1);

  const cloudWhy =
    isLocal(entry.id) || !known.slug
      ? android
        ? t`Cloud saves are for apps from Quiver's catalog. This app's backups stay on this device.`
        : t`Cloud saves are for apps from Quiver's catalog. This app's backups stay on this computer.`
      : !account.user
        ? android
          ? t`Sign in to keep your saves with your Quiver account, so they follow you to another device.`
          : t`Sign in to keep your saves with your Quiver account, so they follow you to another computer.`
        : settings.cloudSavesOff
          ? android
            ? t`Cloud saves are switched off in Settings. Backups stay on this device.`
            : t`Cloud saves are switched off in Settings. Backups stay on this computer.`
          : !cloud
            ? android
              ? t`Couldn't reach your cloud saves. Backups stay on this device for now.`
              : t`Couldn't reach your cloud saves. Backups stay on this computer for now.`
            : cloud.why === "paused"
              ? android
                ? t`Cloud saves are paused for now, so nothing new is being sent. Backups stay on this device.`
                : t`Cloud saves are paused for now, so nothing new is being sent. Backups stay on this computer.`
              : cloud.why === "suspended"
                ? android
                  ? t`Quiver has stopped this account adding to its cloud saves. Backups stay on this device.`
                  : t`Quiver has stopped this account adding to its cloud saves. Backups stay on this computer.`
                : !cloud.on
                  ? android
                    ? t`Cloud saves aren't available yet. Backups stay on this device.`
                    : t`Cloud saves aren't available yet. Backups stay on this computer.`
                  : !cloud.allowed
                    ? android
                      ? t`Quiver has switched cloud saves off for this app. Its backups stay on this device.`
                      : t`Quiver has switched cloud saves off for this app. Its backups stay on this computer.`
                    : null;

  /** Renders the active Cloud tab content. */
  function renderCloudTab() {
    if (cloudWhy || !cloud) {
      return (
        <div className="cloud-saves rounded-lg border border-line bg-bg/40 px-3.5 py-3">
          <p className="muted save-source m-0 text-xs leading-relaxed text-muted">{cloudWhy}</p>
        </div>
      );
    }
    const used = sizeLabel(cloud.used);
    const limit = sizeLabel(cloud.limit);
    const keep = cloud.keep;
    const max = sizeLabel(cloud.maxCopy);
    const pct = cloud.limit > 0 ? Math.min(100, Math.round((cloud.used / cloud.limit) * 100)) : 0;
    const sent = lastSent(entry.id);
    const newest = info!.backups.find((b) => b.reason !== "restore") ?? info!.backups[0];
    const unsent = !info!.cloudOff && newest && !newest.unconfirmed && !cloud.copies.some((c) => c.hash === newest.hash);
    return (
      <div className="cloud-saves flex flex-col gap-2.5">
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-bg/45 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="toggle flex cursor-pointer items-center gap-2 text-xs font-medium text-fg">
              <input
                type="checkbox"
                className={SETTINGS_SWITCH_CLASS}
                checked={!info!.cloudOff}
                disabled={busy}
                onChange={(e) => setCloudOff(!e.target.checked)}
              />
              <Trans>Keep this app&apos;s saves with my Quiver account</Trans>
            </label>
            <span className="text-[11px] font-medium tabular-nums text-muted">
              {used} / {limit}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-field">
              <div
                className={`h-full rounded-full transition-all ${pct >= 90 ? "bg-danger" : "bg-accent"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] text-muted">
              <Trans>Keeps newest {keep}</Trans>
            </span>
          </div>
        </div>

        {!info!.cloudOff && sent === "full" && (
          <p className="save-said error m-0 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-[var(--red-text)]" role="status">
            {android
              ? t`Your cloud saves are full (${limit}). The newest backup is on this device only. Remove copies here or from another app to make room.`
              : t`Your cloud saves are full (${limit}). The newest backup is on this computer only. Remove copies here or from another app to make room.`}
          </p>
        )}
        {!info!.cloudOff && sent === "big" && (
          <p className="save-said error m-0 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-[var(--red-text)]" role="status">
            {android
              ? t`These saves are too big for cloud saves (${max}). They're backed up on this device only.`
              : t`These saves are too big for cloud saves (${max}). They're backed up on this computer only.`}
          </p>
        )}
        {!info!.cloudOff && info!.waiting && (
          <p className="save-said m-0 rounded-lg border border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] bg-field/80 px-3 py-2 text-xs text-fg" role="status">
            <Trans>Nothing is sent here until you confirm this app&apos;s save folder above.</Trans>
          </p>
        )}
        {!info!.cloudOff && !info!.waiting && info!.paused && !info!.look?.reasons.includes("tooBig") && (
          <p className="save-said m-0 rounded-lg border border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] bg-field/80 px-3 py-2 text-xs text-fg" role="status">
            <Trans>Automatic cloud uploads are paused for this app until you confirm “These are my saves” above or choose its save folder.</Trans>
          </p>
        )}
        {unsent && sent !== "big" && (
          <button
            type="button"
            className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-accent/35 bg-accent-soft px-3 text-xs font-semibold text-accent transition-colors hover:enabled:bg-accent hover:enabled:text-on-accent disabled:opacity-45"
            disabled={busy}
            onClick={sendNewest}
          >
            <CloudUpload size={14} aria-hidden="true" />
            <Trans>Send the newest backup now</Trans>
          </button>
        )}
        {cloudSaid && (
          <p className={cloudSaid.error ? "save-said error m-0 text-xs text-[var(--red-text)]" : "save-said m-0 text-xs text-accent"} role={cloudSaid.error ? "alert" : "status"}>
            {cloudSaid.text}
          </p>
        )}

        {cloud.copies.length > 0 ? (
          <div className="flex max-h-[260px] flex-col gap-1.5 overflow-y-auto pr-0.5">
            {cloud.copies.map((copy) => {
              const files = plural(copy.files, { one: "# file", other: "# files" });
              const version = copy.version ?? "";
              const device = copy.device;
              const confirming = askingCloud === copy.id;
              return (
                <div className={`${SAVE_ROW_CLASS} cloud-row${confirming ? " max-[520px]:flex-wrap" : ""}`} key={copy.id}>
                  <span className={`${SAVE_MAIN_CLASS}${confirming ? " max-[520px]:basis-full" : ""}`}>
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold text-strong">
                      <span>{when(copy.madeAt)}</span>
                      <span className="rounded bg-field px-1.5 py-px text-[10px] font-medium text-text-2">
                        {device} · {SYSTEM_NAMES[copy.os] ?? copy.os}
                      </span>
                    </span>
                    <span className="save-note text-[11px] text-muted">
                      {[files, sizeLabel(copy.size), version && t({ message: `Version ${version}`, comment: "The app's version when a save backup was made" })]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {confirming && (
                      <span className="save-note text-[11px] font-medium text-accent">
                        <Trans>Restore this copy? Your saves now are backed up first.</Trans>
                      </span>
                    )}
                  </span>
                  {confirming ? (
                    <>
                      <button type="button" className={SAVE_BUTTON_PRIMARY_CLASS} disabled={busy} onClick={() => restoreCloud(copy)}>
                        <Trans>Restore</Trans>
                      </button>
                      <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAskingCloud(null)}>
                        <Trans>Cancel</Trans>
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAskingCloud(copy.id)}>
                        <CloudDownload size={13} aria-hidden="true" /> <Trans>Restore</Trans>
                      </button>
                      <button type="button" className={SAVE_BUTTON_ICON_CLASS} disabled={busy} aria-label={t`Remove this copy from your account`} title={t`Remove`} onClick={() => removeCloud(copy)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted save-source m-0 py-2 text-xs text-muted">
            <Trans>Nothing in your account for this app yet.</Trans>
          </p>
        )}
      </div>
    );
  }

  /** Renders the active Sync folder tab content (desktop only). */
  function renderSyncTab() {
    if (!folder) {
      return (
        <div className="sync-saves flex flex-col gap-2.5 rounded-lg border border-line bg-bg/40 px-3.5 py-3">
          <p className="muted save-source m-0 text-xs leading-relaxed text-muted">
            <Trans>
              Backups can also go in a folder of your own, such as one in Dropbox, OneDrive or Syncthing, so your saves follow you to your other computers without an account.
            </Trans>
          </p>
          {onOpenSyncSettings && (
            <button
              type="button"
              onClick={onOpenSyncSettings}
              className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-line-strong bg-field px-3 text-xs font-semibold text-strong transition-colors hover:border-muted hover:bg-field-hover"
            >
              <Settings size={13} aria-hidden="true" />
              <Trans>Choose sync folder in Settings</Trans>
            </button>
          )}
        </div>
      );
    }
    if (!kept) return null;
    const newest = info!.backups.find((b) => b.reason !== "restore") ?? info!.backups[0];
    const missing = kept.there && newest && !newest.unconfirmed && !kept.copies.some((c) => c.hash === newest.hash);
    return (
      <div className="sync-saves flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg/45 px-3 py-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 text-text-2">
            <FolderSync size={13} className="shrink-0 text-muted" aria-hidden="true" />
            <span className="truncate font-mono text-[11px]" title={folder}>
              {folder}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-2 text-[11px] text-muted">
            <span>
              <Trans>Keeps newest 5</Trans>
            </span>
            {onOpenSyncSettings && (
              <button
                type="button"
                onClick={onOpenSyncSettings}
                className="font-medium text-accent hover:underline"
              >
                <Trans>Change</Trans>
              </button>
            )}
          </span>
        </div>

        {!kept.there && (
          <p className="save-said error m-0 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-[var(--red-text)]" role="status">
            <Trans>Quiver can&apos;t find this folder right now. If it&apos;s on a drive, plug it in. Backups carry on on this computer.</Trans>
          </p>
        )}
        {info!.waiting && (
          <p className="save-said m-0 rounded-lg border border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] bg-field/80 px-3 py-2 text-xs text-fg" role="status">
            <Trans>Nothing is sent here until you confirm this app&apos;s save folder above.</Trans>
          </p>
        )}
        {missing && (
          <button
            type="button"
            className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-accent/35 bg-accent-soft px-3 text-xs font-semibold text-accent transition-colors hover:enabled:bg-accent hover:enabled:text-on-accent disabled:opacity-45"
            disabled={busy}
            onClick={putNewest}
          >
            <FolderInput size={14} aria-hidden="true" />
            <Trans>Copy the newest backup there now</Trans>
          </button>
        )}
        {keptSaid && (
          <p className={keptSaid.error ? "save-said error m-0 text-xs text-[var(--red-text)]" : "save-said m-0 text-xs text-accent"} role={keptSaid.error ? "alert" : "status"}>
            {keptSaid.text}
          </p>
        )}

        {kept.copies.length > 0 ? (
          <div className="flex max-h-[260px] flex-col gap-1.5 overflow-y-auto pr-0.5">
            {kept.copies.map((copy) => {
              const files = plural(copy.files, { one: "# file", other: "# files" });
              const version = copy.version ?? "";
              const device = copy.device;
              const confirming = askingKept === copy.name;
              const isCurrent = copy.hash === kept.hash;
              return (
                <div className={`${SAVE_ROW_CLASS} cloud-row${confirming ? " max-[520px]:flex-wrap" : ""}`} key={copy.name}>
                  <span className={`${SAVE_MAIN_CLASS}${confirming ? " max-[520px]:basis-full" : ""}`}>
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold text-strong">
                      <span>{when(copy.at)}</span>
                      <span className="rounded bg-field px-1.5 py-px text-[10px] font-medium text-text-2">
                        {device} · {SYSTEM_NAMES[copy.os] ?? copy.os}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-accent-soft px-1.5 py-px text-[10px] font-semibold text-accent">
                          <Trans>Current</Trans>
                        </span>
                      )}
                    </span>
                    <span className="save-note text-[11px] text-muted">
                      {[files, sizeLabel(copy.size), version && t({ message: `Version ${version}`, comment: "The app's version when a save backup was made" })]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {confirming && (
                      <span className="save-note text-[11px] font-medium text-accent">
                        <Trans>Restore this backup? Your saves now are backed up first.</Trans>
                      </span>
                    )}
                  </span>
                  {confirming ? (
                    <>
                      <button type="button" className={SAVE_BUTTON_PRIMARY_CLASS} disabled={busy} onClick={() => restoreKept(copy)}>
                        <Trans>Restore</Trans>
                      </button>
                      <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAskingKept(null)}>
                        <Trans>Cancel</Trans>
                      </button>
                    </>
                  ) : (
                    <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAskingKept(copy.name)}>
                      <RotateCcw size={13} aria-hidden="true" /> <Trans>Restore</Trans>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : kept.there ? (
          <p className="muted save-source m-0 py-2 text-xs text-muted">
            <Trans>Nothing in your sync folder for this app yet.</Trans>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <section
      className={embedded ? "saves-panel flex flex-col gap-3.5" : "saves-panel flex flex-col gap-4 rounded-xl border border-line bg-panel p-5"}
      aria-label={t({ message: "Saves", comment: "Tab of an installed app's page: its save backups" })}
    >
      {/* ZONE 1: Compact Save Location Strip */}
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-strong">
              <Folder size={13} className="text-muted" aria-hidden="true" />
              <Trans>Save folder</Trans>
            </span>
            {info.places.length > 0 && <span className="save-source text-[11px] text-muted">{source}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {info.from === "you" && (
              <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={unchoose}>
                <Undo2 size={12} aria-hidden="true" />
                {android ? <Trans>Stop using this folder</Trans> : <Trans>Use Quiver&apos;s choice</Trans>}
              </button>
            )}
            <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={android ? pick : choose}>
              <FolderSearch size={12} aria-hidden="true" />
              {android ? <Trans>Choose save folder</Trans> : <Trans>Choose folder</Trans>}
            </button>
          </div>
        </div>

        {info.places.length === 0 && <p className="muted save-source m-0 text-xs text-muted">{source}</p>}

        {inlinePlaces.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {inlinePlaces.map((place) => (
              <div className={SAVE_ROW_CLASS} key={place.template}>
                <span className={SAVE_MAIN_CLASS}>
                  <span className="flex items-center gap-2">
                    {!android && (
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${place.exists ? "bg-green" : "bg-muted/50"}`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="save-path font-mono text-[11.5px] text-fg [overflow-wrap:anywhere]">
                      {android ? androidPlace(place.template, info.device?.picked) : place.path || place.template}
                    </span>
                  </span>
                  {!place.exists && !android && (
                    <span className="save-note pl-3.5 text-[11px] text-muted">
                      <Trans>Not there yet. It&apos;s made when the app first saves.</Trans>
                    </span>
                  )}
                </span>
                {place.exists && !android && (
                  <button type="button" className={SAVE_BUTTON_CLASS} onClick={() => void native.savesOpen(of, place.template).catch(failed)}>
                    <FolderOpen size={13} aria-hidden="true" /> <Trans>Open folder</Trans>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {correction && info.from === "you" && (
          <div className={SAVE_LOOK_CLASS}>
            <SaveCorrectionForm correction={correction} close={() => setCorrection(null)} buttonClass={`${SAVE_BUTTON_CLASS} w-fit`} />
          </div>
        )}

        {collapsedMissing.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              aria-expanded={showMissingPlaces}
              onClick={() => setShowMissingPlaces((v) => !v)}
              className="inline-flex w-fit items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-strong"
            >
              <ChevronDown size={12} className={`transition-transform ${showMissingPlaces ? "rotate-180" : ""}`} aria-hidden="true" />
              <span>
                {plural(collapsedMissing.length, {
                  one: "# other folder not created yet",
                  other: "# other folders not created yet",
                })}
              </span>
            </button>
            {showMissingPlaces &&
              collapsedMissing.map((place) => (
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-line bg-bg/30 px-3 py-1.5 text-xs" key={place.template}>
                  <span className={SAVE_MAIN_CLASS}>
                    <span className="save-path font-mono text-[11px] text-muted [overflow-wrap:anywhere]">
                      {place.path || place.template}
                    </span>
                    <span className="text-[10.5px] text-muted/80">
                      <Trans>Not there yet. It&apos;s made when the app first saves.</Trans>
                    </span>
                  </span>
                </div>
              ))}
          </div>
        )}

        {info.device?.needsFiles && (
          <div className={SAVE_LOOK_CLASS} role="note">
            <p className="save-said m-0 text-xs">
              <Trans>Quiver needs your OK to read this folder. Android calls it “All files access”. Quiver only uses it for your apps&apos; save folders.</Trans>
            </p>
            <button type="button" className={`${SAVE_BUTTON_CLASS} w-fit`} disabled={busy} onClick={allowFiles}>
              <FolderKey size={13} aria-hidden="true" /> <Trans>Allow in Android settings</Trans>
            </button>
          </div>
        )}
        {info.device?.needsPick && (
          <div className={SAVE_LOOK_CLASS} role="note">
            <p className="save-said m-0 text-xs">
              <Trans>Android only lets Quiver back up this app&apos;s saves after you pick its folder once. Just pick the app&apos;s folder. Quiver finds the saves inside it.</Trans>
            </p>
            <ol className="save-said save-steps mt-1 mb-0 grid list-decimal gap-0.5 pl-5 text-xs">
              <li><Trans>Tap Choose save folder.</Trans></li>
              <li><Trans>Tap ☰ at the top left.</Trans></li>
              <li>{t({ message: `Tap ${pickName}.`, comment: "Android file picker step. {pickName} is the app's name as the picker's side menu lists it, like Dusklight" })}</li>
              <li><Trans>Tap “Use this folder” straight away, without opening any folder.</Trans></li>
            </ol>
          </div>
        )}
        {android && info.from === "none" && (
          <p className="save-note m-0 text-xs text-muted">
            <Trans>Android keeps each app&apos;s files to itself. Some apps offer their folder in Android&apos;s file picker: open its menu and look for the app&apos;s name. If it isn&apos;t there, Quiver can&apos;t back up this app&apos;s saves yet.</Trans>
          </p>
        )}
        {info.waiting && (
          <div className={SAVE_LOOK_CLASS} role="note" aria-label={t`Waiting for you to confirm`}>
            <p className="m-0 text-xs font-semibold text-strong">
              <Trans>Waiting for you to confirm</Trans>
            </p>
            <p className="save-said m-0 text-xs">
              <Trans>Is this where the app saves? Until you confirm, backups stay on this computer and aren&apos;t sent to your cloud saves or sync folder.</Trans>
            </p>
            <button type="button" className={`${SAVE_BUTTON_CLASS} mt-1 w-fit`} disabled={busy} onClick={confirmFolder}>
              <CircleCheck size={13} aria-hidden="true" /> {confirmFolderLabel(info.places.length)}
            </button>
          </div>
        )}
        {info.look && (
          <div className={SAVE_LOOK_CLASS} role="note" aria-label={t`These may not be only saves`}>
            <p className="save-said m-0 text-xs">{lookText(info.look)}</p>
            <p className="save-note m-0 text-[11px] text-muted">
              {android ? <Trans>If the app saves somewhere else, choose that folder.</Trans> : <Trans>Open the folder to check. If the app saves somewhere else, choose that folder.</Trans>}
            </p>
            {!info.look.reasons.includes("tooBig") && (
              <button type="button" className={`${SAVE_BUTTON_CLASS} mt-1 w-fit`} disabled={busy} onClick={fine}>
                <CircleCheck size={13} aria-hidden="true" /> <Trans>These are my saves</Trans>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ZONE 2: Unified Tabbed Backup Hub */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-line bg-bg/60 p-0.5"
            role="tablist"
            aria-label={t`Backup sources`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "local"}
              onClick={() => setActiveTab("local")}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                activeTab === "local" ? "bg-panel text-strong shadow-xs" : "text-muted hover:text-strong"
              }`}
            >
              <HardDrive size={12} aria-hidden="true" />
              <span>{android ? <Trans>This device</Trans> : <Trans>This PC</Trans>}</span>
              <span className="rounded-full bg-field px-1.5 py-px text-[10px] font-medium tabular-nums text-muted">
                {info.backups.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cloud"}
              onClick={() => setActiveTab("cloud")}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                activeTab === "cloud" ? "bg-panel text-strong shadow-xs" : "text-muted hover:text-strong"
              }`}
            >
              <Cloud size={12} aria-hidden="true" />
              <span>
                <Trans>Cloud</Trans>
              </span>
              {cloudOn && <span className="size-1.5 rounded-full bg-green" aria-hidden="true" />}
              {cloud && !cloudWhy && (
                <span className="rounded-full bg-field px-1.5 py-px text-[10px] font-medium tabular-nums text-muted">
                  {cloud.copies.length}
                </span>
              )}
            </button>
            {!android && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "sync"}
                onClick={() => setActiveTab("sync")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                  activeTab === "sync" ? "bg-panel text-strong shadow-xs" : "text-muted hover:text-strong"
                }`}
              >
                <FolderSync size={12} aria-hidden="true" />
                <span>
                  <Trans>Sync folder</Trans>
                </span>
                {folder && kept && (
                  <span className="rounded-full bg-field px-1.5 py-px text-[10px] font-medium tabular-nums text-muted">
                    {kept.copies.length}
                  </span>
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={backUp}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover disabled:opacity-45"
          >
            <Archive size={13} aria-hidden="true" />
            <Trans>Back up now</Trans>
          </button>
        </div>

        {said && (
          <p
            className={
              said.error
                ? "save-said error m-0 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-[var(--red-text)]"
                : "save-said m-0 rounded-lg border border-accent/30 bg-accent-soft/60 px-3 py-1.5 text-xs font-medium text-strong"
            }
            role={said.error ? "alert" : "status"}
          >
            {said.text}
          </p>
        )}

        {activeTab === "local" && (
          <div className="flex flex-col gap-2">
            <p className="muted save-source m-0 text-[11.5px] text-muted">
              {android ? (
                <Trans>Auto-backed up after playing, before updates and uninstalling · Keeps newest {keep} on this device.</Trans>
              ) : (
                <Trans>Auto-backed up after playing, before updates and uninstalling · Keeps newest {keep} on this computer.</Trans>
              )}
            </p>
            {info.backups.length > 0 ? (
              <div className="flex max-h-[260px] flex-col gap-1.5 overflow-y-auto pr-0.5">
                {info.backups.map((backup, idx) => {
                  const files = plural(backup.files, { one: "# file", other: "# files" });
                  const version = backup.version ?? "";
                  const confirming = asking === backup.name;
                  return (
                    <div className={`${SAVE_ROW_CLASS}${confirming ? " max-[520px]:flex-wrap" : ""}`} key={backup.name}>
                      <span className={`${SAVE_MAIN_CLASS}${confirming ? " max-[520px]:basis-full" : ""}`}>
                        <span className="flex flex-wrap items-center gap-1.5 font-semibold text-strong">
                          <span>{when(backup.at)}</span>
                          {idx === 0 && (
                            <span className="rounded bg-accent-soft px-1.5 py-px text-[10px] font-semibold text-accent">
                              <Trans>Latest</Trans>
                            </span>
                          )}
                        </span>
                        <span className="save-note text-[11px] text-muted">
                          {[
                            reasonLabel(backup.reason),
                            files,
                            sizeLabel(backup.size),
                            version && t({ message: `Version ${version}`, comment: "The app's version when a save backup was made" }),
                            backup.unconfirmed && notConfirmedLabel(),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {confirming && (
                          <span className="save-note text-[11px] font-medium text-accent">
                            <Trans>Restore this backup? Your saves now are backed up first.</Trans>
                          </span>
                        )}
                      </span>
                      {confirming ? (
                        <>
                          <button type="button" className={SAVE_BUTTON_PRIMARY_CLASS} disabled={busy} onClick={() => restore(backup)}>
                            <Trans>Restore</Trans>
                          </button>
                          <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAsking(null)}>
                            <Trans>Cancel</Trans>
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" className={SAVE_BUTTON_CLASS} disabled={busy} onClick={() => setAsking(backup.name)}>
                            <RotateCcw size={13} aria-hidden="true" /> <Trans>Restore</Trans>
                          </button>
                          <button type="button" className={SAVE_BUTTON_ICON_CLASS} disabled={busy} aria-label={t`Remove this backup`} title={t`Remove`} onClick={() => remove(backup)}>
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted save-source m-0 py-2 text-xs text-muted">
                <Trans>No backups yet.</Trans>
              </p>
            )}
          </div>
        )}

        {activeTab === "cloud" && renderCloudTab()}
        {activeTab === "sync" && !android && renderSyncTab()}
      </div>

      {/* ZONE 3: Cross-platform compatibility toggle (only shown when relevant) */}
      {asksAnywhere && (
        <div className="saves-anywhere flex flex-col gap-1 border-t border-line pt-2.5">
          <label className="toggle flex cursor-pointer items-center gap-2 text-xs font-medium text-fg">
            <input
              type="checkbox"
              className={SETTINGS_SWITCH_CLASS}
              checked={Boolean(info.anywhere)}
              disabled={busy}
              onChange={(e) => setAnywhere(e.target.checked)}
            />
            <Trans>These saves work on my other systems too</Trans>
          </label>
          <p className="muted save-source m-0 text-[11px] text-muted">
            <Trans>
              Before you play, Quiver also uses saves from your other computers, even ones on Windows, Linux or macOS. Only turn this on if the game uses the same save files on each.
            </Trans>
          </p>
        </div>
      )}
    </section>
  );
}
