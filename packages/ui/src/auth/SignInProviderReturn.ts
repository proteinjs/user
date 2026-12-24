import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { uiRoutes, UserAuth } from '@proteinjs/user';
import type { SignInPage } from './AuthPageProduct';
import type { CreateAccountAsked } from './CreateAccountQuestion';
import { ProviderSignInAttempt, ProviderSignInReturn } from './ProviderSignInAttempt';
import { ReturnTo } from './ReturnTo';
import type { SignInTries } from './SignInProviderButtons';
import type { ConfirmEmailLocationState } from '../pages/ConfirmEmail';
import type { LoginLocationState } from '../pages/Login';

/**
 * What a page that hosts the return hands the rows under its form, for a sign-in that is finished
 * on the page it began on, where the product's own app ran it and the browser never left
 * (`SignInProviderRow`): which page it is, as a finish takes it, and the one place that follows
 * what a sign-in came to.
 */
export interface InPlaceHost {
  page: SignInPage;
  follow: (came: ProviderSignInReturn) => void;
}

/**
 * What stands in the form's place on a page that hosts the return from a company:
 * - `form`: nothing does: the page's own form stands, with every row;
 * - `ground`: the page's plain ground and nothing on it (`AuthGround`);
 * - `question`: the question of whether an account is made (`CreateAccountQuestion`), with its one
 *   line and its two acts.
 * And, whatever stands there, what the page hands the rows under its form (`inPlace`).
 */
export type ProviderReturnPlace = { inPlace: InPlaceHost } & (
  | { shows: 'form' }
  | { shows: 'ground' }
  | { shows: 'question'; question: CreateAccountAsked }
);

/**
 * THE RETURN FROM A COMPANY, as a page that hosts it holds it: a sign-in with a company comes back
 * to the page it began on, and that page finishes it (`ProviderSignInAttempt.finish`). A page calls
 * this once, saying which page it is, with its tries and the address its sign-in lands on, and is
 * answered what stands in its form's place (`ProviderReturnPlace`).
 *
 * WHILE THE DOOR IS ASKED (`ground`), from the page's first render on: the page draws its plain
 * ground and nothing on it, so no title, no form, no row and no word stands before the door has
 * answered, and no screen shows and then goes. What follows is drawn whole, in one draw: the load
 * of the landing where the session opens, and otherwise the page with its title, its sentence and
 * its form, or the question of whether an account is made. Whether the browser came back from a
 * company is read once, while the page first renders, from the address it was opened at. A
 * signed-in person finishes nothing here: the page sends them on, as it does on any day.
 *
 * THE ONE PLACE THAT FOLLOWS WHAT A HALF CAME TO (`follow`), for the finish and for the making of an
 * account alike, so a page that finishes a sign-in follows it nowhere else:
 * - a session that is open loads `destination` anew, replacing this page, as the form's own
 *   sign-in does; the page stands as it stood until then;
 * - where an account may be made, the page asks first (`question`): nothing is made, and nothing
 *   is asked of the door, before the person taps;
 * - where the email is to be confirmed, the email confirmation's page takes this page's place,
 *   with the address the door answered in the state that page reads as it arrives
 *   (`ConfirmEmailLocationState`): a move inside the page, whatever the door opened, so that
 *   screen is drawn the same in every case. Its address carries where the person was going
 *   (`ReturnTo.onto`). This page stands as it stood until then;
 * - anything else brings the page's form back with every row, and what the sign-in ended on is
 *   written into the page's tries: its one sentence, the line of what it kept for one log-in, or
 *   nothing.
 *
 * A SIGN-IN THAT IS FINISHED ON THE PAGE IT BEGAN ON, where the product's own app ran it and the
 * browser never left, is followed in the same one place: the page hands it to the rows under its
 * form (`inPlace`), with which page it is, and a row hands back what its sign-in came to. Such a
 * sign-in left its row at work, so wherever the page's form stands again, every row is free again.
 *
 * THE QUESTION'S TWO ACTS are this hook's. Create account makes the account
 * (`ProviderSignInAttempt.create`): the question says while the making is out, so its button waits
 * and no other act stands, and what the making came to is followed in the one place. Log in another
 * way ends the question as a sign-in that kept something for one log-in ends: the page holds that
 * line and draws its step for one log-in (`KeptForLogInStep`). The question lives in the page's
 * memory alone, so a reload shows the plain page.
 *
 * A PAGE A PERSON CANNOT LOG IN ON (the sign-up page) says nothing that asks for a log-in. The line
 * of what was kept for one log-in, and the sentence of an account that logs in the way it usually
 * does, go to the log-in page with the person, replacing this page, in the state that page reads
 * as it arrives (`LoginLocationState`); the log-in page's address carries where the person was
 * going (`ReturnTo.onto`). Every other ending of a try that began here is said here.
 *
 * The door is asked once for a return: once by a page, whatever the page renders afterwards, and
 * not again by a page that is mounted anew once the mark is off the address the browser holds. A
 * return whose mark says its sign-in had lapsed is finished with nothing asked.
 */
export function useProviderReturn(host: {
  /**
   * Which page hosts the return: the page the try began on. A page of another name on which a
   * person logs in (the email confirmation's page, on the screen a mailed link opens) hosts it as
   * the log-in page does, and says so.
   */
  page: SignInPage;
  /** The page's tries (`useSignInTries`): what the return ended on is said through them. */
  tries: SignInTries;
  /** The address loaded anew once the session is open: the page's own landing. */
  destination: string;
}): ProviderReturnPlace {
  // The router's address of the page that hosts the return: its query says whether the browser came
  // back from a company, and its fragment names where the person was going.
  const location = useLocation();
  const navigate = useNavigate();
  const [finishing, setFinishing] = useState(
    () => !UserAuth.isLoggedIn() && ProviderSignInAttempt.cameBackTo(location.search)
  );
  /**
   * The question the page asks, while it stands: its one line, the line of what was kept for one
   * log-in, and whether the making of the account is out.
   */
  const [asking, setAsking] = useState<{ line: string; kept: string; creating: boolean } | undefined>();
  /** Whether the door was asked: once for a page, also where its effects run twice. */
  const asked = useRef(false);
  /** Whether the page still stands: what the door answers a page that was left changes nothing. */
  const stands = useRef(true);

  const follow = (came: ProviderSignInReturn): void => {
    if (!stands.current) {
      return;
    }
    if (came.status === 'open') {
      // REPLACE, as the form's own sign-in does: the landing is loaded anew under the session that
      // was opened, and this page leaves history.
      window.location.replace(host.destination);
      return;
    }
    if (came.status === 'canCreate') {
      setAsking({ line: came.question, kept: came.kept, creating: false });
      setFinishing(false);
      return;
    }
    if (came.status === 'confirmEmail') {
      // To the email confirmation's page with the address the door answered, replacing this page: a
      // move inside the page, whatever the door opened. This page stands as it stood until then.
      const carried: ConfirmEmailLocationState = { sentTo: came.sentTo };
      navigate(ReturnTo.onto(`/${uiRoutes.account.verifyEmail}`, location), { replace: true, state: carried });
      return;
    }
    if (host.page === 'sign-up' && (came.status === 'kept' || (came.status === 'ended' && came.asksToLogIn))) {
      // To the log-in page with what asks for a log-in, replacing this page: a move inside the page,
      // since no session changed. This page stands as it stood until the log-in page has taken its place.
      const carried: LoginLocationState =
        came.status === 'kept' ? { keptForLogIn: came.line } : { message: came.sentence };
      navigate(ReturnTo.onto(`/${uiRoutes.auth.login}`, location), { replace: true, state: carried });
      return;
    }

    if (came.status === 'kept') {
      // Every row is free again: a sign-in that was finished on this page left its row at work. The
      // page then holds the line of what was kept, and draws its step for one log-in.
      host.tries.rowEnds();
      host.tries.keptForLogIn(came.line);
    } else {
      // A confirmation is for the page of the act it confirms: a page a person logs in or signs up on
      // says nothing of one.
      host.tries.rowEnds(came.status === 'ended' ? came.sentence : undefined);
    }
    setAsking(undefined);
    setFinishing(false);
  };

  useEffect(() => {
    stands.current = true;
    if (finishing && !asked.current) {
      asked.current = true;
      void new ProviderSignInAttempt().finish(host.page).then(follow);
    }
    return () => {
      stands.current = false;
    };
  }, []);

  const inPlace: InPlaceHost = { page: host.page, follow };
  if (finishing) {
    return { shows: 'ground', inPlace };
  }
  if (!asking) {
    return { shows: 'form', inPlace };
  }

  return {
    shows: 'question',
    inPlace,
    question: {
      line: asking.line,
      creating: asking.creating,
      create: () => {
        setAsking({ ...asking, creating: true });
        void new ProviderSignInAttempt().create(host.page).then(follow);
      },
      // The question ends as a sign-in that kept something for one log-in ends.
      logInAnotherWay: () => follow({ status: 'kept', line: asking.kept }),
    },
  };
}
