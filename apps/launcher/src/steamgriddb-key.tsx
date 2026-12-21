/**
 * Settings → Integration: the player's own SteamGridDB API key (BYOK).
 * Stored locally in the computer's keychain/secrets store and sent only to steamgriddb.com
 * when searching for custom artwork.
 */
import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { SETTINGS_SECTION_CLASS, SettingsHeading } from "./settings-heading";
import { native } from "./native";
import { useLauncher } from "./store";

export const STEAMGRIDDB_API_KEY_URL = "https://www.steamgriddb.com/profile/preferences/api";

export function SteamGridDbKeySetting() {
  const { steamGridDbKey, saveSteamGridDbKey } = useLauncher();
  const saved = steamGridDbKey ?? "";
  const [draft, setDraft] = useState(saved);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  async function save(key: string) {
    setMessage(null);
    const trimmed = key.trim();
    if (trimmed) {
      setChecking(true);
      try {
        await native.sgdbSearch(trimmed, "Zelda");
      } catch (e) {
        setChecking(false);
        const text = String(e);
        if (/didn't accept|401|403/i.test(text)) {
          return setMessage({
            text: t`SteamGridDB didn't accept that API key, so it wasn't saved. Check that you copied all of it.`,
            error: true,
          });
        }
        // Network offline: still allow saving so the player isn't blocked offline.
      }
      setChecking(false);
    }
    try {
      await saveSteamGridDbKey(trimmed || undefined);
    } catch {
      return setMessage({ text: t`Couldn't save the API key. Try again.`, error: true });
    }
    setDraft(trimmed);
    setMessage({
      text: trimmed
        ? t`Saved. You can now search SteamGridDB when customizing artwork.`
        : t({ message: "Removed.", comment: "The SteamGridDB API key was removed" }),
    });
  }

  return (
    <section className={`${SETTINGS_SECTION_CLASS} steamgriddb-key`} aria-label={t`SteamGridDB API key`}>
      <SettingsHeading
        icon={<ImageIcon size={17} aria-hidden="true" />}
        title={<Trans>SteamGridDB</Trans>}
        summary={t({ message: "Browse custom artwork from SteamGridDB", comment: "Settings: short description under the SteamGridDB heading" })}
        details={t({
          message: "Use your own free SteamGridDB API key to search box art, covers, banners, logos, and icons right inside Quiver. Your key stays on this computer and is only sent to SteamGridDB.",
          comment: "Settings: description under the SteamGridDB heading, while it's open",
        })}
      />
      <div className="row flex flex-wrap items-center gap-2">
        <input
          className="min-h-[38px] min-w-[200px] flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-[11px] py-[7px] text-sm text-fg outline-none placeholder:text-muted focus:border-accent"
          type="password"
          aria-label={t`SteamGridDB API key`}
          placeholder={t`Paste your SteamGridDB API key`}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          className="primary inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover disabled:opacity-50"
          disabled={checking || !draft.trim() || draft.trim() === saved}
          onClick={() => void save(draft)}
        >
          {checking ? t`Checking…` : t`Save key`}
        </button>
        {saved && (
          <button
            type="button"
            className="inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
            onClick={() => void save("")}
          >
            <Trans>Remove key</Trans>
          </button>
        )}
      </div>
      <div className="row flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
          onClick={() => void native.openUrl(STEAMGRIDDB_API_KEY_URL)}
        >
          <Trans>Get a free key on SteamGridDB</Trans>
        </button>
      </div>
      {message && (
        <p className={message.error ? "job-error m-0 text-[13px] text-danger" : "muted m-0 text-[13px] text-muted"} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
