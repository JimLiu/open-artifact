import type { HistoryCapability, HistoryVersion } from '@open-artifact/runtime';

/** The newest recorded agent change in a newest-first history listing. */
export function latestAgentVersion(versions: readonly HistoryVersion[]): HistoryVersion | undefined {
  return versions.find(({ author, files }) => author.kind === 'agent' && files.length > 0);
}

/** Follows recorded changes, including additional writes to the same version. */
export function watchAgentVersion(history: HistoryCapability, publish: (version: HistoryVersion | undefined) => void): () => void {
  let request = 0;
  let stopped = false;
  const refresh = (): void => {
    const id = ++request;
    void history.list().then(
      ({ versions }) => {
        if (!stopped && id === request) publish(latestAgentVersion(versions));
      },
      (error: unknown) => {
        if (!stopped && id === request) console.error('Could not read agent changes', error);
      },
    );
  };
  const stop = history.onChange(refresh);
  refresh();
  return () => {
    stopped = true;
    stop();
  };
}
