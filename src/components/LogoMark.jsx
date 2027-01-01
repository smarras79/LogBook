import React from 'react';

// Draws a bundled logo: a filled path on a 24 grid (Simple Icons) or fixed
// stroke markup on a 48 grid (Arcticons). The markup comes only from our own
// data files, never from a user or the network.
const LogoMark = ({ logo, size, label }) => {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  if (logo.body) {
    return (
      <svg viewBox="0 0 48 48" width={size} height={size} style={{ color: logo.color }} {...a11y}>
        <g strokeWidth="2.6" dangerouslySetInnerHTML={{ __html: logo.body }} />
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
