/**
 * Holding LB / RB along the library's tabs or Discover's consoles: a highlight moves with each repeat, and letting go
 * opens the one it's on. When the release won't be heard (another window in front), the highlight goes and nothing opens.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { InputRouter } from "../input/router";

/**
 * `scrubbed` is what's highlighted (undefined while nothing's held), and `scrubTo` moves it. `scrubbing` is where the
 * last repeat came to, which steps count from: it can be a repeat ahead of the screen. Letting go opens what the screen
 * showed, not that: a repeat not yet drawn when the button came up would open the one after the player's.
 */
export function useScrub<T>(router: InputRouter, open: (id: T) => void) {
  const [scrubbed, setScrubbed] = useState<T | undefined>(undefined);
  const scrubbing = useRef<T | undefined>(undefined);
  const drawn = useRef<T | undefined>(undefined);
  useLayoutEffect(() => {
    drawn.current = scrubbed;
  }, [scrubbed]);

  const scrubTo = useCallback((id: T | undefined) => {
    scrubbing.current = id;
    setScrubbed(() => id);
  }, []);

  const latestOpen = useRef(open);
  latestOpen.current = open;
  useEffect(
    () =>
      router.onRelease((action) => {
        if ((action !== null && action !== "tabPrev" && action !== "tabNext") || scrubbing.current === undefined) return;
        const id = drawn.current;
        scrubTo(undefined);
        // Nothing drawn yet: the press's own step stands.
        if (action !== null && id !== undefined) latestOpen.current(id);
      }),
    [router, scrubTo],
  );
  return { scrubbed, scrubbing, scrubTo };
}
