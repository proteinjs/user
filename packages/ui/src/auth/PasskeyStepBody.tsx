import React, { ComponentType, ReactNode } from 'react';
import { Box, Link } from '@mui/material';
import { AuthButton } from './AuthButton';
import { AuthFormError } from './AuthFormError';
import { AuthMessageLine } from './AuthMessageLine';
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
  /**
   * What the step says that is no refusal and no failure of a try: drawn above the step's line as a
   * log-in page draws the sentence above its fields (`AuthMessageLine`). It is words, or a part that
   * draws its sentence with something beside it. With none nothing is drawn and no room is kept.
   */
  notice?: ReactNode;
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
 * Above the message place it draws what the step says that is no refusal (`notice`), as a log-in
 * page draws the sentence above its fields. Where the device's own unlock cannot be used, the steps
 * hand it the one part that says so (`DeviceUnlockNotAvailable`), so that ending reads the same
 * above a step's button as above a form's fields. Where no button stands, what the step says is the
 * last thing above the quiet line and keeps no room of its own under it: the quiet line stands
 * under it as it stands under a button.
 *
 * The mark and the words stand together in the middle of the button, the mark 8px before the words,
 * each on the middle of the button's line.
 */
export function PasskeyStepBody(props: PasskeyStepBodyProps) {
  const { step, notice, message, act, quiet } = props;
  const Mark = act?.mark;
  return (
    <>
      <Box data-signin-step={step} sx={act ? undefined : { '& > :last-child': { mb: 0 } }}>
        <AuthMessageLine message={notice} />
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
