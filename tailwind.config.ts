import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1180px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // v2「布告栏与票根」物件色（随主题切换，夜色下自动变暗）
        paper: "hsl(var(--paper))",
        kapok: "hsl(var(--kapok))",
        sun: {
          DEFAULT: "hsl(var(--sun))",
          soft: "hsl(var(--sun-soft))",
        },
        kraft: {
          DEFAULT: "hsl(var(--kraft))",
          ink: "hsl(var(--kraft-ink))",
        },
        "pine-deep": "hsl(var(--pine-deep))",
        letter: {
          DEFAULT: "hsl(var(--letter))",
          foreground: "hsl(var(--letter-foreground))",
        },
        sunrise: {
          mist: "#f3f4ef",
          paper: "#f3f4ef",
          teal: "#0f7a66",
          blue: "#2d7dd2",
          gold: "#f2b84b",
          coral: "#ef7b68",
          mint: "#5ed2b3",
          ink: "#263238",
          // 支付语义色（预留，与 teal 主色保持距离）
          payment: "#10b981",
          paymentSoft: "#ecfdf5",
          // 功能圈轻 tint（背景用）
          tintTeal: "rgba(15,122,102,0.08)",
          tintCoral: "rgba(239,123,104,0.08)",
          tintGold: "rgba(242,184,75,0.10)",
          tintBlue: "rgba(45,125,210,0.08)",
          tintMint: "rgba(94,210,179,0.10)",
          tintInk: "rgba(38,50,56,0.05)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl2: "16px",
        xl3: "20px",
        xl4: "24px",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.2, 0, 0, 1)",
        enter: "cubic-bezier(0.05, 0.7, 0.1, 1)",
        exit: "cubic-bezier(0.3, 0, 1, 1)",
        celebrate: "cubic-bezier(0.34, 1.56, 0.64, 1)",
      },
      transitionDuration: {
        press: "80ms",
        enter: "280ms",
        exit: "170ms",
      },
      boxShadow: {
        soft: "0 18px 50px -32px rgba(36, 62, 76, 0.42)",
        // Direction-A 卡片阴影：更轻更透气
        // v2：卡片跟随主题变量，纸面上只留一道极轻的落影
        cardA: "var(--card-shadow)",
        cardAHover: "var(--card-shadow-hover)",
        // Direction-A 发布按钮/强调按钮发光
        glowA: "var(--glow)",
        // Direction-A 毛玻璃顶栏
        navA: "0 6px 18px -14px rgba(23,32,29,0.25)",
      },
    },
  },
  plugins: [animate],
} satisfies Config;

export default config;

