import React, { useEffect, useRef, useState } from 'react';
import {
  DEVICE_UNLOCK_WORDS,
  getPasskeysService,
  PasskeyAddAttempt,
  PasskeyAddStep,
  PasskeyCeremonies,
  PasskeyCeremonyOutcome,
  PasskeyCreationOptions,
  PasskeyRegistration,
  PasskeyView,
} from '@proteinjs/user';
import { AuthApi, SignInSecondStep, SignInSecondStepAnswer } from './AuthApi';
import { DeviceUnlockNotAvailable } from './DeviceUnlockNotAvailable';
import { PasskeyPrompt, PasskeyPromptHeading, PasskeyPromptState } from './PasskeyPrompt';
import { PasskeyStepBody } from './PasskeyStepBody';

/**
 * The passkey step a page is on, one of three kinds.
 *
 * Two of them stand after a correct password for an account that must use a passkey, with no
 * session yet, and are told apart by the step the door answered (a passkey the account holds is
 * asked for, or its first is added): the step, the address just typed, and whether a passkey can
 * run here at all (asked of the browser when the step opens, and learned again where the device
 * says at a tap that none can — where it cannot, no button stands).
 *
 * The third is the prompt, for a person who has just logged in and may add a passkey: the add step
 * the form began under the new session, the page's prompt, and the state the prompt stands in.
 */
export type PasskeyStep =
  | { secondStep: SignInSecondStep; address: string; available: boolean }
  | { begun: PasskeyAddStep; prompt: PasskeyPrompt; state: PasskeyPromptState };

/**
 * The words of the two steps of an account that must use a passkey. A refusal's line is the door's
 * and is shown as it arrives; `tryAgain` is the line for what never reaches the door — a sheet the
 * person closed, a request that failed — and the rest are the steps' titles and acts. The act that
 * asks for a passkey the account holds says how a person confirms, in the library's one set of
 * words for the device's own unlock (`DEVICE_UNLOCK_WORDS`); the step that adds an account's first
 * passkey names what it adds. Where no passkey can run here the steps say no words of their own:
 * they draw the one part that says so wherever a device says it (`DeviceUnlockNotAvailable`). The
 * prompt's words are its own (`PasskeyPrompt`).
 */
const WORDS = {
  confirmTitle: 'Confirm it’s you',
  usePasskey: DEVICE_UNLOCK_WORDS,
  addTitle: 'Add a passkey',
  addPasskey: 'Add passkey',
  otherAccount: 'Use a different account',
  tryAgain: 'That didn’t work. Try again.',
};

/** How long the prompt stands: its add step is good for five minutes, and the prompt ends half a minute before it. */
const PROMPT_STANDS_MS = 4.5 * 60 * 1000;

/**
 * WHAT A PAGE THAT RENDERS THE LOG-IN FORM HOLDS OF THE PASSKEY STEP (`LoginForm` is the one form
 * every page that logs a person in renders). For an account that must use a passkey the door
 * answers the password with a step instead of a session, and the form hands that step to its page
 * (`open`). The page then draws `SignInPasskeyStep` in the form's place, under a title of its own
 * choosing (`heading` is the step's own), until the step passes — the form's destination is
 * loaded anew — or is left (`leave`), which brings the form back with the line the step ended on
 * (`returnedWith`; none when the person chose to leave).
 *
 * On a page that shows the passkey prompt the form may instead hand over an add it began for a
 * person who has just logged in (`prompt`). The page draws the same part in the form's place, under
 * the prompt's own heading, which follows the state the prompt stands in; the prompt always ends in
 * the form's destination, loaded anew.
 */
export function usePasskeyStep() {
  const [step, setStep] = useState<PasskeyStep | undefined>();
  /** The line a passkey step that ended sent the person back with; it takes the message place. */
  const [returnedWith, setReturnedWith] = useState<string | undefined>();
  return {
    step,
    returnedWith,
    /** The step's own heading: what a page's layout seats above the step. */
    heading: step ? headingOf(step) : undefined,
    /** The door answered the password with a step: the page is on it from here. */
    open: async (secondStep: SignInSecondStep, address: string): Promise<void> => {
      const available = await new PasskeyCeremonies().supported();
      setReturnedWith(undefined);
      setStep({ secondStep, address, available });
    },
    /** The form began an add for a person who has just logged in: the page is on its prompt from here. */
    prompt: (begun: PasskeyAddStep, prompt: PasskeyPrompt): void => {
      setReturnedWith(undefined);
      setStep({ begun, prompt, state: 'rest' });
    },
    /** The step the page holds moved on: a new step the door gave with a refusal, or the prompt's next state. */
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
 * tap — and one quiet line under it. All three kinds are drawn through the one body
 * (`PasskeyStepBody`). An account with no passkey yet is asked to add its first the same way: a
 * button, with no line that explains passkeys standing on the page.
 *
 * THE TWO STEPS OF AN ACCOUNT THAT MUST USE A PASSKEY. A sheet the person closes makes no request,
 * and the same button presents the same step again. Where no passkey can run here at all — the
 * browser says so when the step opens, or the device says so at a tap — no second try changes it:
 * no button stands, the step says so by the one part that names the way and keeps why behind its
 * question mark (`DeviceUnlockNotAvailable`), and the way back stands under it. A refusal arrives
 * from the door with a new step and its line (`onAgain`). When the step is over (five minutes, a
 * third refusal, a failure) the page returns to the password form with the door's line
 * (`onLeave`). A request that never reached the door (no network) is a line above the same button,
 * and the next tap tries again. When the step passes, `destination` is loaded anew.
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
 *
 * THE PROMPT. The session is open and the add is begun, so the prompt's main button raises the
 * device's sheet at once, and the passkey service keeps what the device answers. The title then
 * says it is done and `destination` is loaded anew. "Not now" sends nothing and loads it anew. A
 * sheet the person closes says nothing: the prompt stands, and the next tap raises the sheet
 * again. A request that got no answer is a line above the same button, which sends the same
 * answer again. Where the device cannot make a passkey after all, the part that says so stands
 * with "Continue", and where the service kept nothing, the prompt's own line does; "Continue"
 * loads `destination` anew, and the service's own words are never shown. The title takes the
 * focus when the prompt arrives, so Enter presses no button until one is chosen. Four and a half
 * minutes after it arrived the prompt ends by itself: a sheet that is still up is ended, and
 * `destination` is loaded anew. Once `destination` is being loaded, a late tap, a late sheet and a
 * late reply change nothing, and nothing is sent.
 */
export const SignInPasskeyStep: React.FC<{
  step: PasskeyStep;
  /** The address loaded anew once the step has opened the session (the log-in form's own destination). */
  destination: string;
  /** The step moved on (`usePasskeyStep().again`). */
  onAgain: (next: PasskeyStep) => void;
  onLeave: (line?: string) => void;
}> = ({ step, destination, onAgain, onLeave }) => {
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  /**
   * The tap whose outcome the page is waiting for, while one is out — held as the handle that
   * cancels its request. Leaving the step cancels and forgets it, and a tap that is no longer this
   * one changes nothing when its sheet or its request ends.
   */
  const awaited = useRef<AbortController | undefined>();
  /**
   * What the device answered to a step that adds a passkey, for as long as the page is on that
   * step: held from the moment the device gives it, and handed to every later tap as it is. A step
   * the door gives in its place has an answer of its own. The prompt's add stands under a session,
   * so it is told what the account's list held when it was begun: none, or nobody would be asked.
   */
  const added = useRef<{ options: PasskeyCreationOptions; attempt: PasskeyAddAttempt } | undefined>();
  const addAttempt = (options: PasskeyCreationOptions, listAtTheBegin?: PasskeyView[]): PasskeyAddAttempt => {
    if (added.current?.options !== options) {
      added.current = { options, attempt: new PasskeyAddAttempt(new PasskeyCeremonies(), options, listAtTheBegin) };
    }

    return added.current.attempt;
  };
  /** Whether the prompt has ended and `destination` is being loaded: from then on nothing of it changes anything. */
  const promptOver = useRef(false);

  /** Into the app. */
  const enter = () => {
    // REPLACE, not assign: a full navigation (the fresh load renders under the just-established
    // session), but it replaces the page that held the step in history rather than pushing the
    // destination on top of it (`LoginForm` says why).
    window.location.replace(destination);
  };

  /** The step's one button: raise the device's sheet, and hand the door what it answers. */
  const onPasskey = async () => {
    if ('begun' in step) {
      return;
    }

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
    if (outcome === 'unavailable') {
      // The device says no passkey can run here at all, which no second try changes: the step stands
      // with no button from here, and says so.
      onAgain({ ...step, available: false });
    } else if (outcome === 'cancelled' || outcome === 'failed') {
      // Nothing came of it: the same step stands, and the same button presents it again.
      setError(WORDS.tryAgain);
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

  /** The prompt stands in `state` from here: the page's heading and the prompt's body follow it. */
  const promptStands = (state: PasskeyPromptState) => {
    if ('begun' in step) {
      onAgain({ ...step, state });
    }
  };

  /**
   * The prompt is over and the app opens: a sheet of its own that is still up is ended, and
   * `destination` is loaded anew, as the form loads it. `state`, when given, is what stands while
   * it loads.
   */
  const endPrompt = (state?: PasskeyPromptState) => {
    if (promptOver.current) {
      return;
    }

    promptOver.current = true;
    void added.current?.attempt.endSheet();
    if (state) {
      promptStands(state);
    }
    enter();
  };

  /** The prompt's button: the device makes the passkey for the begun add step, and the passkey service keeps it. */
  const onCreate = async () => {
    if (!('begun' in step) || promptOver.current) {
      return;
    }

    const attempt = addAttempt(step.begun.options, []);
    // After a request that got no answer the device's answer is held: no sheet is raised, and the reply is awaited at once.
    promptStands(step.state === 'noReply' ? 'replyAwaited' : 'sheetUp');
    let sheet: PasskeyCeremonyOutcome<PasskeyRegistration>;
    try {
      sheet = await attempt.answer();
    } catch {
      sheet = { status: 'cancelled' };
    }
    if (promptOver.current) {
      return;
    }
    if (sheet.status !== 'done') {
      promptStands(sheet.status === 'unavailable' ? 'cannot' : 'sheetClosed');
      return;
    }

    promptStands('replyAwaited');
    const ended = await keepAtThePrompt(step.begun, attempt, sheet.response);
    if (promptOver.current) {
      return;
    }
    if (ended === 'made') {
      endPrompt('made');
    } else {
      promptStands(ended);
    }
  };

  const prompting = 'begun' in step;
  // The prompt's arrival: its title takes the focus, so a screen reader says it and Enter presses no
  // button until one is chosen; and its time begins.
  useEffect(() => {
    if (!prompting) {
      return undefined;
    }

    PageTitleFocus.take();
    const time = setTimeout(() => endPrompt('timeUp'), PROMPT_STANDS_MS);
    return () => clearTimeout(time);
    // Once, when the prompt arrives: what ends it reads nothing that a later render changes.
  }, [prompting]);

  if ('begun' in step) {
    return step.prompt.body(step.state, {
      onCreate,
      onNotNow: () => endPrompt(),
      onContinue: () => endPrompt(),
    });
  }

  const adding = step.secondStep.kind === 'addPasskey';
  return (
    <PasskeyStepBody
      step={adding ? 'add' : 'confirm'}
      notice={step.available ? undefined : <DeviceUnlockNotAvailable />}
      message={error}
      act={
        step.available
          ? {
              name: adding ? 'add-passkey' : 'use-passkey',
              words: adding ? WORDS.addPasskey : WORDS.usePasskey,
              busy,
              onClick: onPasskey,
            }
          : undefined
      }
      quiet={{ name: 'other-account', words: WORDS.otherAccount, onClick: () => leaveStep() }}
    />
  );
};

/**
 * THE FOCUS A PAGE'S TITLE TAKES WHEN A SCREEN ARRIVES IN A FORM'S PLACE: the offer of a faster
 * log-in, the step for one log-in (`KeptForLogInStep`), and the first screen that step's way back
 * brings. A screen reader then says the title of the screen that arrived, and Enter presses no button
 * until one is chosen. The title is the page's one heading, and it takes the focus with no ring of
 * its own. The one place that does this.
 */
export class PageTitleFocus {
  /** Hands the title of the page that stands now the keyboard's focus. With no title drawn nothing happens. */
  static take(): void {
    const title = document.querySelector<HTMLElement>('h1');
    if (title) {
      title.tabIndex = -1;
      title.style.outline = 'none';
      title.focus();
    }
  }
}

/** The step's own heading: the prompt's for the state it stands in, or the step's title, with the address just typed under it while a passkey the account holds is asked for. */
function headingOf(step: PasskeyStep): PasskeyPromptHeading {
  if ('begun' in step) {
    return step.prompt.heading(step.state);
  }

  const adding = step.secondStep.kind === 'addPasskey';
  return { title: adding ? WORDS.addTitle : WORDS.confirmTitle, subtitle: adding ? undefined : step.address };
}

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

/**
 * Hand the passkey service what the device answered to the prompt's add step, and resolve to how
 * it ended: `made` once the service kept the passkey; `noReply` where the request never got an
 * answer, so the same button sends the same answer again; `notKept` where the service answered and
 * kept nothing. A step the service says is over once its answer has gone out more than once is
 * read from the account's list (`PasskeyAddAttempt.endedAsMade`). What the service said in words
 * is never read.
 */
async function keepAtThePrompt(
  begun: PasskeyAddStep,
  attempt: PasskeyAddAttempt,
  registration: PasskeyRegistration
): Promise<'made' | 'noReply' | 'notKept'> {
  const passkeys = getPasskeysService();
  try {
    await passkeys.finishAdd(begun.token, registration);
    return 'made';
  } catch (failure: unknown) {
    if (await attempt.endedAsMade(async () => (await passkeys.list()).passkeys)) {
      return 'made';
    }

    // A request that never got an answer is the browser's own failure of the fetch, by the name it gives it.
    return (failure as { name?: unknown } | null | undefined)?.name === 'TypeError' ? 'noReply' : 'notKept';
  }
}
