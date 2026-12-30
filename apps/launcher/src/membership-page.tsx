/**
 * In-launcher Quiver Plus & Quiver Pro showcase, sharing `@quiverlauncher/ui/membership`
 * with quiverlauncher.com so both surfaces look and read the same. Checkout and billing
 * open in the system browser so payment details never touch the launcher webview.
 */
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Sparkles } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { MembershipPlans, type MembershipUsageSummary } from "@quiverlauncher/ui/membership";
import { useAccount } from "./account";
import { native } from "./native";

const SITE = "https://quiverlauncher.com";

export function MembershipPage({
  back,
  onBack,
  onSignIn,
}: {
  back: string;
  onBack: () => void;
  onSignIn?: () => void;
}) {
  const { user, membership, cloudSaves } = useAccount();
  const [usage, setUsage] = useState<MembershipUsageSummary | null>(null);
  const openMembership = () => void native.openUrl(`${SITE}/pro`);
  const openBilling = () => void native.openUrl(`${SITE}/account#membership`);

  useEffect(() => {
    if (!cloudSaves) {
      setUsage(null);
      return;
    }
    let cancelled = false;
    void cloudSaves
      .usage()
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setUsage(null);
          return;
        }
        setUsage({
          usedBytes: res.used,
          limitBytes: res.limit,
          keepPerApp: res.keep,
          cappedApps: res.apps
            .filter((app) => app.copies.length >= Math.max(1, res.keep - 1))
            .map((app) => ({ name: app.name, copies: app.copies.length }))
            .sort((a, b) => b.copies - a.copies),
        });
      })
      .catch(() => {
        if (!cancelled) setUsage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [cloudSaves]);

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[var(--gutter)] pt-5 pb-12">
      <div className="mb-5 flex items-center justify-between gap-3">
        <button
          type="button"
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-field px-3 text-[13px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={onBack}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>{back}</span>
        </button>
        <button
          type="button"
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] font-medium text-text-2 transition-colors hover:border-line-strong hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={openMembership}
        >
          <span>
            <Trans>Open on quiverlauncher.com</Trans>
          </span>
          <ExternalLink size={14} aria-hidden="true" />
        </button>
      </div>

      <header className="mb-7 text-center">
        <p className="m-0 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-accent uppercase">
          <Sparkles size={13} aria-hidden="true" />
          <Trans>Quiver Membership</Trans>
        </p>
        <h1 className="mx-auto mt-2 mb-2 max-w-[640px] text-[28px] leading-[1.2] font-bold text-strong">
          <Trans>Your saves, everywhere you play.</Trans>
        </h1>
        <p className="mx-auto m-0 max-w-[560px] text-[13px] leading-[1.5] text-muted">
          <Trans>
            Expand your Quiver Cloud Saves, keep deeper backup history, and unlock your profile badge and Discord role.
          </Trans>
        </p>
      </header>

      <MembershipPlans
        currentTier={membership?.tier}
        source={membership?.source ?? "none"}
        signedIn={Boolean(user)}
        usage={usage}
        onSignIn={onSignIn}
        checkoutAvailable={true}
        patreonMigration={
          membership?.patreonLegacy.eligibleForMigrationTrial
            ? { tierName: membership.patreonLegacy.tierName, trialDays: 30 }
            : null
        }
        onSelectPlan={() => openMembership()}
        onManageBilling={openBilling}
        ctaNote={
          <Trans>
            Checkout opens in your browser on quiverlauncher.com. Your Quiver account syncs perks back here right away.
          </Trans>
        }
      />

      <p className="sr-only">{t`Quiver Plus, Pro and Max membership plans`}</p>
    </div>
  );
}
