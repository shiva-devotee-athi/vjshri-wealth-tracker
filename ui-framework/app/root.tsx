import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from 'react-router';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './styles/app.css';
import { Splash } from './components/loader';
import { queryClient } from './lib/api';

export const meta = () => [{ title: 'VJshri WEALTH & MEMBERSHIP' }];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/logo.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <ToastContainer position="bottom-right" autoClose={3500} />
    </QueryClientProvider>
  );
}

export const HydrateFallback = () => <Splash />;

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <main className="center">
      <h1>{isRouteErrorResponse(error) && error.status === 404 ? 'Page not found' : 'This page could not load'}</h1>
      <p><a href="/">Go to the home page</a></p>
    </main>
  );
}
