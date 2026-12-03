/**
 * The page's connection to its host: installs `window.openartifact` (unless
 * a host already did) and resolves the capabilities the editor uses.
 */

import type { AgentCapability, ArtifactCapability, AssetsCapability, DownloadsCapability, RoomCapability, ShellConnection, Viewer } from '@open-artifact/runtime';
import { connectHost, sessionSlot } from '@open-artifact/editor-kit';
import { setVideoLimit } from '@open-artifact/editor-kit/video-shrink';

export { artifactPath, projectPath } from '@open-artifact/editor-kit';

/** Everything the editor talks to. Missing capabilities are `null`. */
export interface Session {
  artifact: ArtifactCapability;
  assets: AssetsCapability | null;
  agent: AgentCapability | null;
  room: RoomCapability | null;
  downloads: DownloadsCapability | null;
  viewer: Viewer;
  canEdit: boolean;
  /** The Open Artifact Shell framing this page, if any. */
  shell: ShellConnection | null;
}

const slot = sessionSlot<Session>();

/** The session; throws before {@link startSession} resolved. */
export const session = slot.session;

/** The session, or `null` before it started. */
export const maybeSession = slot.maybeSession;

/** Connects to the host. Rejects when the artifact capability is unavailable. */
export async function startSession(): Promise<Session> {
  const { caps, viewer, abilities, shell } = await connectHost(['artifact', 'assets', 'agent', 'room', 'downloads']);
  const { artifact, assets, agent, room, downloads } = caps;
  if (!artifact) throw new Error('This page could not reach its artifact. Open it again from your agent.');
  // Videos up to what the host stores go in as they are; larger ones are shrunk to fit first.
  setVideoLimit(assets?.maxBytes);
  return slot.set({ artifact, assets, agent, room, downloads, viewer, canEdit: abilities.canEdit, shell });
}
