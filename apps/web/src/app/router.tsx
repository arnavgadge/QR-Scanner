import { createBrowserRouter, createHashRouter } from 'react-router-dom';
import { desktopRoutes, webRoutes } from './routes';

// The desktop app loads from local files, where only hash URLs work.
const createRouter = import.meta.env.MODE === 'desktop' ? createHashRouter : createBrowserRouter;

// Functions, so the build for one app drops the other app's routes (and their pages).
export const router = createRouter(
  import.meta.env.MODE === 'desktop' ? desktopRoutes() : webRoutes(),
);
