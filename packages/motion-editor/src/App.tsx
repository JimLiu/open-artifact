import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { LoaderCircle } from 'lucide-react';
import { watchAgentVersion } from '@open-artifact/editor-kit';
import { AgentChangeCard, AllComments, Announcer } from '@open-artifact/editor-kit/react';
import type { HistoryVersion } from '@open-artifact/runtime';
import { HistoryPanel } from '@open-artifact/ui';
import { useAppPhase } from './app/start.ts';
import { OPEN_FAILED, OPENING } from './app/words.ts';
import { useAgentBadge } from './comments/CommentLayer.tsx';
import { filmComments } from './comments/comments.ts';
import { COMMENTS_HINT } from './comments/words.ts';
import { maybeSession } from './host/session.ts';
import { SidePanel } from './panels/SidePanel.tsx';
import { Notices } from './player/Notices.tsx';
import { Player } from './player/Player.tsx';
import { SceneWords } from './reading/SceneWords.tsx';
import { useWorking } from './stores/working.ts';
import { Timeline } from './timeline/Timeline.tsx';
import { setFullscreenTarget } from './transport/fullscreen.ts';
import { TopBars, Transport, useToolbarRoom } from './transport/Transport.tsx';
import { SpokenLines } from './voiceover/SpokenLines.tsx';


function VideoPage(): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const agent = useAgentBadge();
  const busy = useWorking((s) => s.activity === 'working');
  const waitingForPerson = useWorking((s) => s.waitsOnYou);
  const connected = maybeSession();
  const history = connected?.history;
  const [version, setVersion] = useState<HistoryVersion>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyView = useMemo(() => history && {
    ...history,
    async list() {
      const { versions } = await history.list();
      return { versions, notices: [], canRestore: false };
    },
  }, [history]);
  useEffect(() => {
    if (history) return watchAgentVersion(history, setVersion);
  }, [history]);
  useToolbarRoom(root);
  useEffect(() => {
    setFullscreenTarget(root.current);
    return () => setFullscreenTarget(null);
  }, []);
  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-chrome text-chrome-fg">
      <main ref={root} className="relative flex min-w-0 flex-1 flex-col bg-chrome">
        <TopBars />
        <Notices />
        <div className="shrink-0 px-2">
          <AgentChangeCard status={{ available: agent.available, name: agent.name, busy, waitingForPerson }} version={version}
            onOpenHistory={historyView ? () => setHistoryOpen(true) : undefined} />
        </div>
        <Player />
        <Timeline />
        <Transport />
        <SceneWords />
        <SpokenLines />
      </main>
      <SidePanel />
      {historyOpen && historyView ? (
        <aside className="absolute inset-y-0 right-0 z-20 flex w-80 max-w-[75vw] shrink-0 flex-col border-l border-line bg-surface lg:static" aria-label="Version history">
          <HistoryPanel className="min-h-0 flex-1" history={historyView}
            viewerId={connected?.viewer.id} onClose={() => setHistoryOpen(false)} />
        </aside>
      ) : null}
      <AllComments comments={filmComments} agent={agent} top={8} hint={COMMENTS_HINT} />
      <Announcer />
    </div>
  );
}

export function App(): ReactElement {
  const phase = useAppPhase((s) => s.phase);
  const error = useAppPhase((s) => s.error);
  switch (phase) {
    case 'starting':
      return (
        <div role="status" className="flex h-dvh items-center justify-center gap-2 bg-chrome text-[13px] text-chrome-muted">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {OPENING}
        </div>
      );
    case 'failed':
      return (
        <div role="alert" className="flex h-dvh flex-col items-center justify-center gap-1 bg-chrome px-6 text-center">
          <p className="text-[15px] font-medium">{OPEN_FAILED}</p>
          {error !== null ? <p className="text-[13px] text-chrome-muted">{error}</p> : null}
        </div>
      );
    case 'ready':
      return <VideoPage />;
    default: {
      const never: never = phase;
      return never;
    }
  }
}
