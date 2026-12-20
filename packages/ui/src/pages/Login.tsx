import React from 'react';
import { Box } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { uiRoutes, UserAuth } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthGround } from '../auth/AuthGround';
import { AuthLayout } from '../auth/AuthLayout';
import { AuthMessageLine } from '../auth/AuthMessageLine';
import { CreateAccountQuestion } from '../auth/CreateAccountQuestion';
import { LoginForm } from '../auth/LoginForm';
import { PasskeyPrompt } from '../auth/PasskeyPrompt';
import { SignInPageFacts } from '../auth/SignInPageFacts';
import { SignInPasskeyStep, usePasskeyStep } from '../auth/SignInPasskeyStep';
import { useSignInTries } from '../auth/SignInProviderButtons';
import { useProviderReturn } from '../auth/SignInProviderReturn';
import { AuthPageProducts } from '../auth/AuthPageProduct';
import { AuthQuietLink } from '../auth/AuthQuietLink';
import { ReturnTo } from '../auth/ReturnTo';

/**
 * What a navigation to the login page may carry in the router's location state: one plain sentence
 * for the person arriving (e.g. why they were just signed out), rendered in the page's message seat
 * above the fields. The state key is this page's API; anything that is not a non-empty string is no
 * message.
 *
 * It may carry instead the line of what a sign-in with a company kept for one log-in
 * (`keptForLogIn`): the sign-in came back to a page a person cannot log in on, which sent them here.
 * That line stands above the fields as it does where a sign-in came back to this page, and a log-in
 * made at it says so to its door.
 *
 * Where the sign-in should land travels separately, in the URL's fragment (`#returnTo=<path>`,
 * `ReturnTo`): state is lost on a reload of the page, the fragment is not.
 */
export type LoginLocationState = { message?: string; keptForLogIn?: string };

/** One line the arrival carried, by its name in the state: anything that is not a non-empty string is none. */
function arrivalLine(state: unknown, name: keyof LoginLocationState): string | undefined {
  const line = (state as LoginLocationState | null | undefined)?.[name];
  return typeof line === 'string' && line.length > 0 ? line : undefined;
}

/**
 * The line under "Forgot password?" that says how to get an account: the sign-up page where the page
 * says sign-up is open, at `signup`, the address the page hands it, which carries where the person was
 * going; the product's own line (AuthPageProduct) where it is closed, as the product wrote it; none when
 * closed and no product registered one.
 */
function newAccountLine(signup: string): { words: string; href: string } | undefined {
  if (SignInPageFacts.signupOpen()) {
    return { words: 'New here? Create your account', href: signup };
  }
  return AuthPageProducts.registered()?.signupClosedLine;
}

/**
 * The login page. A person types an address and a password; for most accounts that is all of it.
 * For an account that must use a passkey the door answers a second step instead of a session, and
 * the page changes in place: the title, the address just typed and ONE button, whose tap raises
 * the device's own passkey sheet (`SignInPasskeyStep`, drawn here under the step's own title). An
 * account with no passkey yet is asked to add its first the same way — a title and its one button,
 * with no line that explains passkeys standing on the page.
 *
 * When the step is over (five minutes, a third refusal, a failure) the page returns to the
 * password form with the door's line in its message seat. "Use a different account" goes back to
 * the password form at any time, with no line.
 *
 * Where the product has the passkey prompt on, a person who has just logged in and holds no passkey
 * may be asked to add one before the landing loads: the prompt takes the form's place the same way,
 * under its own marks, title and sentence (`PasskeyPrompt`, drawn through `SignInPasskeyStep`), and it
 * always ends on the landing, loaded anew. The session is open while the prompt stands, so a reload
 * of this page then goes to the landing too.
 *
 * Under the form's button the page hosts the slot of other ways to log in (`SignInProviderButtons`,
 * drawn by the form): a row for each company a person can sign in with here, and where the product
 * has passkeys on for every account and one can start here, one row that logs a person in with a
 * passkey alone, landing where the password would have. The place above the fields says one
 * sentence, the last thing said on this page, and it goes when the person begins another try, by the
 * form's button or by a row (`useSignInTries`).
 *
 * A sign-in with a company comes back to this page, and the page finishes it (`useProviderReturn`):
 * until its door has answered the page draws its plain ground alone. A session that is open lands where
 * the password would have. Where the sign-in reached no account and a log-in can follow it, the
 * place above the fields names the company, and that line stays while the person logs in; the form
 * is told while it is what the place draws, so a log-in made at it says so to its door.
 *
 * Where the sign-in reached no account and one may be made here, the page asks first: the question
 * takes the form's place under its own title (`CreateAccountQuestion`), and nothing is made before
 * the person taps Create account. Log in another way brings the form back, with the line that names
 * the company above its fields.
 */
const LoginComponent: React.FC = () => {
  const passkey = usePasskeyStep();
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const location = useLocation();
  // The one owner of what the page last said: the arrival's sentence, the line a passkey step ended
  // on, the sentence a row's try ended on and what a return from a company ended on are each written
  // into it, and a try's start empties its sentences.
  const tries = useSignInTries({
    arrival: arrivalLine(location.state, 'message'),
    keptAtArrival: arrivalLine(location.state, 'keptForLogIn'),
    stepLine: passkey.returnedWith,
    emptyStepLine: passkey.leave,
  });
  // Where a successful sign-in lands: the same-origin path the URL's fragment asked for, else home.
  // The links below to forgot password and to the sign-up page carry it on (`ReturnTo.onto`): a
  // person who goes there is still going where they were going. The product's own line, where
  // sign-up is closed, is the product's, and carries nothing.
  const landing = ReturnTo.landing(location.hash);
  const accountLine = newAccountLine(ReturnTo.onto(`/${uiRoutes.auth.signup}`, location));
  // Back from a company's page: its sign-in is finished here, and lands where a log-in lands.
  const returning = useProviderReturn({ page: 'log-in', tries, destination: landing });

  // A signed-in person never sees this page: the landing replaces it before anything of the form renders.
  if (UserAuth.isLoggedIn()) {
    return <Navigate to={landing} replace />;
  }

  if (returning.shows === 'ground') {
    // Until the door has answered: the page's plain ground, and nothing on it.
    return (
      <>
        <Helmet>
          <title>Log in</title>
        </Helmet>
        <AuthGround />
      </>
    );
  }

  if (returning.shows === 'question') {
    // No account uses the company's sign-in, and one may be made: the question, in the form's place.
    return (
      <>
        <Helmet>
          <title>Log in</title>
        </Helmet>
        <CreateAccountQuestion question={returning.question} />
      </>
    );
  }

  if (passkey.step && passkey.heading) {
    return (
      <>
        <Helmet>
          <title>Log in</title>
        </Helmet>
        <AuthLayout
          title={passkey.heading.title}
          subtitle={passkey.heading.subtitle}
          marks={passkey.heading.marks}
          titleRoom={passkey.heading.titleRoom}
          centered={passkey.heading.centered}
        >
          {/* The step lands where the password alone would have: on the same landing. */}
          <SignInPasskeyStep
            step={passkey.step}
            destination={landing}
            onAgain={passkey.again}
            onLeave={passkey.leave}
          />
        </AuthLayout>
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>Log in</title>
      </Helmet>
      <AuthLayout title='Log in'>
        <AuthMessageLine message={tries.said} />
        {/* The landing, loaded anew under the session the log-in made (LoginForm). This page shows the
            passkey prompt: where a person is to be asked, the form hands over the add it began. And it
            hosts the slot of other ways to log in, under the form's button, says whether the place
            above the fields draws the line of what a sign-in with a company kept for one log-in, and
            hands the rows what a try that is finished on this page needs of it. */}
        <LoginForm
          destination={landing}
          onSecondStep={passkey.open}
          onPasskeyPrompt={(begun) => passkey.prompt(begun, new PasskeyPrompt('Log in'))}
          tries={tries}
          keptForLogInShown={tries.keptForLogInShown}
          inPlace={returning.inPlace}
        />
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <AuthQuietLink href={ReturnTo.onto(`/${uiRoutes.auth.forgotPassword}`, location)}>
            Forgot password?
          </AuthQuietLink>
        </Box>
        {accountLine && (
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            <AuthQuietLink href={accountLine.href}>{accountLine.words}</AuthQuietLink>
          </Box>
        )}
      </AuthLayout>
    </>
  );
};

export const loginPage: Page = {
  name: 'Login',
  path: uiRoutes.auth.login,
  auth: {
    public: true,
  },
  component: LoginComponent,
};
