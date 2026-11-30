import type { AgentStatus, HistoryVersion } from '@open-artifact/runtime';

export interface AgentChangeCardProps {
  status: Pick<AgentStatus, 'available' | 'busy' | 'waitingForPerson' | 'name'>;
  version?: HistoryVersion;
  onOpenHistory?: () => void;
}

const changes = { added: 'Added', edited: 'Edited', deleted: 'Deleted' } as const;
const shownPaths = 3;

/** Reports the agent's work without interrupting the current editor view. */
export function AgentChangeCard({ status, version, onOpenHistory }: AgentChangeCardProps) {
  const name = status.name || 'Agent';
  let progress: string | undefined;
  if (status.available && status.waitingForPerson) progress = `${name} is waiting for your answer.`;
  else if (status.available && status.busy) progress = `${name} is working…`;
  const title = version && `Version ${version.n} by ${version.author.name || 'Agent'}`;
  const more = (version?.files.length ?? 0) - shownPaths;
  const visible = Boolean(progress || version);

  return (
    <div className={visible ? 'flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg' : undefined}>
      <div role="status" className={visible ? 'min-w-0 flex-1 break-words' : 'sr-only'}>
        {progress && <p className="m-0 font-medium">{progress}</p>}
        {title && <p className="m-0 font-medium">{title}</p>}
      </div>
      {version && onOpenHistory && (
        <button type="button" className="min-h-6 rounded px-1 text-accent underline underline-offset-2" onClick={onOpenHistory}>
          View history
        </button>
      )}
      {version && (
        <ul className="m-0 w-full break-all pl-4 text-fg-muted">
          {version.files.slice(0, shownPaths).map(({ op, path }) => (
            <li key={path}>{changes[op]} {path.replace(/^(db|project)\//, '')}</li>
          ))}
          {more > 0 && <li>And {more} more</li>}
        </ul>
      )}
    </div>
  );
}
