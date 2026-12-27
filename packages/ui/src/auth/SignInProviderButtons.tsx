import React, { ComponentType, ReactNode, useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { DEVICE_UNLOCK_WORDS, PasskeyCeremonies, SIGN_IN_PROVIDER_KEYS, SignInProviderKey } from '@proteinjs/user';
import type { ProviderConfirmedAct } from '@proteinjs/user';
import { AuthButton, AuthButtonColors } from './AuthButton';
import { AuthPageProducts } from './AuthPageProduct';
import type { SignInPage } from './AuthPageProduct';
import { DeviceUnlockNotAvailable } from './DeviceUnlockNotAvailable';
import { PasskeyLoginAttempt } from './PasskeyLoginAttempt';
import { ProviderSignInAttempt } from './ProviderSignInAttempt';
import type { ProviderSignInReturn, ProviderSignInRoad, ProviderSignInStart } from './ProviderSignInAttempt';
import { SignInPageFacts } from './SignInPageFacts';
import type { InPlaceHost } from './SignInProviderReturn';

/**
 * The slot's own words: the divider's; each company's own words for its button, by the company's
 * key; and the passkey row's, which is one line for every device and every visitor where the product
 * handed no words of its own for the row (`DeviceUnlock.named`).
 */
const WORDS: { or: string; company: Record<SignInProviderKey, string>; passkey: string } = {
  or: 'or',
  company: { apple: 'Continue with Apple', google: 'Continue with Google', microsoft: 'Sign in with Microsoft' },
  passkey: DEVICE_UNLOCK_WORDS,
};

/**
 * A company's row is its company's own on a light page: a white ground and near-black words. On a
 * dark page it is the outlined row in the theme's colors, the same as the passkey row above it
 * (`AuthButton`).
 */
const COMPANY_COLORS: AuthButtonColors = { ground: '#FFFFFF', ink: '#1F1F1F' };

/** The one step of the column, in px: the room between two rows; the rooms around the divider are two steps. */
export const COLUMN_STEP = 12;

/** The passkey row's name, as a suite or a script finds the row and as the page's tries name it. A company's row is named by its key. */
const PASSKEY = 'passkey';

/**
 * A PAGE'S TRIES AT SIGNING IN, AND WHAT THE PAGE LAST SAID (`useSignInTries`): what a page that
 * hosts the slot holds, and hands to its log-in form.
 */
export interface SignInTries {
  /**
   * The one sentence for the page's message place: the last thing said to the person on this page, or
   * none. It is words, or the part that draws its sentence with a question mark beside it, where the
   * device said that its own unlock cannot be used here (`DeviceUnlockNotAvailable`).
   */
  said: ReactNode;
  /**
   * Whether what the message place says is the line of what a sign-in with a company kept for one
   * log-in (`keptForLogIn`): true only while that line is what the place draws.
   */
  keptForLogInShown: boolean;
  /**
   * Whether the page holds the line of what a sign-in with a company kept for one log-in, whatever the
   * message place says meanwhile: a page draws its step for one log-in while this is so
   * (`KeptForLogInStep`), so that step does not give way to a later sentence and come back.
   */
  keptHeld: boolean;
  /** The row whose try is out, by its name; none while no row's try is out. */
  out: string | undefined;
  /**
   * Whether a device has said, at a tap on this page, that no passkey can run here: the passkey row
   * then stands no more, and the page's message place names the way that cannot be used here.
   */
  passkeyCannotRunHere: boolean;
  /** A try begins, by the form's own button or by a row: every sentence the page was saying goes, and does not come back. */
  begin(): void;
  /** A row's try begins, as `begin`, and is out from here: the row is named, so the page shows which one is at work. */
  rowBegins(row: string): void;
  /** The row's try ended on the page: with the one sentence it ended on, or with none. Every row is free again. */
  rowEnds(sentence?: ReactNode): void;
  /**
   * A sign-in with a company came back to the page where a log-in can follow it: `line` names the
   * company, and the page holds it until the person leaves it (`leaveKept`) or begins another try at
   * a company.
   */
  keptForLogIn(line: string): void;
  /** The person chose another way to log in: the held line is emptied, and nothing else changes. */
  leaveKept(): void;
  /** The device said, at a tap, that no passkey can run here. */
  passkeyCannotRun(): void;
}

/**
 * THE ONE OWNER OF WHAT A LOG-IN PAGE LAST SAID, AND OF ITS TRIES. The place above the fields holds
 * one sentence, the last thing said to the person on this page, and it has more than one writer: the
 * sentence an arrival carried, the line a passkey step ended on, the sentence a row's try ended on,
 * and the line of what a sign-in with a company kept for one log-in. Each writes here, and the page
 * shows `said`.
 *
 * When a try begins, by the form's own button or by a row, every sentence the page was saying goes
 * and does not come back while the page stands: the arrival's sentence, the step's line and an
 * earlier try's sentence. A try's own ending then stands alone, so the page never shows two loose
 * sentences, and none that has stopped being true. The sentence that came last is the one that shows.
 *
 * THE LINE OF WHAT WAS KEPT FOR ONE LOG-IN is not such a sentence. It asks for a log-in, so the page
 * holds it while the person logs in, through a log-in that is refused too. While it is held
 * (`keptHeld`) the page draws a step of its own in its form's place, with the line under its title
 * and no row (`KeptForLogInStep`). The line goes when the person chooses another way to log in
 * there (`leaveKept`), and when they begin another try at a company. A sentence that came after it
 * stands in its place while that sentence stands. The page tells the form whether the line is what
 * is shown (`keptForLogInShown`), and a log-in made while it is says so to its door.
 *
 * A sign-in with a company that came back to a page a person cannot log in on is sent on to the
 * log-in page with that line, and the arrival carries it (`keptAtArrival`): it stands there from
 * the first paint, as if the sign-in had come back to that page.
 *
 * The step's line is the built step's own (`usePasskeyStep`): the page hands it here with the way to
 * empty it, so a try's start empties it too. A page the browser brings back from its history as it
 * stood has every row free again.
 */
export function useSignInTries(page: {
  /** The sentence the arrival carried, when it carried one. */
  arrival: string | undefined;
  /** The line of what a sign-in with a company kept for one log-in, when the arrival carried it. */
  keptAtArrival?: string;
  /** The line a passkey step ended on (`usePasskeyStep().returnedWith`). */
  stepLine: string | undefined;
  /** Empties that line (`usePasskeyStep().leave`, with no line). */
  emptyStepLine: () => void;
}): SignInTries {
  /** Whether a try has begun on this page: from then on the arrival's sentence is not said again. */
  const [tried, setTried] = useState(false);
  /** The sentence the last row's try ended on. */
  const [ended, setEnded] = useState<ReactNode>();
  /** The line of what a sign-in with a company kept for one log-in. */
  const [kept, setKept] = useState<string | undefined>(page.keptAtArrival);
  const [out, setOut] = useState<string | undefined>();
  const [passkeyCannotRunHere, setPasskeyCannotRunHere] = useState(false);
  useBroughtBack(() => setOut(undefined));

  const begin = () => {
    setTried(true);
    setEnded(undefined);
    page.emptyStepLine();
  };
  // Every try's start empties the three sentences, so at most one of them holds one at a time. A
  // sentence that came after the line of what was kept stands in its place.
  const cameLast = ended ?? page.stepLine;

  return {
    said: cameLast ?? kept ?? (tried ? undefined : page.arrival),
    keptForLogInShown: cameLast === undefined && kept !== undefined,
    keptHeld: kept !== undefined,
    out,
    passkeyCannotRunHere,
    begin,
    rowBegins: (row: string): void => {
      begin();
      if ((SIGN_IN_PROVIDER_KEYS as readonly string[]).includes(row)) {
        setKept(undefined);
      }
      setOut(row);
    },
    rowEnds: (sentence?: ReactNode): void => {
      setOut(undefined);
      setEnded(sentence);
    },
    keptForLogIn: (line: string): void => setKept(line),
    leaveKept: (): void => setKept(undefined),
    passkeyCannotRun: (): void => setPasskeyCannotRunHere(true),
  };
}

/**
 * ONE COMPANY'S ROW, AS A PART OF ITS OWN: the company's button, and the try its tap begins
 * (`ProviderSignInAttempt.begin`). The button carries the product's mark for the company and the
 * company's own words, in the company's own colors on a light page. The words have this one home.
 *
 * WHAT THE ROW STANDS ON: the product's mark for the company (`AuthPageProduct.signInProviderMark`).
 * Where the product handed none the row draws nothing and keeps no room. The slot of a log-in
 * form hands each row the mark it read for it. A row that a product's own page draws reads the
 * mark itself, once, while it first renders, and with it the size the product named for that mark.
 *
 * ITS TRY. With no `act` the row logs a person in: the slot draws it so. With an `act`, a product's
 * page draws it for a signed-in person, and the company's sign-in is to confirm that act of theirs.
 * A tap asks the door for the company's own page, from the page the browser stands on, and the
 * browser goes there, to the address the door answered: the row keeps its busy mark until the page
 * is left. Where the page that draws the row names the address its try returns to (`landing`), the
 * try begins with that address, and with none named it begins with the address the browser stands
 * on. A try that ended on the page instead is handed to `onCame`, with what its start came to,
 * and the row is free again.
 *
 * WHERE THE PRODUCT'S OWN APP RUNS THE TRY, the browser goes nowhere. The row reads the road once,
 * while it first renders, beside the mark (`ProviderSignInAttempt.roadOf`): the sheet of the
 * device's own that the product hands for the company, else the window its app opens, else none,
 * and with none the browser goes to the company's page as above. A row with an `act` never takes
 * a sheet. On such a road the whole try runs on the page the tap was made on
 * (`ProviderSignInAttempt.inPlace`), as the page that drew the row says it is (`page`), and the row
 * waits until it is over. What it came to is handed to the page that drew the row: `onCame` where
 * it ended at its start, as on every road, and `onFinished` where it was finished. The row is
 * then free again.
 *
 * ITS BUSY MARK is the row's own to hold, from the tap on. A page that holds one try for many rows
 * says it instead (`busy`), and says while the row takes no tap (`disabled`). A page the browser
 * brings back from its history as it stood has the row free again.
 */
export const SignInProviderRow: React.FC<{
  /** The company, by its key. */
  provider: SignInProviderKey;
  /** The act of the signed-in person that the company's sign-in is to confirm; none for a row that logs a person in. */
  act?: ProviderConfirmedAct;
  /**
   * The address the row's try returns to, where the page that draws the row names one: a path of
   * this site with its query and its fragment. With none said, it is the address the browser
   * stands on.
   */
  landing?: string;
  /** The row's try ended on the page it began on: what its start came to. */
  onCame: (came: Exclude<ProviderSignInStart, { status: 'go' }>) => void;
  /**
   * The row's try was finished on the page it began on, where the product's own app ran it: what it
   * came to, as a return's finish comes to it. A page whose rows the product's app runs says what it
   * does with one; where none is said, what such a try came to goes nowhere.
   */
  onFinished?: (came: ProviderSignInReturn) => void;
  /** The page the row stands on, where it is one a person can log in or sign up on: a try that is finished on it is finished as that page's. */
  page?: SignInPage;
  /** The tap: the row's try begins. */
  onTry?: () => void;
  /** Whether the row's try is out, where its page holds that. With none said, the row holds it. */
  busy?: boolean;
  /** Whether the row takes no tap, while another act of its page is at work. */
  disabled?: boolean;
  /** The product's mark for the company, where the page that draws the row has read it. */
  mark?: ComponentType;
  /** The size of the largest mark of the row's column (`AuthButton`). */
  marksRoom?: number;
}> = ({ provider, act, landing, onCame, onFinished, page, onTry, busy, disabled, mark, marksRoom }) => {
  const [own] = useState<{ mark?: ComponentType; size?: number; road?: ProviderSignInRoad }>(() => {
    const product = AuthPageProducts.registered();
    const drawn = mark
      ? { mark }
      : { mark: product?.signInProviderMark?.(provider), size: product?.signInProviderMarkSize?.(provider) };
    // A row that draws nothing takes no tap: no road is asked for it.
    return drawn.mark ? { ...drawn, road: ProviderSignInAttempt.roadOf(product, provider, act) } : drawn;
  });
  const [out, setOut] = useState(false);
  useBroughtBack(() => setOut(false));

  const onTap = async () => {
    setOut(true);
    onTry?.();
    if (own.road) {
      // The product's own app runs this try, and the page is never left: both halves run here.
      const ran = await new ProviderSignInAttempt().inPlace(provider, own.road, { act, page });
      setOut(false);
      if (ran.half === 'start') {
        onCame(ran.came);
      } else {
        onFinished?.(ran.came);
      }
      return;
    }

    const came = await new ProviderSignInAttempt().begin(provider, act, landing);
    if (came.status === 'go') {
      // The company's own page, by the address the door answered. This page stays in history, and the
      // row keeps its busy mark until the browser has left it.
      window.location.assign(came.address);
      return;
    }

    setOut(false);
    onCame(came);
  };

  if (!own.mark) {
    return null;
  }

  return (
    <Box data-signin-way={provider}>
      <AuthButton
        type='button'
        outlined
        ownColors={COMPANY_COLORS}
        mark={own.mark}
        marksRoom={marksRoom ?? own.size}
        busy={busy ?? out}
        disabled={disabled}
        onClick={onTap}
      >
        {WORDS.company[provider]}
      </AuthButton>
    </Box>
  );
};

/**
 * THE COMPANIES' ROWS THAT STAND ON A PAGE, in the library's order: a company the page's fact names
 * (`SignInPageFacts.signInProviders`) that the product handed its mark for
 * (`AuthPageProduct.signInProviderMark`), each with that mark and the size the product named for it.
 * The rule's one home. The slot reads it for the rows it draws, and the log-in page for whether a
 * button on it can make an account, each once, while it first renders.
 */
export function signInCompanyRows(): { key: SignInProviderKey; mark: ComponentType; markSize?: number }[] {
  const product = AuthPageProducts.registered();
  const rows: { key: SignInProviderKey; mark: ComponentType; markSize?: number }[] = [];
  for (const key of SignInPageFacts.signInProviders()) {
    const mark = product?.signInProviderMark?.(key);
    if (mark) {
      rows.push({ key, mark, markSize: product?.signInProviderMarkSize?.(key) });
    }
  }
  return rows;
}

/**
 * THE SLOT OF A LOG-IN FORM: the other ways to log in, as a column of outlined rows and a divider.
 * First the row that logs a person in with a passkey alone and nothing typed: its tap raises the
 * device's own sheet, and a face, a finger or the device's own lock answers it. Under it a row for
 * each company a person can sign in with here (`SignInProviderRow`), in the library's order.
 *
 * WHERE IT STANDS is the page's to say. With nothing said it stands under a form's button: 24px
 * under the button, the divider first and the rows under it. Where the page says the rows stand
 * above the form's fields (`aboveFields`), the slot keeps no room above itself and the divider
 * stands under the rows, 24px from the last row and 24px above the first field. The column's rows
 * stand 12px apart, and every room around the divider is two of those steps.
 *
 * WHAT A COMPANY'S ROW STANDS ON, read once, while the part first renders (`signInCompanyRows`): the
 * page's fact names the company and the product handed its mark for that company's button. The row
 * carries that mark and the company's own words, in the company's own colors on a light page.
 *
 * WHAT THE PASSKEY ROW STANDS ON, read once, while the part first renders, in this order: the page's
 * fact that the product has passkeys on for every account (`SignInPageFacts`), and only where it has,
 * the library's word on whether a passkey can start here (`PasskeyCeremonies.canStartHere`: the
 * browser's own answer and the page's own address, which is never a number address where a passkey
 * can start, narrowed by the product's word for the shell its pages run in).
 *
 * So a row stands at the first paint or not at all. Where no row stands the part draws nothing and
 * keeps no room. Nothing is asked of a door before a tap. In every row the mark stands directly
 * before the row's own words, and the two stand together in the middle of the row (`AuthButton`):
 * the marks of the column need not stand on one line. Every row is handed the same room for its
 * marks, so the seat is one size and stands one distance before its words on every row. Where the
 * product named the size of a mark (`AuthPageProduct.signInProviderMarkSize`), every row keeps the
 * room of the largest after its mark's seat, so no row's words begin inside a mark.
 *
 * A TRY. One page holds one try: while a row's try is out the row shows its busy mark, every other
 * row and the form's own button take no tap, and while the form's own submit is out (`formOut`)
 * every row takes no tap and shows no busy mark. A try that ends on the page says its one sentence
 * in the page's message place (`tries`). The rows and the form are then free again, and the
 * keyboard's focus is on the row that was tapped.
 *
 * A COMPANY'S TRY (`ProviderSignInAttempt`) asks the door for the company's own page and the browser
 * goes there, to the address the door answered: the row keeps its busy mark until the page is left.
 * A browser that is already signed in is handed no page to go to, and `destination` is loaded anew.
 * Where the product's own app runs the try, the browser goes nowhere and the try is finished on this
 * page (`SignInProviderRow`): what it came to is the page's to follow, in the one place it follows
 * a return (`inPlace`), and the keyboard's focus is owed to the row that was tapped.
 *
 * THE PASSKEY'S TRY (`PasskeyLoginAttempt`). A try that opens the session loads `destination` anew,
 * replacing this page, as the form's own log-in does, and the row keeps its busy mark until then. A
 * sheet that came to nothing says nothing. Where the device says at the tap that no passkey can run
 * here, the row stands no more while the page stands, and the page's message place names the way that
 * cannot be used here, with why and where it can behind one question mark (`DeviceUnlockNotAvailable`).
 * Made while the page shows what a sign-in with a company kept for one log-in (`keptForLogInShown`),
 * the try says so to its door.
 *
 * The passkey row carries the product's mark for the word passkey where a product handed one
 * (`AuthPageProduct.passkeyMark`), and its words alone where none did. Its words are the product's own
 * where the device's unlock it read at the first render handed some (`DeviceUnlock.named`), and the
 * library's otherwise; where those words came with a mark of their own (`named.logInMark`), the row
 * draws that mark in place of the passkey mark.
 *
 * UNDER A SIGN-UP FORM'S BUTTON the slot is the companies' rows alone (`companiesAlone`): the
 * passkey row logs in an account that exists, so it does not stand where an account is made, and
 * nothing of it is read there.
 */
export const SignInProviderButtons: React.FC<{
  tries: SignInTries;
  /** The address loaded anew once a row's try has opened the session: the form's own destination. */
  destination: string;
  /** Whether the form's own submit is out. */
  formOut: boolean;
  /** Whether the page shows, as a try is made, what a sign-in with a company kept for one log-in: the form's own property. */
  keptForLogInShown: boolean;
  /** A row's try begins: the form takes its own lines away, as the page takes away what it was saying. */
  onTry: () => void;
  /**
   * What the page that hosts the slot hands its rows for a try that is finished on the page, where
   * the product's own app ran it: which page it is, and the one place that follows what the try
   * came to (`useProviderReturn`).
   */
  inPlace: InPlaceHost;
  /** Whether the slot is the companies' rows alone, with no passkey row: a page that makes an account says so. */
  companiesAlone?: boolean;
  /** Whether the rows stand above the form's fields, with the divider under them: the log-in page says so. */
  aboveFields?: boolean;
}> = ({ tries, destination, formOut, keptForLogInShown, onTry, inPlace, companiesAlone, aboveFields }) => {
  const [companies] = useState(signInCompanyRows);
  const [passkey] = useState<{ stands: boolean; mark?: ComponentType; words: string }>(() => {
    if (companiesAlone || !(SignInPageFacts.passkeysForEveryone() && new PasskeyCeremonies().canStartHere())) {
      return { stands: false, words: WORDS.passkey };
    }
    const product = AuthPageProducts.registered();
    const named = product?.deviceUnlock?.().named;
    return { stands: true, mark: named?.logInMark ?? product?.passkeyMark, words: named?.logIn ?? WORDS.passkey };
  });
  const column = useRef<HTMLDivElement | null>(null);
  /** The row that is owed the keyboard's focus, by its name: after its try ended on the page, once it can be pressed again. */
  const focusOwed = useRef<string | undefined>();
  useEffect(() => {
    if (focusOwed.current && !tries.out) {
      column.current?.querySelector<HTMLElement>(`[data-signin-way="${focusOwed.current}"] button`)?.focus();
      focusOwed.current = undefined;
    }
  });

  /** A company's row's try ended on this page: what its start came to. */
  const onCompanyCame = (company: SignInProviderKey, came: Exclude<ProviderSignInStart, { status: 'go' }>) => {
    if (came.status === 'signedIn') {
      // REPLACE, as the form's own log-in does: this browser is signed in already, and the landing is
      // loaded anew under its session.
      window.location.replace(destination);
      return;
    }

    focusOwed.current = company;
    tries.rowEnds(came.sentence);
  };

  /** A company's row's try was finished on this page, where the product's own app ran it: what it came to is the page's to follow. */
  const onCompanyFinished = (company: SignInProviderKey, came: ProviderSignInReturn) => {
    focusOwed.current = company;
    inPlace.follow(came);
  };

  const onPasskey = async () => {
    tries.rowBegins(PASSKEY);
    onTry();
    const came = await new PasskeyLoginAttempt().run(keptForLogInShown);
    if (came.status === 'open') {
      // REPLACE, as the form's own log-in does: the landing is loaded anew under the session the try
      // opened, and this page leaves history. The row keeps its busy mark until then.
      window.location.replace(destination);
      return;
    }

    if (came.status === 'unavailable') {
      // The button that cannot work stands no more, and the page names the way that cannot be used here.
      tries.passkeyCannotRun();
      tries.rowEnds(<DeviceUnlockNotAvailable />);
      return;
    }

    focusOwed.current = PASSKEY;
    tries.rowEnds(came.status === 'ended' ? came.sentence : undefined);
  };

  const passkeyStands = passkey.stands && !tries.passkeyCannotRunHere;
  if (companies.length === 0 && !passkeyStands) {
    return null;
  }

  // Every row keeps the room of the largest mark the product named a size for, so that no row's
  // words begin inside a mark.
  const sizes = companies.map(({ markSize }) => markSize).filter((size): size is number => Number.isFinite(size));
  const marksRoom = sizes.length > 0 ? Math.max(...sizes) : undefined;

  // The divider: one word between two thin lines, with two of the column's steps under it. Where it
  // stands under the rows it keeps two steps above itself too.
  const divider = (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: `${COLUMN_STEP}px`,
        mt: aboveFields ? `${2 * COLUMN_STEP}px` : 0,
        mb: `${2 * COLUMN_STEP}px`,
      }}
    >
      <Box sx={{ flex: 1, height: '1px', backgroundColor: 'divider' }} />
      <Typography component='span' sx={{ fontSize: '0.8125rem', lineHeight: '18px', color: 'text.secondary' }}>
        {WORDS.or}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', backgroundColor: 'divider' }} />
    </Box>
  );

  return (
    <Box data-signin-slot='' sx={{ mt: aboveFields ? 0 : `${2 * COLUMN_STEP}px` }}>
      {!aboveFields && divider}
      {/* The column of rows, one step apart: the passkey's row, and under it each company's row in the library's order. */}
      <Box ref={column} sx={{ display: 'flex', flexDirection: 'column', gap: `${COLUMN_STEP}px` }}>
        {passkeyStands && (
          <Box data-signin-way={PASSKEY}>
            <AuthButton
              type='button'
              outlined
              mark={passkey.mark}
              marksRoom={marksRoom}
              busy={tries.out === PASSKEY}
              disabled={formOut || !!tries.out}
              onClick={onPasskey}
            >
              {passkey.words}
            </AuthButton>
          </Box>
        )}
        {companies.map(({ key, mark }) => (
          <SignInProviderRow
            key={key}
            provider={key}
            mark={mark}
            marksRoom={marksRoom}
            busy={tries.out === key}
            disabled={formOut || !!tries.out}
            onTry={() => {
              tries.rowBegins(key);
              onTry();
            }}
            onCame={(came) => onCompanyCame(key, came)}
            page={inPlace.page}
            onFinished={(came) => onCompanyFinished(key, came)}
          />
        ))}
      </Box>
      {aboveFields && divider}
    </Box>
  );
};

/**
 * Runs `forget` when the browser brings the page back from its history as it stood: it left for a
 * company's page with a row at work, and that row is free again.
 */
function useBroughtBack(forget: () => void): void {
  useEffect(() => {
    const broughtBack = (shown: PageTransitionEvent) => {
      if (shown.persisted) {
        forget();
      }
    };
    window.addEventListener('pageshow', broughtBack);
    return () => window.removeEventListener('pageshow', broughtBack);
  }, []);
}
