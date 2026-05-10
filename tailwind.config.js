/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        background: '#0F0F14',
        surface: '#1C1C24',
        border: '#2A2A3A',
        primary: '#7C3AED',
        'primary-hover': '#6D28D9',
        'text-primary': '#F0F0F5',
        'text-secondary': '#8B8BA0',
        'text-muted': '#5A5A70',
        'severity-critical': '#EF4444',
        'severity-high': '#F97316',
        'severity-medium': '#F59E0B',
        'severity-low': '#22C55E',
        'confidence-high': '#22C55E',
        'confidence-medium': '#F59E0B',
        'confidence-low': '#EF4444',
      }
    }
  },
  plugins: [],
}
