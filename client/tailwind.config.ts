import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: 'var(--color-canvas)',
        'canvas-soft': 'var(--color-canvas-soft)',
        'canvas-card': 'var(--color-canvas-card)',
        'canvas-mid': 'var(--color-canvas-mid)',
        hairline: 'var(--color-hairline)',
        primary: {
          DEFAULT: 'var(--color-primary)',
          foreground: 'var(--color-on-primary)',
        },
        ink: {
          DEFAULT: 'var(--color-ink)',
          hover: 'var(--color-ink-hover)',
        },
        body: {
          DEFAULT: 'var(--color-body)',
          mid: 'var(--color-body-mid)',
        },
        mute: 'var(--color-mute)',
        accent: {
          sunset: 'var(--color-accent-sunset)',
          'sunset-soft': 'var(--color-accent-sunset-soft)',
          dusk: 'var(--color-accent-dusk)',
          twilight: 'var(--color-accent-twilight)',
          breeze: 'var(--color-accent-breeze)',
          midnight: 'var(--color-accent-midnight)',
        },
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        pill: 'var(--radius-pill)',
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        mono: ['var(--font-mono)'],
      },
      letterSpacing: {
        'display-xl': '-2.4px',
        'display-lg': '-1.8px',
        'display-md': '-1.2px',
        'display-sm': '-0.6px',
        'caption-mono': '1.4px',
        'caption-mono-sm': '1.2px',
      },
    },
  },
  plugins: [],
} satisfies Config;
