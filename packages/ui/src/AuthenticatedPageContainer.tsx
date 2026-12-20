import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { PageContainer, PageContainerProps } from '@proteinjs/ui';
import { guestUser, UserAuth, UserRepo, uiRoutes } from '@proteinjs/user';
import { AuthApi } from './auth/AuthApi';
import { ReturnTo } from './auth/ReturnTo';
import { canViewPage, waitingSessionDestination } from './pageAuth';
import { installUserPresenceReporter } from './presence/installUserPresenceReporter';

export type AuthenticatedPageContainerProps = Omit<PageContainerProps, 'auth'>;

export function AuthenticatedPageContainer(props: AuthenticatedPageContainerProps) {
  const { ...other } = props;
  const [isLoggedIn, setIsLoggedIn] = React.useState(UserAuth.isLoggedIn());

  // "Last active" (UserActivityTable's contract): every authenticated page reports a person's
  // input through the presence door. Installed here — the one root every consumer's
  // authenticated pages share — so no app wires it per page; idempotent across remounts.
  React.useEffect(() => {
    installUserPresenceReporter();
  }, []);

  // The router's address: the page that was asked for. Read on a line of its own, on every render,
  // and chosen between afterwards: a hook is never called on one side of a choice.
  const location = useLocation();

  // A session whose account waits for its email address to be confirmed has one screen. Sent there,
  // replaced in history, before anything of the routed page paints — sent, not rendered in place: a
  // product reads the ROUTED page for what surrounds it, so the routed page must be the one that paints.
  // The address it is sent to carries the page that was asked for (`ReturnTo.onto`): that is where
  // the person was going, and the confirmation's screen hands it on from there.
  const confirmEmailAt = waitingSessionDestination(props.page);
  if (confirmEmailAt) {
    return <Navigate to={ReturnTo.onto(confirmEmailAt, location)} replace />;
  }

  return (
    <PageContainer
      auth={{
        isLoggedIn,
        canViewPage,
        // The log-in page's address, as the ui library's container is handed it. Where the page that
        // was asked for cannot be seen, the container sends a person with no session there: the
        // address then carries that page (`ReturnTo.onto`), so they land on it once they are signed
        // in. Where the page can be seen, the address is read by the container's own Login alone,
        // and is the bare one. The address a log-out lands on, below, is bare on purpose.
        login: canViewPage(props.page) ? uiRoutes.auth.login : ReturnTo.onto(uiRoutes.auth.login, location),
        logout: async () => {
          await new AuthApi().logout();
          new UserRepo().setUser(guestUser);
          setIsLoggedIn(false);
          return uiRoutes.auth.login;
        },
      }}
      {...other}
    />
  );
}
