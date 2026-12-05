/** Entry point of a cloud host's home page (the local daemon's is the library page, `library/main.tsx`). */

import '../lib/legacy-storage.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster, TooltipProvider } from '@openartifactsai/ui';
import { locale } from '../lib/i18n.ts';
import { App } from './App.tsx';
import '../styles.css';

document.documentElement.lang = locale;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <Toaster>
        <App />
      </Toaster>
    </TooltipProvider>
  </StrictMode>,
);
