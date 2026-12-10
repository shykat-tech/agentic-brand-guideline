const TARGET_DIR: Record<SlotId, string> = {
  guideline: "assets/downloads",
  logo: "assets/logo",
  fonts: "assets/fonts",
  print: "templates/print",
  "email-signature": "templates/email-signature",
  presentation: "templates/deck",
  "logo-animation": "assets/logo/motion",
  images: "assets/images",
};

/** Where each kept file goes in the kit, plus what must be answered before generating. */
export function buildPlan(state: KitState): Plan {
  const used = new Set<string>();
  const unique = (p: string) => {
    if (!used.has(p)) {
      used.add(p);
      return p;
    }
    const ext = extOf(p);
    const base = ext ? p.slice(0, -(ext.length + 1)) : p;
    for (let n = 2; ; n++) {
      const c = ext ? `${base}-${n}.${ext}` : `${base}-${n}`;
      if (!used.has(c)) {
        used.add(c);
        return c;
      }
    }
  };

  const items: PlanItem[] = state.files.map((f) => {
    const ext = extOf(f.originalName);
    let name: string;
    if (f.slot === "guideline") name = `${state.slug}-brand-guidelines.${ext}`;
    else if (f.slot === "logo") name = `${state.slug}-logo-${f.tag ?? "untagged"}.${ext}`;
    else name = sanitizeFileName(f.originalName);
    return { fileId: f.id, originalPath: f.originalPath, slot: f.slot, tag: f.tag, target: unique(`${TARGET_DIR[f.slot]}/${name}`) };
  });

  const questions: PlanQuestion[] = [];
  const count = (slot: SlotId) => state.files.filter((f) => f.slot === slot).length;

  for (const s of SLOTS) {
    if (s.required && s.id !== "fonts" && count(s.id) === 0) {
      questions.push({ level: "block", text: `"${s.label}" is required but has no file.` });
    }
  }
  if (count("fonts") === 0) {
    questions.push({ level: "warn", text: "No font files were added. The brand site will show font names without previews." });
  } else if (!state.fontLicenseConfirmed) {
    questions.push({ level: "block", text: "Confirm the font license allows web and app use (on the intake screen)." });
  }
  if (count("guideline") > 1) {
    questions.push({ level: "block", text: "More than one guideline PDF was kept. Keep only the final one." });
  }
  const logos = state.files.filter((f) => f.slot === "logo");
  for (const tag of LOGO_TAGS) {
    const sameTag = logos.filter((f) => f.tag === tag && extOf(f.originalName) === "svg");
    if (sameTag.length > 1) {
      questions.push({
        level: "block",
        text: `${sameTag.length} SVG logos are tagged "${tag}" (${sameTag.map((f) => f.originalPath).join(", ")}). Which one is final?`,
      });
    }
  }
  const untagged = logos.filter((f) => !f.tag);
  if (untagged.length) {
    questions.push({ level: "block", text: `Tag these logo files: ${untagged.map((f) => f.originalPath).join(", ")}.` });
  }
  if (logos.length && !logos.some((f) => extOf(f.originalName) === "svg")) {
    questions.push({ level: "warn", text: "No SVG logo was added, only PNG. Ask for vector files if they exist." });
  }
  if (!state.figmaUrl) {
    questions.push({ level: "warn", text: "No Figma link. Colors and type will come from the guideline PDF only." });
  }
  return { items, questions };
}
