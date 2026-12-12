import type { Identity } from "@trestel/contracts";
import { Link, Navigate, Outlet, useOutletContext } from "react-router";
import { Account, useSession } from "./Session.tsx";
import { AppShell } from "./shells.tsx";

export function OwnerWorkspace() {
  const { session } = useSession();
  if (session.state !== "signed-in") return <Navigate replace to="/sign-in" />;
  if (session.identity.role !== "owner") return <Account requiredRole="owner" />;

  return (
    <AppShell
      navigation={
        <nav aria-label="Workspace">
          <Link to="/account">Account</Link>
        </nav>
      }
    >
      <Outlet key={session.identity.userId} context={session.identity} />
    </AppShell>
  );
}

export function useWorkspaceOwner() {
  return useOutletContext<Identity>();
}
