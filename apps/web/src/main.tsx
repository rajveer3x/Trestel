import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Link, RouterProvider, type RouteObject } from "react-router";
import { AppShell } from "./shells.tsx";
import { ErrorBoundary, StatusText } from "./ui.tsx";
import { ApiStatus } from "./ApiStatus.tsx";
import { Account, SessionLayout, SignIn } from "./Session.tsx";
import { AssessmentEditor } from "./AssessmentEditor.tsx";
import { AssessmentLibrary } from "./AssessmentLibrary.tsx";
import { InterviewRoom, InterviewWorkspace } from "./InterviewWorkspace.tsx";
import { JoinInterview, captureInvitationFragment } from "./JoinInterview.tsx";
import { NewInterview } from "./NewInterview.tsx";
import { OwnerWorkspace } from "./OwnerWorkspace.tsx";
import "./styles.css";

function Home() {
  return (
    <AppShell navigation={<Link to="/sign-in">Sign in</Link>}>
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

type AppRoute = RouteObject & {
  path?:
    | "/"
    | "/sign-in"
    | "/join"
    | "/account"
    | "/ops"
    | "/assessments"
    | "/assessments/new"
    | "/assessments/:assessmentId"
    | "/interviews"
    | "/interviews/new"
    | "/rooms/:roomId"
    | "/dev/ui"
    | "*";
  children?: AppRoute[];
};
const routes: AppRoute[] = [
  { path: "/", element: <Home /> },
  {
    element: <SessionLayout />,
    children: [
      { path: "/sign-in", element: <SignIn /> },
      { path: "/join", element: <JoinInterview /> },
      { path: "/account", element: <Account requiredRole="owner" /> },
      { path: "/ops", element: <Account requiredRole="operator" /> },
      { path: "/rooms/:roomId", element: <InterviewRoom /> },
      {
        element: <OwnerWorkspace />,
        children: [
          { path: "/interviews", element: <InterviewWorkspace /> },
          { path: "/interviews/new", element: <NewInterview /> },
          { path: "/assessments", element: <AssessmentLibrary /> },
          { path: "/assessments/new", element: <AssessmentEditor /> },
          { path: "/assessments/:assessmentId", element: <AssessmentEditor /> },
        ],
      },
    ],
  },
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

captureInvitationFragment();

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");
createRoot(root).render(
  <ErrorBoundary>
    <RouterProvider router={createBrowserRouter(routes)} />
  </ErrorBoundary>,
);
