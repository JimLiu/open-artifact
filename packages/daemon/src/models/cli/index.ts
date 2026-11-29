/**
 * The harnesses whose own command line can write for a page (a profile's `generate`), as sources the consent dialog
 * offers. Wiring them into the consent code is the caller's: {@link cliSources} only says which there are, whether
 * each can run on this computer, and makes the source.
 */

import type { ModelProvider } from '@open-artifact/model-gateway';
import type { HarnessGenerateIsolation, HarnessNoteCode, HarnessProfile, TierModels } from '@open-artifact/protocol';
import { harnessProfile, listProfiles, validGenerate } from '../../harness-profiles.ts';
import { cliAvailable, createCliProvider, type CliProviderOptions } from './provider.ts';

export { buildArgs, takesSystem, type GenerateValues } from './args.ts';
export { renderPrompt } from './prompt.ts';
export { outputParser, parseOutput, streams, type CliEvent, type CliOutputParser } from './parsers/index.ts';
export { runCli, killTree, type CliRunOptions, type CliRunOutcome } from './process.ts';
export {
  CHILD_ENV,
  CLI_AVAILABLE_CACHE_MS,
  CLI_FAILURE_MESSAGES,
  childEnv,
  cliAvailable,
  cliProgram,
  createCliProvider,
  stderrTail,
  type CliAvailability,
  type CliProviderOptions,
} from './provider.ts';

/** One harness whose command line can write for a page. */
export interface CliSource {
  harness: string;
  title: string;
  /** Its command line was found on this computer. */
  available: boolean;
  /** Why it is not available. */
  reason?: string;
  /** The line the consent dialog shows for it: whose plan pays, and for `read-only`, what it can still read. */
  note?: string;
  /** What {@link note} says, for the Shell to word ({@link cliNoteCode}). */
  noteCode?: HarnessNoteCode;
  isolation: HarnessGenerateIsolation;
  provider(): ModelProvider;
  /** Each tier's model (`default` is empty when the CLI's own default answers). */
  models: TierModels;
}

/**
 * The consent dialog's line for a command-line source of `title`, in English (a Shell words {@link cliNoteCode} in its
 * own language). For `read-only`, a warning: the command line reads files while it writes, the page's text can steer
 * it, and what it reads can come back to the page.
 */
export function cliNote(title: string, isolation: HarnessGenerateIsolation): string {
  const plan = `Uses your ${title} plan.`;
  return isolation === 'read-only'
    ? `${plan} Warning: while it writes, ${title}'s command line can read files on this computer. Text in the page can steer it, and what it reads can come back to this page.`
    : plan;
}

/** What {@link cliNote} says. */
export function cliNoteCode(isolation: HarnessGenerateIsolation): HarnessNoteCode {
  return isolation === 'read-only' ? 'cli-read-only' : 'plan';
}

/**
 * The command-line sources of `profiles` (default: every profile the daemon knows, as {@link harnessProfile} reads
 * it, so a `generate` an adapter reported is never among them). A profile whose `generate` does not have the
 * expected shape is left out.
 */
export async function cliSources(
  profiles: readonly HarnessProfile[] = listProfiles().map((listing) => harnessProfile(listing.name)),
  options: Omit<CliProviderOptions, 'label'> = {},
): Promise<CliSource[]> {
  const out: CliSource[] = [];
  for (const profile of profiles) {
    const generate = profile.generate === undefined ? null : validGenerate(profile.generate);
    if (!generate) continue;
    const title = profile.title || profile.name;
    const found = await cliAvailable(generate, options.home ? { home: options.home } : {});
    const models: TierModels = { default: generate.models?.default ?? '' };
    if (generate.models?.quick) models.quick = generate.models.quick;
    if (generate.models?.complex) models.complex = generate.models.complex;
    out.push({
      harness: profile.name,
      title,
      available: found.available,
      ...(found.reason ? { reason: found.reason } : {}),
      note: cliNote(title, generate.isolation),
      noteCode: cliNoteCode(generate.isolation),
      isolation: generate.isolation,
      provider: () => createCliProvider(profile.name, generate, { ...options, label: title }),
      models,
    });
  }
  return out;
}
