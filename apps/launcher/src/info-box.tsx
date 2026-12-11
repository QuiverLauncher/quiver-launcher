/**
 * A box of an app's page, as App details and the README are: its title (an icon, a name in capitals, maybe a count) folds
 * and opens it, kept as the player left it (by `id`, for every app). Manage's and Settings' parts are each one.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function InfoBox({ id, icon, title, count, end, sub, children }: { id: string; icon: ReactNode; title: ReactNode; count?: string; /** At the right of its title bar, before its chevron. */ end?: ReactNode; /** Inside another box: smaller. */ sub?: boolean; children: ReactNode }) {
  const key = `info-box-open:${id}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== "0");
  useEffect(() => {
    try {
      localStorage.setItem(key, open ? "1" : "0");
    } catch {
      /* Not kept: it still opens and folds. */
    }
  }, [key, open]);
  return (
    <section className={sub ? "panel content-panel readme info-box sub" : "panel content-panel readme info-box"} data-open={open || undefined}>
      <h2>
        <button type="button" className="eyebrow project-details-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="section-title">
            {icon}
            {title}
            {count !== undefined && <span className="tab-count">{count}</span>}
          </span>
          {end && <span className="info-box-end">{end}</span>}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </h2>
      {open && <div className="info-box-body">{children}</div>}
    </section>
  );
}
