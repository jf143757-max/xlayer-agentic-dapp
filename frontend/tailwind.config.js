/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gray: {
          750: '#2d3748',
          850: '#1a202c',
          950: '#0d1117',
        },
        // Ledger Architect Design System Colors
        "surface-container-lowest": "#0A0E14",
        "surface-container-low": "#111620",
        "surface-container": "#1C2026",
        "surface-container-high": "#262A31",
        "surface-container-highest": "#31353c",
        "surface": "#10141A",
        "primary": "#6FEEE1",
        "primary-container": "#4FD1C5",
        "secondary": "#A2CFC9",
        "tertiary": "#FFD1AF",
        "on-surface": "#DFE2EB",
        "on-primary": "#003733",
        "outline": "#869491",
        "outline-variant": "#3C4947",
      },
      fontFamily: {
        "headline": ["Manrope", "Noto Sans SC", "sans-serif"],
        "body": ["Inter", "Noto Sans SC", "sans-serif"],
        "label": ["Inter", "sans-serif"],
      },
      borderRadius: {
        "sm": "0.125rem",
        "DEFAULT": "0.125rem",
        "lg": "0.25rem",
        "xl": "0.5rem",
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out',
        'slide-up': 'slideUp 0.5s ease-out',
        'pulse-glow': 'pulseGlow 2s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 20px rgba(111, 238, 225, 0.3)' },
          '50%': { boxShadow: '0 0 40px rgba(111, 238, 225, 0.6)' },
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}
