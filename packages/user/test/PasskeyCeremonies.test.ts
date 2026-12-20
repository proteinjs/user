import { SourceRepository } from '@proteinjs/reflection';
import { PasskeyAddAttempt } from '../src/passkeys/PasskeyAddAttempt';
import { PasskeyCeremonies } from '../src/passkeys/PasskeyCeremonies';

/**
 * The passkey ceremonies, against the REAL browser library with the platform beneath it faked:
 * `PublicKeyCredential` (what the library reads to know WebAuthn exists) and
 * `navigator.credentials` (what raises the device's sheet). A page never reads what the browser
 * raised — each ceremony resolves to one of three outcomes: the sheet answered, nothing came of
 * it, or passkeys cannot run here at all.
 */
type Platform = {
  PublicKeyCredential?: unknown;
  navigator?: unknown;
  location?: unknown;
};
const platform = globalThis as unknown as Platform;
const original: Platform = {
  PublicKeyCredential: platform.PublicKeyCredential,
  navigator: platform.navigator,
  location: platform.location,
};

/** The browser's own error for a ceremony that did not finish, by the name the spec gives it. */
const raised = (name: string) => Object.assign(new Error(`the browser raised ${name}`), { name });
const bytes = (text: string) => new TextEncoder().encode(text).buffer;

/** A device whose sheet does `get` for an assertion and `create` for a new passkey. */
const device = (sheet: { get?: () => Promise<unknown>; create?: () => Promise<unknown> }) => {
  platform.PublicKeyCredential = function PublicKeyCredential() {};
  platform.navigator = { credentials: sheet };
  platform.location = { hostname: 'app.example.test' };
};

const REQUEST = { challenge: 'Y2hhbGxlbmdl', rpId: 'example.test', allowCredentials: [] };
const CREATION = {
  challenge: 'Y2hhbGxlbmdl',
  rp: { name: 'Example', id: 'example.test' },
  user: { id: 'dXNlcg', name: 'ada@example.com', displayName: 'Ada' },
  pubKeyCredParams: [{ alg: -7, type: 'public-key' as const }],
};

describe('PasskeyCeremonies', () => {
  afterEach(() => {
    Object.assign(platform, original);
  });

  it('a sheet that answers resolves done with the response as the server takes it; one the person closes, or that gives up, resolves cancelled; a browser that may not or cannot run one resolves unavailable', async () => {
    const ceremonies = new PasskeyCeremonies();

    device({
      get: async () => ({
        id: 'YS1jcmVkZW50aWFs',
        rawId: bytes('a-credential'),
        type: 'public-key',
        response: {
          authenticatorData: bytes('data'),
          clientDataJSON: bytes('client'),
          signature: bytes('signature'),
        },
        getClientExtensionResults: () => ({}),
      }),
      create: async () => ({
        id: 'YS1uZXctY3JlZGVudGlhbA',
        rawId: bytes('a-new-credential'),
        type: 'public-key',
        response: { attestationObject: bytes('attestation'), clientDataJSON: bytes('client') },
        getClientExtensionResults: () => ({}),
      }),
    });
    expect(await ceremonies.supported()).toBe(true);
    expect(await ceremonies.authenticate(REQUEST)).toMatchObject({
      status: 'done',
      response: { id: 'YS1jcmVkZW50aWFs', type: 'public-key', response: { signature: 'c2lnbmF0dXJl' } },
    });
    expect(await ceremonies.register(CREATION)).toMatchObject({
      status: 'done',
      response: { id: 'YS1uZXctY3JlZGVudGlhbA', response: { attestationObject: 'YXR0ZXN0YXRpb24' } },
    });

    const outcomes: Record<string, string[]> = {};
    for (const name of [
      'NotAllowedError',
      'AbortError',
      'InvalidStateError',
      'UnknownError',
      'SecurityError',
      'NotSupportedError',
    ]) {
      const refuses = async () => {
        throw raised(name);
      };
      device({ get: refuses, create: refuses });
      outcomes[name] = [(await ceremonies.authenticate(REQUEST)).status, (await ceremonies.register(CREATION)).status];
    }
    expect(outcomes).toEqual({
      NotAllowedError: ['cancelled', 'cancelled'],
      AbortError: ['cancelled', 'cancelled'],
      InvalidStateError: ['cancelled', 'cancelled'],
      UnknownError: ['cancelled', 'cancelled'],
      SecurityError: ['unavailable', 'unavailable'],
      NotSupportedError: ['unavailable', 'unavailable'],
    });
  });

  it('with no WebAuthn in the browser nothing is supported and no sheet is asked for: each ceremony resolves unavailable', async () => {
    const get = jest.fn();
    const create = jest.fn();
    device({ get, create });
    platform.PublicKeyCredential = undefined;
    const ceremonies = new PasskeyCeremonies();

    expect(await ceremonies.supported()).toBe(false);
    expect(await ceremonies.authenticate(REQUEST)).toEqual({ status: 'unavailable' });
    expect(await ceremonies.register(CREATION)).toEqual({ status: 'unavailable' });
    expect(get).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('where the product says a passkey cannot start here a page knows it at once, with no wait and no sheet asked for; with no word from the product the browser’s own answer stands, and a product’s yes makes no passkey where the browser has none', () => {
    const get = jest.fn();
    const create = jest.fn();
    device({ get, create });
    const ceremonies = new PasskeyCeremonies();
    const registered = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    const PRODUCT = '@proteinjs/user/PasskeySupport';
    try {
      // No registration at all (the graph holds no such type), then one that registered nothing.
      expect(ceremonies.canStartHere()).toBe(true);
      registered[PRODUCT] = [];
      expect(ceremonies.canStartHere()).toBe(true);

      registered[PRODUCT] = [{ canStartHere: () => false }];
      expect(ceremonies.canStartHere()).toBe(false);

      registered[PRODUCT] = [{ canStartHere: () => true }];
      expect(ceremonies.canStartHere()).toBe(true);
      platform.PublicKeyCredential = undefined;
      expect(ceremonies.canStartHere()).toBe(false);

      expect(get).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    } finally {
      delete registered[PRODUCT];
    }
  });

  it('whether this device itself can make a passkey: where the product gives its word for the shell its pages run in, that word decides, yes or no, and the browser is not asked; with no word from the product the browser’s own test of the device decides; the browser’s newer report of what it can do is never asked', async () => {
    const olderTest = jest.fn<Promise<boolean>, []>();
    const newerReport = jest.fn(async () => ({}));
    device({});
    Object.assign(platform.PublicKeyCredential as object, {
      isUserVerifyingPlatformAuthenticatorAvailable: olderTest,
      getClientCapabilities: newerReport,
    });
    const ceremonies = new PasskeyCeremonies();
    const registered = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    const PRODUCT = '@proteinjs/user/PasskeySupport';
    try {
      // Inside the product's own shell: its yes where the browser would say no, its no where the browser would say yes.
      olderTest.mockResolvedValue(false);
      registered[PRODUCT] = [{ canStartHere: () => true, createsOnThisDevice: () => true }];
      expect(await ceremonies.createsOnThisDevice()).toBe(true);
      olderTest.mockResolvedValue(true);
      registered[PRODUCT] = [{ canStartHere: () => true, createsOnThisDevice: () => false }];
      expect(await ceremonies.createsOnThisDevice()).toBe(false);
      expect(olderTest).not.toHaveBeenCalled();

      // No word from the product: a product that leaves the question out, one that has no word here, and no product.
      registered[PRODUCT] = [{ canStartHere: () => true }];
      expect(await ceremonies.createsOnThisDevice()).toBe(true);
      olderTest.mockResolvedValue(false);
      registered[PRODUCT] = [{ canStartHere: () => true, createsOnThisDevice: () => undefined }];
      expect(await ceremonies.createsOnThisDevice()).toBe(false);
      delete registered[PRODUCT];
      expect(await ceremonies.createsOnThisDevice()).toBe(false);
      olderTest.mockResolvedValue(true);
      expect(await ceremonies.createsOnThisDevice()).toBe(true);

      expect(newerReport).not.toHaveBeenCalled();
    } finally {
      delete registered[PRODUCT];
    }
  });

  it('a page opened by a number address is offered no passkey, and a name, or a page with no host to read, is judged by the browser alone', async () => {
    const olderTest = jest.fn<Promise<boolean>, []>().mockResolvedValue(true);
    device({});
    Object.assign(platform.PublicKeyCredential as object, { isUserVerifyingPlatformAuthenticatorAvailable: olderTest });
    const ceremonies = new PasskeyCeremonies();
    const registered = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    const PRODUCT = '@proteinjs/user/PasskeySupport';
    /** The page stands at `address`: its host, as the platform itself reads it out of the address. */
    const openedAt = (address: string) => {
      platform.location = { hostname: new URL(address).hostname };
    };
    /** What a page that asks at once is answered, and what one that waits is answered. */
    const offered = async () => [ceremonies.canStartHere(), await ceremonies.supported()];
    try {
      // A product that says yes to both of its questions, over a browser whose own test of the device says yes.
      registered[PRODUCT] = [{ canStartHere: () => true, createsOnThisDevice: () => true }];

      // A number address, however it was written: four numbers, one number, a short form, and the bracketed kind.
      for (const address of [
        'http://127.0.0.1:5580/',
        'http://192.0.2.7/',
        'http://2130706433/',
        'http://127.1/',
        'http://[::1]:5580/',
      ]) {
        openedAt(address);
        expect([address, ...(await offered()), await ceremonies.createsOnThisDevice()]).toEqual([
          address,
          false,
          false,
          false,
        ]);
      }

      // A name: with a port, of a site, with no dot in it, and one whose first parts are numbers.
      for (const address of [
        'http://localhost:5580/',
        'https://app.example.test/',
        'https://intranet/',
        'https://1.2.3.4.example.test/',
      ]) {
        openedAt(address);
        expect([address, ...(await offered())]).toEqual([address, true, true]);
      }

      // No host to read (a file's address), and no location at all: not judged here, as before.
      openedAt('file:///a/page.html');
      expect(await offered()).toEqual([true, true]);
      platform.location = undefined;
      expect(await offered()).toEqual([true, true]);
    } finally {
      delete registered[PRODUCT];
    }
  });
});

/**
 * One begun step that adds a passkey (`PasskeyAddAttempt`), over the same faked platform and the
 * real browser library: what the device answered is the step's, from the moment it is given.
 */
describe('PasskeyAddAttempt', () => {
  afterEach(() => {
    Object.assign(platform, original);
    jest.restoreAllMocks();
  });

  /** A passkey as the platform hands it over when its sheet answers. */
  const made = (id: string) => ({
    id,
    rawId: bytes(id),
    type: 'public-key',
    response: { attestationObject: bytes('attestation'), clientDataJSON: bytes('client') },
    getClientExtensionResults: () => ({}),
  });

  it('an answer that got no reply is handed to the next tap as it is and raises no second sheet; a sheet the person closed leaves nothing held, and the next tap raises it again; a sheet the step itself ends closes the same way; where the device cannot make a passkey after all the step writes one warning, with nothing of the account in it', async () => {
    // A device that would make a new passkey at every sheet it is asked for.
    let sheets = 0;
    device({ create: async () => made(`passkey-${++sheets}`) });
    const attempt = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION);

    const first = await attempt.answer();
    expect(first).toMatchObject({ status: 'done', response: { id: 'passkey-1' } });
    // The page sent it and got no reply: the next tap is handed the same answer, to send again.
    expect(await attempt.answer()).toEqual(first);
    expect(sheets).toBe(1);

    // The person closes the first sheet: nothing is held, and the next tap raises the sheet again.
    sheets = 0;
    device({
      create: async () => {
        sheets += 1;
        if (sheets === 1) {
          throw raised('NotAllowedError');
        }
        return made(`passkey-${sheets}`);
      },
    });
    const closedOnce = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION);
    expect(await closedOnce.answer()).toEqual({ status: 'cancelled' });
    expect(await closedOnce.answer()).toMatchObject({ status: 'done', response: { id: 'passkey-2' } });

    // A sheet that stays up until the platform is told to end it, as a device's does: the platform hands the
    // sheet the signal that ends it.
    let sheetIsUp = () => {};
    const up = new Promise<void>((resolve) => {
      sheetIsUp = resolve;
    });
    sheets = 0;
    const staysUp = ({ signal }: { signal: AbortSignal }): Promise<unknown> => {
      sheets += 1;
      if (sheets > 1) {
        return Promise.resolve(made('passkey-after-the-end'));
      }
      return new Promise((_answer, refuse) => {
        signal.addEventListener('abort', () => refuse(signal.reason));
        sheetIsUp();
      });
    };
    device({ create: staysUp as () => Promise<unknown> });
    const ended = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION);
    const tap = ended.answer();
    await up;
    await ended.endSheet();
    expect(await tap).toEqual({ status: 'cancelled' });
    expect(await ended.answer()).toMatchObject({ status: 'done', response: { id: 'passkey-after-the-end' } });
    expect(sheets).toBe(2);

    // The device says at its sheet that it cannot make a passkey after all: nothing is sent anywhere, and the
    // page's own log holds one warning for the step, however often its button is tapped.
    const refuses = async () => {
      throw raised('NotSupportedError');
    };
    device({ create: refuses });
    const warnings = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cannot = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION);
    expect(await cannot.answer()).toEqual({ status: 'unavailable' });
    expect(await cannot.answer()).toEqual({ status: 'unavailable' });
    expect(warnings).toHaveBeenCalledTimes(1);
    // The options name the account (its address, its name, its id): none of it rides the warning.
    expect(JSON.stringify(warnings.mock.calls)).not.toMatch(/ada@example\.com|Ada|dXNlcg|Y2hhbGxlbmdl/);
  });

  it('under a session a step the server says is over ends as a passkey made only where its answer was sent before and the list holds a passkey that was not in it when the step was begun; a list that merely holds a passkey says nothing of the step, and with no session no list is asked', async () => {
    device({ create: async () => made('a-new-passkey') });
    const listed = (...ids: string[]) => jest.fn(async () => ids.map((id) => ({ id })));

    // Under a session: the page hands in what the account's list held when the step was begun.
    const attempt = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION, [{ id: 'held-before-the-step' }]);
    await attempt.answer();
    // Sent once and refused: no earlier send could have been kept. The list is not asked, and a
    // passkey that reached it some other way is not read as this step's.
    const afterOneSend = listed('held-before-the-step', 'made-on-another-device');
    expect(await attempt.endedAsMade(afterOneSend)).toBe(false);
    expect(afterOneSend).not.toHaveBeenCalled();

    // That send got no reply, the next tap sent the same answer again, and the server says the
    // step is over: one read of the list says whether the first send was kept.
    await attempt.answer();
    const kept = listed('held-before-the-step', 'made-by-this-step');
    expect(await attempt.endedAsMade(kept)).toBe(true);
    expect(kept).toHaveBeenCalledTimes(1);
    expect(await attempt.endedAsMade(listed('held-before-the-step'))).toBe(false);
    expect(await attempt.endedAsMade(listed())).toBe(false);
    // A read that fails says nothing.
    const unread = async () => {
      throw new Error('the list could not be read');
    };
    expect(await attempt.endedAsMade(unread)).toBe(false);

    // A list that held none at the begin: any passkey it holds now is this step's.
    const first = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION, []);
    await first.answer();
    await first.answer();
    expect(await first.endedAsMade(listed('made-by-this-step'))).toBe(true);

    // With no session nothing is handed in at the begin: the step never reads as made, and no list is asked.
    const withNoSession = new PasskeyAddAttempt(new PasskeyCeremonies(), CREATION);
    await withNoSession.answer();
    await withNoSession.answer();
    const never = listed('whatever-a-list-would-hold');
    expect(await withNoSession.endedAsMade(never)).toBe(false);
    expect(never).not.toHaveBeenCalled();
  });
});
