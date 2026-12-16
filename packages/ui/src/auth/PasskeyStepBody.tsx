import React, { ComponentType } from 'react';
import { Box, Link } from '@mui/material';
import { AuthButton } from './AuthButton';
import { AuthFormError } from './AuthFormError';
import { authQuietLinkSx } from './AuthQuietLink';

/** The one button of a passkey step: its words, an optional mark before them, and what its tap does. */
export interface PasskeyStepAct {
  /** The act's name, as a suite or a script finds its button. */
  name: string;
  words: string;
  /** Drawn before the words, at 17px in the button's own ink. With none the button carries its words alone. */
  mark?: ComponentType;
  /** The button shows its busy mark and takes no tap. */
  busy?: boolean;
  onClick: () => void;
}

/** The quiet line under a passkey step's button: its words and what its tap does. */
export interface PasskeyStepQuietLine {
  /** The line's name, as a suite or a script finds it. */
  name: string;
  words: string;
  onClick: () => void;
}

export interface PasskeyStepBodyProps {
  /** Which step this is, as a suite or a script finds it. */
  step: string;
  /** The line in the message place. With none the place is empty and takes no room. */
  message?: string;
  /** The step's one button. With none, no button stands. */
  act?: PasskeyStepAct;
  /** The quiet line under the button. With none, no line stands. */
  quiet?: PasskeyStepQuietLine;
}

/**
 * THE BODY OF A PASSKEY STEP, as a drawing that knows no words of its own: the message place, ONE
 * button whose content is its words with an optional mark before them, and one optional quiet line
 * under it. Its words, its mark and what its button and its line do are handed to it. It makes no
 * request and raises no sheet: whoever draws through it holds the step. The question a page asks
 * before an account is made stands in a form's place as a step does, and is drawn through it too
 * (`CreateAccountQuestion`).
 *
 * The mark and the words stand together in the middle of the button, the mark 8px before the words,
 * each on the middle of the button's line.
 */
export function PasskeyStepBody(props: PasskeyStepBodyProps) {
  const { step, message, act, quiet } = props;
  const Mark = act?.mark;
  return (
    <>
      <Box data-signin-step={step}>
        <AuthFormError message={message} />
        {act && (
          <Box data-signin-act={act.name}>
            <AuthButton type='button' busy={act.busy} onClick={act.onClick}>
              {Mark ? (
                <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                  <Box component='span' aria-hidden data-signin-act-mark='' sx={{ display: 'flex', fontSize: '17px' }}>
                    <Mark />
                  </Box>
                  <span data-signin-act-words=''>{act.words}</span>
                </Box>
              ) : (
                act.words
              )}
            </AuthButton>
          </Box>
        )}
      </Box>
      {quiet && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Link
            component='button'
            type='button'
            data-signin-link={quiet.name}
            onClick={quiet.onClick}
            underline='hover'
            // A link drawn as a button: the button's own font and line height give way to the page's.
            sx={{ ...authQuietLinkSx, fontFamily: 'inherit', lineHeight: 1.5 }}
          >
            {quiet.words}
          </Link>
        </Box>
      )}
    </>
  );
}
