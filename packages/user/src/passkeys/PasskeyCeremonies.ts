import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import { PasskeySupports } from './PasskeySupport';

/** What a device's passkey sheet takes to create a passkey, as JSON — the form the server sends it in. */
export type PasskeyCreationOptions = PublicKeyCredentialCreationOptionsJSON;
/** What a device's passkey sheet takes to assert a passkey, as JSON. */
export type PasskeyRequestOptions = PublicKeyCredentialRequestOptionsJSON;
/** The sheet's answer to a creation, as JSON — the form the server verifies. */
export type PasskeyRegistration = RegistrationResponseJSON;
/** The sheet's answer to an assertion, as JSON. */
export type PasskeyAssertion = AuthenticationResponseJSON;

/**
 * How a ceremony ended:
 * - `done` — the device's sheet answered; `response` is what the server verifies;
 * - `cancelled` — nothing came of it: the person closed the sheet, it gave up waiting, or the
 *   device refused. Nothing was sent anywhere, and the same step can be tried again;
 * - `unavailable` — this browser, or this app's web view, cannot run a passkey ceremony here at
 *   all (no WebAuthn, or the page may not use one for this site).
 */
export type PasskeyCeremonyOutcome<Response> =
  | { status: 'done'; response: Response }
  | { status: 'cancelled' }
  | { status: 'unavailable' };

/**
 * The two passkey ceremonies a person's device runs — creating a passkey and asserting one — for
 * every page that asks for them (the login page's second step; an account page's passkeys).
 *
 * The ONE importer of `@simplewebauthn/browser`, and it imports it INSIDE its methods: this
 * package is loaded by server processes too, and a module-level import would load a browser
 * library there. A page hands a ceremony the options the server sent, as they are, and gets back
 * how it ended — never an error to read: what the browser raised is sorted here, once, into the
 * three outcomes a page can act on.
 *
 * A ceremony must start from a person's own tap: a browser raises its passkey sheet only inside
 * one, so a page calls `register` and `authenticate` from the handler of the button that asks.
 *
 * WHERE A PAGE OFFERS ONE. A page offers a passkey where a ceremony could start in its window, by
 * what it knows at once, at its first paint: the browser has WebAuthn, and the page was not opened
 * by a number address, which WebAuthn never takes for a site (`startsInThisWindow`). The three
 * questions a page asks before it draws an act read that one answer (`supported`, `canStartHere`,
 * `createsOnThisDevice`). It is not narrowed by whether this device has a lock of its own. At a
 * tap the browser alone is the judge: a ceremony is asked for wherever the browser has WebAuthn,
 * and what the browser raises is sorted as it always was.
 */
export class PasskeyCeremonies {
  /** The errors that mean the ceremony cannot run here at all, by the name the browser gives them. */
  private static readonly UNAVAILABLE = ['NotSupportedError', 'SecurityError'];

  /**
   * Whether a passkey ceremony could start in this window at all: the browser has WebAuthn and the
   * page was not opened by a number address. It asks nothing narrower. The narrower test, of the
   * device's own lock (`createsOnThisDevice`), answers no on a device with no lock of its own,
   * where a passkey can still be made on another device or on a key: so an account page must not
   * hide its button on that test. A step that asks for this device alone may rest on it.
   */
  async supported(): Promise<boolean> {
    return this.startsInThisWindow(await import('@simplewebauthn/browser'));
  }

  /**
   * Whether this device itself can make a passkey: for a step that asks for this device alone.
   * Where no ceremony could start in this window, no. Else, where the product gave its word for
   * the shell its pages run in (`PasskeySupport`), that word decides and the browser's test is not
   * asked. Otherwise the browser's test of the device's own lock decides (whether it has a
   * platform authenticator that verifies the person), and never the newer call that reports what
   * a browser can do.
   */
  async createsOnThisDevice(): Promise<boolean> {
    const library = await import('@simplewebauthn/browser');
    if (!this.startsInThisWindow(library)) {
      return false;
    }

    const word = PasskeySupports.registered()?.createsOnThisDevice?.();
    if (typeof word === 'boolean') {
      return word;
    }

    return await library.platformAuthenticatorIsAvailable();
  }

  /**
   * Whether a passkey can start here, answered at once: for a page that shows a passkey act only
   * where one can start, and must know it at its first paint. It is what the page knows of its own
   * window (the answer `supported` gives: the browser's, and the page's own address) and, where
   * the product registered its word (`PasskeySupport`), that word too: a product whose own shell
   * cannot run a ceremony says so.
   */
  canStartHere(): boolean {
    // Loaded inside the method, as every use of the browser library here is, and with no await:
    // the answer is read while a page renders.
    const library = require('@simplewebauthn/browser') as typeof import('@simplewebauthn/browser');
    return this.startsInThisWindow(library) && (PasskeySupports.registered()?.canStartHere() ?? true);
  }

  /** Create a passkey: raises the device's sheet for `options` and resolves to how it ended. */
  async register(options: PasskeyCreationOptions): Promise<PasskeyCeremonyOutcome<PasskeyRegistration>> {
    return await this.run(async (library) => await library.startRegistration({ optionsJSON: options }));
  }

  /** Assert a passkey: raises the device's sheet for `options` and resolves to how it ended. */
  async authenticate(options: PasskeyRequestOptions): Promise<PasskeyCeremonyOutcome<PasskeyAssertion>> {
    return await this.run(async (library) => await library.startAuthentication({ optionsJSON: options }));
  }

  /**
   * End the sheet that is up, if one is: its ceremony resolves `cancelled`, as a sheet the person
   * closed does. With no sheet up nothing happens.
   */
  async endSheet(): Promise<void> {
    const { WebAuthnAbortService } = await import('@simplewebauthn/browser');
    WebAuthnAbortService.cancelCeremony();
  }

  /** One ceremony, with what the browser raised sorted into an outcome. */
  private async run<Response>(
    ceremony: (library: typeof import('@simplewebauthn/browser')) => Promise<Response>
  ): Promise<PasskeyCeremonyOutcome<Response>> {
    const library = await import('@simplewebauthn/browser');
    if (!library.browserSupportsWebAuthn()) {
      return { status: 'unavailable' };
    }

    try {
      return { status: 'done', response: await ceremony(library) };
    } catch (error: unknown) {
      // The library keeps the browser's own name on what it raises (a `NotAllowedError` for a
      // closed sheet, a `SecurityError` for a page that may not use a passkey for this site).
      const name = (error as { name?: unknown } | null | undefined)?.name;
      return PasskeyCeremonies.UNAVAILABLE.includes(String(name)) ? { status: 'unavailable' } : { status: 'cancelled' };
    }
  }

  /**
   * Whether a ceremony could start in this window, by what a page knows at once: the browser has
   * WebAuthn, and the page was not opened by a number address.
   */
  private startsInThisWindow(
    library: Pick<typeof import('@simplewebauthn/browser'), 'browserSupportsWebAuthn'>
  ): boolean {
    return library.browserSupportsWebAuthn() && !PasskeyCeremonies.openedByANumberAddress();
  }

  /**
   * WebAuthn takes a site's name and never an IP address, so a page whose own host is one is
   * refused at every tap. A browser writes an IPv4 host as four numbers and an IPv6 host in
   * brackets. A page with no host to read is not judged here: the browser answers at the tap.
   */
  private static openedByANumberAddress(): boolean {
    const host = (globalThis as { location?: { hostname?: string } }).location?.hostname ?? '';
    return host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  }
}
