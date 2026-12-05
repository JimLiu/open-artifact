/**
 * Settings → Models: the model and effort an agent app's command line is given (`models.set` `harness`). Its models
 * come from the app's own list (`models.catalog`, read on opening, kept a day by the daemon) and its suggested names; a
 * model the list lacks can be typed. Each field left as it is keeps the app's own default.
 */

import type { HarnessSourceView, ModelCatalogEntry, ModelEffort, ModelTier } from '@openartifactsai/protocol';
import { Button, SelectInput } from '@openartifactsai/ui';
import { Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ModelPicker } from '../../components/ModelPicker.tsx';
import { errorText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { EFFORT_LABELS, harnessChoiceOf, harnessDraftOf, pickerModels, type HarnessChoiceDraft } from '../../lib/model-picker.ts';
import { models as modelRoutes } from '../../lib/models-backend.ts';

const TIERS: readonly { tier: ModelTier; label: 'sourceModelDefault' | 'sourceModelQuick' | 'sourceModelComplex' }[] = [
  { tier: 'default', label: 'sourceModelDefault' },
  { tier: 'quick', label: 'sourceModelQuick' },
  { tier: 'complex', label: 'sourceModelComplex' },
];

/** The harness name of `harness:<name>`. */
export function harnessNameOf(provider: string): string {
  return provider.startsWith('harness:') ? provider.slice('harness:'.length) : provider;
}

/** The app's list, read once the editor opens; `refresh` reads it again. */
function useCatalog(provider: string, lists: boolean): { models: ModelCatalogEntry[]; loading: boolean; error: string; refresh(): void } {
  const [state, setState] = useState<{ models: ModelCatalogEntry[]; loading: boolean; error: string }>({ models: [], loading: lists, error: '' });
  const read = (refresh: boolean): (() => void) => {
    let live = true;
    setState((current) => ({ ...current, loading: true, error: '' }));
    modelRoutes.modelsCatalog(provider, refresh).then(
      (answer) => live && setState({ models: answer.models, loading: false, error: answer.error ?? '' }),
      (failure: unknown) => live && setState((current) => ({ ...current, loading: false, error: errorText(failure) })),
    );
    return () => {
      live = false;
    };
  };
  useEffect(() => (lists ? read(false) : undefined), [provider, lists]);
  return { ...state, refresh: () => void read(true) };
}

/** The editor of one app's choice. */
export function HarnessChoiceEditor({ harness, onSaved, onCancel }: { harness: HarnessSourceView; onSaved(): void; onCancel(): void }) {
  const cli = harness.cli!;
  const [draft, setDraft] = useState<HarnessChoiceDraft>(() => harnessDraftOf(cli.choice));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const catalog = useCatalog(harness.provider, cli.model && cli.lists);
  const models = useMemo(() => pickerModels(catalog.models, cli.known), [catalog.models, cli.known]);
  const chosen = Object.keys(harnessChoiceOf(harnessDraftOf(cli.choice))).length > 0;

  const save = async (choice = harnessChoiceOf(draft)): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await modelRoutes.modelsSet({ harness: { name: harnessNameOf(harness.provider), choice } });
      setBusy(false);
      onSaved();
    } catch (failure) {
      setBusy(false);
      setError(t('usageCouldNotChange', { error: errorText(failure) }));
    }
  };

  const defaultLabelOf = (tier: ModelTier): string => {
    const own = cli.defaults[tier];
    if (own) return t('harnessAppDefaultNamed', { model: own });
    return tier === 'default' ? t('harnessAppDefaultOption') : t('sourceModelSameAsDefault');
  };
  const way = harness.way === 'adapter' ? t('harnessWayAdapter') : t('harnessWayMcp');

  return (
    <form
      data-harness-choice={harnessNameOf(harness.provider)}
      aria-label={t('harnessChoiceTitle', { app: harness.title })}
      className="mt-2 rounded-xl border border-line p-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="mb-2 text-[13px] font-semibold">{t('harnessChoiceTitle', { app: harness.title })}</div>
      {cli.applies ? null : (
        <p data-harness-not-applied="" className="mb-2 mt-0 flex items-start gap-1.5 text-xs text-fg-muted">
          <Info className="mt-px size-3.5 shrink-0" />
          <span>{t('harnessNotApplied', { app: harness.title, way })}</span>
        </p>
      )}
      {cli.model ? (
        <div className="rounded-lg bg-surface-2 p-2.5">
          {TIERS.map(({ tier, label }) => (
            <div key={tier} className="mt-3 first:mt-0">
              <div aria-hidden="true" className="mb-1 block text-xs font-medium">{t(label)}</div>
              <ModelPicker
                name={tier}
                aria-label={t(label)}
                value={draft[tier]}
                models={models}
                defaultLabel={defaultLabelOf(tier)}
                loading={catalog.loading}
                error={catalog.error}
                onRefresh={cli.lists ? catalog.refresh : undefined}
                className="bg-surface"
                onChange={(value) => setDraft((current) => ({ ...current, [tier]: value }))}
              />
            </div>
          ))}
          <div className="mt-2 text-xs text-fg-muted">{t('harnessModelsHint')}</div>
        </div>
      ) : null}
      {cli.efforts.length ? (
        <div className="mt-3" data-harness-effort={draft.effort}>
          <div aria-hidden="true" className="mb-1 block text-xs font-medium">{t('sourceEffort')}</div>
          <SelectInput
            aria-label={t('sourceEffort')}
            value={draft.effort}
            className="h-8 w-56 text-[13px]"
            options={[{ value: '', label: t('harnessAppDefaultOption') }, ...cli.efforts.map((effort) => ({ value: effort, label: t(EFFORT_LABELS[effort]) }))]}
            onChange={(effort) => setDraft((current) => ({ ...current, effort: effort as ModelEffort | '' }))}
          />
          <div className="mt-1 text-xs text-fg-muted">{t('effortHint')}</div>
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="mt-2 text-xs text-danger">
          {error}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {chosen ? (
          <Button size="sm" variant="ghost" className="mr-auto" disabled={busy} data-harness-reset="" onClick={() => void save({})}>
            {t('harnessReset')}
          </Button>
        ) : null}
        <Button size="sm" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" size="sm" variant="primary" disabled={busy} data-harness-save="">
          {t('sourceSave')}
        </Button>
      </div>
    </form>
  );
}
