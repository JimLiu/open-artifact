/** The cloud home page's store: the library, the host, the trash, an upload and the open dialogs. */

import { create } from 'zustand';
import type { ArtifactView } from '@openartifactsai/protocol';
import type { HomeHost } from './host.ts';
import { NO_LIST_FILTERS, type ListFilters } from './model.ts';
import type { TrashedView } from './trash.ts';
import type { UploadEvent, UploadState } from './upload.ts';
import { uploadStep } from './upload.ts';

/** The cloud home page's tabs. */
export type CloudTab = 'artifacts' | 'types' | 'trash' | 'models';

/**
 * The tab the cloud home page opens on: the Trash for `/#trash` (where a trashed artifact's address sends its owner),
 * the site's types for `/#types` (where a type's page links back to), Models for `/#models` (where the Shell's AI models
 * panel links).
 */
export function initialCloudTab(hash: string = typeof location === 'undefined' ? '' : location.hash): CloudTab {
  return hash === '#trash' ? 'trash' : hash === '#types' ? 'types' : hash === '#models' ? 'models' : 'artifacts';
}

/** State of the home page. */
export interface HomeState {
  /** Every artifact; `null` until loaded. */
  artifacts: ArtifactView[] | null;
  /** A site's library: the search box's text and the filter menu's picks. Kept on this page only. */
  listFilters: ListFilters;
  /** The last load failure. */
  error: string | null;
  /** The embedding host, once it said hello. */
  host: HomeHost | null;
  /** The artifact the rename dialog renames, while it is open. */
  renaming: ArtifactView | null;
  /**
   * The artifact just deleted, while its undo shows (`trash`: on a cloud host, moved to the trash; `webShared`: its
   * web link stays live).
   */
  undo: { id: string; title: string; trash?: boolean; webShared?: boolean } | null;
  /** The cloud home page's tab. */
  cloudTab: CloudTab;
  /** The cloud home page's trash; `null` until loaded. */
  trash: TrashedView[] | null;
  /** The host said it cannot delete for good (501): "Delete forever" is not offered any more. */
  purgeUnsupported: boolean;
  /** The trashed artifact the "Delete forever" confirmation is about, while it is open. */
  purging: { id: string; title: string } | null;
  /** The upload of a zip (cloud home page). */
  upload: UploadState;
}

/** Changes to the home page's state. */
export interface HomeActions {
  setArtifacts(artifacts: ArtifactView[]): void;
  setListFilters(filters: ListFilters): void;
  setError(error: string | null): void;
  setHost(host: HomeHost | null): void;
  setRenaming(artifact: ArtifactView | null): void;
  setUndo(undo: HomeState['undo']): void;
  setCloudTab(tab: CloudTab): void;
  setTrash(trash: TrashedView[] | null): void;
  setPurgeUnsupported(): void;
  setPurging(purging: HomeState['purging']): void;
  uploadEvent(event: UploadEvent): void;
}

/** The home page's store. */
export const useHome = create<HomeState & HomeActions>()((set) => ({
  artifacts: null,
  listFilters: NO_LIST_FILTERS,
  error: null,
  host: null,
  renaming: null,
  undo: null,
  cloudTab: initialCloudTab(),
  trash: null,
  purgeUnsupported: false,
  purging: null,
  upload: { kind: 'idle' },

  setArtifacts: (artifacts) => set({ artifacts }),
  setListFilters: (listFilters) => set({ listFilters }),
  setError: (error) => set({ error }),
  setHost: (host) => set({ host }),
  setRenaming: (renaming) => set({ renaming }),
  setUndo: (undo) => set({ undo }),
  setCloudTab: (cloudTab) => set({ cloudTab }),
  setTrash: (trash) => set({ trash }),
  setPurgeUnsupported: () => set({ purgeUnsupported: true }),
  setPurging: (purging) => set({ purging }),
  uploadEvent: (event) => set((state) => ({ upload: uploadStep(state.upload, event) })),
}));
