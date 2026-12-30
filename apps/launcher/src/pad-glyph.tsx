/**
 * A controller binding drawn as the button looks: the four face buttons as circles with the one meant bigger and lit,
 * the D-pad as a cross with its arm lit, a stick as a circle with its way lit, shoulder buttons and triggers as their
 * frames with their name inside. Generic (Settings → Controller → Button prompts): the same with no controller's names,
 * so the face buttons by their place alone.
 */
import type { ReactNode } from "react";
import type { PadLabels } from "./native";
import { label } from "./spatial";

const FACE_AT = { North: [12, 4.5], East: [19.5, 12], South: [12, 19.5], West: [4.5, 12] } as const;
const WAY = /(Up|Down|Left|Right)$/;
const ARM: Record<string, string> = {
  Up: "M9 2h6v7H9z",
  Down: "M9 15h6v7H9z",
  Left: "M2 9h7v6H2z",
  Right: "M15 9h7v6h-7z",
};
const ARROW: Record<string, string> = {
  Up: "M12 3.5l3 3.5H9z",
  Down: "M12 20.5l3-3.5H9z",
  Left: "M3.5 12l3.5 3V9z",
  Right: "M20.5 12l-3.5 3V9z",
  // Both ways: a stick that scrolls up and down.
  Vertical: "M12 3.5l3 3.5H9zM12 20.5l3-3.5H9z",
};

/**
 * PlayStation's symbols, by what spatial.ts's label calls them, drawn on one 12 by 12 grid: as text, each came at the
 * size (and height on the line) its character has in whichever font has it, the square's far smaller than the rest.
 * Each is 8 tall before its stroke; the triangle, wider and a little higher, as it looks smaller and lower than it is.
 */
export const SYMBOL_PATHS: Record<string, string> = {
  "✕": "M2 2l8 8M10 2l-8 8",
  "○": "M2 6a4 4 0 1 0 8 0a4 4 0 1 0-8 0z",
  "□": "M2 2h8v8H2z",
  "△": "M6 1.5l4.6 8H1.4z",
};
const SYMBOL_STROKE = 1.6;

/** A button's name as a prompt shows it: a PlayStation symbol drawn, in the text's colour and size; any other as text. */
export function PadName({ name }: { name: string }) {
  const path = SYMBOL_PATHS[name];
  if (!path) return name;
  return (
    <svg className="pad-symbol inline-block size-[1em] flex-none align-[-0.125em]" viewBox="0 0 12 12" data-symbol={name} aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth={SYMBOL_STROKE} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The same symbol in its ring, as a CSS mask for the mark on a card's or page's button (app.css); none for other names. */
export function symbolMask(name: string) {
  const path = SYMBOL_PATHS[name];
  if (!path) return "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="9.4" stroke-width="1.2"/><path transform="translate(5 5) scale(.8333)" stroke-width="${SYMBOL_STROKE}" d="${path}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Whether a binding is one of the four face buttons. */
export const isFace = (binding: string) => binding in FACE_AT;

const PAD_SHAPE = "pad-shape size-5 flex-none";
const PAD_LINE = "pad-line fill-none stroke-current [stroke-width:1.4] opacity-70";
const PAD_LIT = "pad-lit fill-accent";
const PAD_TEXT = "pad-text fill-current text-[9px] font-bold [dominant-baseline:central] [text-anchor:middle]";
const PAD_TEXT_ON = "pad-text pad-text-on fill-on-accent text-[9px] font-bold [dominant-baseline:central] [text-anchor:middle]";
const PAD_FRAME_BASE = "inline-flex min-w-[26px] items-center justify-center border-[1.4px] border-current px-[5px] text-[10px] leading-none font-bold";

const FACE_POS: Record<keyof typeof FACE_AT, string> = {
  North: "top-0 left-1/2 -translate-x-1/2",
  East: "top-1/2 right-0 -translate-y-1/2",
  South: "bottom-0 left-1/2 -translate-x-1/2",
  West: "top-1/2 left-0 -translate-y-1/2",
};

function Face({ binding, icon }: { binding: keyof typeof FACE_AT; icon?: ReactNode }) {
  if (icon) {
    return (
      <span className="pad-shape pad-face-icon relative inline-block size-6 flex-none" data-at={binding} aria-hidden="true">
        {(Object.keys(FACE_AT) as (keyof typeof FACE_AT)[]).map((b) =>
          b === binding ? (
            <span key={b} className={`pad-face-lit absolute grid size-3.5 place-items-center rounded-full bg-accent text-on-accent ${FACE_POS[b]} [&>svg]:size-2.5`}>
              {icon}
            </span>
          ) : (
            <span key={b} className={`pad-dot absolute size-1.5 rounded-full border border-current opacity-65 ${FACE_POS[b]}`} />
          ),
        )}
      </span>
    );
  }
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      {(Object.keys(FACE_AT) as (keyof typeof FACE_AT)[]).map((b) => {
        const [x, y] = FACE_AT[b];
        return b === binding ? <circle key={b} cx={x} cy={y} r={4.3} className={PAD_LIT} /> : <circle key={b} cx={x} cy={y} r={3.1} className={PAD_LINE} />;
      })}
    </svg>
  );
}

function DPad({ way }: { way: string }) {
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      <path className={PAD_LINE} d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
      <path className={PAD_LIT} d={ARM[way]} />
    </svg>
  );
}

function Stick({ side, way }: { side: string; way?: string }) {
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      <circle className={way ? PAD_LINE : PAD_LIT} cx={12} cy={12} r={9.5} />
      {way && <path className={PAD_LIT} d={ARROW[way]} />}
      <text x={12} y={12} className={way ? PAD_TEXT : PAD_TEXT_ON}>
        {side}
      </text>
    </svg>
  );
}

/**
 * One binding, drawn; its name kept for screen readers. `binding` may also be "LeftStick" or "RightStick" alone, a
 * stick that scrolls both ways.
 */
export function PadGlyph({ binding, labels, generic, icon }: { binding: string; labels: PadLabels | null; generic?: boolean; icon?: ReactNode }) {
  const name = /^(Left|Right)Stick$/.test(binding) ? (binding.startsWith("Left") ? "LS" : "RS") : label("pad", binding, labels);
  const side = binding.startsWith("Left") ? "L" : "R";
  const way = WAY.exec(binding)?.[1];
  let shape;
  if (binding in FACE_AT)
    shape = (
      <>
        <Face binding={binding as keyof typeof FACE_AT} icon={icon} />
        {!generic && <span className="pad-name inline-flex items-center font-semibold"><PadName name={name} /></span>}
      </>
    );
  else if (binding.startsWith("DPad") && way) shape = <DPad way={way} />;
  else if (/^(Left|Right)Stick$/.test(binding)) shape = <Stick side={side} way="Vertical" />;
  else if (/^(Left|Right)Stick/.test(binding) && way) shape = <Stick side={side} way={way} />;
  else if (/^(Left|Right)Thumb$/.test(binding)) shape = <Stick side={generic ? side : name} />;
  else if (/^(Left|Right)Trigger2$/.test(binding)) shape = <span className={`pad-frame pad-trigger ${PAD_FRAME_BASE} h-5 rounded-t-[10px] rounded-b-[4px]`}>{generic ? side : name}</span>;
  else if (/^(Left|Right)Trigger$/.test(binding)) shape = <span className={`pad-frame pad-shoulder ${PAD_FRAME_BASE} h-4 rounded-t-lg rounded-b-[4px]`}>{generic ? side : name}</span>;
  else shape = <span className={`pad-frame ${PAD_FRAME_BASE} h-4 rounded-[5px]`}>{name}</span>;
  return (
    <span className="pad-bind inline-flex items-center gap-[3px]" role="img" aria-label={name} title={name}>
      {shape}
    </span>
  );
}
