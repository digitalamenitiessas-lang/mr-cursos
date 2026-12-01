import type { Config } from 'tailwindcss';

// Mismos tokens y animaciones que marcorossi.com.ar (webabogado-produccion).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: { DEFAULT: '1.25rem', md: '2rem' }, screens: { '2xl': '1240px' } },
    extend: {
      fontFamily: { sans: ['Montserrat Variable', 'Montserrat', 'system-ui', 'sans-serif'] },
      colors: {
        border: 'hsl(var(--border))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))', claro: 'hsl(var(--accent-claro))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: '#fff' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        navy: { deep: 'hsl(var(--navy-deep))', medium: 'hsl(var(--navy-medium))', light: 'hsl(var(--navy-light))', noche: '#020617' },
        ice: { DEFAULT: 'hsl(var(--ice))', dark: 'hsl(var(--ice-dark))' },
        exito: 'hsl(var(--exito))',
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)', '4xl': '2rem' },
      boxShadow: {
        soft: '0 2px 15px rgba(1, 16, 30, 0.07)',
        medium: '0 8px 30px rgba(1, 16, 30, 0.10)',
        strong: '0 18px 50px rgba(1, 16, 30, 0.18)',
        glow: '0 0 30px hsl(199 50% 60% / 0.35)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-in-up': { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(0.92)' }, to: { opacity: '1', transform: 'scale(1)' } },
        'pulse-slow': { '0%, 100%': { opacity: '0.45' }, '50%': { opacity: '0.9' } },
        float: { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-12px)' } },
        'grid-flow': { '0%': { backgroundPosition: '0 0' }, '100%': { backgroundPosition: '48px 48px' } },
        brillo: { '0%': { transform: 'translateX(-120%) skewX(-18deg)' }, '100%': { transform: 'translateX(320%) skewX(-18deg)' } },
        onda: { '0%': { transform: 'scale(0.8)', opacity: '0.7' }, '100%': { transform: 'scale(2.1)', opacity: '0' } },
        trazo: { to: { strokeDashoffset: '0' } },
      },
      animation: {
        'fade-in': 'fade-in 0.5s ease-out both',
        'fade-in-up': 'fade-in-up 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
        'scale-in': 'scale-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        'pulse-slow': 'pulse-slow 5s ease-in-out infinite',
        float: 'float 6s ease-in-out infinite',
        'float-lento': 'float 9s ease-in-out infinite',
        'grid-flow': 'grid-flow 22s linear infinite',
        brillo: 'brillo 1.1s ease-out',
        onda: 'onda 1.8s ease-out infinite',
        trazo: 'trazo 0.7s 0.25s ease-out forwards',
      },
    },
  },
  plugins: [],
} satisfies Config;
