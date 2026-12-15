/**
 * Share your setup, on an installed app's page (share-setup.ts): the player picks the game files of theirs the app
 * needed, says where each went, and sends that to the website for Quiver staff or the app's developer to approve.
 * In the page's More menu, and asked for under the app's details once they've played a port the catalog has no easy
 * setup for. Signed in only, as the site counts each account once.
 */
import { EzShareIcon } from "@quiverlauncher/ui";
import { useEffect, useRef, useState } from "react";
import { ezOffered } from "./own-copy";
import { InfoBox } from "./info-box";
import { CircleCheck, File, Folder, FolderPlus, FilePlus, X, ShieldCheck, Send } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { fullDate } from "@quiverlauncher/ui";
import { useAccount } from "./account";
import { CharacterCount } from "./feedback";
import { Dialog } from "./library";
import { native, type CopyProgress } from "./native";
import { sizeText } from "./own-copy";
import {
  MAX_SHARED_FILES,
  SHARED_LABEL_MAX,
  SHARED_NOTE_MAX,
  asksForSetup,
  canShareSetup,
  destinationProblem,
  sharedFiles,
  sharedRow,
  type OwnSetup,
  type SharedRow,
  type SharedWay,
} from "./share-setup";
import { moveFocus } from "./spatial";
import { useLauncher, type Install } from "./store";
import { track } from "./telemetry";

/** How long after Share your setup a sign-in still opens its dialog: longer, and it was for something else. */
const SIGN_IN_WAIT = 5 * 60_000;
// Shared from the dialog: the page's line about it asks the site again.
const SHARED = "quiver-setup-shared";

/**
 * The app page's Share your setup: `start` opens a dialog with the form, `dialog`, kept outside the menu that opened
 * it. Signed out, it signs in first and the dialog opens after. `can` is false where there's nothing to share from (a
 * phone, an app not installed or not from the catalog).
 */
export function useShareSetup({ entry, install, onSignIn, focusBack }: { entry: Entry; install: Install | undefined; onSignIn: () => void; focusBack?: () => HTMLElement | null | undefined }) {
  const { config } = useLauncher();
  const { user } = useAccount();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<"shared" | "known" | null>(null);
  const [waiting, setWaiting] = useState(0);
  const os = config.os;
  const can = canShareSetup(entry, install, os);
  useEffect(() => {
    if (!waiting || !user) return;
    setWaiting(0);
    if (Date.now() - waiting < SIGN_IN_WAIT) setOpen(true);
  }, [waiting, user]);
  useEffect(() => (setOpen(false), setSent(null), setWaiting(0)), [entry.id]);
  const close = () => {
    setOpen(false);
    setSent(null);
    requestAnimationFrame(() => {
      const back = focusBack?.();
      if (back) moveFocus(back);
    });
  };
  const start = () => {
    track("setup_share_started", { signedIn: Boolean(user) });
    if (user) return setOpen(true);
    setWaiting(Date.now());
    onSignIn();
  };
  const dialog =
    open && user && install && canShareSetup(entry, install, os) ? (
      <Dialog label={ezOffered(entry, os, install) ? t`Help improve EZ setup` : t`Help create EZ setup`} className="share-setup-dialog" onClose={close}>
        {sent ? (
          <div className="detail-body">
            <Thanks known={sent === "known"} onDone={close} />
          </div>
        ) : (
          <ShareSetupForm
            entry={entry}
            install={install}
            os={os}
            onSent={(answer) => {
              setSent(answer);
              window.dispatchEvent(new Event(SHARED));
            }}
            onClose={close}
          />
        )}
      </Dialog>
    ) : null;
  return { can, start, dialog };
}

function Thanks({ known, onDone }: { known: boolean; onDone: () => void }) {
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => void (done.current && moveFocus(done.current)), []);
  return (
    <div className="correction-thanks">
      <p className="correction-sent" role="status">
        <CircleCheck size={16} aria-hidden="true" />{" "}
        {known ? <Trans>Quiver already sets this app up this way. Thanks for checking.</Trans> : <Trans>Thanks! Quiver staff or the app&apos;s developer will take a look.</Trans>}
      </p>
      {!known && (
        <p className="muted">
          <Trans>Once it&apos;s approved, Quiver sets the next player up the same way.</Trans>
        </p>
      )}
      <button ref={done} type="button" className="button" onClick={onDone}>
        <Trans comment="Closes the thanks after a setup was shared">Done</Trans>
      </button>
    </div>
  );
}

function ShareSetupForm({
  entry,
  install,
  os,
  onSent,
  onClose,
}: {
  entry: Entry;
  install: Install;
  os: "windows" | "linux" | "macos";
  onSent: (answer: "shared" | "known") => void;
  onClose: () => void;
}) {
  const { shareSetup } = useAccount();
  const [rows, setRows] = useState<SharedRow[]>([]);
  const [note, setNote] = useState("");
  const [credit, setCredit] = useState(true);
  const [reading, setReading] = useState<string | null>(null);
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const name = entry.projectName;
  useEffect(() => {
    const first = form.current?.querySelector(".share-setup-adds button");
    if (first instanceof HTMLElement) moveFocus(first);
  }, []);
  useEffect(() => {
    const unlisten = native.onCopyProgress((p) => p.id === "shared" && setProgress(p));
    return () => void unlisten.then((f) => f());
  }, []);
  const add = async (folder: boolean) => {
    setMessage("");
    const path = await native
      .pickCopy({
        id: "shared",
        label: name,
        accepted: [],
        ...(folder ? { kind: "folder" as const } : {}),
      })
      .catch(() => null);
    if (!path) return;
    if (rows.some((row) => row.path === path)) return setMessage(t`That one's already in the list.`);
    setReading(path);
    setProgress(null);
    try {
      const copy = await native.sharedCopy(install.folder, install.dir, path);
      setRows((list) => [...list, sharedRow(path, copy)]);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setReading(null);
    }
  };
  const change = (path: string, more: Partial<SharedRow>) => setRows((list) => list.map((row) => (row.path === path ? { ...row, ...more } : row)));
  const bad = rows.find((row) => row.way === "folder" && destinationProblem(row.destination));
  // A folder the game asks for can't be told from any other: Quiver needs where it goes.
  const vague = rows.find((row) => row.copy.folder && row.way === "asked");
  const full = rows.length >= MAX_SHARED_FILES;
  const percent = progress && progress.total ? Math.floor((progress.done / progress.total) * 100) : null;
  return (
    <form
      ref={form}
      className="detail-body share-setup-form"
      aria-label={ezOffered(entry, os, install) ? t`Help improve EZ setup` : t`Help create EZ setup`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!rows.length) return setMessage(t`Add the file the app needed first.`);
        if (bad) return setMessage(t`Say where ${bad.copy.name} goes in the app's folder, like roms/game.z64.`);
        if (vague) return setMessage(t`Say where the folder ${vague.copy.name} goes in the app's folder.`);
        setBusy(true);
        setMessage("");
        shareSetup({
          slug: entry.slug,
          os,
          version: install.version,
          files: sharedFiles(rows),
          ...(note.trim() ? { note: note.trim() } : {}),
          credit,
        }).then(
          (answer) => {
            track("setup_shared", { files: rows.length, answer });
            onSent(answer);
          },
          (error) => {
            setMessage(error instanceof Error ? error.message : String(error));
            setBusy(false);
          },
        );
      }}
    >
      <h2>
        <EzShareIcon size={18} /> {ezOffered(entry, os, install) ? t`Help improve EZ setup` : t`Help create EZ setup`}
      </h2>
      <p className="share-setup-intro">
        <Trans>Got {name} running with your own copy of the game? Add the files it needed and say where they went. Once it&apos;s approved, Quiver sets the next player up the same way.</Trans>
      </p>
      <p className="muted small share-setup-privacy">
        <ShieldCheck size={14} aria-hidden="true" /> <Trans>Only each file&apos;s name, size and hash are sent. The file never leaves your computer.</Trans>
      </p>
      {rows.length > 0 && (
        <ul className="share-setup-files">
          {rows.map((row) => (
            <SharedRowFields key={row.path} row={row} onChange={(more) => change(row.path, more)} onRemove={() => setRows((list) => list.filter((r) => r.path !== row.path))} />
          ))}
        </ul>
      )}
      {reading && (
        <p className="muted share-setup-reading" role="status">
          {percent === null ? t`Reading ${fileName(reading)}…` : t`Reading ${fileName(reading)}… ${percent}%`}
        </p>
      )}
      {!full && (
        <div className="update-choices share-setup-adds">
          <button type="button" className="add-choice update-choice" disabled={busy || Boolean(reading)} onClick={() => void add(false)}>
            <FilePlus size={22} aria-hidden="true" />
            <span>
              <strong>{rows.length ? <Trans>Add another file</Trans> : <Trans>Add a file</Trans>}</strong>
              <small><Trans>A ROM, disc image or other file it needed</Trans></small>
            </span>
          </button>
          <button type="button" className="add-choice update-choice" disabled={busy || Boolean(reading)} onClick={() => void add(true)}>
            <FolderPlus size={22} aria-hidden="true" />
            <span>
              <strong><Trans>Add a folder</Trans></strong>
              <small><Trans>A folder of game files it needed</Trans></small>
            </span>
          </button>
        </div>
      )}
      <label className="field">
        <Trans>Anything the next player should know? (optional)</Trans>
        <textarea
          rows={2}
          maxLength={SHARED_NOTE_MAX}
          value={note}
          aria-describedby="share-setup-count"
          placeholder={t`For example: it needs the US version, and the first start takes a minute.`}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <CharacterCount id="share-setup-count" length={note.length} limit={SHARED_NOTE_MAX} />
      <label className="share-setup-credit">
        <input type="checkbox" checked={credit} onChange={(e) => setCredit(e.target.checked)} /> <Trans>Show my account name on it once it&apos;s approved</Trans>
      </label>
      <div className="row share-setup-bar">
        <button type="button" disabled={busy} onClick={onClose}>
          <Trans>Cancel</Trans>
        </button>
        <button className="primary" disabled={busy || Boolean(reading)}>
          <Send size={16} aria-hidden="true" />
          {busy
            ? t`Sending…`
            : t({
                message: "Send to Quiver",
                comment: "Button: send the player's setup of an app to Quiver",
              })}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** One file or folder in the form: what it is, and how the game got it. */
function SharedRowFields({ row, onChange, onRemove }: { row: SharedRow; onChange: (more: Partial<SharedRow>) => void; onRemove: () => void }) {
  const { copy } = row;
  const group = `share-way-${row.path}`;
  const way = (value: SharedWay, label: string) => (
    <label>
      <input type="radio" name={group} checked={row.way === value} onChange={() => onChange({ way: value })} /> {label}
    </label>
  );
  return (
    <li className="share-setup-file">
      <div className="share-setup-file-head">
        {copy.folder ? <Folder size={16} aria-hidden="true" /> : <File size={16} aria-hidden="true" />}
        <strong>{copy.name}</strong>
        {!copy.folder && <span className="muted">{sizeText(copy.size)}</span>}
        <button type="button" className="panel-close" aria-label={t`Remove ${copy.name}`} title={t`Remove`} onClick={onRemove}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="share-setup-ways" role="radiogroup" aria-label={t`How the game got ${copy.name}`}>
        {way("folder", t`I put it in the app's folder`)}
        {way("asked", t`The game asked me for it`)}
      </div>
      {row.way === "folder" && (
        <label className="field">
          <Trans>Where in the app&apos;s folder, with the name the game wants</Trans>
          <input value={row.destination} maxLength={200} spellCheck={false} onChange={(e) => onChange({ destination: e.target.value })} />
        </label>
      )}
      <label className="field">
        <Trans>What is it? (optional)</Trans>
        <input value={row.label} maxLength={SHARED_LABEL_MAX} placeholder={t`For example: Majora's Mask (US) ROM`} onChange={(e) => onChange({ label: e.target.value })} />
      </label>
    </li>
  );
}

/**
 * Under an app's details: asks for the player's setup when the catalog has none for a port they've played, and
 * once they've shared one, says where it stands.
 */
/** Asks an app's page to open its window to help create EZ setup (App details' Create), its detail the app's id. */
export const EZ_CREATE = "quiver-ez-create";

export function ShareSetupPrompt({ entry, install, onSignIn }: { entry: Entry; install: Install | undefined; onSignIn: () => void }) {
  const { config, settings, setSettings } = useLauncher();
  const { user, ownSetup } = useAccount();
  const share = useShareSetup({ entry, install, onSignIn });
  const [own, setOwn] = useState<OwnSetup | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((r) => r + 1);
    window.addEventListener(SHARED, again);
    return () => window.removeEventListener(SHARED, again);
  }, []);
  useEffect(() => {
    if (!user || !share.can) return setOwn(null);
    let live = true;
    ownSetup(entry.slug).then((s) => live && setOwn(s));
    return () => void (live = false);
  }, [user?.id, entry.slug, share.can, round]); // eslint-disable-line react-hooks/exhaustive-deps
  // An app with EZ setup already: the same, to help improve it.
  const has = ezOffered(entry, config.os, install);
  const asks = has
    ? canShareSetup(entry, install, config.os) && Boolean(install?.lastPlayed) && !settings.shareSetupHidden?.includes(entry.id) && entry.projectType === "port"
    : asksForSetup(entry, install, config.os, settings.shareSetupHidden);
  const card = own ? (
    (() => {
      const sent = fullDate(own.sentAt);
      return (
        <InfoBox id="share-setup" icon={<EzShareIcon size={15} />} title={t({ message: "HELP CREATE EZ SETUP", comment: "Title of the box asking the player to share how they set an app up, so Quiver can add EZ setup for it" })}>
          <section className="share-setup-panel" aria-label={t`Your setup`}>
            <div className={`correction-status ${own.status === "approved" ? "done" : own.status}`}>
              <p className={own.status === "new" ? "muted" : undefined}>
                {own.status === "new"
                  ? t`You shared your setup on ${sent}. Quiver staff or the app's developer will take a look.`
                  : own.status === "approved"
                    ? t`The setup you shared on ${sent} was approved. Quiver now sets other players up the same way. Thanks!`
                    : t`The setup you shared on ${sent} wasn't used.`}
              </p>
              {own.status === "rejected" && own.reason && <blockquote className="correction-reply">{own.reason}</blockquote>}
            </div>
            {own.status === "rejected" && (
              <button type="button" className="link-button" onClick={share.start}>
                <EzShareIcon size={14} /> <Trans>Help again</Trans>
              </button>
            )}
          </section>
        </InfoBox>
      );
    })()
  ) : asks ? (
    <InfoBox
      id="share-setup"
      icon={<EzShareIcon size={15} />}
      title={has ? t({ message: "HELP IMPROVE EZ SETUP", comment: "Title of the box asking the player to share how they set up an app that has EZ setup, to improve it" }) : t({ message: "HELP CREATE EZ SETUP", comment: "Title of the box asking the player to share how they set an app up, so Quiver can add EZ setup for it" })}
    >
      <section className="share-setup-panel share-setup-prompt" aria-label={t`Share your setup`}>
        <p>
          {has
            ? t`This app has Quiver's EZ setup. Something missing, or did you set it up differently? Help improve it: share your setup, feedback and ideas with Quiver's devs.`
            : t`This app doesn't have Quiver's EZ setup yet. Got it running? Help create it: tell Quiver's devs which game files it needed and where they went, so every player after you gets set up in one click.`}
        </p>
        {/* What sharing is, in a line. */}
        <p className="muted small">{t`Sharing sends only each file's name, size and where it went. Never the files themselves.`}</p>
        <div className="row">
          <button type="button" className="button secondary small" onClick={share.start}>
            <EzShareIcon size={14} /> {has ? t`Help improve EZ setup` : t`Help create EZ setup`}
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() =>
              setSettings({
                ...settings,
                shareSetupHidden: [...(settings.shareSetupHidden ?? []), entry.id],
              })
            }
          >
            <Trans comment="Button: stop asking the player to share their setup of this app">Not now</Trans>
          </button>
        </div>
      </section>
    </InfoBox>
  ) : null;
  if (!card && !share.dialog) return null;
  return (
    <>
      {card}
      {share.dialog}
    </>
  );
}
