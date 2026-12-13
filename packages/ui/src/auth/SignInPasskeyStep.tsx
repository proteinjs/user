import React, { useRef, useState } from 'react';
import { Box, Link } from '@mui/material';
import { PasskeyAddAttempt, PasskeyCeremonies, PasskeyCeremonyOutcome, PasskeyCreationOptions } from '@proteinjs/user';
import { AuthButton } from './AuthButton';
import { AuthFormError } from './AuthFormError';
import { AuthApi, SignInSecondStep, SignInSecondStepAnswer } from './AuthApi';
import { authQuietLinkSx } from './AuthQuietLink';

/**
 * The passkey step a page is on, after a correct password for an account that must use one: the
 * step the door answered, the address just typed, and whether this browser can run a passkey at
 * all (asked once, when the step opens — where it cannot, no button stands).
 */
export type PasskeyStep = { secondStep: SignInSecondStep; address: string; available: boolean };

/**
 * The step's own words. A refusal's line is the door's and is shown as it arrives; these are the
 * lines for what never reaches the door — a sheet the person closed, a browser that cannot run
 * one — and the step's titles and acts.
 */
const WORDS = {
  confirmTitle: 'Confirm it’s you',
  usePasskey: 'Use passkey',
  addTitle: 'Add a passkey',
  addPasskey: 'Add passkey',
  otherAccount: 'Use a different account',
  tryAgain: 'That didn’t work. Try again.',
  unavailable: 'Passkeys aren’t available here. Log in from another browser or device.',
};

/**
 * WHAT A PAGE THAT RENDERS THE LOG-IN FORM HOLDS OF THE PASSKEY STEP (`LoginForm` is the one form
 * every page that logs a person in renders). For an account that must use a passkey the door
 * answers the password with a step instead of a session, and the form hands that step to its page
 * (`open`). The page then draws `SignInPasskeyStep` in the form's place, under a title of its own
 * choosing (`heading` is the step's own), until the step passes — the form's destination is
 * loaded anew — or is left (`leave`), which brings the form back with the line the step ended on
 * (`returnedWith`; none when the person chose to leave).
 */
export function usePasskeyStep() {
  const [step, setStep] = useState<PasskeyStep | undefined>();
  /** The line a passkey step that ended sent the person back with; it takes the message place. */
  const [returnedWith, setReturnedWith] = useState<string | undefined>();
  const adding = step?.secondStep.kind === 'addPasskey';
  return {
    step,
    returnedWith,
    /** The step's own title, and under it the address just typed while a passkey the account holds is asked for. */
    heading: step
      ? { title: adding ? WORDS.addTitle : WORDS.confirmTitle, subtitle: adding ? undefined : step.address }
      : undefined,
    /** The door answered the password with a step: the page is on it from here. */
    open: async (secondStep: SignInSecondStep, address: string): Promise<void> => {
      const available = await new PasskeyCeremonies().supported();
      setReturnedWith(undefined);
      setStep({ secondStep, address, available });
    },
    /** The door refused an answer and gave a new step: it takes the place of the one the page held. */
    again: (next: PasskeyStep): void => setStep(next),
    /** Back to the password form, with the line the step ended on. */
    leave: (line?: string): void => {
      setStep(undefined);
      setReturnedWith(line);
    },
  };
}

/**
 * THE PASSKEY STEP, as a page draws it in the log-in form's place: the step's one line and ONE
 * button, whose tap raises the device's own passkey sheet — the sheet only ever comes from that
 * tap — and the way back. An account with no passkey yet is asked to add its first the same way: a
 * button, with no line that explains passkeys standing on the page.
 *
 * A sheet the person closes makes no request, and the same button presents the same step again. A
 * refusal arrives from the door with a new step and its line (`onAgain`). When the step is over
 * (five minutes, a third refusal, a failure) the page returns to the password form with the door's
 * line (`onLeave`). A request that never reached the door (no network) is a line above the same
 * button, and the next tap tries again. When the step passes, `destination` is loaded anew.
 *
 * The step that adds a passkey tries again with what the device already answered: the passkey is
 * made once, the same registration is sent again as it is, and no second sheet is raised
 * (`PasskeyAddAttempt`). Where the door then says the step is over, the page is back on the
 * password form with the door's line, as for every step that is over.
 *
 * "Use a different account" goes back to the password form at any time — also while a tap is still
 * out, its sheet up or its request on the way: the form is free at once, a request still on its
 * way is cancelled, a sheet that answers afterwards is handed to nobody, and whatever the door
 * answers a request it had already taken — an open session, a new step — changes nothing on the
 * page the person went back to. The cancel makes the browser drop an answer it has not received
 * (a session opened for the account they left never reaches it); it does not stop the door's own
 * work on a request it has received, and an answer the browser had already received when the
 * person pressed is not taken back by it.
 */
export const SignInPasskeyStep: React.FC<{
  step: PasskeyStep;
  /** The address loaded anew once the step has opened the session (the log-in form's own destination). */
  destination: string;
  onAgain: (next: PasskeyStep) => void;
  onLeave: (line?: string) => void;
}> = ({ step, destination, onAgain, onLeave }) => {
  const [error, setError] = useState<string | undefined>(step.available ? undefined : WORDS.unavailable);
  const [busy, setBusy] = useState(false);
  /**
   * The tap whose outcome the page is waiting for, while one is out — held as the handle that
   * cancels its request. Leaving the step cancels and forgets it, and a tap that is no longer this
   * one changes nothing when its sheet or its request ends.
   */
  const awaited = useRef<AbortController | undefined>();
  /**
   * What the device answered to the step that adds a passkey, for as long as the page is on that
   * step: held from the moment the device gives it, and handed to every later tap as it is. A step
   * the door gives in its place has an answer of its own.
   */
  const added = useRef<{ options: PasskeyCreationOptions; attempt: PasskeyAddAttempt } | undefined>();
  const addAttempt = (options: PasskeyCreationOptions): PasskeyAddAttempt => {
    if (added.current?.options !== options) {
      added.current = { options, attempt: new PasskeyAddAttempt(new PasskeyCeremonies(), options) };
    }

    return added.current.attempt;
  };

  /** Into the app. */
  const enter = () => {
    // REPLACE, not assign: a full navigation (the fresh load renders under the just-established
    // session), but it replaces the page that held the step in history rather than pushing the
    // destination on top of it (`LoginForm` says why).
    window.location.replace(destination);
  };

  /** The step's one button: raise the device's sheet, and hand the door what it answers. */
  const onPasskey = async () => {
    const tap = new AbortController();
    awaited.current = tap;
    const stillAwaited = () => awaited.current === tap;
    setError(undefined);
    setBusy(true);
    let outcome: StepOutcome | 'failed';
    try {
      outcome = await answerStep(step.secondStep, addAttempt, stillAwaited, tap.signal);
    } catch {
      // The request itself failed (no network): whether the door saw it is not known, and the
      // next tap finds out — a step the door has spent answers restart. A request the way back
      // cancelled ends here too, and the check below finds its tap no longer awaited.
      outcome = 'failed';
    }
    if (!stillAwaited()) {
      // The person left the step while this tap was out: the password form is theirs again, and
      // what the tap came to — a session the door opened, a new step, a failure — changes nothing.
      return;
    }

    awaited.current = undefined;
    if (outcome === 'cancelled' || outcome === 'unavailable' || outcome === 'failed') {
      // Nothing came of it: the same step stands, and the same button presents it again.
      setError(outcome === 'unavailable' ? WORDS.unavailable : WORDS.tryAgain);
    } else if (outcome.status === 'done') {
      enter();
      return;
    } else if (outcome.status === 'again') {
      onAgain({ ...step, secondStep: outcome.secondStep });
      setError(outcome.line);
    } else {
      leaveStep(outcome.line);
      return;
    }
    setBusy(false);
  };

  /**
   * Back to the password form, with the line the step ended on — none when the person chose to
   * leave. The form is free at once: a tap still out is forgotten, and so is its busy mark; and
   * its request, if one is still on its way, is cancelled — an answer the browser has not received
   * is dropped, so a session the door opens for the account the person just walked away from never
   * reaches this browser.
   */
  const leaveStep = (line?: string) => {
    awaited.current?.abort();
    awaited.current = undefined;
    onLeave(line);
  };

  const adding = step.secondStep.kind === 'addPasskey';
  return (
    <>
      <Box data-signin-step={adding ? 'add' : 'confirm'}>
        <AuthFormError message={error} />
        {step.available && (
          <Box data-signin-act={adding ? 'add-passkey' : 'use-passkey'}>
            <AuthButton type='button' busy={busy} onClick={onPasskey}>
              {adding ? WORDS.addPasskey : WORDS.usePasskey}
            </AuthButton>
          </Box>
        )}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
        <Link
          component='button'
          type='button'
          data-signin-link='other-account'
          onClick={() => leaveStep()}
          underline='hover'
          // A link drawn as a button: the button's own font and line height give way to the page's.
          sx={{ ...authQuietLinkSx, fontFamily: 'inherit', lineHeight: 1.5 }}
        >
          {WORDS.otherAccount}
        </Link>
      </Box>
    </>
  );
};

/** What one tap of the step's button came to: the door's answer, or how the ceremony ended when nothing was sent. */
type StepOutcome = SignInSecondStepAnswer | Exclude<PasskeyCeremonyOutcome<unknown>['status'], 'done'>;

/**
 * Run one passkey step: the ceremony its kind names, on the device, and — when the sheet answered
 * — the door's answer to it. Resolves to how the ceremony ended when nothing was sent. A sheet
 * that answers once its tap is no longer `wanted` (the person left the step while it was up) is
 * handed to nobody: nothing is sent, and it reads as a sheet that came to nothing. The request to
 * the door rides `cancel`, the tap's own signal: aborted, a request still out is cancelled.
 *
 * The step that adds a passkey takes the device's answer from the step's own attempt (`adding`):
 * its sheet is raised only while the device has not answered that step.
 */
async function answerStep(
  secondStep: SignInSecondStep,
  adding: (options: PasskeyCreationOptions) => PasskeyAddAttempt,
  wanted: () => boolean,
  cancel: AbortSignal
): Promise<StepOutcome> {
  const ceremonies = new PasskeyCeremonies();
  const api = new AuthApi();
  let handToTheDoor: () => Promise<SignInSecondStepAnswer>;
  if (secondStep.kind === 'passkey') {
    const sheet = await ceremonies.authenticate(secondStep.options);
    if (sheet.status !== 'done') {
      return sheet.status;
    }
    handToTheDoor = () => api.answerPasskey(sheet.response, cancel);
  } else {
    const sheet = await adding(secondStep.options).answer();
    if (sheet.status !== 'done') {
      return sheet.status;
    }
    handToTheDoor = () => api.answerAddPasskey(sheet.response, cancel);
  }

  return wanted() ? await handToTheDoor() : 'cancelled';
}
