import React from 'react';

// Draws a bundled logo: a filled path on a 24 grid (Simple Icons) or fixed
// stroke markup on a 48 grid (Arcticons). The markup comes only from our own
// data files, never from a user or the network.
const LogoMark = ({ logo, size, label }) => {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  if (logo.word) {
    // A name set in type, for a brand with no freely licensed mark.
    return (
      <svg viewBox="0 0 48 48" width={size} height={size} {...a11y}>
        <text x="24" y="29" textAnchor="middle" fill={logo.color} fontSize="14" fontWeight="800"
          textLength="42" lengthAdjust="spacingAndGlyphs" fontFamily="Georgia, 'Times New Roman', serif">{logo.word}</text>
      </svg>
    );
  }
  if (logo.body) {
    return (
      <svg viewBox={logo.box || '0 0 48 48'} width={size} height={size} style={{ color: logo.color }} {...a11y}>
        <g strokeWidth={logo.filled ? undefined : '2.6'} dangerouslySetInnerHTML={{ __html: logo.body }} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} {...a11y}>
      <path fill={logo.color} d={logo.path} />
    </svg>
  );
};

export default LogoMark;
