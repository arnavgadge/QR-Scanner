import { lazy, Suspense } from 'react';
import { Navigate, type RouteObject } from 'react-router-dom';
import { RequireAdmin, RequireStationOrAuth } from '../features/auth';
import { CompaniesShell } from '../features/companies/CompaniesShell';
import { AdminLayout } from '../layouts/AdminLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { OperatorLayout } from '../layouts/OperatorLayout';
import LoginPage from '../pages/auth/LoginPage';
import HistoryPage from '../pages/operator/HistoryPage';
import ScanPage from '../pages/operator/ScanPage';

const lazyEl = (el: React.ReactNode) => <Suspense fallback={<p>…</p>}>{el}</Suspense>;

/** A lazily loaded desktop-only page (the whole branch is dropped from the web build). */
const desktopPage = (load: () => Promise<{ default: React.ComponentType }>) => {
  const Page = lazy(load);
  return lazyEl(<Page />);
};

/**
 * Desktop app: the scan page is home (no sign-in, no setup). "Admin" leads to the admin password
 * (created on the first click) and then Settings; every Settings page is behind RequireAdmin.
 * /recover and /promote check the password or recovery code themselves (they work while the main
 * computer is down, when nobody can sign in).
 */
export function desktopRoutes(): RouteObject[] {
  // Settings pages are lazy-loaded; the scan page never downloads them.
  const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage'));
  const AdminImportPage = lazy(() => import('../pages/admin/AdminImportPage'));
  const AdminHistoryPage = lazy(() => import('../pages/admin/AdminHistoryPage'));
  return [
    {
      element: <RequireStationOrAuth />,
      children: [
        {
          element: <CompaniesShell />,
          children: [
            {
              element: desktopPage(() => import('../desktop/HomeLayout')),
              children: [
                { path: '/', element: <ScanPage /> },
                { path: '/admin', element: desktopPage(() => import('../desktop/AdminEntry')) },
                {
                  path: '/recover',
                  element: desktopPage(() => import('../desktop/pages/RecoverPage')),
                },
                {
                  path: '/promote',
                  element: desktopPage(() => import('../desktop/pages/PromotePage')),
                },
              ],
            },
            {
              element: <RequireAdmin />,
              children: [
                {
                  element: desktopPage(() => import('../desktop/settings/SettingsLayout')),
                  children: [
                    { path: '/settings', element: <Navigate to="/settings/companies" replace /> },
                    {
                      path: '/settings/companies',
                      element: desktopPage(() => import('../desktop/settings/CompaniesSettings')),
                    },
                    {
                      path: '/settings/labels',
                      element: desktopPage(
                        () => import('../desktop/settings/LabelsPrinterSettings'),
                      ),
                    },
                    {
                      path: '/settings/stations',
                      element: desktopPage(() => import('../desktop/pages/StationsPage')),
                    },
                    {
                      path: '/settings/data',
                      element: desktopPage(() => import('../desktop/settings/DataSettings')),
                      children: [
                        { index: true, element: <Navigate to="/settings/data/import" replace /> },
                        { path: 'import', element: lazyEl(<AdminImportPage />) },
                        {
                          path: 'export',
                          element: desktopPage(() => import('../desktop/settings/ExportSettings')),
                        },
                        {
                          path: 'find',
                          element: desktopPage(() => import('../desktop/pages/FindSerialPage')),
                        },
                        { path: 'history', element: lazyEl(<AdminHistoryPage />) },
                        { path: 'dashboard', element: lazyEl(<AdminDashboardPage />) },
                      ],
                    },
                    {
                      path: '/settings/backup',
                      element: desktopPage(() => import('../desktop/settings/BackupSettings')),
                    },
                    {
                      path: '/settings/computer',
                      element: desktopPage(() => import('../desktop/settings/ComputerSettings')),
                    },
                    {
                      path: '/settings/account',
                      element: desktopPage(() => import('../desktop/settings/AccountSettings')),
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ];
}

/** Web app (Firebase): sign-in for everyone, operator pages, the admin area. */
export function webRoutes(): RouteObject[] {
  // Admin routes are lazy-loaded; operators never download them.
  const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage'));
  const AdminImportPage = lazy(() => import('../pages/admin/AdminImportPage'));
  const AdminExportPage = lazy(() => import('../pages/admin/AdminExportPage'));
  const AdminCompaniesPage = lazy(() => import('../pages/admin/AdminCompaniesPage'));
  const AdminUsersPage = lazy(() => import('../pages/admin/AdminUsersPage'));
  const AdminHistoryPage = lazy(() => import('../pages/admin/AdminHistoryPage'));
  return [
    {
      element: <AuthLayout />,
      children: [{ path: '/login', element: <LoginPage /> }],
    },
    {
      element: <RequireStationOrAuth />,
      children: [
        {
          // Loads active companies once for everything below (signed-in users only).
          element: <CompaniesShell />,
          children: [
            // Operator routes: any signed-in active user (operators and admins).
            {
              element: <OperatorLayout />,
              children: [
                { path: '/', element: <ScanPage /> },
                { path: '/scan', element: <ScanPage /> },
                { path: '/history', element: <HistoryPage /> },
              ],
            },
            // Admin routes: admins only (UI guard; Firestore rules are the real enforcement).
            {
              element: <RequireAdmin />,
              children: [
                {
                  element: <AdminLayout />,
                  children: [
                    { path: '/admin', element: lazyEl(<AdminDashboardPage />) },
                    { path: '/admin/import', element: lazyEl(<AdminImportPage />) },
                    { path: '/admin/export', element: lazyEl(<AdminExportPage />) },
                    { path: '/admin/companies', element: lazyEl(<AdminCompaniesPage />) },
                    { path: '/admin/users', element: lazyEl(<AdminUsersPage />) },
                    { path: '/admin/history', element: lazyEl(<AdminHistoryPage />) },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ];
}
