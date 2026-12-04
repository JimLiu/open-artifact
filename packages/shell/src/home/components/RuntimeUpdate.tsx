/**
 * Local Open Artifacts runtime version check and self-update UI, matching the DSH plugin's update panel
 * (`@openartifactsai/library-page` UpdatePanel): a non-intrusive banner at the top of the home page (foldable to one
 * line with Later) plus a Version & updates section in Settings.
 */

import { RefreshCw } from 'lucide-react';
import { create } from 'zustand';
import type { RuntimeStatus } from '@openartifactsai/protocol';
import { Button, cn } from '@openartifactsai/ui';
import { api, errorText } from '../../lib/api.ts';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';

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

/** Banner at the top of the home page when a newer runtime is available or an update run is in progress/finished. */
export function RuntimeUpdatePanel() {
  const { status, phase, to, pending, error, dismissed } = useRuntimeUpdate();
  const available = status?.check?.available ?? '';
  const current = status?.running ?? '';
  const policyOff = status?.policy.update === 'off' || status?.policy.update === 'bundled';

  if (phase === 'idle' && (!available || policyOff)) return null;

  if (phase === 'idle' && available === dismissed) {
    return (
      <div
        data-testid="open-artifacts-update-line"
        className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-fg-muted"
      >
        <span>{t('updateAvailable', { version: available })}</span>
        <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-accent hover:underline" onClick={reopenRuntimeUpdate}>
          {t('updateShow')}
        </button>
      </div>
    );
  }

  let title: string;
  let text: string | null = null;
  let actions: React.ReactNode = null;

  if (phase === 'running') {
    title = t('updateBusy');
  } else if (phase === 'done') {
    title = t('updateDone', { version: to });
    text = t(pending ? 'updateDonePending' : 'updateDoneCurrent');
    actions = (
      <Button size="sm" variant="ghost" onClick={closeRuntimeUpdate}>
        {t('updateClose')}
      </Button>
    );
  } else if (phase === 'failed') {
    title = t('updateFailed');
    text = error ? `${error} ${t('updateFailedKept')}` : t('updateFailedKept');
    actions = (
      <>
        <Button size="sm" variant="ghost" onClick={closeRuntimeUpdate}>
          {t('updateClose')}
        </Button>
        {available ? (
          <Button size="sm" variant="primary" onClick={() => void startRuntimeUpdate()}>
            {t('updateRetry')}
          </Button>
        ) : null}
      </>
    );
  } else {
    title = t('updateAvailable', { version: available });
    text = current ? t('updateCurrent', { version: current }) : null;
    actions = (
      <>
        <Button size="sm" variant="ghost" onClick={laterRuntimeUpdate}>
          {t('updateLater')}
        </Button>
        <Button size="sm" variant="primary" onClick={() => void startRuntimeUpdate()}>
          {t('updateNow')}
        </Button>
      </>
    );
  }

  return (
    <section
      role={phase === 'failed' ? 'alert' : 'status'}
      data-testid="open-artifacts-update"
      data-phase={phase}
      className={cn(
        'mb-4 rounded-xl border px-4 py-3',
        phase === 'failed' ? 'border-danger/40 bg-danger/5' : 'border-border bg-surface',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-fg">{title}</div>
          {text ? <div className="mt-0.5 text-xs text-fg-muted">{text}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}

/** Version & updates card in the Settings tab. */
export function RuntimeVersionSection() {
  const { status, checking, phase } = useRuntimeUpdate();
  if (!status) return null;

  const available = status.check?.available ?? '';
  const policy = status.policy.update;
  const canUpdate = policy !== 'off' && policy !== 'bundled';

  return (
    <section data-testid="runtime-version" className="mt-6 border-t border-border pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 text-base font-semibold">{t('versionHeading')}</h2>
          <p className="mb-0 mt-0.5 text-fg-muted">{t('versionSub')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canUpdate && available ? (
            <Button size="sm" variant="primary" disabled={phase === 'running'} onClick={() => void startRuntimeUpdate()}>
              {phase === 'running' ? t('updateBusy') : t('updateNow')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={checking || policy === 'off'}
            icon={<RefreshCw className={cn('size-3', checking && 'animate-spin motion-reduce:animate-none')} />}
            onClick={() => void checkForRuntimeUpdate()}
          >
            {checking ? t('versionChecking') : t('versionCheck')}
          </Button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
        <span className="font-medium text-fg">
          {t('versionRunning')}: <code className="font-mono text-xs">v{status.running ?? '—'}</code>
        </span>
        {status.pending ? (
          <span className="text-xs text-accent">{t('versionPending', { version: status.pending })}</span>
        ) : available && canUpdate ? (
          <span className="text-xs font-medium text-accent">{t('updateAvailable', { version: available })}</span>
        ) : policy === 'off' ? (
          <span className="text-xs text-fg-muted">{t('versionPolicyOff')}</span>
        ) : policy === 'bundled' ? (
          <span className="text-xs text-fg-muted">{t('versionPolicyBundled')}</span>
        ) : status.check?.error ? (
          <span className="text-xs text-danger">{status.check.error}</span>
        ) : status.check ? (
          <span className="text-xs text-fg-muted">{t('versionUpToDate')}</span>
        ) : null}
        {status.check?.at ? <span className="text-xs text-fg-muted">{t('versionChecked', { when: ago(status.check.at) })}</span> : null}
      </div>
    </section>
  );
}
