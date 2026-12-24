import React, { ReactElement, ReactNode } from 'react';
import { Box } from '@mui/material';
import { PasskeyStepBody } from './PasskeyStepBody';

/**
 * The question's own words: its title, its button and its quiet line. The one line under the title
 * is not here: it names the company, and is the sentence of the ending the question stands for
 * (`SignInEndings`), in the product's words where the product handed them. The quiet line's words are
 * read by the step that line leads to as well, for its own way back (`KeptForLogInStep`).
 */
export const CREATE_ACCOUNT_QUESTION_WORDS = {
  title: 'Create an account?',
  create: 'Create account',
  logInAnotherWay: 'Log in another way',
} as const;

const WORDS = CREATE_ACCOUNT_QUESTION_WORDS;

/**
 * The question as a page holds it while it stands (`useProviderReturn` answers it): its one line,
 * and its two acts.
 */
export interface CreateAccountAsked {
  /** The one line under the title: it names the company whose sign-in no account uses. */
  line: string;
  /** Whether Create account was tapped and its answer is awaited. */
  creating: boolean;
  /** The tap on Create account: the account is made. */
  create: () => void;
  /** The tap on Log in another way: the page's form comes back. */
  logInAnotherWay: () => void;
}

/** The question's heading, as a page's layout seats it: the title, the one line under it, and that the screen stands centered whole. */
export interface CreateAccountQuestionHeading {
  title: string;
  subtitle: ReactNode;
  centered: true;
}

/**
 * THE QUESTION OF WHETHER AN ACCOUNT IS MADE, AS A DRAWING: a person signed in with a company, no
 * account uses that sign-in, and one may be made here. The page that finished the sign-in draws this
 * in its form's place, and nothing is made before the person says so.
 *
 * Four lines, under no title but its own: the title, one line under it that names the company, one
 * button and one quiet line. Create account makes the account, and its button shows its busy mark
 * until the page is left or the form is back; the quiet line does not stand meanwhile, so one act
 * is out at a time. Log in another way brings the page's form back.
 *
 * The page has nothing to type, so it stands centered whole, as the offer of a faster log-in does:
 * the title and its one line in the middle of the column, over the button and the quiet line. The
 * line breaks into even lines, so no single word stands alone on a second line.
 *
 * It makes no request, holds nothing and draws no layout of its own: whoever draws it holds the
 * question, says its line and says what its two acts do. It hands a page its heading and its body,
 * as the offer's drawing does (`PasskeyPrompt`), and the page draws both through the one layout it
 * draws every screen of its address through, so what stands above the title stays where it is when
 * the question arrives and when it goes. The button and the quiet line are drawn through the one body
 * every step of a sign-in page is drawn through (`PasskeyStepBody`), so they stand where a step's
 * stand.
 */
export class CreateAccountQuestion {
  constructor(private readonly question: CreateAccountAsked) {}

  /** The title and the one line under it, centered. */
  heading(): CreateAccountQuestionHeading {
    return {
      title: WORDS.title,
      // Handed to the layout as words that break into even lines.
      subtitle: (
        <Box component='span' sx={{ display: 'block', textWrap: 'balance' }}>
          {this.question.line}
        </Box>
      ),
      centered: true,
    };
  }

  /** The button and the quiet line. */
  body(): ReactElement {
    const { creating, create, logInAnotherWay } = this.question;
    return (
      <PasskeyStepBody
        step='create-account'
        act={{ name: 'create-account', words: WORDS.create, busy: creating, onClick: create }}
        quiet={
          creating ? undefined : { name: 'log-in-another-way', words: WORDS.logInAnotherWay, onClick: logInAnotherWay }
        }
      />
    );
  }
}
