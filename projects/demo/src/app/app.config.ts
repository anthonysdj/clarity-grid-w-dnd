import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Each page is a lazy route with its own settings context on the server (the mock API in
    // server/mock-api.mjs, in memory): its grid storage and the load before it shows are set up per route, in
    // app.routes.ts. Nothing is loaded at app start.
    provideRouter(routes),
  ],
};
