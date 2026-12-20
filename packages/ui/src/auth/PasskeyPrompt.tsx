import React, { ComponentType, ReactNode } from 'react';
import { Box } from '@mui/material';
import { AuthPageProduct, AuthPageProducts, DeviceUnlock } from './AuthPageProduct';
import { DeviceUnlockNotAvailable } from './DeviceUnlockNotAvailable';
import { PasskeyStepAct, PasskeyStepBody } from './PasskeyStepBody';

/**
 * The states of the passkey prompt, in the order a person can meet them:
 *
 *   rest          the offer stands and nothing was tapped
 *   sheetUp       the device's own sheet is up
 *   sheetClosed   the person closed the device's sheet: nothing is said, and the offer stands as at rest
 *   replyAwaited  the device answered, and the reply to its answer is awaited
 *   made          the passkey was made: the title says it is done and nothing is left to press, until the app opens
 *   noReply       no reply came: the main button sends the device's answer again
 *   cannot        the device cannot make a passkey after all: the offer is over
 *   notKept       the passkey was not kept: the offer is over
 *   timeUp        the prompt's time is up: the app opens by itself, and nothing is said
 */
export type PasskeyPromptState =
  | 'rest'
  | 'sheetUp'
  | 'sheetClosed'
  | 'replyAwaited'
  | 'made'
  | 'noReply'
  | 'cannot'
  | 'notKept'
  | 'timeUp';

/** What the prompt's buttons and its quiet line do, handed in by whoever holds the step. */
export interface PasskeyPromptActs {
  /** The tap on the main button: the device makes the passkey, or what it answered is sent again. */
  onCreate: () => void;
  /** The tap on the quiet line under the main button: the offer is turned down. */
  onNotNow: () => void;
  /** The tap on the button of the two states where the offer is over: the page goes on. */
  onContinue: () => void;
}

/** The prompt's heading for a state: what the page's layout seats above the prompt's body. */
export interface PasskeyPromptHeading {
  marks?: ComponentType[];
  title: string;
  /** The words whose room the title keeps (`AuthLayoutProps.titleRoom`): the offer's title, while the made title stands. */
  titleRoom?: string;
  subtitle?: ReactNode;
  /** The page stands centered (`AuthLayoutProps.centered`): the prompt's heading says so for every state. */
  centered?: boolean;
}

/**
 * The prompt's own words. The line under the title names the device in the product's two words, with
 * "this device" where it gave none. `goOn` is the one word of the main button and of the button that
 * goes on where the offer is over; `sendAgain` is the main button's where its tap sends the device's
 * answer again.
 */
const WORDS = {
  unlockTitle: 'Log in faster with your face, fingerprint, or PIN',
  plainTitle: 'Log in faster next time',
  sentence: (device: string) => `You can skip your password on ${device}.`,
  madeTitle: 'You’re all set',
  goOn: 'Continue',
  sendAgain: 'Try again',
  notNow: 'Not now',
  tryAgain: 'That didn’t work. Try again.',
  notKept: 'That didn’t work. You can try again the next time you log in.',
  thisDevice: 'this device',
};

/**
 * One state as the prompt draws it: whether the offer still stands, its line, its button and whether
 * the quiet line stands. The button is the main one free to be tapped (`create`), the main one with
 * its busy mark (`busy`), the main one where its tap sends the device's answer again (`again`), the
 * one that goes on where the offer is over (`goOn`), or no button at all (`none`). Where the device
 * cannot make a passkey after all, what the state says is no line of the prompt's own: it is the one
 * part that says so wherever a device says it (`notice`, `DeviceUnlockNotAvailable`).
 */
type PromptRow = {
  offer: boolean;
  made?: boolean;
  notice?: ReactNode;
  message?: string;
  act: 'create' | 'busy' | 'again' | 'goOn' | 'none';
  notNow: boolean;
};

const ROWS: Record<PasskeyPromptState, PromptRow> = {
  rest: { offer: true, act: 'create', notNow: true },
  sheetUp: { offer: true, act: 'busy', notNow: true },
  sheetClosed: { offer: true, act: 'create', notNow: true },
  replyAwaited: { offer: true, act: 'busy', notNow: false },
  // Nothing waits any more: the title says it is done, no button stands, and the app opens by itself.
  made: { offer: true, made: true, act: 'none', notNow: false },
  noReply: { offer: true, message: WORDS.tryAgain, act: 'again', notNow: false },
  cannot: { offer: false, notice: <DeviceUnlockNotAvailable />, act: 'goOn', notNow: false },
  notKept: { offer: false, message: WORDS.notKept, act: 'goOn', notNow: false },
  // The app opens by itself and nothing is said: the screen stands as at rest while it opens.
  timeUp: { offer: true, act: 'create', notNow: true },
};

/**
 * THE PASSKEY PROMPT, AS A DRAWING: the screen that offers a person a faster log-in on this device,
 * centered. Its words, its heading for a state (the marks, the title, the line under it) and its
 * body for a state, drawn through `PasskeyStepBody`. It makes no request, raises no sheet and holds
 * no step: whoever holds the step says which state stands and what the buttons and the quiet line do.
 *
 * The marks and the two words that name the device are the product's (`AuthPageProduct`), read
 * once, when the prompt is made: a page makes one prompt while it renders and draws every state
 * through it. Where the product handed a title of its own, the offer's title is that title. Where no
 * product handed anything the prompt draws no mark, keeps no room for one,
 * says "this device" and shows the title that names no way of unlocking. Its buttons carry their
 * words alone.
 */
export class PasskeyPrompt {
  private readonly device: DeviceUnlock;

  /** `pageTitle` is the title of the page the prompt stands on: it returns where the offer is over. */
  constructor(
    private readonly pageTitle: string,
    product: AuthPageProduct | undefined = AuthPageProducts.registered()
  ) {
    this.device = product?.deviceUnlock?.() ?? { marks: [], device: WORDS.thisDevice, unlockAnswers: false };
  }

  /**
   * The marks, the title and the line under it, for a state, centered. Where the offer is over: the
   * page's own title alone, centered too.
   */
  heading(state: PasskeyPromptState): PasskeyPromptHeading {
    const row = ROWS[state];
    if (!row.offer) {
      return { title: this.pageTitle, centered: true };
    }

    return {
      marks: this.device.marks,
      // The made title is shorter than the offer's and takes its place while the page stands: it keeps
      // the offer's room, so the line under it does not move.
      ...(row.made ? { title: WORDS.madeTitle, titleRoom: this.offerTitle() } : { title: this.offerTitle() }),
      // Handed to the layout as words that break into even lines, so no single word stands alone on a second line.
      subtitle: (
        <Box component='span' sx={{ display: 'block', textWrap: 'balance' }}>
          {WORDS.sentence(this.device.device)}
        </Box>
      ),
      centered: true,
    };
  }

  /** The message place, the button and the quiet line, for a state. */
  body(state: PasskeyPromptState, acts: PasskeyPromptActs): React.ReactElement {
    const row = ROWS[state];
    return (
      <PasskeyStepBody
        step='prompt'
        notice={row.notice}
        message={row.message}
        act={this.act(row, acts)}
        quiet={row.notNow ? { name: 'not-now', words: WORDS.notNow, onClick: acts.onNotNow } : undefined}
      />
    );
  }

  /**
   * The offer's title: the product's own where it handed one (`DeviceUnlock.named`); otherwise the one
   * that says how a person logs in where the product says the device's own unlock answers, and the one
   * that names no way of unlocking where it cannot be sure.
   */
  private offerTitle(): string {
    return this.device.named?.title ?? (this.device.unlockAnswers ? WORDS.unlockTitle : WORDS.plainTitle);
  }

  /**
   * The state's one button, with its words alone, or none. The main button keeps one name in every
   * state where it stands: free to be tapped, with its busy mark, and where its tap sends the device's
   * answer again. The button that goes on where the offer is over has a name of its own.
   */
  private act(row: PromptRow, acts: PasskeyPromptActs): PasskeyStepAct | undefined {
    if (row.act === 'none') {
      return undefined;
    }

    if (row.act === 'goOn') {
      return { name: 'continue', words: WORDS.goOn, onClick: acts.onContinue };
    }

    return {
      name: 'create-passkey',
      words: row.act === 'again' ? WORDS.sendAgain : WORDS.goOn,
      busy: row.act === 'busy',
      onClick: acts.onCreate,
    };
  }
}
