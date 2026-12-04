import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import ConsentGate from "./components/ConsentGate";
import MapPage from "./pages/MapPage";
import { useAuth } from "./lib/auth";
import { t } from "./i18n";
import { lazy, Suspense, type ReactNode } from "react";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const ApiariesPage = lazy(() => import("./pages/ApiariesPage"));
const ReportPage = lazy(() => import("./pages/ReportPage"));
const LossesPage = lazy(() => import("./pages/LossesPage"));
const MySidePage = lazy(() => import("./pages/MySidePage"));
const UnsubscribePage = lazy(() => import("./pages/UnsubscribePage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const DevelopmentPage = lazy(() => import("./pages/DevelopmentPage"));
const ImportPage = lazy(() => import("./pages/ImportPage"));

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading, hasConsent } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-stone-500">{t.common.loading}</p>;
  if (!session) return <Navigate to="/logg-inn" replace state={{ from: location.pathname }} />;
  if (hasConsent === null) return <p className="p-6 text-stone-500">{t.common.loading}</p>;
  if (!hasConsent) return <ConsentGate />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense fallback={<p className="p-6 text-stone-500">{t.common.loading}</p>}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<MapPage />} />
        <Route path="utvikling" element={<DevelopmentPage />} />
        <Route path="logg-inn" element={<LoginPage />} />
        <Route
          path="mine-bigarder"
          element={
            <RequireAuth>
              <ApiariesPage />
            </RequireAuth>
          }
        />
        <Route
          path="mine-bigarder/importer"
          element={
            <RequireAuth>
              <ImportPage />
            </RequireAuth>
          }
        />
        <Route
          path="meld-inn"
          element={
            <RequireAuth>
              <ReportPage />
            </RequireAuth>
          }
        />
        <Route
          path="meld-inn-tap"
          element={
            <RequireAuth>
              <LossesPage />
            </RequireAuth>
          }
        />
        <Route
          path="min-side"
          element={
            <RequireAuth>
              <MySidePage />
            </RequireAuth>
          }
        />
        <Route path="avmeld" element={<UnsubscribePage />} />
        <Route path="om" element={<AboutPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
