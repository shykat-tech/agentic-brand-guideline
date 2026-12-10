/** Plain-language title, help text and icon path for each intake slot. */
export const SLOT_HELP: Record<string, { title: string; text: string; icon: string }> = {
  guideline: { title: "Brand guideline", text: "The final guideline PDF. Claude reads it for colors, type, logo rules and tone.", icon: "M6 3h9l5 5v13H6zM14 3v6h6M9 13h8M9 17h6" },
  logo: { title: "Logo files", text: "The final logo exports. SVG is best. Tell us which version each file is.", icon: "M4 4h16v16H4zM8 15l3-4 2 3 2-2 3 3" },
  fonts: { title: "Fonts", text: "The font files the brand uses, so the brand site and tiles look right.", icon: "M5 19L10 5h1l5 14M7 14h7M17 19v-6a2 2 0 0 1 4 0" },
  print: { title: "Print and stationery", text: "Letterhead, ID card, business card, envelope.", icon: "M7 8V3h10v5M5 8h14v8H5zM8 14h8v7H8z" },
  "email-signature": { title: "Email signature", text: "The HTML signature, or a picture of it.", icon: "M3 6h18v12H3zM3 6l9 7 9-7" },
  presentation: { title: "Presentation", text: "Slide templates or exported slides.", icon: "M3 4h18v12H3zM12 16v4M8 20h8" },
  "logo-animation": { title: "Logo animation", text: "A Lottie JSON or MP4 of the animated logo.", icon: "M6 4l14 8-14 8z" },
  images: { title: "Images and mockups", text: "Example photos and mockups. Shown on the brand site, never used as rules.", icon: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9a1 1 0 1 0 0-.01" },
};
