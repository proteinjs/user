import React, { ReactElement, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { Box, Link } from '@mui/material';
import type { PasskeyAddStep } from '@proteinjs/user';
import type { SignInSecondStep } from './AuthApi';
import { AuthQuietLink, authQuietLinkSx } from './AuthQuietLink';
import { CREATE_ACCOUNT_QUESTION_WORDS } from './CreateAccountQuestion';
import { LoginForm } from './LoginForm';
import { PageTitleFocus } from './SignInPasskeyStep';
import type { SignInTries } from './SignInProviderButtons';

/**
 * What the step's form is handed of its page, as the page hands its own form the same three: the
 * address a log-in lands on, what the page does with a step the door answers in a session's place,
 * and what it does where a person who has just logged in is to be offered a faster log-in (`null`
 * on a page that shows no such offer). Each is `LoginForm`'s own member of that name.
 */
export interface KeptForLogInStepForm {
  destination: string;
  onSecondStep: (secondStep: SignInSecondStep, address: string) => Promise<void>;
  onPasskeyPrompt: ((begun: PasskeyAddStep) => void) | null;
}

/** A quiet line of the page's own that stands with the step's own: its words and the address it opens. */
export interface KeptForLogInStepLine {
  words: string;
  href: string;
}

/**
 * The page's own quiet lines around the step's way back: one above it and one under it, each where
 * the page has one. A page that hands none shows the way back alone.
 */
export interface KeptForLogInStepLines {
  above?: KeptForLogInStepLine;
  under?: KeptForLogInStepLine;
}

/**
 * THE STEP FOR ONE LOG-IN, AS A DRAWING: a person signed in with a company, and a log-in with their
 * email and password is to follow it once. While a page holds the line that says so
 * (`SignInTries.keptHeld`), it draws this step in its form's place: its own title, the line under
 * the title, both fields and the form's one button, and no other way to log in beside them. A page
 * that logs a person in draws it: the log-in page, and the email confirmation's page under its own
 * title.
 *
 * It draws no layout of its own. It hands a page the line for the place under the page's title and a
 * body, as the offer's drawing hands its heading and its body (`PasskeyPrompt`), and the page draws
 * both through the one layout it draws every screen of its address through.
 *
 * THE LINE says what the page's message place says (`SignInTries.said`): the held line, or a sentence
 * that came after it and stands in its place while it stands. It keeps the status role that place
 * carries, so a screen reader says it when the screen arrives.
 *
 * THE BODY is the built form (`LoginForm`) as a page that hosts no row draws it, with both fields
 * from the first paint, over the quiet lines: the page's own where it hands some, and the step's way
 * back between them, in the words of the question that can lead here
 * (`CREATE_ACCOUNT_QUESTION_WORDS`). The step's form and the form of the screen it stands in place
 * of are two forms: a swap between the two screens mounts the form anew, so nothing typed into one
 * is carried to the other.
 *
 * ITS TITLE TAKES THE FOCUS when the step is drawn, and no field takes the cursor by itself. The way
 * back empties the held line and nothing else (`SignInTries.leaveKept`), which brings the page's own
 * first screen with nothing said above it, and that screen's title takes the focus in turn
 * (`PageTitleFocus`).
 */
export class KeptForLogInStep {
  constructor(private readonly tries: SignInTries) {}

  /** Whether the step stands in the form's place: while the page holds the line. */
  stands(): boolean {
    return this.tries.keptHeld;
  }

  /** The line for the place under the page's title, in even lines. */
  line(): ReactElement {
    return (
      <Box component='span' role='status' sx={{ display: 'block', textWrap: 'balance' }}>
        {this.tries.said}
      </Box>
    );
  }

  /** The form with both fields and no row, over the quiet lines. */
  body(form: KeptForLogInStepForm, lines: KeptForLogInStepLines = {}): ReactElement {
    return <KeptForLogInStepBody tries={this.tries} form={form} lines={lines} />;
  }
}

/** The step's body as a part of its own, so that the title takes the focus when it is drawn. */
const KeptForLogInStepBody: React.FC<{
  tries: SignInTries;
  form: KeptForLogInStepForm;
  lines: KeptForLogInStepLines;
}> = ({ tries, form, lines }) => {
  // The step's arrival: the page's title takes the focus.
  useEffect(() => PageTitleFocus.take(), []);

  const anotherWay = () => {
    // The page's first screen is drawn before its title takes the focus, so the title a screen reader
    // says is that screen's own.
    flushSync(() => tries.leaveKept());
    PageTitleFocus.take();
  };

  return (
    <>
      {/* A log-in made here says the page's word to its door only while the held line itself is what
          the line under the title shows. No place for a try finished on the page is handed, so the
          form draws no row. */}
      <LoginForm
        destination={form.destination}
        onSecondStep={form.onSecondStep}
        onPasskeyPrompt={form.onPasskeyPrompt}
        tries={tries}
        keptForLogInShown={tries.keptForLogInShown}
        inPlace={null}
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 3 }}>
        {lines.above && <AuthQuietLink href={lines.above.href}>{lines.above.words}</AuthQuietLink>}
        <Link
          component='button'
          type='button'
          data-signin-link='log-in-another-way'
          onClick={anotherWay}
          underline='hover'
          // A link drawn as a button: the button's own font and line height give way to the page's.
          sx={{ ...authQuietLinkSx, fontFamily: 'inherit', lineHeight: 1.5 }}
        >
          {CREATE_ACCOUNT_QUESTION_WORDS.logInAnotherWay}
        </Link>
        {lines.under && <AuthQuietLink href={lines.under.href}>{lines.under.words}</AuthQuietLink>}
      </Box>
    </>
  );
};
