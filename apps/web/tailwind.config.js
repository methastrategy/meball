/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "IBM Plex Sans Thai", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
      },
      colors: {
        pitch: {
          dark: "#0a0e17",
          card: "#121826",
          elevated: "#1a2236",
          border: "#243048",
        },
        quant: {
          home: "#38bdf8",
          draw: "#fbbf24",
          away: "#f43f5e",
          green: "#10b981",
          orange: "#f97316",
        },
      },
      minHeight: {
        touch: "44px",
      },
      minWidth: {
        touch: "44px",
      },
    },
  },
  plugins: [],
};
