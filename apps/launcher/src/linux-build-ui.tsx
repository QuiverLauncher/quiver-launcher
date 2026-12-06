import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { useReleases } from "./detail";
import { linuxBuildOffer } from "./linux-build";
import { useLauncher, type Install } from "./store";

/**
 * On an app's page, on Linux: a release that came out since the player installed Windows' build through Wine has a
 * Linux build, which the one they installed didn't. Switching installs it, as the menu's Switch to the Linux version
 * does; Not now stops telling of it for this app. None for a player who chose Windows' build over a Linux one.
 */
export function LinuxBuildNotice({ entry, install }: { entry: Entry; install: Install | undefined }) {
  const { config, settings, setSettings, catalog, jobs, get } = useLauncher();
  const known = catalog[entry.id] ?? entry;
  const ask = (releases?: Parameters<typeof linuxBuildOffer>[0]["releases"]) =>
    linuxBuildOffer({ entry: known, install, os: config.os, arch: config.arch, hidden: settings.linuxBuildHidden, releases });
  // The releases only when they'd tell: never for an app on its own system's build, or one already answered.
  const releases = useReleases(entry, ask().state === "ask");
  const offer = ask(releases.items);
  if (offer.state !== "offer" || jobs[entry.id]) return null;
  const name = entry.projectName;
  return (
    <section className="panel content-panel share-setup-panel share-setup-prompt linux-build-prompt" aria-label={t`Linux version`}>
      <p>
        <Trans>{name} has a Linux version now. Yours is the Windows version.</Trans>
      </p>
      <div className="row">
        <button type="button" className="button small" onClick={() => void get(known, undefined, { platform: "linux" })}>
          <Trans>Switch to the Linux version</Trans>
        </button>
        <button
          type="button"
          className="link-button"
          onClick={() => setSettings({ ...settings, linuxBuildHidden: [...(settings.linuxBuildHidden ?? []), entry.id] })}
        >
          <Trans comment="Button: stop telling the player this app has a Linux version now">Not now</Trans>
        </button>
      </div>
    </section>
  );
}
