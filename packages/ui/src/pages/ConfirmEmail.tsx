import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { getSignupService, uiRoutes, UserAuth } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthLayout } from '../auth/AuthLayout';
import { AuthButton } from '../auth/AuthButton';
import { AuthMessageLine } from '../auth/AuthMessageLine';
import { AuthQuietLink } from '../auth/AuthQuietLink';
import { AuthApi } from '../auth/AuthApi';
import { CreateAccountQuestion } from '../auth/CreateAccountQuestion';
import { LoginForm } from '../auth/LoginForm';
import { SignInPageFacts } from '../auth/SignInPageFacts';
import { SignInPasskeyStep, usePasskeyStep } from '../auth/SignInPasskeyStep';
import { SignInTries, useSignInTries } from '../auth/SignInProviderButtons';
import { useProviderReturn } from '../auth/SignInProviderReturn';
import type { LoginLocationState } from './Login';

const RESEND = 'Resend';

/**
 * Every sentence of the email confirmation's screens, each kept here and nowhere else. An answer is the
 * one line under the button; `failed` ones are in the form's error ink.
 */
export const CONFIRM_EMAIL_WORDS = {
  title: 'Confirm your email',
  sentTo: 'We sent a link to',
  resend: RESEND,
  differentEmail: 'Use a different email',
  logOut: 'Log out',
  answers: {
    sent: { words: 'Sent.', failed: false },
    tooSoon: { words: 'Sent a moment ago. Try again in a few minutes.', failed: false },
    notSent: { words: 'That didn’t go through. Try again.', failed: true },
    linkGone: { words: `That link no longer works. Tap ${RESEND} for a new one.`, failed: true },
  },
  logInFirstTitle: 'Log in to confirm your email',
  linkGoneLogIn: 'That link no longer works. Log in to continue.',
} as const;

const WORDS = CONFIRM_EMAIL_WORDS;

type Answer = keyof typeof WORDS.answers;

/** What became of the mail's link: still asked about, or what the page shows once it is answered. */
type LinkOutcome = 'awaited' | 'logInFirst' | 'linkGone' | 'unanswered';

/**
 * What a move to this page inside the page may carry in the router's location state: the address a
 * mail went to (`sentTo`), where a sign-in with a company went on as a sign-up at an address the
 * company does not prove. The door of that sign-in answered the address, and the page that finished
 * the sign-in carries it here (`useProviderReturn`). Anything that is not a non-empty string is no
 * address.
 */
export type ConfirmEmailLocationState = { sentTo?: string };

/** The address an arrival carried, when it carried one. */
function arrivalAddress(state: unknown): string | undefined {
  const sentTo = (state as ConfirmEmailLocationState | null | undefined)?.sentTo;
  return typeof sentTo === 'string' && sentTo.length > 0 ? sentTo : undefined;
}

function tokenFromUrl(): string {
  if (typeof window === 'undefined') {
    return '';
  }

  return new URLSearchParams(window.location.search).get('token') || '';
}

/**
 * THE MAILED LINK'S VALUE, KEPT IN THE TAB'S OWN STORAGE while the address the browser holds does not
 * carry it. A sign-in with a company that begins on the screen the mailed link opens comes back to this
 * page's path alone, so the value is in no address then. The tab's session storage holds it: it is this
 * tab's and this site's alone, it outlives the trip to the company's page and back, and no request and
 * no address carries it.
 *
 * - It is kept when a try begins on that screen while the address does not carry the value (`keep`).
 * - A load of this page whose address carries no value reads it (`kept`).
 * - It is taken out once the route has answered for it, and when the screen is left for the screen of
 *   a mail that was sent (`takeOut`).
 * A tab whose storage cannot be used keeps nothing, and the person opens the mailed link again.
 */
class KeptLinkValue {
  private static readonly KEY = '@proteinjs/user-ui/email-confirmation-link';

  /** The value the tab keeps, or none. */
  static kept(): string {
    try {
      return KeptLinkValue.storage()?.getItem(KeptLinkValue.KEY) || '';
    } catch (error) {
      return '';
    }
  }

  /** The tab keeps `value` from here on. */
  static keep(value: string): void {
    try {
      KeptLinkValue.storage()?.setItem(KeptLinkValue.KEY, value);
    } catch (error) {
      // Nothing is kept: the person opens the mailed link again.
    }
  }

  /** The tab keeps the value no longer. */
  static takeOut(): void {
    try {
      KeptLinkValue.storage()?.removeItem(KeptLinkValue.KEY);
    } catch (error) {
      // Nothing was kept that can be taken out.
    }
  }

  /** The tab's own storage, where there is a tab. */
  private static storage(): Storage | undefined {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  }
}

/**
 * THE EMAIL CONFIRMATION'S PAGE, at the address the mail's link carries (`uiRoutes.account.verifyEmail`),
 * open to everyone. With a token it is the link's landing; without one it is the one screen of a
 * session whose account waits for its address to be confirmed (`AuthenticatedPageContainer` sends such
 * a session here from every other address).
 *
 * AN ARRIVAL THAT CARRIES AN ADDRESS (`ConfirmEmailLocationState`), with nobody signed in, is shown the
 * waiting screen for that address, whatever the page says of the session and whatever link the page
 * holds: a sign-in with a company went on as a sign-up at that address, and a mail went to it. The
 * address the screen names is the one that sign-in's door answered, and nothing else.
 *
 * The link's value is the one the address carries, else the one the tab kept while a sign-in with a
 * company that began on the link's screen was away (`KeptLinkValue`).
 *
 * EVERY ACT HERE THAT CHANGES WHO THE SESSION IS LOADS ITS DESTINATION ANEW (`window.location.replace`):
 * a confirmation loads the root, Log out loads Log in, Use a different email loads Sign up. The page's
 * fact that the session waits is written once, at load; a move inside the page would keep it, and the
 * container would send a visitor straight back here.
 */
const ConfirmEmailComponent: React.FC = () => {
  const [token] = useState(() => tokenFromUrl() || KeptLinkValue.kept());
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const arrival = arrivalAddress(useLocation().state);
  if (arrival && !UserAuth.isLoggedIn()) {
    return <WaitingScreen sentTo={arrival} linkGone={false} arrived />;
  }

  return token ? <LinkLanding token={token} /> : <WithoutALink linkGone={false} />;
};

/**
 * The mail's link was opened. The route is asked once, and nothing but the bare ground paints until it
 * has answered (no screen shows and then goes):
 * - confirmed: the root is loaded anew, and nothing is said;
 * - log in first (nobody signed in, or another account): the log-in form under its own title, and the
 *   same address is loaded anew after the log-in, so the link is asked again in that session. For an
 *   account that must use a passkey the form hands its step to this page, which draws it in the form's
 *   place under the same title (`SignInPasskeyStep`), and the address is loaded anew once it passes;
 * - a link that no longer works (used, lapsed, or replaced by a newer one): the page goes on as with no
 *   link, saying so. Where the page says this session waits it first asks once whether it still does:
 *   the fact can be older than a confirmation made a moment ago by the person's own other tap.
 * A call that cannot be made goes on as with no link, and says nothing.
 *
 * THE LOG-IN FIRST SCREEN HOSTS A SIGN-IN WITH A COMPANY, as the log-in page does: under its form's
 * button stands a row for each company a person can sign in with here, and no other row. A try that
 * begins there takes the link's value off the address the browser holds and keeps it in the tab
 * (`KeptLinkValue`), so the company sends the browser back to this page's path alone and the value is
 * in no address the company or its return ever holds. The page that the browser comes back to
 * finishes the sign-in before it asks the route anything (`useProviderReturn`), showing the screen's
 * title alone until the door has answered:
 * - a session that is open loads this page's own path anew, and that load asks the route with the
 *   value the tab kept: the link confirms, or no longer works, as above;
 * - where an account may be made, the question takes the form's place (`CreateAccountQuestion`), with
 *   its two acts, as on the log-in page;
 * - every other ending is said above the fields, and the line of what was kept for one log-in stands
 *   there while the person logs in.
 */
const LinkLanding: React.FC<{ token: string }> = ({ token }) => {
  const passkey = usePasskeyStep();
  // The one owner of what this screen last said, as on the log-in page: the line a passkey step ended
  // on and what a return from a company ended on are each written into it.
  const tries = useSignInTries({ arrival: undefined, stepLine: passkey.returnedWith, emptyStepLine: passkey.leave });
  // A person logs in on this screen, so it hosts the return as the log-in page does. An open session
  // loads the screen's own path anew.
  const returning = useProviderReturn({ page: 'log-in', tries, destination: window.location.pathname });
  // A browser that came back from a company finishes that sign-in first: the route is asked nothing
  // by this load, and the screen it comes back to is the one the try began on.
  const [cameBack] = useState(returning.shows === 'title');
  const [outcome, setOutcome] = useState<LinkOutcome>(cameBack ? 'logInFirst' : 'awaited');
  const asked = useRef(cameBack);

  useEffect(() => {
    if (asked.current) {
      return;
    }
    asked.current = true;

    const follow = async (): Promise<LinkOutcome | undefined> => {
      const state = await new AuthApi().confirmEmail(token);
      // The route has answered for the link: the tab keeps its value no longer.
      KeptLinkValue.takeOut();
      if (state === 'confirmed') {
        window.location.replace('/');
        return undefined;
      }
      if (state === 'logInFirst') {
        return 'logInFirst';
      }
      // A question that cannot be answered leaves the page's fact standing.
      if (SignInPageFacts.awaitingEmailConfirmation() && (await leftIfNoLongerWaiting().catch(() => false))) {
        return undefined;
      }
      return 'linkGone';
    };
    follow()
      .catch((): LinkOutcome => 'unanswered')
      .then((followed) => followed && setOutcome(followed));
  }, [token]);

  if (returning.shows === 'title') {
    // Until the door has answered: the screen's own layout and title, and nothing under it.
    return (
      <>
        <Helmet>
          <title>{WORDS.logInFirstTitle}</title>
        </Helmet>
        <AuthLayout title={WORDS.logInFirstTitle} />
      </>
    );
  }
  if (outcome === 'awaited') {
    return <Box sx={{ flex: 1, alignSelf: 'stretch', backgroundColor: 'background.default' }} />;
  }
  if (outcome === 'logInFirst') {
    // This same address, link and all, loaded anew under the session the log-in made.
    const destination = `${window.location.pathname}${window.location.search}`;
    if (returning.shows === 'question') {
      // No account uses the company's sign-in, and one may be made: the question, in the form's place.
      return (
        <>
          <Helmet>
            <title>{WORDS.logInFirstTitle}</title>
          </Helmet>
          <CreateAccountQuestion question={returning.question} />
        </>
      );
    }

    /** While the address does not carry the link's value and a try from this screen is out, the tab keeps it. */
    const keptWhileAway = () => {
      if (!tokenFromUrl()) {
        KeptLinkValue.keep(token);
      }
    };
    const hosted: SignInTries = {
      ...tries,
      begin: () => {
        keptWhileAway();
        tries.begin();
      },
      rowBegins: (row: string) => {
        // A company's row was tapped. The value comes off the address the browser holds before the
        // door is asked, so the page the company sends the browser back to is this page's path alone.
        window.history.replaceState(window.history.state, '', window.location.pathname);
        keptWhileAway();
        tries.rowBegins(row);
      },
    };
    return (
      <>
        <Helmet>
          <title>{WORDS.logInFirstTitle}</title>
        </Helmet>
        {passkey.step ? (
          <AuthLayout title={WORDS.logInFirstTitle} subtitle={passkey.heading?.subtitle}>
            <SignInPasskeyStep
              step={passkey.step}
              destination={destination}
              onAgain={passkey.again}
              onLeave={passkey.leave}
            />
          </AuthLayout>
        ) : (
          <AuthLayout title={WORDS.logInFirstTitle}>
            <AuthMessageLine message={tries.said} />
            {/* This page shows no passkey prompt: the person came to confirm an address. Its form hosts
                the companies' rows alone, says whether the place above the fields draws the line of
                what a sign-in with a company kept for one log-in, and hands the rows what a try that is
                finished on this screen needs of it. */}
            <LoginForm
              destination={destination}
              onSecondStep={passkey.open}
              onPasskeyPrompt={null}
              tries={hosted}
              keptForLogInShown={tries.keptForLogInShown}
              inPlace={returning.inPlace}
              companiesAlone
            />
          </AuthLayout>
        )}
      </>
    );
  }
  return <WithoutALink linkGone={outcome === 'linkGone'} />;
};

/**
 * With no link to follow (none was carried, or the one carried no longer works): a signed-in person is
 * sent to the root, a waiting session sees the waiting screen, and anyone else is sent to Log in. None
 * of the three changes who the session is, so each is a move inside the page.
 */
const WithoutALink: React.FC<{ linkGone: boolean }> = ({ linkGone }) => {
  if (UserAuth.isLoggedIn()) {
    return <Navigate to='/' replace />;
  }

  const awaiting = SignInPageFacts.awaitingEmailConfirmation();
  if (awaiting) {
    return <WaitingScreen sentTo={awaiting.sentTo} linkGone={linkGone} />;
  }

  const state: LoginLocationState | undefined = linkGone ? { message: WORDS.linkGoneLogIn } : undefined;
  return <Navigate to={`/${uiRoutes.auth.login}`} replace state={state} />;
};

/**
 * THE WAITING SCREEN: where the link was sent, Resend with its one line of answer, and two quiet ways
 * out. Confirming signs nobody out, so a link opened somewhere else leaves this screen as it is: it
 * asks once each time it comes back to the front, and before it says that a re-send did not go
 * through, and leaves when the session no longer waits (the app once confirmed; Log in once the
 * session has ended somewhere else). No timer.
 *
 * AT AN ARRIVAL (`arrived`: the screen of a mail that was sent, drawn for the address a sign-in's door
 * answered) the screen is the same screen, and two things of it answer one fixed way, so that nothing
 * on it tells what the address held:
 * - Resend asks the re-send as ever, and shows one line whatever came back, a refusal and a call that
 *   could not be made included. One answer stays as it is: an account that is confirmed, which only
 *   the session's own account can be answered, loads the app;
 * - the screen leaves only for a session that answers as its account, where the app is loaded anew.
 *   It stays in every other case, and asks nothing before it shows Resend's line.
 * Its two quiet ways out are as ever.
 */
const WaitingScreen: React.FC<{ sentTo: string; linkGone: boolean; arrived?: boolean }> = ({
  sentTo,
  linkGone,
  arrived = false,
}) => {
  const [answer, setAnswer] = useState<Answer | undefined>(linkGone ? 'linkGone' : undefined);
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);

  useEffect(() => {
    if (arrived) {
      // The screen a mailed link opened is left for this one: the tab keeps that link's value no longer.
      KeptLinkValue.takeOut();
    }
    let asking = false;
    const askOnComingBack = async () => {
      if (asking || document.visibilityState !== 'visible') {
        return;
      }
      asking = true;
      try {
        await leftIfNoLongerWaiting(arrived);
      } catch (error) {
        // Not answered: the screen stays as it is, and asks again the next time it comes back.
      }
      asking = false;
    };
    document.addEventListener('visibilitychange', askOnComingBack);
    window.addEventListener('focus', askOnComingBack);
    return () => {
      document.removeEventListener('visibilitychange', askOnComingBack);
      window.removeEventListener('focus', askOnComingBack);
    };
  }, [arrived]);

  // The answer that is there stays while the button shows its spinner, and the new one takes its
  // place in the same paint: an answer is replaced, never removed and put back.
  const resend = async () => {
    setBusy(true);
    let next: Answer;
    try {
      const response = await getSignupService().resendEmailVerification();
      if (response.sent) {
        next = 'sent';
      } else if (response.whyNot === 'alreadyConfirmed') {
        // Confirmed somewhere else since the screen last asked: the app, loaded anew.
        window.location.replace('/');
        return;
      } else {
        next = response.whyNot;
      }
    } catch (error) {
      next = 'notSent';
    }
    if (arrived) {
      // At an arrival the one line, whatever came back.
      next = 'tooSoon';
    }
    // A re-send that did not go through: this session may have ended somewhere else since the screen
    // was painted (a visitor is refused the re-send), or its account may be gone. Asked once before
    // saying so, and the screen leaves when it no longer waits; a question that cannot be answered
    // leaves the screen as it is.
    if (next === 'notSent' && (await leftIfNoLongerWaiting().catch(() => false))) {
      return;
    }
    setAnswer(next);
    setBusy(false);
  };

  /** Ends the session, then loads `destination` anew. A session that could not be ended says so in the answer's line. */
  const endSessionAndLoad = (destination: string) => async (event: React.MouseEvent) => {
    event.preventDefault();
    if (leaving.current) {
      return;
    }
    leaving.current = true;
    try {
      await new AuthApi().logout();
    } catch (error) {
      leaving.current = false;
      setAnswer('notSent');
      return;
    }
    window.location.replace(destination);
  };

  const signup = `/${uiRoutes.auth.signup}`;
  const login = `/${uiRoutes.auth.login}`;
  return (
    <>
      <Helmet>
        <title>{WORDS.title}</title>
      </Helmet>
      <AuthLayout title={WORDS.title} subtitle={<SentToLine address={sentTo} />}>
        <Box sx={{ mt: 1 }}>
          <AuthButton type='button' busy={busy} onClick={resend}>
            {WORDS.resend}
          </AuthButton>
        </Box>
        <AnswerLine answer={answer} />
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
          <AuthQuietLink href={signup} onClick={endSessionAndLoad(signup)}>
            {WORDS.differentEmail}
          </AuthQuietLink>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <AuthQuietLink href={login} onClick={endSessionAndLoad(login)}>
            {WORDS.logOut}
          </AuthQuietLink>
        </Box>
      </AuthLayout>
    </>
  );
};

/**
 * Where the link was sent: the words and the address, the address in the reading ink so a mistyped one
 * is seen at a glance. THE ADDRESS IS NEVER BROKEN AFTER ITS OWN HYPHEN (a hyphen left at a line's end
 * reads as a mark that was added): each hyphen is held to the letter after it, so an address that does
 * not fit beside the words moves to the next line whole, and only one longer than a whole line is
 * broken, at the line's edge. It stays plain text in the line, with no letter added or changed.
 */
const SentToLine: React.FC<{ address: string }> = ({ address }) => (
  <>
    {`${WORDS.sentTo} `}
    <Box component='span' sx={{ color: 'text.primary', fontWeight: 500, overflowWrap: 'anywhere' }}>
      {address.split(/(-+.?)/).map((piece, index) =>
        index % 2 ? (
          <Box component='span' key={index} sx={{ whiteSpace: 'nowrap' }}>
            {piece}
          </Box>
        ) : (
          piece
        )
      )}
    </Box>
  </>
);

/** The answer's line: the form's own size and leading, centered like the button's own word, in even lines. */
const answerLineSx = { fontSize: '0.875rem', lineHeight: 1.45, textAlign: 'center', textWrap: 'balance' } as const;

/**
 * The one line under the button: the answer to the last tap, staying until the next. ITS ROOM IS THERE
 * FROM THE FIRST PAINT, as tall as the tallest of its sentences at this width and text size, so the two
 * quiet lines under it never move when an answer comes or changes: every sentence is laid in the one
 * cell, unseen and hidden from a screen reader, and the shown one is painted in that same cell. The
 * shown line is one element that is always there; its words are replaced in place.
 */
const AnswerLine: React.FC<{ answer: Answer | undefined }> = ({ answer }) => {
  const shown = answer ? WORDS.answers[answer] : undefined;
  return (
    <Box sx={{ display: 'grid', mt: 2 }}>
      {(Object.keys(WORDS.answers) as Answer[]).map((key) => (
        <Typography key={key} aria-hidden sx={{ ...answerLineSx, gridArea: '1 / 1', visibility: 'hidden' }}>
          {WORDS.answers[key].words}
        </Typography>
      ))}
      <Typography
        role={shown?.failed ? 'alert' : 'status'}
        sx={{ ...answerLineSx, gridArea: '1 / 1', color: shown?.failed ? 'error.main' : 'text.primary' }}
      >
        {shown ? shown.words : ''}
      </Typography>
    </Box>
  );
};

/**
 * Asks whether this session's account still waits, and leaves when it does not: confirmed, the root is
 * loaded anew; nobody (the account is gone or deactivated, or the session has ended somewhere else),
 * Log in is. Resolves true when it left. With `onlyForItsAccount`, the screen of an arrival's: it leaves
 * only where the session answers as its account, and stays where nobody does.
 */
async function leftIfNoLongerWaiting(onlyForItsAccount = false): Promise<boolean> {
  const { state } = await getSignupService().emailConfirmationState();
  if (state === 'waiting' || (onlyForItsAccount && state !== 'confirmed')) {
    return false;
  }

  window.location.replace(state === 'confirmed' ? '/' : `/${uiRoutes.auth.login}`);
  return true;
}

export const confirmEmailPage: Page = {
  name: 'Confirm Email',
  path: uiRoutes.account.verifyEmail,
  auth: {
    public: true,
  },
  component: ConfirmEmailComponent,
};
