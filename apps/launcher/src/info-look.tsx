/**
 * Info page look: how an app's info page looks, as Library look is for the library. Opened from the info page's own
 * button, a right-click on the page where nothing else has a menu (App.tsx's AppPage), and Settings → UI's section.
 * Its options are still to come: for now it says so.
 */
import { t } from "@lingui/core/macro";

export function InfoLookOptions({ inSettings }: { inSettings?: boolean }) {
  return (
    <div className={`view-options info-look${inSettings ? " home-choice" : ""}`}>
      <p className="muted">{t({ message: "Options for how the info page looks will be here.", comment: "Info page look window and Settings section, while it has no options yet" })}</p>
    </div>
  );
}
