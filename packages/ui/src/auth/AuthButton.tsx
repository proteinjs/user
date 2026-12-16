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
   * theme's paper ground, the reading ink and a 1px stroke.
   */
  outlined?: boolean;
  /**
   * A ground and an ink of the outlined pill's own, the same on a light page and on a dark one: for a
   * button that wears another company's colors, whatever theme its page follows. The pill then wears
   * the light page's stroke on every page, and its ground stands as it was handed in every state the
   * pill has.
   */
  ownColors?: AuthButtonColors;
  /**
   * A mark drawn before the words: 17px tall in the button's own ink, in a seat 24px wide with 10px
   * after it. The mark and the words stand together in the middle of the button. The seat is the
   * mark's center: a mark that draws at a size of its own stands whole and centered on it, also
   * where it is larger than the seat. The outlined form draws a mark inside its stroke, so the
   * stroke stays whole over one as tall as the button.
   */
  mark?: ComponentType;
  /**
   * Words whose room the button's own words keep, each on one line. A column of buttons hands every
   * one of them the words of them all: the mark and the words of each then take the width of the
   * widest, so the marks stand in one column and every first letter on one edge. The words themselves
   * are neither drawn nor read. They keep room only beside a mark.
   */
  wordsRoom?: string[];
  /**
   * The size, in px, of the largest mark of the button's column, where a mark draws at a size of
   * its own that is larger than the seat: at most the button's own height. The words then begin
   * clear of that mark, and a column hands every one of its buttons the same size, so every first
   * letter stays on one edge. With none handed, or one that fits the seat, the words stand 10px
   * after the seat.
   */
  marksRoom?: number;
}

/** A ground and an ink of a pill's own, as colors a style sheet reads. */
export interface AuthButtonColors {
  ground: string;
  ink: string;
}

/** The button's height, in px. */
const HEIGHT = 48;
/** The seat of a mark: its width and its height, in px. */
const MARK_SEAT = 24;
/** The least room between the seat of a mark and the words, in px. */
const ROOM_AFTER_THE_SEAT = 10;

/**
 * The room between the seat of a mark and the words, in px, in a column whose largest mark is
 * `marksRoom` wide. A mark is centered on its seat, so one larger than the seat stands past the
 * seat's edge by half of what it is larger by: the words begin there, or 10px after the seat where
 * that is further. A size is taken up to the button's own height, and none is the seat's own.
 */
function roomAfterTheSeat(marksRoom?: number): number {
  const largest = typeof marksRoom === 'number' && marksRoom > MARK_SEAT ? Math.min(marksRoom, HEIGHT) : MARK_SEAT;
  return Math.max(ROOM_AFTER_THE_SEAT, (largest - MARK_SEAT) / 2);
}

/**
 * The stroke of the outlined form on a light page: the one stroke a row of sign-in buttons shares
 * there, so that every row under a form's button wears the same one. On a dark page the outlined form
 * wears the theme's divider, and a pill in colors of its own keeps this stroke.
 */
const OUTLINED_STROKE_ON_A_LIGHT_PAGE = '#747775';

/**
 * The outlined form's face. The pill's ground and stroke are its own: a hover leaves both where they
 * stand, also on a touch screen, where a tap's hover would otherwise stay. Where a pointer hovers,
 * the theme's hover wash lies over the paper, on the form in the theme's colors alone.
 *
 * What the pill holds is drawn inside its stroke, as its ripple is: a mark that stands the pill's
 * whole height, with a ground of its own, leaves the stroke whole, and nothing of a mark shows
 * outside the pill.
 *
 * In colors of its own (`ownColors`) the pill reads nothing of the theme's palette: its ground, its
 * ink and the light page's stroke stand on every page, and while it waits its words keep its own
 * ink, fainter, where the theme's waiting ink could not be read on its ground. It paints nothing on
 * its ground in any state, under a pointer too: a mark that brings a ground of that color then
 * stands on one ground always, and a later line that paints there would show that mark's ground as
 * a block.
 */
function outlinedFace(theme: Theme, own?: AuthButtonColors) {
  if (own) {
    return {
      color: own.ink,
      backgroundColor: own.ground,
      borderColor: OUTLINED_STROKE_ON_A_LIGHT_PAGE,
      overflow: 'hidden',
      '&:hover': { backgroundColor: own.ground, borderColor: OUTLINED_STROKE_ON_A_LIGHT_PAGE },
      '&.Mui-disabled': {
        color: alpha(own.ink, theme.palette.action.disabledOpacity),
        borderColor: OUTLINED_STROKE_ON_A_LIGHT_PAGE,
      },
    };
  }

  const stroke = theme.palette.mode === 'dark' ? theme.palette.divider : OUTLINED_STROKE_ON_A_LIGHT_PAGE;
  const ground = theme.palette.background.paper;
  return {
    color: theme.palette.text.primary,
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
 * The auth surfaces' button: a full-width 48px pill. Filled in the host theme's primary color for a
 * page's primary action; outlined on the theme's paper ground where it is asked for (`outlined`), or
 * in a ground and an ink of its own (`ownColors`).
 */
export function AuthButton(props: AuthButtonProps) {
  const {
    children,
    busy,
    disabled,
    type,
    href,
    onClick,
    outlined,
    ownColors,
    mark: Mark,
    wordsRoom,
    marksRoom,
  } = props;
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
        height: HEIGHT,
        borderRadius: '999px',
        fontSize: '1rem',
        fontWeight: 500,
        textTransform: 'none',
        ...(outlined ? outlinedFace(theme, ownColors) : undefined),
      })}
    >
      {busy ? (
        <CircularProgress size={20} sx={{ color: 'inherit' }} />
      ) : Mark ? (
        <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center' }}>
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
              fontSize: '17px',
            }}
          >
            <Mark />
          </Box>
          {wordsRoom && wordsRoom.length > 0 ? (
            // The words in the room of the widest: every one shares one cell, so the cell is as wide as
            // the widest, and the button's own words stand at its left edge.
            <Box
              component='span'
              sx={{ display: 'inline-grid', justifyItems: 'start', whiteSpace: 'nowrap', lineHeight: '24px' }}
            >
              {wordsRoom.map((words) => (
                <Box key={words} component='span' aria-hidden sx={{ gridArea: '1 / 1', visibility: 'hidden' }}>
                  {words}
                </Box>
              ))}
              <Box component='span' data-auth-button-words='' sx={{ gridArea: '1 / 1' }}>
                {children}
              </Box>
            </Box>
          ) : (
            <Box component='span' data-auth-button-words='' sx={{ whiteSpace: 'nowrap', lineHeight: '24px' }}>
              {children}
            </Box>
          )}
        </Box>
      ) : (
        children
      )}
    </Button>
  );
}
