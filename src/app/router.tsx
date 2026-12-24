import { Suspense } from 'react';
import { Route, Switch } from '@/shared/router/compat';
import { RequireAuth, RequireRole } from '@/shared/auth/guards';
import { AppLayout } from './layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PayOsCallbackPage } from './pages/PayOsCallbackPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { APP_ROUTES } from './routes';
import { HomePage } from './pages/HomePage';

const Loading = () => (
  <div className="loading">
    <span className="spinner" /> Đang tải màn hình…
  </div>
);


/** Route table: /login + the authenticated shell; every screen is wrapped in a role guard (SPEC §10). */
export function AppRouter() {
  return (
    <Switch>
      <Route path="/login" exact><LoginPage /></Route>
      <Route path="/reset-password" exact><ResetPasswordPage /></Route>
      <Route path="/payments/payos/:result" exact><PayOsCallbackPage /></Route>
      <Route path="/">
        <RequireAuth>
          <AppLayout>
            <Switch>
              <Route path="/" exact><HomePage /></Route>
              {APP_ROUTES.flatMap((r) => {
                const guard = (El: React.ComponentType) => (
                  <RequireRole roles={r.roles} routeKey={r.key} allowAllPortalRoles={r.availableToAllPortalUsers}>
                    <Suspense fallback={<Loading />}>
                      <El />
                    </Suspense>
                  </RequireRole>
                );
                return [
                  ...(r.sub ?? []).map((s) => (
                    <Route key={`${r.key}/${s.path}`} path={`/${r.key}/${s.path}`} exact>{guard(s.element)}</Route>
                  )),
                  <Route key={r.key} path={`/${r.key}`} exact>{guard(r.list)}</Route>,
                ];
              })}
              <Route><NotFoundPage /></Route>
            </Switch>
          </AppLayout>
        </RequireAuth>
      </Route>
    </Switch>
  );
}
