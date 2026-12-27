import React, { useEffect, useState } from 'react';
import { Skeleton, Stack } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { getSignupService, uiRoutes } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { AuthTextField } from '../auth/AuthTextField';
import { AuthButton } from '../auth/AuthButton';
import { AuthFormError } from '../auth/AuthFormError';
import { AuthMessagePanel } from '../auth/AuthMessagePanel';
import { AuthFieldErrors, AuthValidation } from '../auth/AuthValidation';
import { AuthApi } from '../auth/AuthApi';
import { AuthFormFields } from '../auth/AuthFormFields';
import { ReturnTo } from '../auth/ReturnTo';

type SignupField = 'name' | 'password' | 'confirmPassword';

/**
 * Where this page's address says a person was going, as each part of the page is handed it: the
 * address a sign-up lands on (`landing`: the place the address's fragment names, else Home), and
 * the log-in page's address carrying that place on (`login`). Both are read from the router's
 * address by the page's one component (`ReturnTo`), and no part reads an address itself.
 */
type WhereTo = { landing: string; login: string };

/** The page's title, as its layout says it. */
const TITLE = 'Create your account';

function inviteTokenFromUrl(): string {
  if (typeof window === 'undefined') {
    return '';
  }

  return new URLSearchParams(window.location.search).get('token') || '';
}

/**
 * THE SIGN-UP PAGE IS AN INVITE'S PAGE ALONE. An invite's link (`?token=`) keeps its own road
 * (InvitedSignup): the invite is checked on load, then its own form.
 *
 * Every other visit is sent to the log-in page, replacing this one, with this address's query and
 * fragment carried whole: there a person makes an account on the step for a password, where sign-up
 * is open (`LoginForm`, `offersAccount`), and where the person was going goes on. A sign-in with a
 * company that was on its way back here is finished there as well. A signed-in person is sent on from
 * there to where they were going.
 *
 * WHERE THE PERSON WAS GOING is read here once, from the router's address (`ReturnTo`), and handed to
 * every part of the invite's page (`WhereTo`): its sign-up lands on it, and its line to the log-in
 * page carries it on. With no place named, it lands on Home and the line is bare.
 */
const SignupComponent: React.FC = () => {
  const [token] = useState(inviteTokenFromUrl);
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const location = useLocation();
  if (!token) {
    return (
      <Navigate to={{ pathname: `/${uiRoutes.auth.login}`, search: location.search, hash: location.hash }} replace />
    );
  }

  const whereTo: WhereTo = {
    landing: ReturnTo.landing(location.hash),
    login: ReturnTo.onto(`/${uiRoutes.auth.login}`, location),
  };
  return <InvitedSignup token={token} whereTo={whereTo} />;
};

/** An invite link: the invite is checked on load (four gray bars while it is), then the form with its address fixed. */
const InvitedSignup: React.FC<{ token: string; whereTo: WhereTo }> = ({ token, whereTo }) => {
  const [initializing, setInitializing] = useState(true);
  const [initializationError, setInitializationError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');

  useEffect(() => {
    let active = true;
    getSignupService()
      .initializeSignup(token || undefined)
      .then((response) => {
        if (!active) {
          return;
        }
        if (!response.isReady && response.error) {
          setInitializationError(response.error);
        } else if (response.invite) {
          setInviteEmail(response.invite.email);
        }
      })
      .catch(() => {
        if (active) {
          setInitializationError('An error occurred while initializing sign up.');
        }
      })
      .finally(() => {
        if (active) {
          setInitializing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (initializing) {
    return (
      <AuthLayout title={TITLE}>
        <Stack spacing={2.5}>
          <Skeleton variant='rounded' height={48} sx={{ borderRadius: '12px' }} />
          <Skeleton variant='rounded' height={48} sx={{ borderRadius: '12px' }} />
          <Skeleton variant='rounded' height={48} sx={{ borderRadius: '12px' }} />
          <Skeleton variant='rounded' height={48} sx={{ borderRadius: '999px' }} />
        </Stack>
      </AuthLayout>
    );
  }

  if (initializationError) {
    return <SignupClosedPanel body={initializationError} login={whereTo.login} />;
  }

  return <SignupForm token={token} inviteEmail={inviteEmail} whereTo={whereTo} />;
};

/**
 * The panel for a sign-up that cannot go on: a sentence and the way back to Log in, at `login`, the
 * log-in page's address as the page hands it, carrying where the person was going.
 */
const SignupClosedPanel: React.FC<{ body: string; login: string }> = ({ body, login }) => (
  <AuthMessagePanel title='Sign up is not available' body={body} actionName='Go to log in' actionHref={login} />
);

/**
 * The invite's sign-up form: Name, the invite's address shown and fixed, Password and Confirm password.
 *
 * `whereTo` is where the page's address says the person was going (`WhereTo`): the form's sign-up lands
 * on its landing.
 */
const SignupForm: React.FC<{
  token: string;
  inviteEmail: string;
  whereTo: WhereTo;
}> = ({ token, inviteEmail, whereTo }) => {
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<SignupField>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const clearFieldError = (name: SignupField) =>
    setFieldErrors((errors) => (errors[name] ? { ...errors, [name]: undefined } : errors));

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Read from the form at submit: a password manager's suggested password (or any autofill)
    // may be in the DOM only.
    const form = event.currentTarget;
    const { name, password, confirmPassword } = AuthFormFields.read(form, [
      'name',
      'password',
      'confirmPassword',
    ] as const);
    const invalid = AuthValidation.signup({ name, email: '', password, confirmPassword }, true);
    setFieldErrors(invalid ?? {});
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, invalid);
      return;
    }

    setError(undefined);
    setBusy(true);
    try {
      // Invited people don't enter an email (the invite token carries it); the request also
      // establishes the session (auto-login).
      await new AuthApi().signup({ name, password }, token);
    } catch (error: any) {
      setError(error.message);
      setBusy(false);
      return;
    }

    // Full navigation, not a router transition: the fresh page load renders under the
    // just-established session, landing the new user in the app — never on the login form.
    // REPLACE, not assign: the signup page leaves history rather than sitting one back-forward
    // entry behind the landing, where a signed-in user's back gesture from a route the app pushed
    // after it could land on it. Replacing it makes the landing the base of their history. The
    // landing is where the person was going (the place the page's address names), else home.
    window.location.replace(whereTo.landing);
  };

  return (
    <>
      <Helmet>
        <title>Sign up</title>
      </Helmet>
      <AuthLayout title={TITLE}>
        <form onSubmit={onSubmit} noValidate>
          <AuthTextField
            label='Name'
            name='name'
            onChange={() => clearFieldError('name')}
            error={fieldErrors.name}
            autoComplete='name'
            disabled={busy}
          />
          {/* The invite fixes the email; render it read-only, tagged as the username. Without an
              email field here, password managers captured the NAME field as the saved credential's
              username — which then autofilled the login email field and failed. */}
          <AuthTextField label='Email' value={inviteEmail} type='email' autoComplete='username' readOnly />
          <AuthTextField
            label='Password'
            name='password'
            onChange={() => clearFieldError('password')}
            error={fieldErrors.password}
            password
            autoComplete='new-password'
            disabled={busy}
          />
          <AuthTextField
            label='Confirm password'
            name='confirmPassword'
            onChange={() => clearFieldError('confirmPassword')}
            error={fieldErrors.confirmPassword}
            password
            autoComplete='new-password'
            disabled={busy}
          />
          <AuthFormError message={error} />
          <AuthButton busy={busy}>Sign up</AuthButton>
        </form>
      </AuthLayout>
    </>
  );
};

export const signupPage: Page = {
  name: 'Sign Up',
  path: uiRoutes.auth.signup,
  auth: {
    public: true,
  },
  component: SignupComponent,
};
