import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import PolicyNotice from "./PolicyNotice";
import LanguageSwitch from "./LanguageSwitch";
import { useAuth } from "../lib/auth";
import { t } from "../i18n";

// Below lg the menu is a button with a dropdown list (the nav has too many items for one row).
// The footer (link to the support section on About) is not shown on the map or on the forms.
const NO_FOOTER = ["/", "/logg-inn", "/meld-inn", "/meld-inn-tap", "/mine-bigarder", "/mine-bigarder/importer"];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded px-3 py-2.5 text-base font-medium lg:px-2.5 lg:py-2 lg:text-sm ${
    isActive ? "bg-honey-100 text-honey-700" : "text-stone-700 hover:bg-stone-100"
  }`;

export default function Layout() {
  const { session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const header = useRef<HTMLElement>(null);
  const location = useLocation();

  // Close on navigation, Escape and clicks outside the header.
  useEffect(close, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: PointerEvent) => !header.current?.contains(e.target as Node) && close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const links: [string, string][] = [
    ["/", t.nav.map],
    ["/utvikling", t.nav.development],
    ["/meld-inn", t.nav.report],
    ["/meld-inn-tap", t.nav.losses],
    ["/min-side", t.nav.mySide],
    ["/mine-bigarder", t.nav.apiaries],
    ["/om", t.nav.about],
  ];

  return (
    <div className="flex h-full flex-col">
      <header ref={header} className="relative z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-2">
          <NavLink to="/" className="flex shrink-0 items-center gap-2 text-lg font-bold text-honey-700" onClick={close}>
            <span aria-hidden>🐝</span> {t.common.appName}
          </NavLink>
          <div className="ml-auto mr-2 lg:order-last lg:ml-3 lg:mr-0">
            <LanguageSwitch />
          </div>
          <button
            className="flex items-center gap-2 rounded border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 lg:hidden"
            aria-label={open ? t.nav.closeMenu : t.nav.openMenu}
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen((o) => !o)}
          >
            <span aria-hidden className="text-base leading-none">{open ? "✕" : "☰"}</span>
            {t.nav.menu}
          </button>
          <nav
            id="main-nav"
            className={`${open ? "block" : "hidden"} lg:ml-auto absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-stone-200 bg-white p-2 shadow-lg lg:static lg:flex lg:max-h-none lg:items-center lg:gap-0.5 lg:overflow-visible lg:border-0 lg:p-0 lg:shadow-none`}
          >
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === "/"} className={linkClass} onClick={close}>
                {label}
              </NavLink>
            ))}
            {session ? (
              <button
                className="block w-full rounded px-3 py-2.5 text-left text-base font-medium text-stone-700 hover:bg-stone-100 lg:w-auto lg:px-2.5 lg:py-2 lg:text-sm"
                onClick={() => {
                  close();
                  signOut();
                }}
              >
                {t.nav.logout}
              </button>
            ) : (
              <NavLink to="/logg-inn" className={linkClass} onClick={close}>{t.nav.login}</NavLink>
            )}
          </nav>
        </div>
      </header>
      <PolicyNotice />
      <main className="flex-1 overflow-auto">
        <Outlet />
        {t.about.showSupport && !NO_FOOTER.includes(location.pathname) && (
          <footer className="mx-auto max-w-2xl px-4 pb-6 pt-2 text-center text-sm sm:px-6">
            <Link to="/om#bidra" className="text-stone-500 underline hover:text-honey-700">
              {t.footer.support}
            </Link>
          </footer>
        )}
      </main>
    </div>
  );
}
