import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { getTheme, saveTheme } from '../utils/theme';

// Switches the whole site between the night and the day style.
const ThemeToggle = ({ style }) => {
  const [theme, setTheme] = useState(getTheme);
  const next = theme === 'light' ? 'dark' : 'light';
  const label = next === 'light' ? 'Switch to day style' : 'Switch to night style';
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      data-theme-toggle
      aria-label={label}
      title={label}
      style={style}
      onClick={() => setTheme(saveTheme(next))}
    >
      {next === 'light' ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
};

export default ThemeToggle;
