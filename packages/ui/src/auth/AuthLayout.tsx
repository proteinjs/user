import React, { ComponentType, ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

export interface AuthLayoutProps {
  title: string;
  /** Optional supporting line rendered under the title: words, or words with a part of them set apart. */
  subtitle?: ReactNode;
  /**
   * Optional marks above the title, in their order: a short row of pictures of what the title says. A
   * mark draws at the height of the type it stands in and in that type's ink, and the row sets both.
   * With none handed nothing is drawn and no room is kept.
   */
  marks?: ComponentType[];
  /**
   * Optional words whose room the title keeps. Where a title takes the place of a longer one while the
   * page stands, it is drawn in the room the longer one took, so nothing under it moves. The words
   * themselves are neither drawn nor read.
   */
  titleRoom?: string;
  /**
   * Optional: the page stands centered. The column sets its text to the middle, and the row of marks
   * stands in the middle of the column. With none handed, the text and the marks stand on the column's
   * left edge.
   */
  centered?: boolean;
  children?: ReactNode;
}

/**
 * Shared shell for the logged-out auth surfaces (login, signup, forgot/reset password).
 *
 * A single centered column that owns its own scrolling: on phones the on-screen keyboard
 * shrinks the app's dvh-sized page host, and the column scrolls instead of clipping the
 * fields. All colors come from the host app's MUI theme — this package stays generic and
 * the app's theme provider supplies the look.
 */
export function AuthLayout(props: AuthLayoutProps) {
  const { title, subtitle, marks, titleRoom, centered, children } = props;
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        backgroundColor: 'background.default',
      }}
    >
      <Box
        sx={{
          width: '100%',
          maxWidth: 400,
          px: 3,
          // Fixed share of the (dvh-sized) viewport: sits in the upper third at rest and
          // collapses gracefully when the phone keyboard shrinks the viewport.
          pt: 'clamp(48px, 16vh, 160px)',
          pb: 6,
          display: 'flex',
          flexDirection: 'column',
          ...(centered ? { textAlign: 'center' } : undefined),
        }}
      >
        {marks && marks.length > 0 && (
          // The row of marks: on the column's left edge, or in its middle where the page stands centered,
          // each 36px tall and as wide as its own drawing, in the title's ink, 16px apart, the title 24px
          // under it. A picture of what the title says, so a screen reader passes over it. The marks
          // stand still, with no frame around them.
          <Box
            aria-hidden
            data-auth-marks=''
            sx={{
              display: 'flex',
              alignItems: 'center',
              ...(centered ? { justifyContent: 'center' } : undefined),
              gap: 2,
              fontSize: '36px',
              color: 'text.primary',
              mb: 3,
            }}
          >
            {marks.map((Mark, index) => (
              <Mark key={index} />
            ))}
          </Box>
        )}
        {/* The title has line spacing of its own (30px for its 24px type), so one long enough to break
            on a narrow phone, or at a larger text size, reads as two even lines. The 6px the taller
            line adds above and below are taken back out of its margins: a one-line title and
            everything under it stand where they stood. */}
        <Typography
          component='h1'
          sx={{
            fontSize: '1.5rem',
            fontWeight: 600,
            letterSpacing: '-0.01em',
            lineHeight: '30px',
            textWrap: 'balance',
            color: 'text.primary',
            mt: '-6px',
            mb: (theme) => `calc(${theme.spacing(subtitle ? 1 : 4)} - 6px)`,
            // A title that keeps another's room: the two share one cell, so the cell is as tall as the taller.
            ...(titleRoom ? { display: 'grid' } : undefined),
          }}
        >
          {titleRoom ? (
            <>
              <Box component='span' aria-hidden sx={{ gridArea: '1 / 1', visibility: 'hidden' }}>
                {titleRoom}
              </Box>
              <Box component='span' sx={{ gridArea: '1 / 1' }}>
                {title}
              </Box>
            </>
          ) : (
            title
          )}
        </Typography>
        {subtitle && (
          // A long word (an address) wraps whole inside the column, never past its edge.
          <Typography
            sx={{ fontSize: '0.875rem', lineHeight: 1.45, color: 'text.secondary', mb: 4, overflowWrap: 'anywhere' }}
          >
            {subtitle}
          </Typography>
        )}
        {children}
      </Box>
    </Box>
  );
}
