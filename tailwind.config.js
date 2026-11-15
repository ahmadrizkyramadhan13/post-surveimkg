/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/client/**/*.{js,ts,jsx,tsx}",
    "./src/server/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canto: {
          primary: "#4F46E5",
          canvas: "#F4F5F7",
          surface: "#FFFFFF",
          border: "#E5E7EB",
        },
        primary: "#4F46E5",
        canvas: "#F4F5F7",
      },
      borderRadius: {
        canto: "18px",
      },
    },
  },
  plugins: [],
};
