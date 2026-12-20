import React, { useEffect, useState } from 'react';
import { Box, Skeleton, Stack, Typography } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { getSignupService, SIGNUP_CLOSED_SENTENCE, uiRoutes, UserAuth } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthGround } from '../auth/AuthGround';
import { AuthLayout } from '../auth/AuthLayout';
import { AuthTextField } from '../auth/AuthTextField';
import { AuthButton } from '../auth/AuthButton';
import { AuthFormError } from '../auth/AuthFormError';
import { AuthMessageLine } from '../auth/AuthMessageLine';
import { AuthMessagePanel } from '../auth/AuthMessagePanel';
import { AuthFieldErrors, AuthValidation } from '../auth/AuthValidation';
import { AuthApi } from '../auth/AuthApi';
import { AuthFormFields } from '../auth/AuthFormFields';
import { SignInPageFacts } from '../auth/SignInPageFacts';
import { SignInProviderButtons, SignInTries, useSignInTries } from '../auth/SignInProviderButtons';
import { useProviderReturn } from '../auth/SignInProviderReturn';
import type { InPlaceHost } from '../auth/SignInProviderReturn';
import { AuthPageProducts } from '../auth/AuthPageProduct';
import { AuthQuietLink } from '../auth/AuthQuietLink';
import { ReturnTo } from '../auth/ReturnTo';

type SignupField = 'name' | 'email' | 'password' | 'confirmPassword';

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
 * Without an invite the page renders at once from what the server wrote into the page at load
 * (SignInPageFacts): the form where sign-up is open, the closed panel where it is not, with no call and
 * nothing gray first; a signed-in person is on the landing instead. An invite link keeps its own road
 * (InvitedSignup): the invite is checked on load.
 *
 * WHERE THE PERSON WAS GOING is read here once, from the router's address (`ReturnTo`), and handed to
 * every part of the page (`WhereTo`): each ending of a sign-up lands on it, and each line to the
 * log-in page carries it on. With no place named, each lands on Home and each line is bare.
 */
const SignupComponent: React.FC = () => {
  const [token] = useState(inviteTokenFromUrl);
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const location = useLocation();
  const whereTo: WhereTo = {
    landing: ReturnTo.landing(location.hash),
    login: ReturnTo.onto(`/${uiRoutes.auth.login}`, location),
  };
  if (token) {
    return <InvitedSignup token={token} whereTo={whereTo} />;
  }
  // A signed-in person never sees this page (an invite link is the one exception, as before): the landing replaces it.
  if (UserAuth.isLoggedIn()) {
    return <Navigate to={whereTo.landing} replace />;
  }
  if (!SignInPageFacts.signupOpen()) {
    return (
      <SignupClosedPanel
        body={AuthPageProducts.registered()?.signupClosedSentence ?? SIGNUP_CLOSED_SENTENCE}
        login={whereTo.login}
      />
    );
  }
  return <OpenSignup whereTo={whereTo} />;
};

/**
 * Sign up without an invite, where sign-up is open: the form, and with it what a sign-in with a
 * company needs of the page. Under the form's button stands a row for each company a person can
 * sign in with here (`SignInProviderButtons`, the companies' rows alone), and the place above the
 * fields says one sentence, the last thing said on this page, which goes when the person begins
 * another try (`useSignInTries`).
 *
 * A sign-in with a company comes back to this page, and the page finishes it (`useProviderReturn`):
 * until its door has answered the page draws its plain ground alone. A session that is open loads the
 * landing anew, replacing this page, as the form's own sign-up does. What asks for a log-in is said on the
 * log-in page, where the hook sends the person; every other ending is said here, above the fields.
 * The door makes the account of a try that began here without asking first, so no question stands
 * on this page.
 */
const OpenSignup: React.FC<{ whereTo: WhereTo }> = ({ whereTo }) => {
  const tries = useSignInTries({ arrival: undefined, stepLine: undefined, emptyStepLine: () => undefined });
  const returning = useProviderReturn({ page: 'sign-up', tries, destination: whereTo.landing });

  if (returning.shows === 'ground') {
    // Until the door has answered: the page's plain ground, and nothing on it.
    return (
      <>
        <Helmet>
          <title>Sign up</title>
        </Helmet>
        <AuthGround />
      </>
    );
  }

  return <SignupForm token='' inviteEmail='' tries={tries} inPlace={returning.inPlace} whereTo={whereTo} />;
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

  return <SignupForm token={token} inviteEmail={inviteEmail} tries={null} inPlace={null} whereTo={whereTo} />;
};

/**
 * The panel for a sign-up that cannot go on: a sentence and the way back to Log in, at `login`, the
 * log-in page's address as the page hands it, carrying where the person was going.
 */
const SignupClosedPanel: React.FC<{ body: string; login: string }> = ({ body, login }) => (
  <AuthMessagePanel title='Sign up is not available' body={body} actionName='Go to log in' actionHref={login} />
);

/**
 * The sign-up form. Without an invite (the sign-up plan's drawing F3): Email and Password, the product's sentence
 * above Sign up, and "Have an account? Log in" under it; the account is made with an empty name. With an invite's
 * token, as before: Name, the invite's address shown and fixed, Password and Confirm password.
 *
 * `tries` is what a page that hosts the companies' rows holds of its tries (`useSignInTries`): the form draws
 * the place above its fields from them and the rows under its button, tells the page when its own submit
 * begins, so that whatever the page was saying goes, and takes no submit while a row's try is out. The invite
 * form hosts no row and says so with `null`: it is its fields and its one button, as before.
 *
 * `inPlace` is what that page hands the rows for a try that is finished on the page itself, where the
 * product's own app ran it (`useProviderReturn`): the form hands it on as it is. The invite form says `null`.
 *
 * `whereTo` is where the page's address says the person was going (`WhereTo`): the form's own sign-up
 * and a company's row land on its landing, and "Have an account? Log in" leads to its log-in address.
 */
const SignupForm: React.FC<{
  token: string;
  inviteEmail: string;
  tries: SignInTries | null;
  inPlace: InPlaceHost | null;
  whereTo: WhereTo;
}> = ({ token, inviteEmail, tries, inPlace, whereTo }) => {
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors<SignupField>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const AgreementSentence = AuthPageProducts.registered()?.signupAgreementSentence;
  // The product's timing token, for a sign-up without an invite only: asked for when the form opens.
  const [timingToken] = useState(() => (token ? undefined : AuthPageProducts.registered()?.signupFormToken?.()));
  useEffect(() => {
    timingToken?.renew();
  }, [timingToken]);

  const clearFieldError = (name: SignupField) =>
    setFieldErrors((errors) => (errors[name] ? { ...errors, [name]: undefined } : errors));

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // One page holds one try: while a company's row is at work the form takes no submit.
    if (tries?.out) {
      return;
    }

    // Read from the form at submit: a password manager's suggested password (or any autofill)
    // may be in the DOM only. The invite path carries no email field and the form without an invite
    // no name or second password; a field the form does not carry reads ''.
    const form = event.currentTarget;
    const { name, email, password, confirmPassword, website } = AuthFormFields.read(form, [
      'name',
      'email',
      'password',
      'confirmPassword',
      'website',
    ] as const);
    const invalid = AuthValidation.signup({ name, email, password, confirmPassword }, !!token);
    setFieldErrors(invalid ?? {});
    if (invalid) {
      AuthFormFields.focusFirstInvalid(form, invalid);
      return;
    }

    setError(undefined);
    // A try begins: every sentence the page was saying above the fields goes with the form's own line.
    tries?.begin();
    setBusy(true);
    try {
      // invited users don't enter an email (the invite token carries it); the request also
      // establishes the session (auto-login)
      if (token) {
        await new AuthApi().signup({ name, password }, token);
      } else {
        const formToken = timingToken && (await timingToken.forSubmit());
        await new AuthApi().signup({ email: email.trim(), password }, undefined, {
          website,
          ...(formToken !== undefined && { formToken }),
        });
      }
    } catch (error: any) {
      setError(error.message);
      setBusy(false);
      // A refused sign-up asks the product for a new token: the next tap carries a fresh one.
      timingToken?.renew();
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
        {tries && <AuthMessageLine message={tries.said} />}
        <form onSubmit={onSubmit} noValidate>
          {token && (
            <AuthTextField
              label='Name'
              name='name'
              onChange={() => clearFieldError('name')}
              error={fieldErrors.name}
              autoComplete='name'
              disabled={busy}
            />
          )}
          {token ? (
            // The invite fixes the email; render it read-only, tagged as the username. Without
            // an email field here, password managers captured the NAME field as the saved
            // credential's username — which then autofilled the login email field and failed.
            <AuthTextField label='Email' value={inviteEmail} type='email' autoComplete='username' readOnly />
          ) : (
            // 'username' (not 'email'): this is the credential identifier password managers
            // save and fill; type='email' still gives the email keyboard.
            <AuthTextField
              label='Email'
              name='email'
              onChange={() => clearFieldError('email')}
              error={fieldErrors.email}
              type='email'
              autoComplete='username'
              disabled={busy}
            />
          )}
          <AuthTextField
            label='Password'
            name='password'
            onChange={() => clearFieldError('password')}
            error={fieldErrors.password}
            password
            autoComplete='new-password'
            disabled={busy}
          />
          {token && (
            <AuthTextField
              label='Confirm password'
              name='confirmPassword'
              onChange={() => clearFieldError('confirmPassword')}
              error={fieldErrors.confirmPassword}
              password
              autoComplete='new-password'
              disabled={busy}
            />
          )}
          {!token && AgreementSentence && (
            <Typography
              component='p'
              sx={{ m: 0, mt: '6px', mb: '22px', fontSize: '0.875rem', lineHeight: '20px', color: 'text.secondary' }}
            >
              <AgreementSentence />
            </Typography>
          )}
          {!token && (
            // The hidden field: no person sees or reaches it (out of sight, out of the tab order), so a
            // value in it is bot-shaped, for the product's check to judge.
            <Box
              aria-hidden='true'
              sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}
            >
              <input type='text' name='website' tabIndex={-1} autoComplete='off' defaultValue='' />
            </Box>
          )}
          <AuthFormError message={error} />
          {/* While a row's try is out the button takes no tap and shows no busy mark: the row shows it. */}
          <AuthButton busy={busy} disabled={!!tries?.out}>
            Sign up
          </AuthButton>
          {tries && inPlace && (
            // The companies' rows alone: a company's sign-in makes the account, and lands where the
            // form's own sign-up lands. No line of what was kept for one log-in is said on this page.
            <SignInProviderButtons
              tries={tries}
              destination={whereTo.landing}
              formOut={busy}
              keptForLogInShown={false}
              inPlace={inPlace}
              companiesAlone
              onTry={() => {
                // A row's try takes away the form's own line and the lines under its fields.
                setError(undefined);
                setFieldErrors({});
              }}
            />
          )}
        </form>
        {!token && (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
            <AuthQuietLink href={whereTo.login}>Have an account? Log in</AuthQuietLink>
          </Box>
        )}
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
