import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { Page } from '@proteinjs/ui';
import { getSignupService, uiRoutes, UserAuth, VERIFY_EMAIL_KEPT } from '@proteinjs/user';
import { Helmet } from 'react-helmet';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthGround } from '../auth/AuthGround';
import { AuthLayout, AuthLayoutProps } from '../auth/AuthLayout';
import { AuthButton } from '../auth/AuthButton';
import { AuthMessageLine } from '../auth/AuthMessageLine';
import { AuthQuietLink } from '../auth/AuthQuietLink';
import { AuthApi } from '../auth/AuthApi';
import { CreateAccountQuestion } from '../auth/CreateAccountQuestion';
import { KeptForLogInStep } from '../auth/KeptForLogInStep';
import { LoginForm } from '../auth/LoginForm';
import { ProviderSignInAttempt } from '../auth/ProviderSignInAttempt';
import { ReturnTo } from '../auth/ReturnTo';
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

/**
 * WHAT THIS PAGE'S OWN ADDRESS SAYS OF A MAILED LINK. The page puts nothing of a link into any store
 * of the browser: it reads its address, and one of three things there makes it the link's landing.
 *
 * - THE LINK'S VALUE (`token`), as the mail's link carries it.
 * - THE MARK THAT THE ROUTE KEEPS THE LINK (`link=kept`, `keptByTheRoute`). Where the route answers
 *   that a log-in comes first, it keeps the link's value itself for the one log-in that follows, for
 *   ten minutes, where no page can read it. A person who then taps a company's row leaves this site,
 *   and the company sends the browser back to this page's path alone. So the page's address carries
 *   this one constant in the link's place: at the row's tap (`markedPath`), so that the browser's own
 *   Back from the company's page leads to an address that asks the route; and at the load after such
 *   a log-in. A load at a marked address asks the route with no value, and the route answers for the
 *   link it keeps. The mark holds nothing of the link, and comes off the address once the route has
 *   answered (`takeTheMarkOff`).
 * - THE MARK OF A RETURN FROM A COMPANY (`ProviderSignInAttempt.cameBackTo`): the sign-in that began
 *   on the link's screen is finished first, on that same screen.
 */
class LinkInTheAddress {
  /** The mark, as it stands in an address: the key `link` and, under it, the one word of the route's own member. */
  private static readonly MARK = `link=${VERIFY_EMAIL_KEPT}`;

  /** The link's value the address carries, or none. */
  static token(): string {
    return new URLSearchParams(LinkInTheAddress.query()).get('token') || '';
  }

  /** Whether the address says the route keeps the link. */
  static keptByTheRoute(): boolean {
    return LinkInTheAddress.parts().includes(LinkInTheAddress.MARK);
  }

  /** Whether the address makes this page a link's landing: by the link's value, by the mark, or by a company's return. */
  static stands(): boolean {
    return (
      LinkInTheAddress.token().length > 0 ||
      LinkInTheAddress.keptByTheRoute() ||
      ProviderSignInAttempt.cameBackTo(LinkInTheAddress.query())
    );
  }

  /** This page's path with the mark and nothing else: the address that asks the route for the link it keeps. */
  static markedPath(): string {
    return `${window.location.pathname}?${LinkInTheAddress.MARK}`;
  }

  /**
   * The address loaded anew once a log-in on the link's screen has opened a session: the address
   * the browser holds, link and all, where it carries the link's value; and otherwise this page's
   * path with the mark, for the link the route keeps.
   */
  static afterALogIn(): string {
    return LinkInTheAddress.token()
      ? `${window.location.pathname}${window.location.search}`
      : LinkInTheAddress.markedPath();
  }

  /** Takes the mark off the address the browser holds, in place, and changes nothing else of it. */
  static takeTheMarkOff(): void {
    const parts = LinkInTheAddress.parts();
    const others = parts.filter((part) => part !== LinkInTheAddress.MARK);
    if (others.length === parts.length) {
      return;
    }

    const { pathname, hash } = window.location;
    const query = others.length > 0 ? `?${others.join('&')}` : '';
    window.history.replaceState(window.history.state, '', `${pathname}${query}${hash}`);
  }

  /** The parts of the query of the address the browser holds, each as it stands there. */
  private static parts(): string[] {
    return LinkInTheAddress.query()
      .replace(/^\?/, '')
      .split('&')
      .filter((part) => part.length > 0);
  }

  /** The query of the address the browser holds; empty where there is none. */
  private static query(): string {
    return (typeof window === 'undefined' ? '' : window.location.search) || '';
  }
}

/**
 * THE EMAIL CONFIRMATION'S PAGE, at the address the mail's link carries (`uiRoutes.account.verifyEmail`),
 * open to everyone. Where its address says so it is the link's landing (`LinkInTheAddress`); otherwise
 * it is the one screen of a session whose account waits for its address to be confirmed
 * (`AuthenticatedPageContainer` sends such a session here from every other address).
 *
 * AN ARRIVAL THAT CARRIES AN ADDRESS (`ConfirmEmailLocationState`), with nobody signed in, is shown the
 * waiting screen for that address, whatever the page says of the session and whatever its address says
 * of a link: the log-in page's Create account, or a sign-in with a company that went on as a sign-up,
 * answered that address. The address the screen names is the one that door answered, and nothing else.
 *
 * What the address says of a link is read once, as the page is first rendered at an address the router
 * holds (`ConfirmEmailComponent` mounts it anew for each): the page takes its marks off the address while
 * it stands. The page keeps the link's value nowhere but in that one read.
 *
 * EVERY ACT HERE THAT CHANGES WHO THE SESSION IS LOADS ITS DESTINATION ANEW (`window.location.replace`):
 * a confirmation loads where the person was going, or the root where no place is named; Log out loads
 * Log in and so does Use a different email, each carrying that place on. The page's fact that the
 * session waits is written once, at load; a move inside the page would keep it, and the container would
 * send a visitor straight back here.
 */
const ConfirmEmailAtItsAddress: React.FC = () => {
  const [link] = useState(() => ({ stands: LinkInTheAddress.stands(), token: LinkInTheAddress.token() }));
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const arrival = arrivalAddress(useLocation().state);
  if (arrival && !UserAuth.isLoggedIn()) {
    return <WaitingScreen sentTo={arrival} linkGone={false} arrived />;
  }

  return link.stands ? <LinkLanding token={link.token} /> : <WithoutALink linkGone={false} />;
};

/**
 * THE PAGE IS MOUNTED ANEW FOR EACH ADDRESS THE ROUTER HOLDS, by that address's path and query. A
 * product's own app may hand a mailed link to the router in place, with no page loaded, while this page
 * already stands as the waiting screen of the person who signed up there. The address then holds the
 * link's value under a page that has read its address already, and the link would never be followed.
 * Under a key made of the router's path and query, what the page draws is mounted anew at that address
 * and reads it as a first render does: the link is followed there as a page opened at it follows it,
 * once. The fragment is no part of the key. Neither are the marks the page takes off the address the
 * browser holds: it changes that address without the router, so taking a mark off mounts nothing anew
 * and asks the route nothing again.
 */
const ConfirmEmailComponent: React.FC = () => {
  const { pathname, search } = useLocation();
  return <ConfirmEmailAtItsAddress key={`${pathname}${search}`} />;
};

/**
 * The page's address says a mailed link is to be followed (`LinkInTheAddress`). `token` is the link's
 * value where the address carried it, and empty where the route keeps the link. The route is asked
 * once, with that value or with none, and nothing but the bare ground paints until it has answered (no
 * screen shows and then goes):
 * - confirmed: where the person was going is loaded anew, and nothing is said. That place is the one
 *   the route answers with the confirmation, where the server kept one for the account while it
 *   waited (the waiting screen hands it over); it is judged as a place in an address is
 *   (`ReturnTo.answered`), and with none the root is loaded;
 * - log in first (nobody signed in, or another account): the log-in form under its own title. After the
 *   log-in the address the browser holds is loaded anew where it carries the link, so the link is asked
 *   again in that session; where it does not, this page's path is loaded with the mark that the route
 *   keeps the link (`LinkInTheAddress.afterALogIn`). For an account that must use a passkey the form
 *   hands its step to this page, which draws it in the form's place under the same title
 *   (`SignInPasskeyStep`), and the same address is loaded once it passes;
 * - a link that no longer works (used, lapsed, or replaced by a newer one): the page goes on as with no
 *   link, saying so. Where the page says this session waits it first asks once whether it still does:
 *   the fact can be older than a confirmation made a moment ago by the person's own other tap;
 * - nothing kept (asked with no value, and the route keeps no link for this browser: its ten minutes
 *   have passed, or the browser takes no cookie): the page goes on as with no link, and says nothing.
 * A call that cannot be made goes on as with no link, and says nothing. Once the route has answered,
 * whatever it answered, the mark that it keeps the link is off the address.
 *
 * THE LOG-IN FIRST SCREEN HOSTS A SIGN-IN WITH A COMPANY, as the log-in page does: under its form's
 * button stands a row for each company a person can sign in with here, and no other row. The route
 * keeps the link from the moment it answered log in first, so a try that begins there keeps nothing.
 * A company's row rewrites the address the browser holds to this page's path with the mark, and then
 * begins: the link's value is in no address the company or its return ever holds, and the browser's
 * own Back from the company's page leads to an address that asks the route. The page that the browser
 * comes back to finishes the sign-in before it asks the route anything (`useProviderReturn`), drawing
 * its plain ground alone until the door has answered:
 * - a session that is open loads this page's path with the mark, and that load asks the route with no
 *   value: the link the route keeps confirms, or no longer works, as above;
 * - where an account may be made, the question takes the form's place (`CreateAccountQuestion`), with
 *   its two acts, as on the log-in page;
 * - where a log-in can follow the sign-in, the screen holds the line of what was kept for one log-in
 *   and draws the step for one log-in in the form's place (`KeptForLogInStep`), under this screen's
 *   own title, while the person logs in; its one quiet line brings the form back, with the
 *   companies' rows under its button;
 * - every other ending is said above the fields.
 * The question, a passkey step, the step for one log-in and the form are drawn through one layout,
 * in one place of the page.
 */
const LinkLanding: React.FC<{ token: string }> = ({ token }) => {
  const passkey = usePasskeyStep();
  // The one owner of what this screen last said, as on the log-in page: the line a passkey step ended
  // on and what a return from a company ended on are each written into it.
  const tries = useSignInTries({ arrival: undefined, stepLine: passkey.returnedWith, emptyStepLine: passkey.leave });
  // The router's address of this page: where it says the person was going is where a session that
  // no longer waits is sent on (`leftIfNoLongerWaiting`).
  const location = useLocation();
  // The address loaded anew under the session a log-in on this screen makes, by the form, by the
  // device's own step or by a company: read from the address the browser holds as this render runs.
  const destination = LinkInTheAddress.afterALogIn();
  // A person logs in on this screen, so it hosts the return as the log-in page does.
  const returning = useProviderReturn({ page: 'log-in', tries, destination });
  // A browser that came back from a company finishes that sign-in first: the route is asked nothing
  // by this load, and the screen it comes back to is the one the try began on.
  const [cameBack] = useState(returning.shows === 'ground');
  const [outcome, setOutcome] = useState<LinkOutcome>(cameBack ? 'logInFirst' : 'awaited');
  const asked = useRef(cameBack);

  useEffect(() => {
    if (asked.current) {
      return;
    }
    asked.current = true;

    const follow = async (): Promise<LinkOutcome | undefined> => {
      // With the link's value where the address carried it, and with none for the link the route keeps.
      const answer = await new AuthApi().confirmEmail(token || undefined);
      // The route has answered: the mark that it keeps the link comes off the address.
      LinkInTheAddress.takeTheMarkOff();
      if (answer.state === 'nothingKept') {
        // The route keeps no link for this browser: on as with no link, and nothing is said.
        return 'unanswered';
      }
      if (answer.state === 'confirmed') {
        // Where the person was going, as the route answered it for the account (the mail's link
        // carries no place of its own): judged as a place in an address is, and the root with none.
        window.location.replace(ReturnTo.answered(answer.returnTo));
        return undefined;
      }
      if (answer.state === 'logInFirst') {
        return 'logInFirst';
      }
      // A question that cannot be answered leaves the page's fact standing.
      if (SignInPageFacts.awaitingEmailConfirmation() && (await leftIfNoLongerWaiting(location).catch(() => false))) {
        return undefined;
      }
      return 'linkGone';
    };
    follow()
      .catch((): LinkOutcome => 'unanswered')
      .then((followed) => followed && setOutcome(followed));
  }, [token]);

  if (returning.shows === 'ground') {
    // Until the door has answered: the page's plain ground, and nothing on it.
    return (
      <>
        <Helmet>
          <title>{WORDS.logInFirstTitle}</title>
        </Helmet>
        <AuthGround />
      </>
    );
  }
  if (outcome === 'awaited') {
    return <AuthGround />;
  }
  if (outcome === 'logInFirst') {
    const hosted: SignInTries = {
      ...tries,
      rowBegins: (row: string) => {
        // A company's row was tapped. Before the door is asked, the address the browser holds becomes
        // this page's path with the mark that the route keeps the link: the link's value is in no
        // address from here on, and Back from the company's page leads to an address that asks the route.
        window.history.replaceState(window.history.state, '', LinkInTheAddress.markedPath());
        tries.rowBegins(row);
      },
    };
    // Every screen of the log-in first screen's place is drawn through one layout, as on the log-in
    // page: the question, a passkey step, the step for one log-in and the form each hand it a heading
    // and a body, and each body is its own.
    const keptStep = new KeptForLogInStep(tries);
    let screen: { name: string; heading: Omit<AuthLayoutProps, 'children'>; body: React.ReactNode };
    if (returning.shows === 'question') {
      // No account uses the company's sign-in, and one may be made: the question, in the form's place.
      const question = new CreateAccountQuestion(returning.question);
      screen = { name: 'question', heading: question.heading(), body: question.body() };
    } else if (passkey.step) {
      screen = {
        name: 'passkey-step',
        heading: { title: WORDS.logInFirstTitle, subtitle: passkey.heading?.subtitle },
        body: (
          <SignInPasskeyStep
            step={passkey.step}
            destination={destination}
            onAgain={passkey.again}
            onLeave={passkey.leave}
          />
        ),
      };
    } else if (keptStep.stands()) {
      // The screen holds the line of what a sign-in with a company kept for one log-in: its step, in
      // the form's place, under this screen's own title. Its one quiet line is the way back to the form.
      screen = {
        name: 'kept-for-log-in',
        heading: { title: WORDS.logInFirstTitle, subtitle: keptStep.line() },
        body: keptStep.body({ destination, onSecondStep: passkey.open, onPasskeyPrompt: null }),
      };
    } else {
      screen = {
        name: 'form',
        heading: { title: WORDS.logInFirstTitle },
        body: (
          <>
            <AuthMessageLine message={tries.said} />
            {/* This page shows no passkey prompt: the person came to confirm an address. Its form
                draws both fields from the first paint, hosts the companies' rows alone, says whether
                the screen shows the line of what a sign-in with a company kept for one log-in, and
                hands the rows what a try that is finished on this screen needs of it. */}
            <LoginForm
              destination={destination}
              onSecondStep={passkey.open}
              onPasskeyPrompt={null}
              tries={hosted}
              keptForLogInShown={tries.keptForLogInShown}
              inPlace={returning.inPlace}
              companiesAlone
            />
          </>
        ),
      };
    }

    return (
      <>
        <Helmet>
          <title>{WORDS.logInFirstTitle}</title>
        </Helmet>
        <AuthLayout {...screen.heading}>
          <React.Fragment key={screen.name}>{screen.body}</React.Fragment>
        </AuthLayout>
      </>
    );
  }
  return <WithoutALink linkGone={outcome === 'linkGone'} />;
};

/**
 * With no link to follow (none was carried, or the one carried no longer works): a signed-in person is
 * sent to where they were going (the place this page's address names, `ReturnTo`), else the root; a
 * waiting session sees the waiting screen; and anyone else is sent to Log in, whose address carries
 * that place on. None of the three changes who the session is, so each is a move inside the page.
 */
const WithoutALink: React.FC<{ linkGone: boolean }> = ({ linkGone }) => {
  // Read on a line of its own, on every render, and chosen between afterwards: a hook is never
  // called on one side of a choice.
  const location = useLocation();
  if (UserAuth.isLoggedIn()) {
    return <Navigate to={ReturnTo.landing(location.hash)} replace />;
  }

  const awaiting = SignInPageFacts.awaitingEmailConfirmation();
  if (awaiting) {
    return <WaitingScreen sentTo={awaiting.sentTo} linkGone={linkGone} />;
  }

  const state: LoginLocationState | undefined = linkGone ? { message: WORDS.linkGoneLogIn } : undefined;
  return <Navigate to={ReturnTo.onto(`/${uiRoutes.auth.login}`, location)} replace state={state} />;
};

/**
 * THE WAITING SCREEN: where the link was sent, Resend with its one line of answer, and two quiet ways
 * out. Confirming signs nobody out, so a link opened somewhere else leaves this screen as it is: it
 * asks once each time it comes back to the front, and before it says that a re-send did not go
 * through, and leaves when the session no longer waits (the app once confirmed; Log in once the
 * session has ended somewhere else). No timer.
 *
 * WHERE THE PERSON WAS GOING is what the screen's own address names (`ReturnTo`, read from the router):
 * once confirmed the app is loaded at that place, and Log in, like the screen's two quiet ways out,
 * carries it on. With no place named each is as it was: the root, and the bare addresses. As it
 * stands, the screen also hands that place to the server, once and with nothing shown of it
 * (`handOver`): the tab, the browser or the device the mail's link opens in holds nothing of this
 * address, and the page there lands on the place the server answers with the confirmation.
 *
 * The screen has nothing to type, so it stands centered whole, as the question of whether an account
 * is made does (`CreateAccountQuestion`): the title and the line under it in the middle of the column,
 * broken into even lines, over the button, its answer and the two quiet lines. Its steps of space are
 * the ones every page of this layout keeps. The button stands under the line by the layout's own
 * room. The answer is the button's own line, so it stands as close under the button as the line under
 * the title stands under the title. The two quiet lines stand under it by their own tap room alone,
 * as two quiet lines stand under one another on the log-in page. So while the answer says nothing,
 * the button and the first quiet line are about as far apart as on the layout's other pages, where
 * no line's room stands between them.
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
  // The router's address of this screen. Where it says the person was going (`ReturnTo`) is where
  // the screen sends them once the session no longer waits, and its two quiet ways out carry it on.
  const location = useLocation();
  /** Whether the place was handed to the server: once for a screen, also where its effects run twice. */
  const handedOver = useRef(false);

  // THE PLACE IS HANDED TO THE SERVER ONCE, AS THE SCREEN STANDS. The mail's link opens in a tab, a
  // browser or a device that holds nothing of this screen's address, so the server keeps the place
  // for the account and answers it to the page that confirms the address
  // (`SignupService.keepReturnTo`). Nothing is handed where the address names no place. Nothing of
  // the answer is shown, and a hand-over that cannot be made leaves the screen as it is: the tab
  // that confirms then lands on the root, as it did.
  useEffect(() => {
    const place = ReturnTo.landing(location.hash);
    if (handedOver.current || place === ReturnTo.HOME) {
      return;
    }
    handedOver.current = true;
    void handOver(place);
  }, []);

  useEffect(() => {
    let asking = false;
    const askOnComingBack = async () => {
      if (asking || document.visibilityState !== 'visible') {
        return;
      }
      asking = true;
      try {
        await leftIfNoLongerWaiting(location, arrived);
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
        // Confirmed somewhere else since the screen last asked: the app, loaded anew, where the
        // person was going.
        window.location.replace(ReturnTo.landing(location.hash));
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
    if (next === 'notSent' && (await leftIfNoLongerWaiting(location).catch(() => false))) {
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

  // The two quiet ways out, each ending the session and loading the log-in page, carrying where the
  // person was going: there an account is made with another address, or a person logs in.
  const login = ReturnTo.onto(`/${uiRoutes.auth.login}`, location);
  return (
    <>
      <Helmet>
        <title>{WORDS.title}</title>
      </Helmet>
      <AuthLayout title={WORDS.title} subtitle={<SentToLine address={sentTo} />} centered>
        <AuthButton type='button' busy={busy} onClick={resend}>
          {WORDS.resend}
        </AuthButton>
        <AnswerLine answer={answer} />
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <AuthQuietLink href={login} onClick={endSessionAndLoad(login)}>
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
 * Handed to the layout as words that break into even lines, as every centered page of it hands its
 * line, so no single word stands alone on a line.
 */
const SentToLine: React.FC<{ address: string }> = ({ address }) => (
  <Box component='span' sx={{ display: 'block', textWrap: 'balance' }}>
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
  </Box>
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
    <Box sx={{ display: 'grid', mt: 1 }}>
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
 * Hands the server where the person was going, for the session's waiting account
 * (`SignupService.keepReturnTo`). The server answers nothing, and nothing here waits on it: a call
 * that cannot be made, or that fails, changes nothing on the screen.
 */
async function handOver(place: string): Promise<void> {
  try {
    await getSignupService().keepReturnTo(place);
  } catch (error) {
    // Not kept: the screen stays as it is, and the tab that confirms lands on the root.
  }
}

/**
 * Asks whether this session's account still waits, and leaves when it does not. `from` is the router's
 * address of the screen that asks, which says where the person was going (`ReturnTo`): confirmed, that
 * place is loaded anew, else the root; nobody (the account is gone or deactivated, or the session has
 * ended somewhere else), Log in is, carrying the place on. Resolves true when it left. With
 * `onlyForItsAccount`, the screen of an arrival's: it leaves only where the session answers as its
 * account, and stays where nobody does.
 */
async function leftIfNoLongerWaiting(
  from: { pathname: string; search: string; hash: string },
  onlyForItsAccount = false
): Promise<boolean> {
  const { state } = await getSignupService().emailConfirmationState();
  if (state === 'waiting' || (onlyForItsAccount && state !== 'confirmed')) {
    return false;
  }

  window.location.replace(
    state === 'confirmed' ? ReturnTo.landing(from.hash) : ReturnTo.onto(`/${uiRoutes.auth.login}`, from)
  );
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
