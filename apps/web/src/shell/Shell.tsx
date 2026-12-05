import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CityEmblem } from "./CityEmblem.tsx";
import type { Inquiry } from "../inbox/inquiry.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./Icon.tsx";

export const CITY = {
  name: "潮見野市",
  office: "潮見野市役所",
  department: "建設部 道路維持課",
} as const;

const menu = [
  { to: "/", label: "届いた連絡", icon: "inbox", count: "pending" },
  { to: "/dispatch", label: "今日の対応", icon: "calendar", count: undefined },
  { to: "/review", label: "改善案レビュー", icon: "rules", count: "review" },
  { to: "/tickets", label: "チケット", icon: "ticket", count: "tickets" },
  { to: "/releases", label: "更新通知", icon: "bell", count: undefined },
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
        本文へ移動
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
            aria-label={collapsed ? "サイドバーを開く" : "サイドバーを閉じる"}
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
            メニュー
          </button>
        </div>
        <div id="sidebar-panel" className="side-panel" data-open={menuOpen}>
          <nav aria-label="業務メニュー" className="menu">
            <Link
              to="/"
              search={{ record: true }}
              className="menu-action"
              title="電話を記録"
              onClick={closeMobileMenu}
            >
              <Icon name="compose" />
              <span className="label">電話を記録</span>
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
            <nav aria-label="最近の連絡" className="history">
              <h2>最近の連絡</h2>
              {data.recent.map((item) => (
                <Link
                  key={item.id}
                  to="/inquiries/$id"
                  params={{ id: String(item.id) }}
                  activeProps={{ "aria-current": "page" }}
                  onClick={closeMobileMenu}
                >
                  <span className="label">{item.place}</span>
                  <time>{item.receivedAt}</time>
                </Link>
              ))}
            </nav>
          )}
          <div className="side-foot">
            <span className="avatar" aria-hidden="true">
              道
            </span>
            <span className="label">
              <b>道路維持課 職員</b>
              <small>{CITY.office}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <nav className="crumb" aria-label="パンくずリスト">
            {CITY.office} {CITY.department}
            <span className="fiction">架空の自治体</span>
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
