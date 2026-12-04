import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideDataGridStorage } from '@tontonton/clarity-grid-w-dnd';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Every grid saves its settings under 'dg-demo:' + its storageKey, e.g. 'dg-demo:employees-grid'.
    // A real app could add the signed-in user: prefix: () => `my-app:${auth.userId()}:`.
    provideDataGridStorage({ prefix: 'dg-demo:' }),
  ]
};
