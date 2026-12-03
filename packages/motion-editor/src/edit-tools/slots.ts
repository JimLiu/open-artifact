/**
 * Tools other parts of the page add to the editing tools, between Add video and Split (Add title, Add shape). Each
 * says whether it shows now; a tool that is not ready yet registers nothing, or says it is hidden.
 */

import type { ReactNode } from 'react';
import { create } from 'zustand';

export const EDIT_TOOL_ORDER = { title: 10, shape: 20 } as const;

export interface EditTool {
  id: string;
  order: number;
  /** Shown in the bar; a tool may be registered and still kept out of sight. */
  shown: () => boolean;
  render: (state: { off: string | null }) => ReactNode;
}

export const useEditTools = create<{ tools: readonly EditTool[] }>()(() => ({ tools: [] }));

export function registerEditTool(tool: EditTool): () => void {
  useEditTools.setState((state) => ({ tools: [...state.tools.filter((known) => known.id !== tool.id), tool].sort((a, b) => a.order - b.order) }));
  return () => useEditTools.setState((state) => ({ tools: state.tools.filter((known) => known !== tool) }));
}
