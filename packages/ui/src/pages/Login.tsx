import React, { ReactNode, useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { uiRoutes, UserAuth } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthGround } from '../auth/AuthGround';
import { AuthLayout, AuthLayoutProps } from '../auth/AuthLayout';
import { AuthMessageLine } from '../auth/AuthMessageLine';
import { CreateAccountQuestion } from '../auth/CreateAccountQuestion';
import { KeptForLogInStep } from '../auth/KeptForLogInStep';
import { LoginForm } from '../auth/LoginForm';
import { PasskeyPrompt } from '../auth/PasskeyPrompt';
import { SignInPageFacts } from '../auth/SignInPageFacts';
import { SignInPasskeyStep, usePasskeyStep } from '../auth/SignInPasskeyStep';
import { signInCompanyRows, useSignInTries } from '../auth/SignInProviderButtons';
import { useProviderReturn } from '../auth/SignInProviderReturn';
import { AuthPageProducts } from '../auth/AuthPageProduct';
import { AuthQuietLink } from '../auth/AuthQuietLink';
import { ReturnTo } from '../auth/ReturnTo';

/**
 * What a navigation to the login page may carry in the router's location state: one plain sentence
 * for the person arriving (e.g. why they were just signed out), rendered in the page's message seat
 * above the rows. The state key is this page's API; anything that is not a non-empty string is no
 * message.
 *
 * It may carry instead the line of what a sign-in with a company kept for one log-in
 * (`keptForLogIn`): the sign-in came back to a page a person cannot log in on, which sent them here.
 * The page draws its step for one log-in at that line, as it does where a sign-in came back to this
 * page, and a log-in made at it says so to its door. The page reads that line once, as it first
 * renders, and then takes it out of the history entry's state: a reload of the page, and a return to
 * its entry, show the first screen with no line.
 *
 * A browser keeps an entry's state through a reload of the page, so a sentence the arrival carried
 * is said again after one, and the line would be too if the page left it there.
 *
 * Where the sign-in should land travels separately, in the URL's fragment (`#returnTo=<path>`,
 * `ReturnTo`): the fragment is part of the address, and state belongs to one history entry alone.
 */
export type LoginLocationState = { message?: string; keptForLogIn?: string };

/**
 * The log-in page's own words, each kept here and nowhere else. `title` is the page's title where a
 * person can only log in on it, the title of its step for one log-in, and the browser tab's title in
 * every state. `titleForBoth` is the page's title where a button on it can make an account. The last
 * line opens the sign-up page where sign-up is open: `signUpWithEmail` under the title for both,
 * `newHere` under the other.
 */
export const LOGIN_WORDS = {
  title: 'Log in',
  titleForBoth: 'Log in or sign up',
  forgotPassword: 'Forgot password?',
  newHere: 'New here? Create your account',
  signUpWithEmail: 'Sign up with email',
} as const;

const WORDS = LOGIN_WORDS;

/** One line the arrival carried, by its name in the state: anything that is not a non-empty string is none. */
function arrivalLine(state: unknown, name: keyof LoginLocationState): string | undefined {
  const line = (state as LoginLocationState | null | undefined)?.[name];
  return typeof line === 'string' && line.length > 0 ? line : undefined;
}

/**
 * The line under "Forgot password?" that says how to get an account: the sign-up page where the page
 * says sign-up is open, at `signup`, the address the page hands it, which carries where the person was
 * going, in the words for a page whose buttons can make an account (`forBoth`) or for one where a
 * person can only log in; the product's own line (AuthPageProduct) where it is closed, as the product
 * wrote it; none when closed and no product registered one.
 */
function newAccountLine(signup: string, forBoth: boolean): { words: string; href: string } | undefined {
  if (SignInPageFacts.signupOpen()) {
    return { words: forBoth ? WORDS.signUpWithEmail : WORDS.newHere, href: signup };
  }
  return AuthPageProducts.registered()?.signupClosedLine;
}

/**
 * One screen of the page's address, as the page's one layout draws it: its name, what the layout
 * seats above the body, and the body.
 */
interface LoginScreen {
  name: string;
  heading: Omit<AuthLayoutProps, 'children'>;
  body: ReactNode;
}

/**
 * The login page. A person types an address and presses Continue, then types a password; for most
 * accounts that is all of it. The password comes second: the first screen holds the Email field
 * alone, and the first press brings the Password field up under it (`LoginForm`, `passwordSecond`).
 * For an account that must use a passkey the door answers a second step instead of a session, and
 * the page changes in place: the title, the address just typed and ONE button, whose tap raises
 * the device's own passkey sheet (`SignInPasskeyStep`, drawn here under the step's own title). An
 * account with no passkey yet is asked to add its first the same way — a title and its one button,
 * with no line that explains passkeys standing on the page.
 *
 * When the step is over (five minutes, a third refusal, a failure) the page returns to its first
 * screen as that screen first paints, with the door's line in its message seat. "Use a different
 * account" goes back to that screen at any time, with no line.
 *
 * Where the product has the passkey prompt on, a person who has just logged in and holds no passkey
 * may be asked to add one before the landing loads: the prompt takes the form's place the same way,
 * under its own marks, title and sentence (`PasskeyPrompt`, drawn through `SignInPasskeyStep`), and it
 * always ends on the landing, loaded anew. The session is open while the prompt stands, so a reload
 * of this page then goes to the landing too.
 *
 * Above the form's fields the page hosts the slot of other ways to log in (`SignInProviderButtons`,
 * drawn by the form): first, where the product has passkeys on for every account and one can start
 * here, one row that logs a person in with a passkey alone, landing where the password would have,
 * and under it a row for each company a person can sign in with here. The place above the rows says
 * one sentence, the last thing said on this page, and it goes when the person begins another try, by
 * the form's button or by a row (`useSignInTries`).
 *
 * THE TITLE AND THE LAST LINE FOLLOW ONE FACT, read once, as the page first renders: whether a button
 * on this page can make an account, which is where sign-up is open and a company's row stands
 * (`signInCompanyRows`). There the title is for logging in and signing up both, and the last line
 * opens the sign-up page by email. Everywhere else the title is for logging in alone. The browser
 * tab's title, and the title handed to the passkey prompt, are the same in every state.
 *
 * A sign-in with a company comes back to this page, and the page finishes it (`useProviderReturn`):
 * until its door has answered the page draws its plain ground alone. A session that is open lands where
 * the password would have. Where the sign-in reached no account and a log-in can follow it, the
 * page holds the line that names the company and draws its step for one log-in in the form's place
 * (`KeptForLogInStep`): the title for logging in alone, that line under it, both fields, and no row.
 * The step stays while the person logs in, through a refused log-in too, and its form is told while
 * the line is what the step shows, so a log-in made at it says so to its door. Its quiet lines are
 * the way to a new password, Log in another way, which brings the first screen back with nothing
 * said above its rows, and the page's last line.
 *
 * Where the sign-in reached no account and one may be made here, the page asks first: the question
 * takes the form's place under its own title (`CreateAccountQuestion`), and nothing is made before
 * the person taps Create account. Log in another way leads to the step for one log-in.
 *
 * EVERY SCREEN OF THIS ADDRESS IS DRAWN THROUGH ONE LAYOUT, in one place of the page: the first
 * screen, the question, a passkey step and the step for one log-in each hand the layout a heading and
 * a body. So what the layout draws above a title stays as it is when one screen takes another's
 * place, and is never taken off and drawn again. The plain ground alone is drawn without the layout.
 * Each screen's body is its own: a form that comes back is mounted anew, at its first paint.
 */
const LoginComponent: React.FC = () => {
  const passkey = usePasskeyStep();
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const location = useLocation();
  const navigate = useNavigate();
  // The one owner of what the page last said: the arrival's sentence, the line a passkey step ended
  // on, the sentence a row's try ended on and what a return from a company ended on are each written
  // into it, and a try's start empties its sentences.
  const tries = useSignInTries({
    arrival: arrivalLine(location.state, 'message'),
    keptAtArrival: arrivalLine(location.state, 'keptForLogIn'),
    stepLine: passkey.returnedWith,
    emptyStepLine: passkey.leave,
  });
  // The arrival's line of what was kept for one log-in is the tries' from the first render on. It is
  // then taken out of this history entry's state, which is left as it was in everything else: the
  // same address, replaced in place.
  const carriedKept = arrivalLine(location.state, 'keptForLogIn') !== undefined;
  useEffect(() => {
    if (!carriedKept) {
      return;
    }

    const state: LoginLocationState = { ...(location.state as LoginLocationState) };
    delete state.keptForLogIn;
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: Object.keys(state).length > 0 ? state : null }
    );
  }, [carriedKept]);
  // Whether a button on this page can make an account: sign-up is open and a company's row stands.
  const [forBoth] = useState(() => SignInPageFacts.signupOpen() && signInCompanyRows().length > 0);
  // Where a successful sign-in lands: the same-origin path the URL's fragment asked for, else home.
  // The links below to forgot password and to the sign-up page carry it on (`ReturnTo.onto`): a
  // person who goes there is still going where they were going. The product's own line, where
  // sign-up is closed, is the product's, and carries nothing.
  const landing = ReturnTo.landing(location.hash);
  const forgotPassword = {
    words: WORDS.forgotPassword,
    href: ReturnTo.onto(`/${uiRoutes.auth.forgotPassword}`, location),
  };
  const accountLine = newAccountLine(ReturnTo.onto(`/${uiRoutes.auth.signup}`, location), forBoth);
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
          <title>{WORDS.title}</title>
        </Helmet>
        <AuthGround />
      </>
    );
  }

  // This page shows the passkey prompt: where a person is to be asked, a form hands over the add it began.
  const onPasskeyPrompt: React.ComponentProps<typeof LoginForm>['onPasskeyPrompt'] = (begun) =>
    passkey.prompt(begun, new PasskeyPrompt(WORDS.title));
  const keptStep = new KeptForLogInStep(tries);
  let screen: LoginScreen;
  if (returning.shows === 'question') {
    // No account uses the company's sign-in, and one may be made: the question, in the form's place.
    const question = new CreateAccountQuestion(returning.question);
    screen = { name: 'question', heading: question.heading(), body: question.body() };
  } else if (passkey.step && passkey.heading) {
    screen = {
      name: 'passkey-step',
      heading: passkey.heading,
      // The step lands where the password alone would have: on the same landing.
      body: (
        <SignInPasskeyStep step={passkey.step} destination={landing} onAgain={passkey.again} onLeave={passkey.leave} />
      ),
    };
  } else if (keptStep.stands()) {
    // The page holds the line of what a sign-in with a company kept for one log-in: its step, in the
    // form's place, under the title for logging in alone.
    screen = {
      name: 'kept-for-log-in',
      heading: { title: WORDS.title, subtitle: keptStep.line() },
      body: keptStep.body(
        { destination: landing, onSecondStep: passkey.open, onPasskeyPrompt },
        { above: forgotPassword, under: accountLine }
      ),
    };
  } else {
    screen = {
      name: 'first-screen',
      heading: { title: forBoth ? WORDS.titleForBoth : WORDS.title },
      body: (
        <>
          <AuthMessageLine message={tries.said} />
          {/* The landing, loaded anew under the session the log-in made (LoginForm). The form hosts the
              slot of other ways to log in, above its fields, draws its Password field second, says
              whether the page shows the line of what a sign-in with a company kept for one log-in,
              and hands the rows what a try that is finished on this page needs of it. */}
          <LoginForm
            destination={landing}
            onSecondStep={passkey.open}
            onPasskeyPrompt={onPasskeyPrompt}
            tries={tries}
            keptForLogInShown={tries.keptForLogInShown}
            inPlace={returning.inPlace}
            aboveFields
            passwordSecond
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
            <AuthQuietLink href={forgotPassword.href}>{forgotPassword.words}</AuthQuietLink>
          </Box>
          {accountLine && (
            <Box sx={{ display: 'flex', justifyContent: 'center' }}>
              <AuthQuietLink href={accountLine.href}>{accountLine.words}</AuthQuietLink>
            </Box>
          )}
        </>
      ),
    };
  }

  return (
    <>
      <Helmet>
        <title>{WORDS.title}</title>
      </Helmet>
      <AuthLayout {...screen.heading}>
        <React.Fragment key={screen.name}>{screen.body}</React.Fragment>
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
