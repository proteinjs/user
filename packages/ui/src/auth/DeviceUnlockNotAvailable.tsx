import React, { useState } from 'react';
import { Box, ButtonBase, ClickAwayListener, Theme, Tooltip, tooltipClasses } from '@mui/material';
import HelpOutline from '@mui/icons-material/HelpOutline';

/**
 * The part's own words. `sentence` names the way a person logs in with the device's own unlock, in
 * the library's own words for it, whatever words a product handed for the log-in page's row, and
 * says it is not available where the person is. `why` is the question mark's name, as a screen
 * reader says it. `note` is what the question mark opens: why the way cannot be used here, and where
 * it can.
 */
const WORDS = {
  sentence: 'Face, fingerprint, or PIN isn’t available here.',
  why: 'Why',
  note: 'This window can’t use your face, fingerprint, or PIN. The browser that came with your phone or computer can.',
};

/**
 * The note's ground, its ink and its edge, by the page it stands on. On a light page the page's own
 * are turned around: a dark note with white words, from the grays every theme holds, and no edge,
 * since its ground sets it off the page. On a dark page the note is a raised surface of the page
 * itself and is not turned around: its ground is the theme's paper, its words are the theme's
 * reading ink, and a fine edge of the theme's divider sets a dark note off a dark page. The arrow
 * wears the same ground, and the edge runs on around its two outer sides, so it reads whole around
 * the note. The ground is whole on both pages, so nothing the note lies over shows through its
 * words. Every value is a name every theme holds.
 */
function noteFace(theme: Theme): { ground: string; ink: string; edge?: string } {
  return theme.palette.mode === 'dark'
    ? { ground: theme.palette.background.paper, ink: theme.palette.text.primary, edge: theme.palette.divider }
    : { ground: theme.palette.grey[800], ink: theme.palette.common.white };
}

/** The fine edge as a style sheet writes it, where the note wears one. */
const edgeOf = (face: { edge?: string }) => (face.edge ? `1px solid ${face.edge}` : undefined);

/**
 * The note's type: the page's small text, with a pointer and with a finger alike, in even lines set
 * to the note's middle, so no word stands alone on its last line.
 */
const NOTE_TYPE = {
  padding: '8px 16px',
  fontSize: '0.875rem',
  lineHeight: '16px',
  fontWeight: 400,
  textAlign: 'center',
  textWrap: 'balance',
} as const;

/** The note on the side of the mark it stands on, as a style sheet finds it. */
const noteOn = (side: string) =>
  `&.${tooltipClasses.popper}[data-popper-placement*="${side}"] .${tooltipClasses.tooltip}`;

/**
 * As wide as the column of a sign-in page at most (`AuthLayout`: 352px of words, and on a phone the
 * window less 24px a side): what the note is where it stands above the mark or under it.
 */
const AS_WIDE_AS_THE_COLUMN = 'min(352px, calc(100vw - 48px))';

/**
 * WHERE THE NOTE STANDS. Beside the mark where the window has that room, a computer's, so it lies
 * over nothing of the page. Else above the mark, as wide as the page's column and on the column's
 * own edges on a phone: it lies over the page's title whole, never over a part of a line, and over
 * nothing a person presses, so the next press can be the page's own button. Under the mark only
 * where neither has the room. It stands 8px from the mark, with a pointer and with a finger, and
 * keeps 24px from the window's edge, as the column does.
 */
const NOTE_STANDS = {
  modifiers: [
    { name: 'flip', options: { fallbackPlacements: ['top-end', 'bottom-end'], padding: 24 } },
    { name: 'preventOverflow', options: { padding: 24 } },
  ],
  sx: {
    [noteOn('right')]: { marginLeft: '8px' },
    [noteOn('top')]: { marginBottom: '8px', maxWidth: AS_WIDE_AS_THE_COLUMN },
    [noteOn('bottom')]: { marginTop: '8px', maxWidth: AS_WIDE_AS_THE_COLUMN },
  },
};

/**
 * WHERE THE DEVICE'S OWN UNLOCK CANNOT BE USED: the one drawing of that ending, for every place a
 * device can say it. A device says it where no passkey can run in the window a person is in at all,
 * which no second try changes (`PasskeyCeremonies`, the outcome `unavailable`). It reaches a screen
 * in three places, and each draws this part in its message place: the log-in page, when its passkey
 * row was tapped; the offer of a faster log-in, when its button was tapped; and the step of an
 * account that must use a passkey, when the step opens or its button was tapped. In each of them
 * the button that cannot work stands no more.
 *
 * WHAT IT DRAWS. One sentence that names the way, in the type and the ink of the place it stands
 * in, and beside the sentence's first line one small question mark. The sentence breaks into even
 * lines where it is longer than its place. Nothing that explains stands on the page: why the way
 * cannot be used here, and where it can, is a short note that the question mark opens.
 *
 * THE NOTE opens at a press of the question mark and stays until a press anywhere else, the next
 * press of the mark, or Escape. On a computer it also shows for as long as a pointer rests on the
 * mark, and for as long as the keyboard's focus is on it. The note itself takes no pointer: a press
 * on it lands on what lies under it, so it is a press elsewhere and closes the note, and the room
 * between the mark and the note is the mark's, so a pointer that rests there holds the note still.
 * A press of the mark closes a note that a press keeps open, whatever else holds it open. It is the
 * floating note the library's base components draw, in the page's small type (`NOTE_TYPE`), with a
 * ground that is whole (`noteFace`) and a place that leaves the page's buttons free (`NOTE_STANDS`).
 *
 * ONE NOTE FOR EVERY CASE. The device's answer does not say which case holds (a window another app
 * opened, a browser that cannot run a passkey, a page that may not use one for this site), so the
 * note says what is true of all of them: this window cannot, and the device's own browser can.
 */
export const DeviceUnlockNotAvailable: React.FC = () => {
  /** A press keeps the note open. */
  const [pressed, setPressed] = useState(false);
  /** A pointer rests on the mark: a mouse's alone, since a finger's press is its own way in. */
  const [rested, setRested] = useState(false);
  /** The keyboard's focus is on the mark. */
  const [focused, setFocused] = useState(false);
  const open = pressed || rested || focused;
  const close = () => {
    setPressed(false);
    setRested(false);
    setFocused(false);
  };

  return (
    <Box
      component='span'
      data-signin-not-available=''
      sx={{ display: 'inline-flex', alignItems: 'flex-start', gap: '6px', maxWidth: '100%', verticalAlign: 'top' }}
    >
      <Box component='span' sx={{ textWrap: 'balance' }}>
        {WORDS.sentence}
      </Box>
      <ClickAwayListener onClickAway={close}>
        {/* The mark's seat: one line of the sentence's own type, with the mark in its middle, so the
            mark stands on the middle of the sentence's first line whatever the place's line height. */}
        <Box
          component='span'
          sx={{ flex: 'none', display: 'inline-flex', alignItems: 'center', '&::before': { content: '"\\200b"' } }}
        >
          <Tooltip
            open={open}
            title={WORDS.note}
            describeChild
            arrow
            placement='right'
            disableInteractive
            disableHoverListener
            disableFocusListener
            disableTouchListener
            onClose={close}
            slotProps={{
              popper: NOTE_STANDS,
              tooltip: {
                sx: (theme) => ({
                  ...NOTE_TYPE,
                  color: noteFace(theme).ink,
                  backgroundColor: noteFace(theme).ground,
                  border: edgeOf(noteFace(theme)),
                }),
              },
              // The arrow is a turned square of the note's ground, cut to a point by its own box: its
              // edge is the square's, which shows on the point's two outer sides alone.
              arrow: {
                sx: (theme) => ({ color: noteFace(theme).ground, '&::before': { border: edgeOf(noteFace(theme)) } }),
              },
            }}
          >
            <ButtonBase
              aria-label={WORDS.why}
              aria-expanded={open}
              disableRipple
              onClick={() => (pressed ? close() : setPressed(true))}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') {
                  setRested(true);
                }
              }}
              onPointerLeave={() => setRested(false)}
              onFocusVisible={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              sx={{
                borderRadius: '50%',
                color: 'text.secondary',
                '&[aria-expanded="true"]': { color: 'text.primary' },
                '@media (hover: hover)': { '&:hover': { color: 'text.primary' } },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '2px' },
                // A finger's room: the mark takes a press 44px wide and 44px tall, and draws at its own size.
                '&::after': { content: '""', position: 'absolute', inset: '-14px' },
              }}
            >
              <HelpOutline sx={{ display: 'block', fontSize: '1rem' }} />
            </ButtonBase>
          </Tooltip>
        </Box>
      </ClickAwayListener>
    </Box>
  );
};
