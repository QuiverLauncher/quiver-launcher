/**
 * The Support Quiver banner: in the banners' place in the library, once after each Quiver update (until it's dismissed),
 * asking for a small donation on Patreon. Quiver's logo on waves of its own.
 */
import { useEffect } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Heart, X } from "lucide-react";
import { FaPatreon } from "react-icons/fa6";
import { useLauncher } from "./store";
import { native } from "./native";

const PATREON = "https://www.patreon.com/c/quiverlauncher";

/** At start: a version other than the one that ran last is an update, and brings the banner back for it. */
export function useSupportBannerCheck() {
  const { config, settings, setSettings } = useLauncher();
  useEffect(() => {
    if (settings.lastRunVersion === config.version) return;
    const updated = Boolean(settings.lastRunVersion);
    setSettings((s) => ({ ...s, lastRunVersion: config.version, ...(updated ? { supportBannerFor: config.version } : {}) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Whether the banner shows now: after an update to this version, not dismissed. */
export function useSupportBannerShown() {
  const { config, settings } = useLauncher();
  return settings.supportBannerFor === config.version;
}

export function SupportBanner({ tall }: { tall?: boolean }) {
  const { setSettings } = useLauncher();
  return (
    <section className={`support-banner${tall ? " tall" : ""}`} aria-label={t`Support Quiver`}>
      <span className="support-banner-waves" aria-hidden="true">
        {[0, 1, 2].map((n) => (
          <svg key={n} viewBox="0 0 400 60" preserveAspectRatio="none">
            <path d="M0 30 C 50 18, 100 42, 150 30 C 200 18, 250 42, 300 30 C 350 18, 400 42, 450 30 L 450 60 L 0 60 Z" />
          </svg>
        ))}
      </span>
      <img className="support-banner-logo" src="/quiver-icon-96.png" alt="" />
      <div className="support-banner-text">
        <h2>
          <Trans>Enjoying Quiver?</Trans>
        </h2>
        <p>
          <Trans>Quiver is <strong>free</strong> and made <strong>out of love</strong>. A small donation keeps it growing.</Trans>
        </p>
        <div className="support-banner-actions">
          <button type="button" className="support-banner-donate" onClick={() => void native.openUrl(PATREON)}>
            <FaPatreon aria-hidden="true" />
            <Trans>Donate on Patreon</Trans>
            <Heart size={15} aria-hidden="true" />
          </button>
          <button type="button" className="support-banner-dismiss" onClick={() => setSettings((s) => ({ ...s, supportBannerFor: undefined }))}>
            <X size={15} aria-hidden="true" />
            <Trans>Dismiss</Trans>
          </button>
        </div>
      </div>
    </section>
  );
}
