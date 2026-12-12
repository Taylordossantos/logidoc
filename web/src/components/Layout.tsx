import { Link, NavLink, Outlet } from "react-router-dom";
import { StampFilter } from "./Stamp";

export function Layout() {
  return (
    <div className="min-h-screen">
      <StampFilter />
      <header className="bg-asfalto text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-8 px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-lg font-bold [font-stretch:82%]"
          >
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            LogiDoc
          </Link>
          <nav className="flex gap-1 text-sm">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `rounded px-3 py-1.5 ${isActive ? "bg-white/15" : "text-white/70 hover:text-white"}`
              }
            >
              Documentos
            </NavLink>
          </nav>
          <a
            href="https://github.com/Taylordossantos/logidoc"
            className="ml-auto hidden text-sm text-white/70 hover:text-white sm:block"
          >
            Código no GitHub
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
