import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F8F6F2",
        paper: "#FFFFFF",
        ink: "#0E0E0C",
        muted: "#6B6862",
        line: "#E4E0D8",
        accent: {
          DEFAULT: "#FF6A2B",
          soft: "#FFF1EA",
        },
        severity: {
          critical: "#D6203A",
          high: "#FF6A2B",
          medium: "#E0A100",
          low: "#4C9A5A",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        pill: "9999px",
        card: "22px",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(14,14,12,0.04), 0 12px 40px rgba(14,14,12,0.06)",
        lift: "0 2px 4px rgba(14,14,12,0.06), 0 24px 60px rgba(14,14,12,0.10)",
      },
      letterSpacing: {
        tightest: "-0.045em",
      },
    },
  },
  plugins: [],
};

export default config;
