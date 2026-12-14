import React, { ComponentType, useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { PasskeyCeremonies } from '@proteinjs/user';
import { AuthButton } from './AuthButton';
import { AuthPageProducts } from './AuthPageProduct';
import { PasskeyLoginAttempt } from './PasskeyLoginAttempt';
import { SignInPageFacts } from './SignInPageFacts';

/** The slot's own words: the divider's, and the passkey row's, which is one line for every device and every visitor. */
const WORDS = {
  or: 'or',
  passkey: 'Use face, fingerprint, or PIN',
};

/** The passkey row's name, as a suite or a script finds the row and as the page's tries name it. */
const PASSKEY = 'passkey';

/**
 * A PAGE'S TRIES AT SIGNING IN, AND WHAT THE PAGE LAST SAID (`useSignInTries`): what a page that
 * hosts the slot under its log-in form holds, and hands to the form.
 */
export interface SignInTries {
  /** The one sentence for the page's message place: the last thing said to the person on this page, or none. */
  said: string | undefined;
  /** The row whose try is out, by its name; none while no row's try is out. */
  out: string | undefined;
  /** Whether a device has said, at a tap on this page, that no passkey can run here: the passkey row then stands no more. */
  passkeyCannotRunHere: boolean;
  /** A try begins, by the form's own button or by a row: everything the page was saying goes, and does not come back. */
  begin(): void;
  /** A row's try begins, as `begin`, and is out from here: the row is named, so the page shows which one is at work. */
  rowBegins(row: string): void;
  /** The row's try ended on the page: with the one sentence it ended on, or with none. Every row is free again. */
  rowEnds(sentence?: string): void;
  /** The device said, at a tap, that no passkey can run here. */
  passkeyCannotRun(): void;
}

/**
 * THE ONE OWNER OF WHAT A LOG-IN PAGE LAST SAID, AND OF ITS TRIES. The place above the fields holds
 * one sentence, the last thing said to the person on this page, and it has more than one writer: the
 * sentence an arrival carried, the line a passkey step ended on, and the sentence a row's try ended
 * on. Each writes here, and the page shows `said`.
 *
 * When a try begins, by the form's own button or by a row, everything the page was saying goes and
 * does not come back while the page stands: the arrival's sentence, the step's line and an earlier
 * try's sentence. A try's own ending then stands alone, so the page never shows two loose sentences,
 * and none that has stopped being true. The sentence that came last is the one that shows.
 *
 * The step's line is the built step's own (`usePasskeyStep`): the page hands it here with the way to
 * empty it, so a try's start empties it too.
 */
export function useSignInTries(page: {
  /** The sentence the arrival carried, when it carried one. */
  arrival: string | undefined;
  /** The line a passkey step ended on (`usePasskeyStep().returnedWith`). */
  stepLine: string | undefined;
  /** Empties that line (`usePasskeyStep().leave`, with no line). */
  emptyStepLine: () => void;
}): SignInTries {
  /** Whether a try has begun on this page: from then on the arrival's sentence is not said again. */
  const [tried, setTried] = useState(false);
  /** The sentence the last row's try ended on. */
  const [ended, setEnded] = useState<string | undefined>();
  const [out, setOut] = useState<string | undefined>();
  const [passkeyCannotRunHere, setPasskeyCannotRunHere] = useState(false);

  const begin = () => {
    setTried(true);
    setEnded(undefined);
    page.emptyStepLine();
  };

  return {
    // Every try's start empties all three, so at most one of them holds a sentence at a time.
    said: ended ?? page.stepLine ?? (tried ? undefined : page.arrival),
    out,
    passkeyCannotRunHere,
    begin,
    rowBegins: (row: string): void => {
      begin();
      setOut(row);
    },
    rowEnds: (sentence?: string): void => {
      setOut(undefined);
      setEnded(sentence);
    },
    passkeyCannotRun: (): void => setPasskeyCannotRunHere(true),
  };
}

/**
 * THE SLOT UNDER A LOG-IN FORM'S BUTTON: the other ways to log in, as a column of outlined rows under
 * a divider. Today one row, which logs a person in with a passkey alone and nothing typed: its tap
 * raises the device's own sheet, and a face, a finger or the device's own lock answers it.
 *
 * WHAT THE PASSKEY ROW STANDS ON, read once, while the part first renders, in this order: the page's
 * fact that the product has passkeys on for every account (`SignInPageFacts`), and only where it has,
 * the library's word on whether a passkey can start here (`PasskeyCeremonies.canStartHere`: the
 * browser's own answer, narrowed by the product's word for the shell its pages run in). So the row
 * stands at the first paint or not at all. Where no row stands the part draws nothing and keeps no
 * room. Nothing is asked of the log-in's door before a tap.
 *
 * A TRY (`PasskeyLoginAttempt`). One page holds one try: while a row's try is out the row shows its
 * busy mark and the form's own button takes no tap, and while the form's own submit is out (`formOut`)
 * every row takes no tap and shows no busy mark. A try that opens the session loads `destination`
 * anew, replacing this page, as the form's own log-in does, and the row keeps its busy mark until
 * then. A try that ends on the page says its one sentence in the page's message place (`tries`); a
 * sheet that came to nothing says nothing. The row and the form are then free again, and the
 * keyboard's focus is on the row. Where the device says at the tap that no passkey can run here, the
 * row stands no more while the page stands, and nothing is said.
 *
 * The row carries the product's mark for the word passkey where a product handed one
 * (`AuthPageProduct.passkeyMark`), and its words alone where none did.
 */
export const SignInProviderButtons: React.FC<{
  tries: SignInTries;
  /** The address loaded anew once a row's try has opened the session: the form's own destination. */
  destination: string;
  /** Whether the form's own submit is out. */
  formOut: boolean;
  /** A row's try begins: the form takes its own lines away, as the page takes away what it was saying. */
  onTry: () => void;
}> = ({ tries, destination, formOut, onTry }) => {
  const [passkey] = useState<{ stands: boolean; mark?: ComponentType }>(() =>
    SignInPageFacts.passkeysForEveryone() && new PasskeyCeremonies().canStartHere()
      ? { stands: true, mark: AuthPageProducts.registered()?.passkeyMark }
      : { stands: false }
  );
  const passkeyRow = useRef<HTMLDivElement | null>(null);
  /** Whether the passkey row is owed the keyboard's focus: after its try ended on the page, once it can be pressed again. */
  const focusOwed = useRef(false);
  useEffect(() => {
    if (focusOwed.current && !tries.out) {
      focusOwed.current = false;
      passkeyRow.current?.querySelector('button')?.focus();
    }
  });

  const onPasskey = async () => {
    tries.rowBegins(PASSKEY);
    onTry();
    const came = await new PasskeyLoginAttempt().run();
    if (came.status === 'open') {
      // REPLACE, as the form's own log-in does: the landing is loaded anew under the session the try
      // opened, and this page leaves history. The row keeps its busy mark until then.
      window.location.replace(destination);
      return;
    }

    if (came.status === 'unavailable') {
      tries.passkeyCannotRun();
    } else {
      focusOwed.current = true;
    }
    tries.rowEnds(came.status === 'ended' ? came.sentence : undefined);
  };

  if (!passkey.stands || tries.passkeyCannotRunHere) {
    return null;
  }

  return (
    <Box data-signin-slot='' sx={{ mt: '22px' }}>
      {/* The divider: one word between two thin lines. */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', mb: '22px' }}>
        <Box sx={{ flex: 1, height: '1px', backgroundColor: 'divider' }} />
        <Typography component='span' sx={{ fontSize: '0.8125rem', lineHeight: '18px', color: 'text.secondary' }}>
          {WORDS.or}
        </Typography>
        <Box sx={{ flex: 1, height: '1px', backgroundColor: 'divider' }} />
      </Box>
      {/* The column of rows, 12px apart. A row of another way in stands above the passkey's, in the column's order. */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Box ref={passkeyRow} data-signin-way={PASSKEY}>
          <AuthButton
            type='button'
            outlined
            mark={passkey.mark}
            busy={tries.out === PASSKEY}
            disabled={formOut || !!tries.out}
            onClick={onPasskey}
          >
            {WORDS.passkey}
          </AuthButton>
        </Box>
      </Box>
    </Box>
  );
};
