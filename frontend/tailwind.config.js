/** @type {import('tailwindcss').Config} */
export default {
  // Hover styles apply only on devices that can hover (mouse/trackpad). On phones and tablets a tap no
  // longer leaves a button stuck in its hover colour or needs a second tap.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Serif for page titles only; tables, forms and numbers keep the system sans font.
        display: ['Fraunces', 'Georgia', 'Times New Roman', 'serif'],
      },
      colors: {
        // --- BRAND COLORS (REBRANDED TO EMERALD GREEN) ---
        primary: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#059669', // Focus rings
          600: '#047857', // Main buttons, active links (brand leaf green)
          700: '#065f46', // Hover states
          800: '#0b3b2e',
          900: '#0c2a21', // Brand ink green
        },
        // --- SECONDARY COLORS (Used for dark sidebars & subtle UI) ---
        secondary: {
          50: '#f6f4ee',
          100: '#eeebe2',
          200: '#e2ded2',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
        },
        
        // --- FEEDBACK COLORS ---
        success: { 50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 300: '#86efac', 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', 900: '#14532d' },
        warning: { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f' },
        danger: { 50: '#fef2f2', 100: '#fee2e2', 200: '#fecaca', 300: '#fca5a5', 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d' },

        // --- SEMANTIC LAYOUT COLORS ---
        background: '#f7f5ef', // App body background
        surface: '#ffffff',    // Cards, modals, inputs
        border: '#e4e0d5',     // Dividers, borders
        
        text: {
          DEFAULT: '#0c2a21',  // Primary text
          muted: '#5b6b64',    // Secondary text
          inverted: '#ffffff', // White text (on colored buttons)
        },
      },
    },
  },
  plugins: [],
}