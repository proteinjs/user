import React, { ComponentType, ReactNode } from 'react';
import { Box } from '@mui/material';
import { AuthPageProduct, AuthPageProducts, DeviceUnlock } from './AuthPageProduct';
import { PasskeyStepAct, PasskeyStepBody } from './PasskeyStepBody';

/**
 * The states of the passkey prompt, in the order a person can meet them:
 *
 *   rest          the offer stands and nothing was tapped
 *   sheetUp       the device's own sheet is up
 *   sheetClosed   the person closed the device's sheet: nothing is said, and the offer stands as at rest
 *   replyAwaited  the device answered, and the reply to its answer is awaited
 *   made          the passkey was made, until the app opens
 *   noReply       no reply came: the same button sends the device's answer again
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

/** What the prompt's button and its quiet line do, handed in by whoever holds the step. */
export interface PasskeyPromptActs {
  /** The tap on "Create a passkey". */
  onCreate: () => void;
  /** The tap on "Not now". */
  onNotNow: () => void;
  /** The tap on "Continue", in the two states where the offer is over. */
  onContinue: () => void;
}

/** The prompt's heading for a state: what the page's layout seats above the prompt's body. */
export interface PasskeyPromptHeading {
  marks?: ComponentType[];
  title: string;
  /** The words whose room the title keeps (`AuthLayoutProps.titleRoom`): the offer's title, while the made title stands. */
  titleRoom?: string;
  subtitle?: ReactNode;
}

/** The prompt's own words. The two words that name the device are the product's, with "this device" where it gave none. */
const WORDS = {
  unlockTitle: (device: string) => `Next time, log in the way you unlock ${device}`,
  plainTitle: 'Log in faster next time',
  sentence: (device: string) => `A passkey made on ${device} lets you skip your password.`,
  madeTitle: 'Passkey created',
  create: 'Create a passkey',
  notNow: 'Not now',
  goOn: 'Continue',
  tryAgain: 'That didn’t work. Try again.',
  unavailable: 'Passkeys aren’t available here.',
  notKept: 'That didn’t work. You can add a passkey later in your account.',
  thisDevice: 'this device',
};

/** One state as the prompt draws it: whether the offer still stands, its line, its button and whether "Not now" stands. */
type PromptRow = { offer: boolean; made?: boolean; message?: string; act: 'create' | 'busy' | 'goOn'; notNow: boolean };

const ROWS: Record<PasskeyPromptState, PromptRow> = {
  rest: { offer: true, act: 'create', notNow: true },
  sheetUp: { offer: true, act: 'busy', notNow: true },
  sheetClosed: { offer: true, act: 'create', notNow: true },
  replyAwaited: { offer: true, act: 'busy', notNow: false },
  made: { offer: true, made: true, act: 'busy', notNow: false },
  noReply: { offer: true, message: WORDS.tryAgain, act: 'create', notNow: false },
  cannot: { offer: false, message: WORDS.unavailable, act: 'goOn', notNow: false },
  notKept: { offer: false, message: WORDS.notKept, act: 'goOn', notNow: false },
  // The app opens by itself and nothing is said: the screen stands as at rest while it opens.
  timeUp: { offer: true, act: 'create', notNow: true },
};

/**
 * THE PASSKEY PROMPT, AS A DRAWING: the screen that offers a person a passkey for this device. Its
 * words, its heading for a state (the marks, the title, the sentence under it) and its body for a
 * state, drawn through `PasskeyStepBody`. It makes no request, raises no sheet and holds no step:
 * whoever holds the step says which state stands and what the button and the quiet line do.
 *
 * The marks and the two words that name the device are the product's (`AuthPageProduct`), read
 * once, when the prompt is made: a page makes one prompt while it renders and draws every state
 * through it. Where no product handed anything the prompt draws no mark, keeps no room for one,
 * says "this device" and promises no unlock.
 */
export class PasskeyPrompt {
  private readonly passkeyMark: ComponentType | undefined;
  private readonly device: DeviceUnlock;

  /** `pageTitle` is the title of the page the prompt stands on: it returns where the offer is over. */
  constructor(
    private readonly pageTitle: string,
    product: AuthPageProduct | undefined = AuthPageProducts.registered()
  ) {
    this.passkeyMark = product?.passkeyMark;
    this.device = product?.deviceUnlock?.() ?? { marks: [], device: WORDS.thisDevice, unlockAnswers: false };
  }

  /** The marks, the title and the sentence under it, for a state. Where the offer is over: the page's own title alone. */
  heading(state: PasskeyPromptState): PasskeyPromptHeading {
    const row = ROWS[state];
    if (!row.offer) {
      return { title: this.pageTitle };
    }

    return {
      marks: this.device.marks,
      // The made title is shorter than the offer's and takes its place while the page stands: it keeps
      // the offer's room, so the sentence and the button under it do not move.
      ...(row.made ? { title: WORDS.madeTitle, titleRoom: this.offerTitle() } : { title: this.offerTitle() }),
      // Handed to the layout as words that break into even lines, so no single word stands alone on a second line.
      subtitle: (
        <Box component='span' sx={{ display: 'block', textWrap: 'balance' }}>
          {WORDS.sentence(this.device.device)}
        </Box>
      ),
    };
  }

  /** The message place, the button and the quiet line, for a state. */
  body(state: PasskeyPromptState, acts: PasskeyPromptActs): React.ReactElement {
    const row = ROWS[state];
    return (
      <PasskeyStepBody
        step='prompt'
        message={row.message}
        act={this.act(row, acts)}
        quiet={row.notNow ? { name: 'not-now', words: WORDS.notNow, onClick: acts.onNotNow } : undefined}
      />
    );
  }

  /** The offer's title: the device's own unlock where the product says it answers, and no unlock where it cannot be sure. */
  private offerTitle(): string {
    return this.device.unlockAnswers ? WORDS.unlockTitle(this.device.device) : WORDS.plainTitle;
  }

  /** The state's one button: "Create a passkey" with the product's mark, at rest or busy, or "Continue" with no mark. */
  private act(row: PromptRow, acts: PasskeyPromptActs): PasskeyStepAct {
    if (row.act === 'goOn') {
      return { name: 'continue', words: WORDS.goOn, onClick: acts.onContinue };
    }

    return {
      name: 'create-passkey',
      words: WORDS.create,
      mark: this.passkeyMark,
      busy: row.act === 'busy',
      onClick: acts.onCreate,
    };
  }
}
