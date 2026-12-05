import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Shell } from "../shell/Shell.tsx";
import { getShellCounts } from "../shell/server.ts";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "道路対応台帳" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  loader: () => getShellCounts(),
  shellComponent: RootDocument,
  component: Layout,
});

function Layout() {
  return (
    <Shell counts={Route.useLoaderData()}>
      <Outlet />
    </Shell>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
