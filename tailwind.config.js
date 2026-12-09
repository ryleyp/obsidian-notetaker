/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["ui-sans-serif", "-apple-system", "BlinkMacSystemFont", '"Segoe UI Variable Text"', '"Segoe UI"', "Inter", "Helvetica", "Arial", "sans-serif"],
        mono: ["ui-monospace", '"SF Mono"', '"Cascadia Mono"', "Menlo", "Consolas", "monospace"],
      },
      colors: {
        // Brand green. 400 is the bright accent (#18af7c) for selection and
        // progress; 600 and up are dark enough to carry text on white; 800 is
        // the deep green (#013324) used for the primary action.
        obsidian: {
          50: "#eef8f3",
          100: "#d6efe3",
          200: "#aedfc8",
          300: "#73c9a5",
          400: "#18af7c",
          500: "#139167",
          600: "#0e7553",
          700: "#0a5c41",
          800: "#013324",
          900: "#01261b",
        },
        // Every gray in the app becomes a warm paper-and-ink neutral, so older
        // screens pick up the same calm palette without per-file edits.
        gray: {
          50: "#fbfaf8",
          100: "#f6f5f4",
          200: "#e7e5e1",
          300: "#d3d0ca",
          400: "#a19d94",
          500: "#76736b",
          600: "#5d5b54",
          700: "#45433d",
          800: "#37352f",
          900: "#1f1e1b",
        },
        // Warm neutrals, after Notion's paper-and-ink greys.
        ink: {
          DEFAULT: "#1f1e1b",
          soft: "#37352f",
          muted: "#6b6962",
          faint: "#8f8c84",
        },
        paper: {
          DEFAULT: "#ffffff",
          warm: "#fbfaf8",
          surface: "#f6f5f4",
          hover: "#efeeec",
        },
        hairline: {
          DEFAULT: "#e7e5e1",
          strong: "#d3d0ca",
        },
        brand: {
          green: "#18af7c",
          deep: "#013324",
          orange: "#BE5103",
          rust: "#B7410E",
          yellow: "#FFCE1B",
        },
      },
      transitionTimingFunction: {
        calm: "cubic-bezier(0.2, 0, 0, 1)",
      },
    },
  },
  plugins: [],
};
