/**
 * After a player chooses another save folder for an app than the one Quiver suggested, they can tell Quiver the
 * suggestion was wrong, with a box that starts unticked every time. Rust works out what there is to tell as the choice
 * is made (saves.rs `correction`), and that one value is both what the player is shown and what's sent. Nothing is
 * sent unless they tick the box and press Done, once, and nothing of it is kept on the disk. The folder they chose is
 * in use either way. Offered after the question (save-folder-prompt.tsx), on the Saves tab and in TV mode.
 */
import { useEffect, useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import type { Client, Entry, SaveCorrectionReport } from "@quiverlauncher/api";
import { isLocal } from "./custom";
import type { SavesInfo } from "./native";
import { savesOnComputer } from "./saves";
import { useLauncher } from "./store";
import { telemetryChoice } from "./telemetry";

export type SaveCorrection = {
  /** The app, as the request names it. */
  slug: string;
  /** The request's whole body. */
  report: SaveCorrectionReport;
};

/** What the player can tell Quiver after `savesChoose` answered `info`: none from a player who doesn't share usage data. */
export function correctionOf(id: string, entry: Pick<Entry, "slug"> | undefined, info: SavesInfo | null, os: string): SaveCorrection | null {
  if (!info?.correction || !entry?.slug || isLocal(id) || !savesOnComputer(os) || !telemetryChoice().enabled) return null;
  return { slug: entry.slug, report: info.correction };
}

/** Everything that would be sent, a label and the exact values each. */
export function correctionText({ slug, report }: SaveCorrection): { label: string; values: string[] }[] {
  return [
    { label: t`App`, values: [slug] },
    { label: t`System`, values: [report.os] },
    { label: t({ message: "Suggested by", comment: "Label beside 'catalog' or 'found': where Quiver got the save folder it suggested" }), values: [report.from] },
    { label: t`Suggested folder`, values: report.places },
    ...(report.chosen === null ? [] : [{ label: t`Your folder`, values: [report.chosen] }]),
  ];
}

/** Sends it once. "off" when the player stopped sharing usage data since it was offered: nothing is sent then. */
export async function sendCorrection({ slug, report }: SaveCorrection, send: Client["saveCorrection"]): Promise<"sent" | "failed" | "off"> {
  if (!telemetryChoice().enabled) return "off";
  return send({ slug }, report).then(
    () => "sent" as const,
    () => "failed" as const,
  );
}

/** The box and its button, for all three places. `close` takes the offer away. */
export function useCorrection(correction: SaveCorrection | null, close: () => void) {
  const { client } = useLauncher();
  const [ticked, setTicked] = useState(false);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ text: string; error?: true } | null>(null);
  /** The one Done was pressed for: never sent again. */
  const used = useRef<SaveCorrection | null>(null);
  useEffect(() => (setTicked(false), setSending(false), setSaid(null)), [correction]);
  return {
    ticked,
    setTicked,
    sending,
    said,
    done() {
      if (sending) return;
      if (!correction || !ticked || used.current === correction) return close();
      used.current = correction;
      setSending(true);
      void sendCorrection(correction, client.saveCorrection).then((how) => {
        // Another choice is on screen by now.
        if (used.current !== correction) return;
        setSending(false);
        if (how === "sent") setSaid({ text: t`Thanks! This helps Quiver suggest the right folder.` });
        else if (how === "off") setSaid({ text: t`You've turned usage data off, so nothing was sent.` });
        else setSaid({ text: t`Couldn't send that. Your folder is still set.`, error: true });
      });
    },
  };
}

export const correctionLabel = () => t`Tell Quiver the suggested folder was wrong`;
/** Over the exact text. */
export const correctionLead = (report: SaveCorrectionReport) =>
  report.chosen === null ? t`Your folder can't be sent, so this only says the suggestion was wrong. Exactly this is sent:` : t`If you tick this, exactly this is sent:`;
