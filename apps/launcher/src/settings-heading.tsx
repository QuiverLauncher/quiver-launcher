/**
 * A part of Settings' heading: its icon, its name, and under the name what's in it: a short line while the part is
 * folded, a fuller one while it's open, both above the line under the heading (app.css). The folding is
 * settings-page.tsx's useFolding.
 */
import type { ReactNode, Ref } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** Shared section IDs and localized labels used by both desktop Settings and TV Mode Settings. */
export type SettingsSection = "general" | "look" | "apps" | "controllers" | "updates" | "advanced";
export const SETTINGS_SECTION_LIST: readonly [SettingsSection, MessageDescriptor][] = [
  ["general", msg`General`],
  ["look", msg({ message: "UI", comment: "Settings section: how Quiver looks: its interface, the top bar, the library's look and the cards' looks" })],
  ["apps", msg({ message: "Apps", comment: "Settings section: where apps install, Windows apps, game copies, cloud saves and the download cache" })],
  ["controllers", msg({ message: "Navigation", comment: "Settings section in the side list: controllers, mouse and scrolling, keys" })],
  ["updates", msg({ message: "Quiver App", comment: "Settings section: Quiver Launcher itself: its and the apps' updates, bringing a library back from Quiver Launcher 3 or a backup, and setup again" })],
  ["advanced", msg({ message: "Integration", comment: "Settings section: connecting Quiver to other services, such as GitHub, GitLab and other hosts' tokens" })],
];

export const SETTINGS_SWITCH_CLASS =
  "m-0 h-5 w-9 flex-none cursor-pointer appearance-none rounded-full bg-line-strong bg-[image:radial-gradient(circle,#fff_6px,transparent_6.5px)] bg-size-[20px_20px] bg-left bg-no-repeat transition-[background-position,background-color] duration-150 ease-in-out checked:bg-[color-mix(in_srgb,var(--accent)_85%,#000)] checked:bg-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45";

export function settingsToggleClass(checked: boolean, opts?: { disabled?: boolean; dependent?: boolean }) {
  const base =
    "toggle box-border ml-5 -mr-3 flex min-h-12 max-w-none flex-row-reverse flex-nowrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-0 text-[14px] font-[550] transition-[background-color,color] duration-180 [.settings-section_.settings-section>&]:-ml-3 [.toggle+&]:-mt-3 [.ql-field+&]:-mt-3 in-[[data-side-mode]]:in-[[data-side-open]]:mr-[calc(-12px-var(--side-pull,0px))]";
  const dep = opts?.dependent ? " settings-dependent [&>.option-text]:ml-5" : "";
  if (opts?.disabled) {
    return `${base}${dep} cursor-not-allowed opacity-40 grayscale hover:bg-transparent`;
  }
  const tone = checked
    ? 'cursor-pointer text-[color-mix(in_srgb,var(--text-2)_50%,#fff)] hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [[data-theme="light"]_&]:text-fg [[data-theme="light"]_&]:hover:text-strong'
    : 'cursor-pointer text-[color-mix(in_srgb,var(--text-2)_66%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [&_.option-description]:text-[color-mix(in_srgb,var(--muted)_76%,transparent)] hover:[&_.option-description]:text-muted [[data-theme="light"]_&]:text-[color-mix(in_srgb,var(--text-2)_70%,transparent)] [[data-theme="light"]_&]:hover:text-strong [[data-theme="light"]_&_.option-description]:text-[color-mix(in_srgb,var(--muted)_85%,transparent)]';
  return `${base}${dep} ${tone}`;
}

export const SETTINGS_FIELD_CLASS =
  'box-border ml-5 -mr-3 flex min-h-12 max-w-none cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-0 text-[14px] text-text-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [[data-theme="light"]_&]:hover:text-strong [.settings-section_.settings-section>&]:-ml-3 [.toggle+&]:-mt-3 [.ql-field+&]:-mt-3 in-[[data-side-mode]]:in-[[data-side-open]]:mr-[calc(-12px-var(--side-pull,0px))] [&>.ql-field-label]:min-w-0 [&>.ql-field-label]:flex-[1_1_180px] [&>.ql-field-label]:text-[14px] [&>.ql-field-label]:font-[550] [&>.ql-field-label]:text-inherit [&>select]:w-auto [&>select]:min-w-[min(100%,220px)] [&>select]:max-w-full [&>select]:flex-[0_1_auto] [&>select]:cursor-pointer [&>select]:transition-[background-color,color] [&>select]:duration-200 [&>select]:hover:border-line [&[data-on-control]>select]:bg-[color-mix(in_srgb,var(--accent)_5%,var(--field))] [&>.ql-field-hint]:basis-full [&>.ql-field-error]:basis-full';

export const SETTINGS_SECTION_CLASS =
  "settings-section -mx-[min(18px,var(--gutter))] -mt-[7px] grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border-t-0 bg-strong/[0.046] p-[18px] pt-[25px] transition-[background-color] duration-180 motion-reduce:transition-none data-[folded=true]:mt-0 data-[folded=true]:pt-[18px] data-[folded=true]:not-data-[side-open]:bg-transparent data-[side-open]:bg-strong/[0.092] in-[.settings-results]:m-0 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 in-[[data-side-mode]]:mx-[-18px] in-[[data-side-mode]]:my-0 in-[[data-side-mode]]:px-[18px] in-[[data-side-mode]]:py-3 in-[[data-side-mode]]:not-data-[side-open]:hidden! in-[[data-side-mode]]:data-[side-open]:col-start-2 in-[[data-side-mode]]:data-[side-open]:row-start-1 in-[[data-side-mode]]:data-[side-open]:content-start in-[[data-side-mode]]:data-[side-open]:[&>h3]:hidden! in-[[data-side-closing]]:data-[side-open]:bg-transparent in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:opacity-0 in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:transition-opacity in-[[data-side-closing]]:data-[side-open]:[&>:not(h3)]:duration-180 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:relative in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:top-0 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:left-[calc(-1*var(--side-pull,0px))] in-[[data-side-mode]]:data-[side-open]:[&>:not(h3,.toggle,.ql-field,.home-choice,button)]:mr-[calc(-1*var(--side-pull,0px))] in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:col-start-1 in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:transition-opacity in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:delay-[80ms] in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:duration-180 motion-reduce:in-[[data-side-mode]]:data-[side-open]:[&>:not(h3)]:transition-none [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden [&:not([data-folded='true'])>h3+*]:mt-3 in-[[data-side-mode]]:data-[side-open]:[&>h3+*]:mt-0 [&>:not(h3,.settings-group-title,.settings-divider,.toggle,.ql-field,.home-choice)]:ml-8 [&_.settings-section>:not(h3)]:ml-0 [&>button]:justify-self-start";

export const HOME_CHOICE_CLASS =
  "view-options home-choice mr-[-12px] ml-5 grid w-auto max-w-none gap-1.5 px-3 py-0 in-[[data-side-mode]]:in-[[data-side-open]]:mr-[calc(-12px-var(--side-pull,0px))]";
export const HOME_CHOICE_ROW_CLASS =
  'view-choice -mx-2 flex min-h-12 items-center justify-between gap-4 rounded-lg px-2 py-2 text-text-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] hover:text-white [[data-theme="light"]_&]:hover:text-strong max-[520px]:flex-wrap max-[520px]:gap-y-1.5';
export const HOME_CHOICE_LABEL_CLASS = "view-label text-[14px] font-[550] tracking-normal normal-case text-inherit";
export const HOME_SEGMENTED_CLASS =
  "segmented relative isolate inline-flex flex-none gap-0.5 rounded-lg bg-field p-[3px] max-[520px]:min-w-0 max-[520px]:max-w-full max-[520px]:flex-[0_1_auto] max-[520px]:flex-wrap";
export const HOME_SEG_BTN_CLASS =
  "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-transparent px-2.5 py-[5px] text-[12.5px] font-medium whitespace-nowrap text-text-2 transition-[background-color,color] duration-180 hover:text-strong aria-[pressed=false]:hover:bg-[color-mix(in_srgb,var(--strong)_8%,transparent)] aria-[pressed=false]:hover:[&>svg]:text-text-2 aria-pressed:bg-[var(--segment-on)] aria-pressed:text-strong aria-pressed:shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)] aria-pressed:[&>svg]:text-accent in-[[data-glide]]:aria-pressed:bg-transparent in-[[data-glide]]:aria-pressed:shadow-none disabled:cursor-not-allowed max-[520px]:flex-auto max-[520px]:px-2 max-[520px]:whitespace-normal [&>svg]:shrink-0 [&>svg]:text-muted [&>svg]:transition-colors [&>svg]:duration-180";

/**
 * A setting's text: its short name (three words or so), and under it, smaller and softer, a line saying more. For a
 * switch's or a dropdown's row, beside its control (app.css).
 */
export function OptionText({ name, description }: { name: ReactNode; description?: ReactNode }) {
  return (
    <span className="option-text grid min-w-0 flex-[1_1_180px] gap-0.5 py-1.5">
      <span className="option-name text-[14px] font-[550]">{name}</span>
      {description && (
        <span className="option-description break-words text-[12.5px] leading-[1.4] font-normal text-muted">
          {description}
        </span>
      )}
    </span>
  );
}

/** A group's title within a part: its icon, its name, and a line on to the part's edge, over the settings in it (app.css). */
export function SettingsGroup({ icon, title, extra, ref }: { icon: ReactNode; title: ReactNode; extra?: ReactNode; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="settings-group-title flex min-w-0 items-center gap-2 text-[13px] font-semibold text-text-2 [[data-folded='true']:not([data-side-open])>&]:hidden [.settings-section>&]:mt-1.5 [.settings-section>&]:-mr-3 [.settings-section>&]:-ml-2.5 [.settings-section>&]:px-3 [.settings-section>h3+&]:mt-0 after:order-1 after:flex-1 after:rounded-[1px] after:border-t-2 after:border-line-strong after:opacity-55 after:content-[''] [&>:not(.layout-pick)]:opacity-55 [&>svg]:flex-none [&>svg]:text-muted">
      {icon}
      <span>{title}</span>
      {/* Past the line, at its end (app.css). */}
      {extra}
    </div>
  );
}

/** Reusable Settings-style row for use inside app Manage panels or dialogs. */
export function SettingRow({ icon, name, description, control, tip, sub, off }: { icon?: ReactNode; name: ReactNode; description?: ReactNode; control: ReactNode; tip?: string; sub?: boolean; off?: boolean }) {
  return (
    <div
      className={`setting-row flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-[color-mix(in_srgb,var(--accent)_6%,transparent)] ${sub ? "pl-5" : ""} ${off ? "opacity-50" : ""}`}
      data-tip={tip}
      data-sub={sub || undefined}
      data-off={off || undefined}
    >
      <div className="flex min-w-0 flex-[1_1_180px] items-center gap-2.5">
        {icon && <span className="setting-row-icon shrink-0 text-muted">{icon}</span>}
        <OptionText name={name} description={description} />
      </div>
      <div className="setting-row-control flex flex-none items-center gap-2">{control}</div>
    </div>
  );
}

/** A thin line between groups of settings in one part (app.css). */
export const SettingsDivider = () => (
  <hr className="settings-divider my-1.5 -mr-3 ml-5 border-0 border-t border-line [.settings-section_.settings-section>&]:-ml-3" />
);

export function SettingsHeading({ icon, title, summary, details }: { icon: ReactNode; title: ReactNode; summary: string; details: string }) {
  return (
    <h3 className="m-0 flex items-start gap-2.5 text-[19px] font-semibold text-strong transition-[color,border-color] duration-180 [[data-folded='true']>&:not(:hover)]:text-text-2 [[data-no-fold]>&]:cursor-default [[data-no-fold]>&]:border-b-0 [[data-no-fold]>&]:pb-0 [[data-no-fold]>&]:text-[16px] [&>svg]:mt-[3px] [&>svg]:h-5 [&>svg]:w-5 [&>svg]:flex-none [&>svg]:text-current [[data-no-fold]>&>svg]:mt-0.5 [[data-no-fold]>&>svg]:h-[18px] [[data-no-fold]>&>svg]:w-[18px]">
      {icon}
      <span className="heading-text grid min-w-0 flex-1 gap-1 [[data-folded='true']>h3_&]:flex [[data-folded='true']>h3_&]:items-baseline [[data-folded='true']>h3_&]:gap-3">
        <span className="heading-title leading-[26px] [[data-folded='true']>h3_&]:flex-none">{title}</span>
        <span className="heading-summary ml-auto min-w-0 truncate text-right text-[13px] leading-[1.45] font-normal text-muted [.settings-section:not([data-folded='true'])>h3_&]:hidden [[data-no-fold]>h3_&]:hidden">
          {summary}
        </span>
        <span className="heading-details mb-1 text-left text-[13px] leading-[1.45] font-normal text-muted [text-wrap:pretty] [[data-folded='true']>h3_&]:hidden [[data-no-fold]>h3_&]:block">
          {details}
        </span>
      </span>
    </h3>
  );
}

/**
 * Opens a Settings subsection when jumped to from a banner or quick link:
 * in 3-column mode (`data-side-mode`) clicks its side-list button so its panel opens on the right;
 * in 2-column mode unfolds its heading if collapsed; then scrolls it into view.
 */
export function revealSettingsSection(el: HTMLElement | null) {
  if (!el) return;
  const h = el.querySelector<HTMLElement>(":scope > h3");
  const name = (h?.querySelector(".heading-title") ?? h)?.textContent ?? "";
  const side = [...document.querySelectorAll<HTMLElement>(".settings-side-item")].find((b) =>
    b.dataset.key?.endsWith(`/${name}`),
  );
  if (side) {
    if (!el.hasAttribute("data-side-open")) side.click();
  } else if (el.dataset.folded === "true") {
    h?.click();
  }
  (side ?? el).scrollIntoView({ block: "start" });
}
