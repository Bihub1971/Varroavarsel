import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded px-3 py-2 text-sm font-medium ${
    isActive ? "bg-honey-100 text-honey-700" : "text-stone-700 hover:bg-stone-100"
  }`;

export default function Layout() {
  const { session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2">
          <NavLink to="/" className="flex items-center gap-2 text-lg font-bold text-honey-700" onClick={close}>
            <span aria-hidden>🐝</span> Varroavarsel
          </NavLink>
          <button
            className="rounded p-2 text-stone-700 sm:hidden"
            aria-label={open ? "Lukk meny" : "Åpne meny"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "✕" : "☰"}
          </button>
          <nav className={`${open ? "block" : "hidden"} absolute inset-x-0 top-12 border-b border-stone-200 bg-white p-2 sm:static sm:flex sm:gap-1 sm:border-0 sm:p-0`}>
            <NavLink to="/" end className={linkClass} onClick={close}>Kart</NavLink>
            <NavLink to="/meld-inn" className={linkClass} onClick={close}>Meld inn telling</NavLink>
            <NavLink to="/mine-bigarder" className={linkClass} onClick={close}>Mine bigårder</NavLink>
            <NavLink to="/om" className={linkClass} onClick={close}>Om og personvern</NavLink>
            {session ? (
              <button
                className="block w-full rounded px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100 sm:w-auto"
                onClick={() => {
                  close();
                  signOut();
                }}
              >
                Logg ut
              </button>
            ) : (
              <NavLink to="/logg-inn" className={linkClass} onClick={close}>Logg inn</NavLink>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
