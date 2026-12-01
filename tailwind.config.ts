import type { Config } from 'tailwindcss';

// Mismos tokens de marca que marcorossi.com.ar (webabogado-produccion/src/index.css).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1.25rem', screens: { '2xl': '1200px' } },
    extend: {
      fontFamily: { sans: ['Montserrat Variable', 'Montserrat', 'system-ui', 'sans-serif'] },
      colors: {
        border: 'hsl(var(--border))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: '#fff' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        navy: { deep: 'hsl(var(--navy-deep))', medium: 'hsl(var(--navy-medium))', light: 'hsl(var(--navy-light))' },
        ice: { DEFAULT: 'hsl(var(--ice))', dark: 'hsl(var(--ice-dark))' },
        exito: 'hsl(var(--exito))',
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      boxShadow: {
        soft: '0 1px 2px hsl(205 94% 6% / 0.06), 0 1px 3px hsl(205 94% 6% / 0.08)',
        medium: '0 4px 16px hsl(205 94% 6% / 0.10)',
      },
    },
  },
  plugins: [],
} satisfies Config;
