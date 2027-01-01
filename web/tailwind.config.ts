import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        // the bklit charts; their values are in components/workspace/workspace.css
        foreground: 'var(--foreground)',
        'muted-foreground': 'var(--muted-foreground)',
        'chart-label': 'var(--chart-label)',
        'chart-tooltip-background': 'var(--chart-tooltip-background)',
        'chart-tooltip-foreground': 'var(--chart-tooltip-foreground)',
        'chart-tooltip-muted': 'var(--chart-tooltip-muted)',
      },
      animation: {
        'fade-up': 'fadeUp 0.4s cubic-bezier(0.4,0,0.2,1) both',
      },
      keyframes: {
        fadeUp: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        }
      }
    }
  },
  plugins: [],
}
export default config
