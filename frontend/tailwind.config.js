/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        dark: {
          base: '#0f1419',
          surface: '#161b22',
          elevated: '#1c2128',
          card: '#232a33',
          cardBorder: '#2e3640',
          modal: '#1a1f27',
          border: '#2a3038',
          text: {
            primary: '#e6edf3',
            secondary: '#8b949e',
            muted: '#9aa3af',
          }
        }
      }
    },
  },
  plugins: [],
}
