import React, { ComponentType } from 'react';
import { Box, Button, CircularProgress, Theme } from '@mui/material';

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
   * A mark drawn before the words: 17px tall in the button's own ink, in a seat 24px wide with 10px
   * after it. The mark and the words stand together in the middle of the button.
   */
  mark?: ComponentType;
}

/**
 * The stroke of the outlined form on a light page: the one stroke a row of sign-in buttons shares
 * there, so that every row under a form's button wears the same one. On a dark page the outlined form
 * wears the theme's divider.
 */
const OUTLINED_STROKE_ON_A_LIGHT_PAGE = '#747775';

/**
 * The outlined form's face. The pill's ground and stroke are its own: a hover leaves both where they
 * stand, also on a touch screen, where a tap's hover would otherwise stay. Where a pointer hovers,
 * the theme's hover wash lies over the paper.
 */
function outlinedFace(theme: Theme) {
  const stroke = theme.palette.mode === 'dark' ? theme.palette.divider : OUTLINED_STROKE_ON_A_LIGHT_PAGE;
  const ground = theme.palette.background.paper;
  return {
    color: theme.palette.text.primary,
    backgroundColor: ground,
    borderColor: stroke,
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
 * page's primary action; outlined on the theme's paper ground where it is asked for (`outlined`).
 */
export function AuthButton(props: AuthButtonProps) {
  const { children, busy, disabled, type, href, onClick, outlined, mark: Mark } = props;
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
        height: 48,
        borderRadius: '999px',
        fontSize: '1rem',
        fontWeight: 500,
        textTransform: 'none',
        ...(outlined ? outlinedFace(theme) : undefined),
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
              width: 24,
              height: 24,
              mr: '10px',
              fontSize: '17px',
            }}
          >
            <Mark />
          </Box>
          <Box component='span' data-auth-button-words='' sx={{ whiteSpace: 'nowrap', lineHeight: '24px' }}>
            {children}
          </Box>
        </Box>
      ) : (
        children
      )}
    </Button>
  );
}
