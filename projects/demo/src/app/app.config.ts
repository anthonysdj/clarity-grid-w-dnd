import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideDataGridStorage } from '@tontonton/clarity-grid-w-dnd';
import { ServerGridStorage } from './server-grid-storage';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Grid settings live on the server (the mock API in server/mock-api.mjs, in memory), per user, instead
    // of in localStorage. Loaded once before the app shows, so grids start with their saved layout.
    provideAppInitializer(() => inject(ServerGridStorage).load()),
    // Every grid saves its settings under 'dg-demo:' + its storageKey, e.g. 'dg-demo:tasks-grid'.
    // Without `storage`, they'd go to localStorage.
    provideDataGridStorage(() => ({ prefix: 'dg-demo:', storage: inject(ServerGridStorage) })),
  ],
};
