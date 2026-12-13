import { Logger } from '@proteinjs/logger';
import type { PasskeyView } from '../services/PasskeysService';
import type {
  PasskeyCeremonies,
  PasskeyCeremonyOutcome,
  PasskeyCreationOptions,
  PasskeyRegistration,
} from './PasskeyCeremonies';

/**
 * ONE BEGUN STEP THAT ADDS A PASSKEY, AS THE DEVICE ANSWERS IT — the one way every page that asks
 * a device to make a passkey takes: the log-in page's step for an account that has none yet, an
 * account page's add.
 *
 * A page makes one when the step is begun, from the options the server sent, and asks it for the
 * device's answer at every tap of the step's button (`answer`). The device's sheet is raised only
 * while no answer is held:
 * - a sheet the person closed leaves nothing held, and the next tap raises the sheet again for the
 *   same step;
 * - once the device has answered, its answer is held for as long as the step is. Every later tap is
 *   handed that same answer, to send again as it is, and no sheet is raised a second time for the
 *   step: a passkey the device has made is not made again because a request got no reply.
 *
 * WHERE THE DEVICE CANNOT MAKE A PASSKEY AFTER ALL (the page offered the act, and the sheet then
 * said this browser may not or cannot run it) nothing is sent anywhere, so no line of the server
 * tells of it: one warning is written to the page's own log. It names no account and holds nothing
 * a person typed.
 *
 * A STEP THE SERVER SAYS IS OVER ends one of two ways, by where its page stands (`endedAsMade`):
 * - UNDER A SESSION (an account page) the page hands in what the account's list held when the step
 *   was begun. The step ends as a passkey made only where its answer had already been handed to an
 *   earlier tap — so an earlier send may have been kept, and its reply lost — and the list, read
 *   once now, holds a passkey that was not in it at the begin. A list that merely holds a passkey
 *   says nothing of this step.
 * - WITH NO SESSION (the log-in page) there is no list to ask and nothing is handed in at the
 *   begin: the step never reads as made, and the page says to start the log-in again.
 *
 * The device's sheet is the built class's (`PasskeyCeremonies`, the one importer of the browser
 * library), handed in by the page that holds it.
 */
export class PasskeyAddAttempt {
  /** The device's answer, from the moment it gives one. */
  private held: PasskeyRegistration | undefined;
  /** The sheet that is up, while one is: a tap that arrives meanwhile waits on it, and `endSheet` ends it. */
  private sheet: Promise<PasskeyCeremonyOutcome<PasskeyRegistration>> | undefined;
  /** How many taps the answer was handed to. Each sends it, so past the first an earlier send may have been kept. */
  private handed = 0;
  /** Whether the warning was written: once a step. */
  private warned = false;
  /** The ids the account's list held when the step was begun. None where the page has no session. */
  private readonly listedAtTheBegin: string[] | undefined;

  /**
   * `options` is what the server sent for the step. `listAtTheBegin` is the account's list as the
   * page held it when the step was begun, handed in by a page under a session and by no other.
   */
  constructor(
    private readonly ceremonies: Pick<PasskeyCeremonies, 'register' | 'endSheet'>,
    private readonly options: PasskeyCreationOptions,
    listAtTheBegin?: ReadonlyArray<Pick<PasskeyView, 'id'>>
  ) {
    this.listedAtTheBegin = listAtTheBegin?.map((passkey) => passkey.id);
  }

  /**
   * At a tap of the step's button: the device's answer for this step. The sheet is raised only
   * while no answer is held; an answer that is held is handed back as it is, with no sheet. Call
   * it from the tap's own handler, as a ceremony is.
   */
  async answer(): Promise<PasskeyCeremonyOutcome<PasskeyRegistration>> {
    if (!this.held) {
      // One sheet a step: a tap that arrives while the sheet is up waits on that sheet.
      const sheet = (this.sheet ??= this.raise());
      try {
        const outcome = await sheet;
        if (outcome.status !== 'done') {
          return outcome;
        }

        this.held = outcome.response;
      } finally {
        if (this.sheet === sheet) {
          this.sheet = undefined;
        }
      }
    }

    this.handed += 1;
    return { status: 'done', response: this.held };
  }

  /**
   * End the sheet this step has up, if it has one up. It ends as a sheet the person closed does:
   * nothing is held, and the tap that raised it is answered `cancelled`. A sheet this step did not
   * raise is never ended from here.
   */
  async endSheet(): Promise<void> {
    if (this.sheet) {
      await this.ceremonies.endSheet();
    }
  }

  /**
   * WHETHER A STEP THE SERVER SAYS IS OVER ENDED AS A PASSKEY MADE (the class's note has both
   * endings). `readList` reads the account's list as it is now. It is asked once, and only where
   * an earlier send could have been kept: under a session, and with the answer handed to more than
   * one tap. A read that fails says nothing, and the step does not read as made.
   */
  async endedAsMade(readList: () => Promise<ReadonlyArray<Pick<PasskeyView, 'id'>>>): Promise<boolean> {
    const before = this.listedAtTheBegin;
    if (!before || this.handed < 2) {
      return false;
    }

    let now: ReadonlyArray<Pick<PasskeyView, 'id'>>;
    try {
      now = await readList();
    } catch {
      return false;
    }

    return now.some((passkey) => before.indexOf(passkey.id) === -1);
  }

  /** Raise the device's sheet for the step; where the device cannot make a passkey after all, say so once. */
  private async raise(): Promise<PasskeyCeremonyOutcome<PasskeyRegistration>> {
    const outcome = await this.ceremonies.register(this.options);
    if (outcome.status === 'unavailable' && !this.warned) {
      // The one sign of an ending that sends nothing to the server.
      this.warned = true;
      new Logger({ name: 'PasskeyAddAttempt' }).warn({
        message: 'The device could not make a passkey after all. Nothing was sent to the server.',
      });
    }

    return outcome;
  }
}
