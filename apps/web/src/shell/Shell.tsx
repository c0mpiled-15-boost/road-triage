import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CityEmblem } from "./CityEmblem.tsx";
import type { Inquiry } from "../inbox/inquiry.ts";
import { formatReceivedAt } from "../inbox/wording.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./Icon.tsx";

export const CITY = {
  name: "Shiomino City",
  office: "Shiomino City Hall",
  department: "Road Maintenance",
} as const;

const menu = [
  { to: "/", label: "Incoming reports", icon: "inbox", count: "pending" },
  { to: "/dispatch", label: "Today’s dispatch", icon: "calendar", count: undefined },
  { to: "/review", label: "Factory review", icon: "rules", count: "review" },
  { to: "/tickets", label: "Tickets", icon: "ticket", count: "tickets" },
  { to: "/releases", label: "Release updates", icon: "bell", count: undefined },
  { to: "/conditions", label: "Operating conditions", icon: "compose", count: undefined },
] as const satisfies ReadonlyArray<{
  to: string;
  label: string;
  icon: IconName;
  count: "pending" | "review" | "tickets" | undefined;
}>;

export interface ShellData {
  readonly pending: number;
  /** Factory proposals waiting for the supervisor's decision. */
  readonly review: number;
  /** Staff tickets the factory has not classified yet. */
  readonly tickets: number;
  /** The desk's date, written by the server so the page does not change on hydration. */
  readonly today: string;
  /** Newest reports first, for the sidebar's history list. */
  readonly recent: ReadonlyArray<Pick<Inquiry, "id" | "place" | "receivedAt">>;
}

export function Shell({ data, children }: { data: ShellData; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      const button = menuButton.current;
      if (event.key === "Escape" && button !== null && button.getClientRects().length > 0) {
        setMenuOpen(false);
        button.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  function closeMobileMenu() {
    if (menuOpen) {
      setMenuOpen(false);
      if (menuButton.current?.getClientRects().length) {
        main.current?.focus({ preventScroll: true });
      }
    }
  }

  return (
    <div className={collapsed ? "shell collapsed" : "shell"}>
      <a className="skip-link" href="#main" onClick={closeMobileMenu}>
        Skip to content
      </a>
      <aside id="sidebar">
        <div className="side-head">
          <Link
            to="/"
            className="city"
            aria-label={`${CITY.name} ${CITY.department}`}
            onClick={closeMobileMenu}
          >
            <CityEmblem size={30} />
            <span className="city-name">
              <b>{CITY.name}</b>
              <small>{CITY.department}</small>
            </span>
          </Link>
          <button
            type="button"
            className="side-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            aria-controls="sidebar"
            onClick={() => setCollapsed(!collapsed)}
          >
            <Icon name="sidebar" />
          </button>
          <button
            ref={menuButton}
            type="button"
            className="side-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="sidebar-panel"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name="menu" />
            Menu
          </button>
        </div>
        <div id="sidebar-panel" className="side-panel" data-open={menuOpen}>
          <nav aria-label="Main navigation" className="menu">
            <Link
              to="/"
              search={{ record: true }}
              className="menu-action"
              title="Log a call"
              onClick={closeMobileMenu}
            >
              <Icon name="compose" />
              <span className="label">Log a call</span>
            </Link>
            {menu.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                title={item.label}
                activeOptions={{ exact: true, includeSearch: false }}
                activeProps={{ "aria-current": "page" }}
                onClick={closeMobileMenu}
              >
                <Icon name={item.icon} />
                <span className="label">{item.label}</span>
                {item.count === undefined || data[item.count] === 0 ? null : (
                  <small className="badge">{data[item.count]}</small>
                )}
              </Link>
            ))}
          </nav>
          {data.recent.length === 0 ? null : (
            <nav aria-label="Recent reports" className="history">
              <h2>Recent reports</h2>
              {data.recent.map((item) => (
                <Link
                  key={item.id}
                  to="/inquiries/$id"
                  params={{ id: String(item.id) }}
                  activeProps={{ "aria-current": "page" }}
                  onClick={closeMobileMenu}
                >
                  <span className="label">{item.place}</span>
                  <time>{formatReceivedAt(item.receivedAt)}</time>
                </Link>
              ))}
            </nav>
          )}
          <div className="side-foot">
            <span className="avatar" aria-hidden="true">
              RM
            </span>
            <span className="label">
              <b>Road Maintenance staff</b>
              <small>{CITY.office}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <nav className="crumb" aria-label="Breadcrumb">
            {CITY.office} {CITY.department}
            <span className="fiction">Demo municipality</span>
          </nav>
          <span className="workdate">
            <Icon name="calendar" />
            {data.today}
          </span>
        </div>
        <main id="main" ref={main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
