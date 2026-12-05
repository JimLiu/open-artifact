/** Entry point of the Slides editor page. */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster, TooltipProvider } from '@openartifactsai/ui';
import { App } from './App.tsx';
import { InlineView } from './components/InlineView.tsx';
import { isInlineView } from './lib/inline-view.ts';
import { addTextScaleMeta } from './lib/text-scale.ts';
import './styles.css';

addTextScaleMeta(document, navigator.userAgent);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      {isInlineView(window) ? <InlineView /> : <App />}
      <Toaster />
    </TooltipProvider>
  </StrictMode>,
);
