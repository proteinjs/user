import { Logger } from '@proteinjs/logger';
import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { SIGN_IN_PROVIDER_KEYS, SignInProviderKey } from '@proteinjs/user';
import { SignInProviderDescriptions } from './providers/SignInProviderDescriptions';

/**
 * The key a client's secret is signed with at each use: the key's own id, the id the company
 * knows the signer by, and the private key itself as text (PKCS #8 in PEM form, as a downloaded
 * key file holds it). A product hands the text as it read it and parses nothing: the library reads
 * it as a key only where it signs with it, and holds it nowhere else.
 */
export type SignInProviderSigningKey = {
  keyId: string;
  signerId: string;
  key: string;
};

/**
 * This site's client at a company: the id the company knows the site by, and what the site proves
 * itself with there. It is one of two kinds. One holds the secret the company gave the site, which
 * is sent as it is: every company takes it. The other holds a key, with which a secret is signed
 * at each use: a company takes it only where its description says how such a secret is made.
 */
export type SignInProviderClient =
  | { clientId: string; clientSecret: string }
  | { clientId: string; signingKey: SignInProviderSigningKey };

/**
 * The addresses a sign-in at a company is made at: where the browser is sent, where the code is
 * exchanged, and where the keys are read; and, where the one that plays the company has it, a
 * fourth, where the company takes its tokens back.
 */
export type SignInProviderAddresses = {
  authorization: string;
  token: string;
  keys: string;
  revocation?: string;
};

/** What a product hands for one company that is on. */
export type EnabledSignInProvider = {
  /**
   * This site's client at the company, of a kind that company takes. A client of a kind it does
   * not take is not taken, and the company is then not on here.
   */
  client: SignInProviderClient;
  /**
   * Only for a development provider, one that plays the company on the machine the server runs on:
   * its three addresses, used in place of the company's own, and its fourth where it has one. They
   * are taken only where each one handed is http or https on a loopback host (localhost,
   * 127.0.0.1, [::1]). A set that holds any other address is not taken, and the company is then
   * not on here. The company is called at exactly the addresses handed: with no fourth handed, it
   * is called at no fourth. Nothing else of a company is handed: its issuer and its rules are the
   * library's own.
   */
  addresses?: SignInProviderAddresses;
  /**
   * Whether a sign-in with this company may confirm an act of an account that is joined to it. A
   * product that does not answer has it off, and the company then confirms nothing here. What it
   * confirms where the product says yes follows the account, and is the confirmations' owner's to
   * say (`PasskeyConfirmations.proofs`):
   * - for an account that holds a password, the deletion of the account alone, and only where the
   *   company's own description names where it takes its tokens back, so that the company can be
   *   told the account is going;
   * - for an account that holds no password, an add, a removal and the deletion of the account,
   *   whatever addresses the company's description names.
   */
  confirmsDeletion?: boolean;
  /**
   * Only where the product's own app raises a sheet of the device's own for this company: the ids
   * a signed answer of that sheet may be for here, each as the product registered it at the
   * company. An answer that is for any other id is refused. With none handed the company has no
   * sheet here: no sign-in begins through one, and no answer of one is taken.
   */
  sheetAudiences?: readonly string[];
  /**
   * The parties a signed answer of that sheet may name as the one it was issued to, each from the
   * product's own registration at the company. Where any is handed, an answer that names another
   * party, or none, is refused. Where none is handed, an answer names no party or the very id it
   * is for, as an answer this site fetched does. It is read only beside `sheetAudiences`.
   *
   * Both are taken only as a list of texts, none of them empty. Where either is handed as
   * anything else, the company has no sheet here.
   */
  sheetParties?: readonly string[];
};

/** A product's answer to which companies a person can sign in with in this deployment. */
export type EnabledSignInProviders = {
  /**
   * This site's own address, as a browser writes its origin (`https://example.com`: scheme, host,
   * port). A company sends a person back to one return address: this address with the callback's
   * path. It is the deployment's own, declared and never read from a request, and it is taken only
   * as https, or as http on a loopback host. With any other, no company is on.
   */
  siteAddress: string;
  /** The companies that are on, each by its key. A company that is left out is off. */
  providers: Partial<Record<SignInProviderKey, EnabledSignInProvider>>;
  /**
   * The page of this site on which a signed-in person finishes an act that a sign-in with a
   * company confirms: its path alone (`/account`), with no query and no fragment. A sign-in begun
   * on that page to confirm an act returns to it, with whatever query and fragment the page's
   * address held. It is the product's own, declared and never read from a request. It stands in a
   * closed list beside the log-in page: only a landing whose path is this very path is kept for
   * such a sign-in, so a product that names none, or anything that is not such a path, has no such
   * page, and such a sign-in then returns to the log-in page.
   */
  actReturnPage?: string;
  /**
   * Only where the product's pages also run inside an app of its own, which opens a company's
   * address in a window of the device's own: that a sign-in begun there may return to that app. A
   * company's answer then sends that window to one address of this site, `siteAddress` with a
   * fixed path of the library's own, which the device hands to the app. It is the deployment's
   * own, declared and never read from a request. With none handed, no sign-in returns to an app.
   *
   * `scheme` is the app's own scheme. Where one is handed, in a scheme's own shape, the return is
   * written under that scheme in place of this site's address: for a development build of the
   * app, which cannot be handed an address of this site. A product hands one there and nowhere
   * else, and a scheme in any other shape is not taken.
   */
  appReturn?: { scheme?: string };
};

/**
 * Where a sign-in that began inside the product's own app returns to, as the library takes what
 * the product handed.
 */
export type SignInAppReturn = {
  /** This site's own origin, from the address the product declared (scheme, host, port; no trailing slash). */
  siteOrigin: string;
  /** The app's own scheme: present only where the product handed one in a scheme's own shape. */
  scheme?: string;
};

/**
 * Who a signed answer of a company's sheet may be for here, as the library takes what the product
 * handed: the ids it may be for, of which there is at least one, and the parties it may name, of
 * which there may be none.
 */
export type SignInProviderSheet = {
  audiences: readonly string[];
  parties: readonly string[];
};

/** What a sign-in at one company is made with here: its key, and what the product handed for it. */
export type SignInProviderHere = {
  key: SignInProviderKey;
  client: SignInProviderClient;
  /** Present only where the product handed a development provider's addresses and they were taken. */
  addresses?: SignInProviderAddresses;
  /** This site's own origin, from the address the product declared (scheme, host, port; no trailing slash). */
  siteOrigin: string;
  /**
   * Present, and true, only where the product says a sign-in with this company may confirm an act
   * of an account here: its answer for the company, taken only as the value true.
   */
  confirms?: true;
  /**
   * Present, and true, only where a sign-in with this company may confirm the deletion of an
   * account that holds a password here, as the library takes the product's answer: the product
   * says the company confirms here, and the company's own description names where it takes its
   * tokens back.
   */
  confirmsDeletion?: true;
  /** Present only where the product named, as a text, the page a sign-in that confirms an act returns to. */
  actReturnPage?: string;
  /**
   * Present only where the company has a sheet of the device's own here: the product handed at
   * least one id a signed answer of that sheet may be for.
   */
  sheet?: SignInProviderSheet;
};

/**
 * A product's answer to which ways of signing in it has turned on for every account. The library
 * builds each way in and ships it off: a product registers one of these (a class in its own server
 * package, found through the reflection graph the way `PasskeyRelyingParty` is) to say what is on,
 * from wherever it keeps that decision. Members are added as ways in are built.
 *
 * The answer is the product's own and is asked on the server, at each place a way in is decided.
 * It is never read from a request.
 */
export interface EnabledSignInMethods extends Loadable {
  /**
   * Whether every account may hold a passkey and log in with it. Off, passkeys are only the step
   * an account that must use one signs in with.
   */
  passkeysForEveryone(): Promise<boolean>;
  /**
   * Whether a person who has just logged in may be asked to add a passkey (the passkey prompt). On,
   * a page asks only an account whose own list says to (`PasskeysService.list().promptAfterLogin`).
   * A registration that does not answer has it off.
   */
  passkeyPromptAfterLogin?(): Promise<boolean>;
  /**
   * The companies a person can sign in with here (`SIGN_IN_PROVIDER_KEYS` of @proteinjs/user), each
   * with this site's client at it, and this site's own address. A registration that does not
   * answer, or answers nothing, has none on.
   */
  providers?(): Promise<EnabledSignInProviders | undefined>;
}

/**
 * The ways of signing in that are on in this deployment: the registered answer, read in ONE place.
 * With no registration nothing is on.
 *
 * Which companies are on is read through narrow readers over the one answer: the keys alone
 * (`providerKeys`), which is all a page is told; the keys of the companies whose sign-in may
 * confirm an act here (`providersConfirming`), and of those that may confirm the deletion of an
 * account that holds a password (`providersConfirmingDeletion`), which is all the confirmations'
 * owner is told; the keys of the companies that have a sheet of the device's own here
 * (`providersWithSheet`); and what a sign-in at one company is made with (`provider`), which is
 * asked where such a sign-in is made and nowhere else. So what writes a page never holds a
 * client's secret or its signing key. One reader more names no company at all: where a sign-in
 * that began inside the product's own app returns to (`appReturn`).
 */
export class SignInMethods {
  /** The hosts that are this machine itself, as an address names them. */
  private static readonly LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
  /** A scheme's own shape (RFC 3986, section 3.1): a letter, then letters, digits, `+`, `-` and `.`. */
  private static readonly SCHEME_SHAPE = /^[A-Za-z][A-Za-z0-9+.-]*$/;
  private static readonly LOGGER = new Logger({ name: 'signInMethods' });
  /** The companies said to be off for the kind of client handed, so that each is said once while it stays so. */
  private static readonly SAID_OFF = new Set<SignInProviderKey>();

  /** Whether passkeys are on for every account. */
  async passkeysForEveryone(): Promise<boolean> {
    const registered = SignInMethods.registered();
    return registered ? (await registered.passkeysForEveryone()) === true : false;
  }

  /** Whether the passkey prompt after a log-in is on. */
  async passkeyPromptAfterLogin(): Promise<boolean> {
    const registered = SignInMethods.registered();
    return registered?.passkeyPromptAfterLogin ? (await registered.passkeyPromptAfterLogin()) === true : false;
  }

  /** The keys of the companies that are on, in the library's order. */
  async providerKeys(): Promise<SignInProviderKey[]> {
    return (await this.providersOn()).map((provider) => provider.key);
  }

  /**
   * The keys of the companies whose sign-in may confirm an act of an account here, in the
   * library's order: a company that is on, and that the product says confirms here. None where
   * the product does not answer for any. Which acts, and of which accounts, is the confirmations'
   * owner's to say.
   */
  async providersConfirming(): Promise<SignInProviderKey[]> {
    return (await this.providersOn()).filter((provider) => provider.confirms).map((provider) => provider.key);
  }

  /**
   * The keys of the companies whose sign-in may confirm the deletion of an account that holds a
   * password here, in the library's order: a company that is on, that the product says confirms
   * here, and whose own description names where it takes its tokens back. None where the product
   * does not answer for any.
   */
  async providersConfirmingDeletion(): Promise<SignInProviderKey[]> {
    return (await this.providersOn()).filter((provider) => provider.confirmsDeletion).map((provider) => provider.key);
  }

  /**
   * The keys of the companies that have a sheet of the device's own here, in the library's order:
   * a company that is on, for which the product handed the ids a signed answer of its sheet may be
   * for. None where the product hands none.
   */
  async providersWithSheet(): Promise<SignInProviderKey[]> {
    return (await this.providersOn()).filter((provider) => provider.sheet).map((provider) => provider.key);
  }

  /**
   * What a sign-in at the company `key` names is made with here, or undefined where that company is
   * not on. `key` may be any value: whatever is not the key of a company that is on answers undefined.
   */
  async provider(key: unknown): Promise<SignInProviderHere | undefined> {
    return (await this.providersOn()).find((provider) => provider.key === key);
  }

  /**
   * Where a sign-in that began inside the product's own app returns to, or undefined where none
   * returns to an app: where the product did not say that its pages also run inside an app of its
   * own (`EnabledSignInProviders.appReturn`), and where this site's own address is not taken. It
   * answers this site's origin and, where the product handed one in a scheme's own shape, the
   * app's scheme. It names no company and holds nothing of a client.
   */
  async appReturn(): Promise<SignInAppReturn | undefined> {
    const { answered, siteOrigin } = await SignInMethods.answered();
    const handed: unknown = answered?.appReturn;
    if (siteOrigin === undefined || typeof handed !== 'object' || handed === null) {
      return undefined;
    }

    const { scheme } = handed as { scheme?: unknown };
    return {
      siteOrigin,
      ...(typeof scheme === 'string' && SignInMethods.SCHEME_SHAPE.test(scheme) ? { scheme } : {}),
    };
  }

  /**
   * The companies that are on, as the library takes the product's answer, in ONE place:
   * - only a company the library knows, in the library's order;
   * - no company where this site's own address is not taken (`siteOrigin`);
   * - not a company whose handed addresses are not all taken (`allOnLoopback`);
   * - not a company whose handed client is of a kind the company does not take (`ofAKindTaken`);
   * - a company confirms an act only where the product says so with the value true (`confirms`),
   *   and the deletion of an account that holds a password only where its own description also
   *   names where it takes its tokens back (`confirmsDeletion`);
   * - the page a sign-in that confirms an act returns to, as the product named it, where it named
   *   one as a text;
   * - a company has a sheet of the device's own only where the product handed at least one id a
   *   signed answer of that sheet may be for, and handed those ids, and the parties, as lists of
   *   texts (`sheetOf`).
   */
  private async providersOn(): Promise<SignInProviderHere[]> {
    const { answered, siteOrigin } = await SignInMethods.answered();
    if (!answered || siteOrigin === undefined) {
      return [];
    }

    const actReturnPage = typeof answered.actReturnPage === 'string' ? answered.actReturnPage : undefined;
    const on: SignInProviderHere[] = [];
    for (const key of SIGN_IN_PROVIDER_KEYS) {
      const handed = answered.providers[key];
      if (!handed || (handed.addresses && !SignInMethods.allOnLoopback(handed.addresses))) {
        continue;
      }
      if (!SignInMethods.ofAKindTaken(key, handed.client)) {
        continue;
      }

      const sheet = SignInMethods.sheetOf(handed);
      on.push({
        key,
        client: handed.client,
        ...(handed.addresses ? { addresses: handed.addresses } : {}),
        siteOrigin,
        ...(handed.confirmsDeletion === true ? { confirms: true } : {}),
        ...(SignInMethods.confirmsDeletion(key, handed) ? { confirmsDeletion: true } : {}),
        ...(actReturnPage ? { actReturnPage } : {}),
        ...(sheet ? { sheet } : {}),
      });
    }
    return on;
  }

  /** The product's registration, or undefined when it made none. */
  private static registered(): EnabledSignInMethods | undefined {
    return SourceRepository.get().object<EnabledSignInMethods>('@proteinjs/user-server/EnabledSignInMethods');
  }

  /**
   * The product's answer of which companies are on, where it gave one, and this site's own origin,
   * where the address that answer declares is taken (`siteOrigin`): asked in ONE place by every
   * reader of the answer.
   */
  private static async answered(): Promise<{ answered?: EnabledSignInProviders; siteOrigin?: string }> {
    const registered = SignInMethods.registered();
    const answered = registered?.providers ? await registered.providers() : undefined;
    return answered ? { answered, siteOrigin: SignInMethods.siteOrigin(answered.siteAddress) } : {};
  }

  /**
   * Whether `client` is of a kind the company `key` takes, by that company's description
   * (`SignInProvider.takes`). A client of a kind it does not take leaves the company off here, which
   * is said on one error line that holds the company's key and nothing of the client: once, until
   * the company is handed a kind it takes again.
   */
  private static ofAKindTaken(key: SignInProviderKey, client: SignInProviderClient): boolean {
    if (SignInProviderDescriptions.of(key).takes(client)) {
      SignInMethods.SAID_OFF.delete(key);
      return true;
    }

    if (!SignInMethods.SAID_OFF.has(key)) {
      SignInMethods.SAID_OFF.add(key);
      SignInMethods.LOGGER.error({
        message: 'A company is not on here: the client handed for it is of a kind the company does not take',
        obj: { provider: key },
      });
    }
    return false;
  }

  /** The origin of this site's own address where it is https, or http on a loopback host; undefined for any other. */
  private static siteOrigin(address: unknown): string | undefined {
    const url = SignInMethods.parsed(address);
    if (
      url &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && SignInMethods.LOOPBACK_HOSTS.includes(url.hostname)))
    ) {
      return url.origin;
    }

    return undefined;
  }

  /**
   * Whether a sign-in with the company `key` may confirm the deletion of an account that holds a
   * password here: only where the product says the company confirms here, with the value true,
   * and the company's own description names where it takes its tokens back.
   */
  private static confirmsDeletion(key: SignInProviderKey, handed: EnabledSignInProvider): boolean {
    return handed.confirmsDeletion === true && SignInProviderDescriptions.of(key).endpoints.revocation !== undefined;
  }

  /**
   * Who a signed answer of the company's sheet may be for here, as the product handed it, or
   * undefined where the company has no sheet here: where the product handed no id such an answer
   * may be for, and where it handed the ids, or the parties, as anything but a list of texts that
   * are not empty. With no parties handed there are none.
   */
  private static sheetOf(handed: EnabledSignInProvider): SignInProviderSheet | undefined {
    const audiences = SignInMethods.textsOf(handed.sheetAudiences);
    const parties = handed.sheetParties === undefined ? [] : SignInMethods.textsOf(handed.sheetParties);
    return audiences && audiences.length > 0 && parties ? { audiences, parties } : undefined;
  }

  /** `handed` where it is a list whose every member is a text that is not empty; undefined for anything else. */
  private static textsOf(handed: unknown): string[] | undefined {
    return Array.isArray(handed) && handed.every((one) => typeof one === 'string' && one.length > 0)
      ? [...handed]
      : undefined;
  }

  /**
   * Whether each address handed is http or https on a loopback host: the three, and the fourth
   * where one was handed. A fourth that is handed and is not such an address leaves the set untaken.
   */
  private static allOnLoopback(addresses: SignInProviderAddresses): boolean {
    const handed: unknown[] = [addresses.authorization, addresses.token, addresses.keys];
    if (addresses.revocation !== undefined) {
      handed.push(addresses.revocation);
    }
    return handed.every((address) => {
      const url = SignInMethods.parsed(address);
      return (
        !!url &&
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        SignInMethods.LOOPBACK_HOSTS.includes(url.hostname)
      );
    });
  }

  /** `address` read as an address, or undefined when it is not one. */
  private static parsed(address: unknown): URL | undefined {
    if (typeof address !== 'string') {
      return undefined;
    }

    try {
      return new URL(address);
    } catch {
      return undefined;
    }
  }
}
