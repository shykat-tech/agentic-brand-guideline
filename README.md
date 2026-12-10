# COdesign Kit Builder (prototype)

Upload a client's final brand files, review where each one goes, and generate their agentic brand kit and brand site.
Phase 1 of the Agentic Brand Kit brief: uploads only, used by the COdesign team on their own machine.

## Run it

```bash
cp .env.example .env     # then add your ANTHROPIC_API_KEY
npm install
npm run dev              # http://localhost:3000
```

Kits are saved in `kits/<client>/` (set `KITS_DIR` to change). Each one has the kit repo layout from the brief,
plus `_intake/` with the uploaded originals.

## Flow

1. **Intake** (`/kits/<client>`): add files slot by slot, or upload a zip. For a zip, Claude suggests a slot for each
   file and flags old versions, working files and unreadable formats. Nothing is kept until you tick it.
2. **Mapping review** (`/kits/<client>/review`): shows where each file goes and lists questions that must be answered.
   Approving runs Claude on the guideline PDF and writes the kit.
3. **Brand site** (`/site/<client>`): what the client sees. One long page with smooth scrolling (Lenis); each section switches the page between light, dark and the lead brand color. `/site/<client>/<section>` opens at that section. The For AI section offers the kit as a Claude skill: `/kit-skill/<client>/skill.zip` (SKILL.md plus brand, system, logo and token files; no fonts, PDFs or video).
4. **Social tiles** (`/site/<client>/tiles`): the client's team makes social posts inside the kit.
   Six layouts, four formats, PNG export, no Claude calls.
   - Colors: theme presets, or pick background, text and accent from the palette. Backgrounds can be solid,
     a gradient, or a WebGL shader (mesh, grain, contours, waves, halftone, aurora) made only from palette colors.
   - Logo: a solid background in the logo file is cut out in the browser; the logo keeps its colors. A one-color
     version can be chosen and is flagged as a reminder to check it is an approved pairing.
   - Checks: contrast of text, accent and logo against every background color, banned words
     (`system/copy-rules.json`, or a starter list while that is empty), headline length, one italic payoff.
   - Images for Case study and Hero are uploaded in the browser and not saved.

## Claude calls and cost

| Task | When | Model / effort | What is sent |
| --- | --- | --- | --- |
| Sort zip files | Each zip upload | `claude-opus-5-5`, low | File paths and up to 40 thumbnails (160 px) |
| Read PDF: visual system and brand files | Each generate | `claude-opus-5-5`, medium | The guideline PDF |

Every call's tokens and cost are saved to `kits/<client>/setup/usage.json` and shown on the intake and review screens.
Requests use server-side fallback (`fallbacks: "default"`): if a safety classifier declines, the API retries on
Anthropic's recommended model in the same call.

## Not in this prototype

Google login, reading values from Figma, the Claude copy checker, the Drive connector and the
client workshop pages (Voice and Facts stay as placeholders until then).
