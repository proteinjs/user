import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { UserAuth } from '@proteinjs/user';
import { ProviderSignInAttempt } from './ProviderSignInAttempt';
import type { SignInTries } from './SignInProviderButtons';

/**
 * THE RETURN FROM A COMPANY, as a page that hosts it holds it: a sign-in with a company comes back
 * to the page it began on, and that page finishes it (`ProviderSignInAttempt.finish`). A page calls
 * this once, with its tries and the address its log-in lands on, and is answered whether a return
 * is being finished.
 *
 * WHILE IT IS (`true`), from the page's first render on: the page shows its own layout with its
 * title and nothing under it, so no form, no row and no word stands before the door has answered.
 * Whether the browser came back from a company is read once, while the page first renders, from the
 * address it was opened at. A signed-in person finishes nothing here: the page sends them on, as it
 * does on any day.
 *
 * WHEN THE DOOR HAS ANSWERED. A session that is open loads `destination` anew, replacing this page,
 * as the form's own log-in does; the page shows its title alone until then. Anything else brings the
 * page's form back with every row, and what the sign-in ended on is written into the page's tries:
 * its one sentence, the line of what it kept for one log-in, or nothing.
 *
 * The door is asked once for a return: once by a page, whatever the page renders afterwards, and
 * not again by a page that is mounted anew once the mark is off the address the browser holds.
 */
export function useProviderReturn(page: {
  /** The page's tries (`useSignInTries`): what the return ended on is said through them. */
  tries: SignInTries;
  /** The address loaded anew once the return has opened the session: the page's own landing. */
  destination: string;
}): boolean {
  const { search } = useLocation();
  const [finishing, setFinishing] = useState(() => !UserAuth.isLoggedIn() && ProviderSignInAttempt.cameBackTo(search));
  /** Whether the door was asked: once for a page, also where its effects run twice. */
  const asked = useRef(false);
  /** Whether the page still stands: what the door answers a page that was left changes nothing. */
  const stands = useRef(true);
  useEffect(() => {
    stands.current = true;
    if (finishing && !asked.current) {
      asked.current = true;
      void new ProviderSignInAttempt().finish().then((came) => {
        if (!stands.current) {
          return;
        }
        if (came.status === 'open') {
          // REPLACE, as the form's own log-in does: the landing is loaded anew under the session the
          // sign-in opened, and this page leaves history.
          window.location.replace(page.destination);
          return;
        }

        if (came.status === 'kept') {
          page.tries.keptForLogIn(came.line);
        } else {
          // A confirmation is for the page of the act it confirms: a log-in page says nothing of one.
          page.tries.rowEnds(came.status === 'ended' ? came.sentence : undefined);
        }
        setFinishing(false);
      });
    }
    return () => {
      stands.current = false;
    };
  }, []);

  return finishing;
}
