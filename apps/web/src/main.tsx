import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router";
import { AppShell } from "./shells.tsx";
import { ErrorBoundary, StatusText } from "./ui.tsx";
import { ApiStatus } from "./ApiStatus.tsx";
import "./styles.css";

function Home() {
  return (
    <AppShell>
      <div className="home">
        <h1>Trestel</h1>
        <p className="muted">Technical interview workspace</p>
        <ApiStatus />
      </div>
    </AppShell>
  );
}

function NotFound() {
  return (
    <AppShell>
      <h1>Page not found</h1>
      <p>Return to Trestel using the link in the header.</p>
    </AppShell>
  );
}

type AppRoute = RouteObject & { path: "/" | "/dev/ui" | "*" };
const routes: AppRoute[] = [
  { path: "/", element: <Home /> },
  { path: "*", element: <NotFound /> },
];
if (import.meta.env.DEV) {
  const Gallery = lazy(() => import("./dev/Gallery.tsx"));
  routes.unshift({
    path: "/dev/ui",
    element: (
      <Suspense
        fallback={
          <AppShell>
            <StatusText live>Loading component gallery…</StatusText>
          </AppShell>
        }
      >
        <Gallery />
      </Suspense>
    ),
  });
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
  <ErrorBoundary>
    <RouterProvider router={createBrowserRouter(routes)} />
  </ErrorBoundary>,
);
