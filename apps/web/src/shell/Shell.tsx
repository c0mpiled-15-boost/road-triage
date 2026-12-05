import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./Icon.tsx";

export const CITY = { name: "潮見野市", unit: "道路維持課" } as const;

const menu = [
  { to: "/", label: "届いた連絡", icon: "inbox", count: "pending" },
  { to: "/dispatch", label: "今日の対応", icon: "calendar", count: undefined },
  { to: "/review", label: "改善案レビュー", icon: "rules", count: "review" },
  { to: "/releases", label: "更新通知", icon: "bell", count: undefined },
] as const satisfies ReadonlyArray<{
  to: string;
  label: string;
  icon: IconName;
  count: "pending" | "review" | undefined;
}>;

export interface ShellCounts {
  readonly pending: number;
  /** Factory proposals waiting for the supervisor's decision. */
  readonly review: number;
  /** The desk's date, written by the server so the page does not change on hydration. */
  readonly today: string;
}

export function Shell({ counts, children }: { counts: ShellCounts; children: ReactNode }) {
  return (
    <div className="shell">
      <aside id="sidebar">
        <div className="identity">
          <span className="seal" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div>
            <b>{CITY.name}</b>
            <span>{CITY.unit}</span>
          </div>
        </div>
        <nav aria-label="業務メニュー" className="menu">
          {menu.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: true, includeSearch: false }}
              activeProps={{ "aria-current": "page" }}
            >
              <Icon name={item.icon} />
              {item.label}
              {item.count === undefined || counts[item.count] === 0 ? null : (
                <small>{counts[item.count]}</small>
              )}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <nav className="crumb" aria-label="パンくずリスト">
            {CITY.name} {CITY.unit}
          </nav>
          <span className="workdate">
            <Icon name="calendar" />
            {counts.today}
          </span>
        </div>
        <main id="main">{children}</main>
      </div>
    </div>
  );
}
