// A running IPC call cannot be recalled. Abort tells the caller to ignore its eventual response.
export function scheduleLauncherCheck(run: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  let finished = false;
  const timer = setTimeout(async () => {
    await run(controller.signal);
    finished = true;
  }, 600);
  return () => {
    clearTimeout(timer);
    if (!finished) controller.abort();
  };
}
