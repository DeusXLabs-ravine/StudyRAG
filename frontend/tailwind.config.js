/** @type {import('tailwindcss').Config} */

// Neutral ramp from the redesign. `gray` and `slate` both resolve here so every
// older utility class lands on the same ink/canvas family. See DESIGN.md.
const neutral = {
  50: '#F6F8FA',
  100: '#F1F4F7',
  200: '#E6EAF0',
  300: '#C5CCD6',
  400: '#8C96A8',
  500: '#5B6576',
  600: '#475163',
  700: '#3B4556',
  800: '#1F2937',
  900: '#0B1220',
  950: '#070C16',
};

// One accent. The legacy violet/indigo/blue families collapse onto it.
const accent = {
  50: '#F0F9FF',
  100: '#E0F2FE',
  200: '#BAE6FD',
  300: '#7DD3FC',
  400: '#38BDF8',
  500: '#0EA5E9',
  600: '#0284C7',
  700: '#0369A1',
  800: '#075985',
  900: '#0C4A6E',
  950: '#082F49',
};

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gray: neutral,
        slate: neutral,
        sky: accent,
        blue: accent,
        indigo: accent,
        violet: accent,
        purple: accent,
        ink: '#0B1220',
        canvas: '#E9EEF2',
        tile: '#F3F5F8',
        line: '#E6EAF0',
        track: '#E8ECF1',
        danger: '#B42318',
        primary: { ...accent, DEFAULT: '#0EA5E9', foreground: '#ffffff' },
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
      },
      fontFamily: {
        sans: ['Outfit', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Archivo', 'Outfit', 'system-ui', 'sans-serif'],
        chalk: ['Kalam', 'cursive'],
      },
      // The design tops out at 700 in Outfit; 800 is reserved for Archivo display.
      fontWeight: {
        black: '700',
        extrabold: '700',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
      },
      backgroundImage: {
        'gradient-conic': 'conic-gradient(var(--tw-gradient-stops))',
      },
      borderRadius: {
        sheet: '22px',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
}
