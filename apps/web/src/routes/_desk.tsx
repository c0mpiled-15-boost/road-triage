import { Outlet, createFileRoute } from "@tanstack/react-router";
import { Shell } from "../shell/Shell.tsx";
import { getShellData } from "../shell/server.ts";

export const Route = createFileRoute("/_desk")({
  loader: () => getShellData(),
  component: DeskLayout,
});

function DeskLayout() {
  return (
    <Shell data={Route.useLoaderData()}>
      <Outlet />
    </Shell>
  );
}
