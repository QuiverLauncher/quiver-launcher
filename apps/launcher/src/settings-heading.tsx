/**
 * A part of Settings' heading: its icon, its name, and under the name what's in it: a short line while the part is
 * folded, a fuller one while it's open, both above the line under the heading (app.css). The folding is
 * settings-page.tsx's useFolding.
 */
import type { ReactNode, Ref } from "react";

/**
 * A setting's text: its short name (three words or so), and under it, smaller and softer, a line saying more. For a
 * switch's or a dropdown's row, beside its control (app.css).
 */
export function OptionText({ name, description }: { name: ReactNode; description?: ReactNode }) {
  return (
    <span className="option-text">
      <span className="option-name">{name}</span>
      {description && <span className="option-description">{description}</span>}
    </span>
  );
}

/**
 * A setting as Settings lays one out, outside Settings (an app's My installation): its icon, its name and a line under
 * it at the left, its control (a switch, choices, a button) at the right.
 */
export function SettingRow({ icon, name, description, children, tip, sub, off }: { icon: ReactNode; name: ReactNode; description?: ReactNode; children: ReactNode; tip?: string; sub?: boolean; off?: boolean }) {
  // `sub`: part of the setting over it, indented under it; `off`: greyed, not doing anything now.
  return (
    <div className="setting-row" data-tip={tip} data-sub={sub || undefined} data-off={off || undefined}>
      <span className="setting-row-icon">{icon}</span>
      <OptionText name={name} description={description} />
      <div className="setting-row-control">{children}</div>
    </div>
  );
}

/** A group's title within a part: its icon, its name, and a line on to the part's edge, over the settings in it (app.css). */
export function SettingsGroup({ icon, title, extra, ref }: { icon: ReactNode; title: ReactNode; extra?: ReactNode; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="settings-group-title">
      {icon}
      <span>{title}</span>
      {/* Past the line, at its end (app.css). */}
      {extra}
    </div>
  );
}

/** A thin line between groups of settings in one part (app.css). */
export const SettingsDivider = () => <hr className="settings-divider" />;

export function SettingsHeading({ icon, title, summary, details }: { icon: ReactNode; title: ReactNode; summary: string; details: string }) {
  return (
    <h3>
      {icon}
      <span className="heading-text">
        <span className="heading-title">{title}</span>
        <span className="heading-summary">{summary}</span>
        <span className="heading-details">{details}</span>
      </span>
    </h3>
  );
}
