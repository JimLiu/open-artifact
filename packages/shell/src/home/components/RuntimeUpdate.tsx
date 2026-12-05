/**
 * The local Open Artifacts runtime's version check and self-update, as a store and its actions: the library page's
 * update panel (`@openartifactsai/library-page` UpdatePanel, through `library/page.ts`) draws it.
 */

import { create } from 'zustand';
import type { RuntimeStatus } from '@openartifactsai/protocol';
import { api, errorText } from '../../lib/api.ts';

const DISMISSED_KEY = 'open-artifacts.update.dismissed';

type Phase = 'idle' | 'running' | 'done' | 'failed';

export interface RuntimeUpdateState {
  status: RuntimeStatus | null;
  checking: boolean;
  phase: Phase;
  to: string;
  pending: boolean;
  error: string;
  dismissed: string;
}

function readDismissed(): string {
  try {
    return localStorage.getItem(DISMISSED_KEY) ?? '';
  } catch {
    return '';
  }
}

export const useRuntimeUpdate = create<RuntimeUpdateState>()(() => ({
  status: null,
  checking: false,
  phase: 'idle',
  to: '',
  pending: false,
  error: '',
  dismissed: readDismissed(),
}));

/** Loads the daemon's runtime status; triggers one initial registry check if none has run yet and policy allows it. */
export async function loadRuntimeStatus(): Promise<void> {
  try {
    const status = await api.runtimeStatus();
    useRuntimeUpdate.setState({ status });
    const policy = status.policy.update;
    if (!status.check && policy !== 'off' && policy !== 'bundled') {
      void checkForRuntimeUpdate();
    }
  } catch {
    // Older daemon or cloud host without runtime.status: stay quiet.
  }
}

/** Asks the daemon to check npm for a newer `@openartifactsai/cli` release now. */
export async function checkForRuntimeUpdate(): Promise<void> {
  if (useRuntimeUpdate.getState().checking) return;
  useRuntimeUpdate.setState({ checking: true });
  try {
    const status = await api.runtimeCheck();
    const available = status.check?.available ?? '';
    const dismissed = useRuntimeUpdate.getState().dismissed;
    useRuntimeUpdate.setState({
      status,
      checking: false,
      ...(available && available !== dismissed ? { dismissed: '' } : {}),
    });
  } catch (error) {
    useRuntimeUpdate.setState({ checking: false, error: errorText(error) });
  }
}

/** Downloads and installs the available runtime into `<home>/runtime/<version>/`. */
export async function startRuntimeUpdate(): Promise<void> {
  const { status, phase } = useRuntimeUpdate.getState();
  if (phase === 'running') return;
  const target = status?.check?.available ?? undefined;
  useRuntimeUpdate.setState({ phase: 'running', error: '' });
  try {
    const result = await api.runtimeUpdate(target);
    const nextStatus = await api.runtimeStatus().catch(() => useRuntimeUpdate.getState().status);
    useRuntimeUpdate.setState({
      status: nextStatus,
      phase: 'done',
      to: result.installed ?? target ?? nextStatus?.running ?? '',
      pending: result.pending,
      error: '',
    });
  } catch (error) {
    useRuntimeUpdate.setState({ phase: 'failed', error: errorText(error) });
  }
}

/** Folds the update banner to one subtle line until a newer version is published. */
export function laterRuntimeUpdate(): void {
  const version = useRuntimeUpdate.getState().status?.check?.available ?? '';
  if (!version) return;
  try {
    localStorage.setItem(DISMISSED_KEY, version);
  } catch {
    /* ignore storage errors */
  }
  useRuntimeUpdate.setState({ dismissed: version });
}

/** Unfolds a banner previously folded with Later. */
export function reopenRuntimeUpdate(): void {
  try {
    localStorage.removeItem(DISMISSED_KEY);
  } catch {
    /* ignore storage errors */
  }
  useRuntimeUpdate.setState({ dismissed: '' });
}

/** Closes a completed or failed update banner. */
export function closeRuntimeUpdate(): void {
  useRuntimeUpdate.setState({ phase: 'idle', error: '' });
}
