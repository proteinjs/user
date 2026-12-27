import React, { ComponentType } from 'react';
import { alpha, Box, Button, CircularProgress, Theme } from '@mui/material';

export interface AuthButtonProps {
  children: React.ReactNode;
  /** Renders a spinner and disables the button. */
  busy?: boolean;
  /**
   * The button takes no tap and shows no spinner: it waits while another act of its page is at work, so
   * a person sees which button they pressed.
   */
  disabled?: boolean;
  /** Defaults to 'submit' so the enclosing form submits on Enter. */
  type?: 'submit' | 'button';
  href?: string;
  onClick?: () => void;
  /**
   * The outlined form of the same pill, for another way to do what a page's filled button does: the
   * theme's paper ground, the reading ink, a hairline stroke in the theme's divider, and words set a
   * little tighter than a filled button's. Every outlined pill of a page wears the one stroke, so the
   * ways to sign in read as one family.
   */
  outlined?: boolean;
  /**
   * A ground and an ink of the outlined pill's own on a light page: for a button that wears another
   * company's colors there, with the same stroke as every outlined pill, its ground standing as it
   * was handed in every state the pill has. On a dark page the pill wears none of them: it is the
   * outlined form in the theme's colors, the same as a pill with no colors of its own.
   */
  ownColors?: AuthButtonColors;
  /**
   * A mark drawn directly before the words: 18px tall in the button's own ink, in a seat 24px wide and
   * 24px tall, with one room between the seat and the first letter (`marksRoom`). The seat and the
   * words are one group, and the group stands in the middle of the button: the marks of a column of
   * buttons need not stand on one line, since each stands beside its own words. Every button lays its
   * pair the same way, so the seat is one size and the room after it is one on every button of a
   * column. The group keeps 12px from each end of the button. Where the button is too narrow for it,
   * the words break onto a second line beside the seat, which stays before them in the middle of
   * their height, and the button grows with them. Nothing of the words is ever cut. While the button
   * is busy the mark keeps its place, and the spinner stands in the place of the words. The seat is
   * the mark's center: a mark that draws at a size of its own stands whole and centered on it, also
   * where it is larger than the seat. The outlined form draws a mark inside its stroke, so the stroke
   * stays whole over one as tall as the button.
   */
  mark?: ComponentType;
  /**
   * The width, in px, of the widest mark of the button's column, where a mark draws wider than the
   * seat: at most the button's least height. The words then stand clear of that mark, and a column
   * hands every one of its buttons the same width, so the room between a seat and its words is one in
   * every row. With none handed, or one that fits the seat, the words stand 6px after the seat, so a
   * mark and its words read as one.
   */
  marksRoom?: number;
}

/** A ground and an ink of a pill's own, as colors a style sheet reads. */
export interface AuthButtonColors {
  ground: string;
  ink: string;
}

/** The button's height, in px: of every button whose words stand on one line, and the least of one that carries a mark. */
const HEIGHT = 48;
/** The seat of a mark: its width and its height, in px. */
const MARK_SEAT = 24;
/** The least room between the seat of a mark and the words, in px. */
const ROOM_AFTER_THE_SEAT = 6;
/** The size a mark drawn as type stands at in its seat, in px: the optical size of the companies' marks beside it. */
const MARK_TYPE = 18;
/** The outlined form's words, set a little tighter than a filled button's: the title's own tracking. */
const OUTLINED_TRACKING = '-0.01em';
/**
 * The least room between a mark's seat with its words and each end of the button, in px. At its
 * nearest the seat's middle then stands 24px from the button's end, which is the middle of the
 * pill's round end.
 */
const LEAST_ROOM_AT_AN_END = 12;
/** The line the words of a button that carries a mark stand on, in px: as tall as the seat. */
const WORDS_LINE = 24;
/** The outlined form's stroke, in px. What a button holds begins that far inside its ends. */
const OUTLINED_STROKE = 1;

/**
 * The room between the seat of a mark and the words, in px, in a column whose widest mark is
 * `marksRoom` wide. A mark is centered on its seat, so one wider than the seat stands past the
 * seat's edge by half of what it is wider by: the words stand clear of it there, or 6px after the
 * seat where that is further. A size is taken up to the button's least height, and none is the
 * seat's own.
 */
function roomAfterTheSeat(marksRoom?: number): number {
  const largest = typeof marksRoom === 'number' && marksRoom > MARK_SEAT ? Math.min(marksRoom, HEIGHT) : MARK_SEAT;
  return Math.max(ROOM_AFTER_THE_SEAT, (largest - MARK_SEAT) / 2);
}

/**
 * The outlined form's face. The pill's ground and stroke are its own: a hover leaves both where they
 * stand, also on a touch screen, where a tap's hover would otherwise stay. Where a pointer hovers,
 * the theme's hover wash lies over the paper, on the form in the theme's colors alone.
 *
 * What the pill holds is drawn inside its stroke, as its ripple is: a mark that stands the pill's
 * whole height, with a ground of its own, leaves the stroke whole, and nothing of a mark shows
 * outside the pill. The words never reach that edge: they keep their least room from each end.
 *
 * In colors of its own (`ownColors`) the pill reads nothing of the theme's palette on a light page:
 * its ground, its ink and the one stroke stand there, and while it waits its words keep its
 * own ink, fainter, where the theme's waiting ink could not be read on its ground. It paints nothing
 * on its ground there in any state, under a pointer too: a mark that brings a ground of that color
 * then stands on one ground always, and a later line that paints there would show that mark's ground
 * as a block.
 *
 * On a dark page a pill has no colors of its own: it is the form in the theme's colors, whole, so
 * every outlined pill of a dark page looks the same, and a mark handed for such a pill stands on
 * the paper with no ground of its own.
 */
function outlinedFace(theme: Theme, own?: AuthButtonColors) {
  // The one stroke of every outlined pill, light page and dark: a hairline in the theme's divider.
  const stroke = theme.palette.divider;
  if (own && theme.palette.mode !== 'dark') {
    return {
      color: own.ink,
      backgroundColor: own.ground,
      borderColor: stroke,
      overflow: 'hidden',
      letterSpacing: OUTLINED_TRACKING,
      '&:hover': { backgroundColor: own.ground, borderColor: stroke },
      '&.Mui-disabled': {
        color: alpha(own.ink, theme.palette.action.disabledOpacity),
        borderColor: stroke,
      },
    };
  }

  const ground = theme.palette.background.paper;
  return {
    color: theme.palette.text.primary,
    letterSpacing: OUTLINED_TRACKING,
    backgroundColor: ground,
    borderColor: stroke,
    overflow: 'hidden',
    '&:hover': { backgroundColor: ground, borderColor: stroke },
    '@media (hover: hover)': {
      '&:hover': {
        backgroundImage: `linear-gradient(${theme.palette.action.hover}, ${theme.palette.action.hover})`,
      },
    },
  };
}

/**
 * The auth surfaces' button: a full-width pill, 48px tall. Filled in the host theme's primary color
 * for a page's primary action; outlined on the theme's paper ground where it is asked for
 * (`outlined`), or in a ground and an ink of its own (`ownColors`). A button that carries a mark
 * (`mark`) is at least that tall, and grows where its words break onto a second line.
 */
export function AuthButton(props: AuthButtonProps) {
  const { children, busy, disabled, type, href, onClick, outlined, ownColors, mark: Mark, marksRoom } = props;
  // What a button holds begins inside its stroke, so each measure from one of its ends is less the stroke.
  const stroke = outlined ? OUTLINED_STROKE : 0;
  return (
    <Button
      fullWidth
      variant={outlined ? 'outlined' : 'contained'}
      color={outlined ? 'inherit' : 'primary'}
      disableElevation
      type={type || 'submit'}
      disabled={busy || disabled}
      href={href}
      onClick={onClick}
      sx={(theme) => ({
        borderRadius: '999px',
        fontSize: '1rem',
        fontWeight: 500,
        textTransform: 'none',
        // With a mark the height is a least one (the words' one line and the room above and under it
        // make 48px), and the pair keeps its least room from each end of the button.
        ...(Mark
          ? {
              minHeight: HEIGHT,
              px: `${LEAST_ROOM_AT_AN_END - stroke}px`,
              py: `${(HEIGHT - WORDS_LINE) / 2 - stroke}px`,
            }
          : { height: HEIGHT }),
        ...(outlined ? outlinedFace(theme, ownColors) : undefined),
      })}
    >
      {Mark ? (
        // The mark's seat and the words are one group in the button's middle, the seat directly before
        // the words. Where the button is too narrow for the group, the words' place gives way and the
        // words break onto a second line beside the seat, which stays in the middle of their height.
        <Box component='span' sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <Box
            component='span'
            aria-hidden
            data-auth-button-mark=''
            sx={{
              flex: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: MARK_SEAT,
              height: MARK_SEAT,
              mr: `${roomAfterTheSeat(marksRoom)}px`,
              fontSize: `${MARK_TYPE}px`,
            }}
          >
            <Mark />
          </Box>
          {/* The words' place. A busy button keeps its words' room and draws the spinner over it. */}
          <Box component='span' sx={{ flex: '0 1 auto', minWidth: 0, position: 'relative' }}>
            <Box
              component='span'
              data-auth-button-words=''
              sx={{
                display: 'block',
                lineHeight: `${WORDS_LINE}px`,
                // Every line begins at the seat's side, so the room after the seat is the same on a
                // second line as on the first.
                textAlign: 'left',
                // The words say for themselves that they break where they do not fit: a host theme may
                // keep a button's text on one line, and words kept on one line would run past the
                // button's end and be cut there.
                whiteSpace: 'normal',
                overflowWrap: 'anywhere',
                ...(busy ? { visibility: 'hidden' } : undefined),
              }}
            >
              {children}
            </Box>
            {busy && (
              <Box
                component='span'
                sx={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CircularProgress size={20} sx={{ color: 'inherit' }} />
              </Box>
            )}
          </Box>
        </Box>
      ) : busy ? (
        <CircularProgress size={20} sx={{ color: 'inherit' }} />
      ) : (
        children
      )}
    </Button>
  );
}
