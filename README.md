# Agentic Brand Kit — Project Brief

## What we're building

COdesign will deliver an **agentic brand kit** with every brand and website project. It is a client's brand guide packaged so that people and AI tools (Claude, ChatGPT, Cursor, Copilot) can read it, build with it and check work against it.

The kit keeps everything we hand over today, such as the guidelines PDF and Figma file. It adds a structured repo with four working tools:

- **Design tokens + components**: brand colors, type and spacing as code, plus ready-made UI pieces
- **Copy checker**: a script that flags off-brand words, wrong names, wrong CTAs and unapproved claims
- **AI skills**: one skill that makes new on-brand work and one that reviews drafts and lists what to fix
- **Social tile builder**: a small web tool that only allows approved layouts and blocks export when copy breaks a rule

The model is Meddle Studio's public kit at [brand.meddle.studio](https://brand.meddle.studio/).

## Why we're doing it

Static brand handoffs stop being followed once a client's team starts producing work on its own. A kit that AI tools can read and enforce keeps the brand consistent after we leave.

**The problem today**

- Guidelines PDFs gather dust; teams copy old posts instead of checking rules
- Client teams now make most new work with AI tools, which know nothing about the brand
- Developers re-type colors and fonts by hand, so code and Figma drift apart
- Off-brand copy, wrong names and made-up claims slip through because nobody checks

**Value for clients**

- Their AI tools produce on-brand work from day one
- Mistakes are caught automatically before anything ships
- Developers get ready-to-use tokens and components instead of a PDF

**Value for COdesign**

- A new, billable add-on for brand and website projects
- A clear differentiator against other studios in Bangladesh
- A reason for ongoing retainers: updating and extending the kit
- Faster delivery on our own builds, since every project starts from structured brand data

## Project flow

### How we build a client kit

The kit is part of the brand project, not a separate job. It starts once the brand direction is approved and is handed over with the guidelines.

```mermaid
flowchart LR
  A["1. Proposal<br/>tier chosen"] --> B["2. Brand work<br/>strategy, identity, Figma"]
  B --> C["3. Fill sources<br/>brand files, facts,<br/>visual system, copy rules"]
  C --> D["4. Generate<br/>tokens, facts.md,<br/>Figma variables"]
  D --> E["5. Templates<br/>for the client's channels"]
  E --> F["6. Test<br/>evals, client signs off facts"]
  F --> G["7. Handoff<br/>site, repo, Figma,<br/>onboarding"]
  G --> H["8. Retainer<br/>updates, new tools"]
```

| Step            | What happens                                                                                                  | Who                  |
| --------------- | ------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1. Proposal     | The kit tier (Base, + Voice, + Custom tools) is agreed as a line item in the project proposal                 | Account lead         |
| 2. Brand work   | The brand project runs as usual: strategy, identity, guidelines, Figma                                        | Design team          |
| 3. Fill sources | Existing PDF, Figma and code are extracted and reconciled; approved decisions go into the source files (see [Setup from existing assets](#setup-from-existing-assets)) | Designer, writer     |
| 4. Generate     | `npm run build` creates tokens and `facts.md`; Figma variables are pushed to the client's file                | Developer, designer  |
| 5. Templates    | Templates are made for the channels the client actually uses                                                  | Designer, developer  |
| 6. Test         | Eval cases run against the skills; the client signs off every fact, price and claim in `facts.json`          | COdesign, client     |
| 7. Handoff      | Client gets the brand site, repo access and Figma file, plus a 60-minute onboarding session for each team     | Account lead         |
| 8. Retainer     | Updates to brand rules, new templates, package upgrades and new custom tools                                  | COdesign             |

### Setup from existing assets

Most clients already have some of the brand: a guidelines PDF, a Figma file and often a live codebase. At setup we extract these into the source files. After that, the direction flips: the source files become the truth, and Figma, code and the PDF follow them.

```mermaid
flowchart LR
  PDF["Guidelines PDF<br/>rules in words"] --> X["Extract"]
  FIG["Figma file<br/>exact values"] --> X
  CODE["Codebase<br/>what's really built"] --> X
  ASK["Client workshop<br/>facts, copy rules, voice"] --> X
  X --> R["Reconcile<br/>conflict list,<br/>designer decides"]
  R --> S["Source files<br/>brand/, system/, assets/"]
  S --> OUT["Generated: tokens, Figma variables,<br/>brand site, skills, checker"]
```

**What each input gives**

| Input             | What we take from it                                                                                   | How                                                                                                                  | Goes into                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Guidelines PDF    | The rules: logo usage, clear space, minimum sizes, don'ts, imagery style, tone, how color and type are used | Our internal `extract` skill reads the PDF and drafts the markdown; a designer checks every line                     | `brand/core.md`, `brand/visual.md`, `brand/voice.md` |
| Figma file        | Exact values: color variables, text styles, spacing, radii, effects; components; layouts; logo files  | Variables and styles are pulled through the Figma MCP; logos and icons exported as SVG                              | `visual-system.json`, `assets/`, `templates/`      |
| Codebase          | What developers actually shipped: Tailwind config, CSS variables, components                          | Values are compared with Figma; components are listed and later rebuilt on tokens                                    | Conflict list, `components/`                       |
| Client workshop   | What none of the above contain: official names, prices, addresses, allowed claims, banned words, CTAs, real voice examples | A 90-minute workshop plus a questionnaire                                                                            | `facts.json`, `copy-rules.json`, `brand/voice.md`  |

**Reconcile.** The three inputs rarely agree. The PDF may say the primary color is `#0A3D62`, Figma `#0B3C61` and the code a third value. Every mismatch goes into `setup/conflicts.md` with the competing values and where each came from. The lead designer picks one answer for each, and the decision is recorded there so nobody has to ask again.

**One rule, three forms.** Extraction is not copying text. Each rule is rewritten so a person can read it, an AI can follow it and a script can check it. For example, "Keep clear space around the logo; minimum width 24 mm" becomes:

- `brand/visual.md`: the rule in plain words, with a do / don't image
- `visual-system.json`: `logo.minWidth` and `logo.clearSpace`, used by components and the tile builder
- `evals/rubric.md`: "Is the logo below minimum size or crowded?", used by the review skill

**After setup.** From handoff on, changes are made only in the source files. Figma variables are pushed from `build/`, the code uses the generated tokens, and the PDF is updated from the markdown. Nobody edits a color directly in Figma or in code.

**New brands.** When we design the brand from scratch, there is nothing to extract or reconcile: designers fill the source files as decisions are approved, and the client workshop runs alongside the brand work.

#### Phase 1: Upload intake

The first version works from uploads only. Only files someone has chosen as final go into the kit; nothing is picked up automatically.

**Intake screen.** One slot for each kind of final asset:

| Slot                     | Required | Accepts                                   | Notes                                                                                 |
| ------------------------ | -------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| Brand guideline          | Yes      | PDF                                       | Main source for the rules                                                             |
| Logo (final)             | Yes      | SVG (PNG only if no vector exists)        | Each file is tagged: primary, secondary, mark, mono, reversed                         |
| Figma (final)            | Yes      | Link to the final Figma file              | A link, not an upload: values are read through the Figma MCP                          |
| Fonts                    | Yes      | OTF, TTF, WOFF2                           | The user confirms the license allows web and app use                                  |
| Print and stationery     | No       | PDF, PNG                                  | Letterhead, ID card, business card, envelope                                          |
| Email signature          | No       | HTML, PNG                                 |                                                                                       |
| Presentation elements    | No       | PDF, PPTX, PNG                            |                                                                                       |
| Logo animation           | No       | Lottie JSON, MP4                          |                                                                                       |
| Images and mockups       | No       | JPG, PNG                                  | Shown on the brand site as examples, not used as rules                                |

**Two ways to add files:**

1. **Slot by slot:** the user picks the final files for each slot.
2. **One zip:** the user uploads a zip, and a popup lists every file in it with a thumbnail. Claude pre-sorts each file into a slot and flags likely problems, but **nothing is kept until the user ticks it**. For each file the user can tick keep, change the slot or drop it.

The popup flags:

- **Possible duplicates or old versions**, such as two logo folders, `v1` and `v2`, or "Phase 2"
- **Working files**, by name or folder (`Working File`, `draft`, `old`, `test`)
- **Formats Claude can't read** (`.ai`, `.psd`, `.indd`, `.fig`): the user is asked to export SVG or PDF instead
- **Empty required slots**, which block the next step

**Mapping review.** After the user confirms, Claude shows where each kept file will go in the kit, with its new name, for example `PG - Logo/Logo Final.svg` → `assets/logo/pg-logo-primary-color.svg`. Open questions are listed at the top ("Two primary logos were kept; which one is final?"). The designer approves the mapping, and only then:

- files are copied and renamed into `assets/` and `templates/`
- the guideline PDF and Figma file are extracted into `brand/*.md` and `visual-system.json`
- mismatches are written to `setup/conflicts.md`

**Who uses it.** In phase 1 the intake tool is used by COdesign's own team at setup. It is part of the shared tools package and is not delivered to clients.

#### Phase 2: Drive connector

Phase 2 adds Google Drive as a source, using the same popup and mapping review:

- The user connects Drive and picks the folders to include.
- Files in those folders appear in the same "choose what to keep" popup.
- **Watching:** Drive is checked on a schedule (for example once a day). New or changed files produce a proposed update; the designer approves it, and the change is logged in `CHANGELOG.md`. Nothing in the kit changes automatically.
- **Drive vs. kit:** Drive stays the working space, with drafts, old versions and working files. The kit holds only approved final assets and is the source of truth after setup.

### How the client's team uses it

Each person starts in a different place, but every route reads the same source files, so everyone gets the same rules.

| Person                            | Starts from                                  | What they do                                                                                  | What catches mistakes                         |
| --------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Marketer making a social post     | Tile builder on the brand site               | Picks an approved template, writes the copy, adds an image, exports a PNG                     | Copy checker blocks export until errors are fixed |
| Writer using Claude or ChatGPT    | Their AI tool, set up from the "For AI" page  | Asks for a post, email or page; the make skill drafts it; the review skill lists what to fix | Review skill + copy check page                |
| Developer                         | The repo                                     | Installs the Tailwind preset or CSS variables, uses the Vue components; Cursor or Copilot reads `AGENTS.md` | Tokens instead of hand-typed values           |
| Designer                          | The client's Figma file                      | Uses the synced color, type and spacing variables; reads `visual.md` for logo and imagery rules | Variables match code exactly                  |
| Outside agency or freelancer      | Brand site link or repo access               | Reads the rules; points their own AI tools at `AGENTS.md`                                     | Same checker and review skill as the client   |
| Manager approving work            | Brand site                                   | Pastes a draft into the copy check page or asks the review skill before signing off          | Fix list with location and reason             |

**Example:** a Palmal marketer needs an Eid offer post. They open the tile builder, choose the "Offer" template and type the headline. The checker flags "Best prices in Bangladesh" as an unapproved claim and shows the approved wording from `facts.json`. They fix it, export the PNG and post it. Nobody opens the PDF.

**Connecting AI tools.** The "For AI" page gives step-by-step setup for each tool:

- **Claude:** add the make and review skills, or create a Claude project with the kit files
- **ChatGPT:** a project (or custom GPT) with the kit files and ready-made instructions
- **Cursor, Copilot and other coding tools:** they read `AGENTS.md` in the repo automatically

### What clients see

The client gets four things. Most people only ever use the brand site.

1. **Brand site** (hosted, built from the repo's markdown): the main face of the kit
2. **Repo**: for developers and AI coding tools
3. **Figma file**: with synced variables and components
4. **Guidelines PDF**: still delivered, downloadable from the brand site

**Brand site map**

```
Brand site
├── Home            The brand idea on one page (core.md)
├── Visual          Logo, colors (HEX, RGB, CMYK, Pantone), type, spacing, imagery
├── Voice           Tone with do / don't examples (+ Voice tier)
├── Facts           Approved names, prices, addresses and claims
├── Templates       Preview and download every template
├── Tools
│   ├── Tile builder    Make social tiles (+ Custom tools tier)
│   └── Copy check      Paste text, get a fix list (+ Voice tier)
├── For AI          Set up Claude, ChatGPT, Cursor; download skills
├── Downloads       Logos, fonts, PDF, Figma link
└── Changelog       What changed, when and why
```

Pages for tiers the client hasn't bought are hidden, not shown as locked.

**Color values for screen and print.** Every color on the Visual page shows HEX, RGB, CMYK and Pantone, each copyable in one click. Print values are never converted automatically from HEX: they come from the guideline PDF or the designer, because an automatic conversion often prints a different shade. If a color has no approved CMYK or Pantone value at setup, it goes on `setup/conflicts.md` until the designer gives one.

**Who can open the site.** Each client's brand site is private:

- **Client staff** sign in with Google, limited to the client's email domain (for example, only `@palmalgroup.com` addresses). No separate passwords, and anyone who leaves the company loses access when their email account is closed.
- **Outside agencies and freelancers** are invited by email address, and the invite has an end date.
- **Repo access** is given only to the client's developers and the agencies that build for them.
- COdesign manages the access list; the client asks us to add or remove people.

**When the kit changes.** Updates made under a retainer go live on the brand site automatically. Each update:

- adds an entry to the Changelog page saying what changed, when and why
- sends a short email to the client's contacts, for example "The secondary logo was updated on 12 Jan; please download the new files"
- marks replaced files on the Downloads page as "old version" for 30 days before removing them, so people still using the old file notice

## What needs to be built

We need one reusable template repo, one shared tools package and four tools. Each new client kit is a copy of the template with that client's brand filled in. The scripts, skills and tile builder live in the shared package, so a fix we make once reaches every client kit (see [Keeping kits up to date](#keeping-kits-up-to-date)).

**Kit repo structure**

| Folder / file                    | Purpose                                                                         | Tier           |
| -------------------------------- | ------------------------------------------------------------------------------- | -------------- |
| `AGENTS.md`                      | AI entry point: read order, hard rules, pre-handoff checklist                   | Base           |
| `README.md`                      | Routing table: which files to read for each kind of task                        | Base           |
| `brand/core.md`                  | The brand idea on one page                                                      | Base           |
| `brand/facts.md`                 | Readable version of the facts, generated from `facts.json` (never hand-edited)  | Base           |
| `brand/voice.md`                 | Tone of voice with do / don't examples                                          | + Voice        |
| `brand/visual.md`                | Logo, color, type and imagery rules in plain words                              | Base           |
| `assets/`                        | Logos (SVG), fonts, icons and approved images, named by use                    | Base           |
| `system/facts.json`              | The only source for prices, names, addresses and approved claims                | Base           |
| `system/visual-system.json`      | Source of truth for colors (HEX, RGB, CMYK, Pantone), type, spacing, radii      | Base           |
| `system/copy-rules.json`         | Banned words, required terms, CTA wording, length limits                        | + Voice        |
| `build/`                         | Generated tokens: CSS, Tailwind preset, TS, Figma variables (never hand-edited) | Base           |
| `components/`                    | Vue components built only from tokens                                           | Base           |
| `templates/`                     | Social post, email, landing section, deck, LinkedIn, print and stationery, email signature (format below) | Base           |
| `skills/make/`, `skills/review/` | The two AI skills                                                               | Base           |
| `tools/tile-builder/`            | The social tile web app (client config only; the app comes from the package)    | + Custom tools |
| `evals/rubric.md`                | Scoring checklist the review skill uses                                         | Base           |
| `evals/cases/`                   | Sample drafts with known mistakes and the findings the review should return     | Base           |
| `package.json`                   | Pins the shared tools package version; `npm run build`, `npm run check`         | Base           |
| `setup/conflicts.md`             | Mismatches found between PDF, Figma and code at setup, and the decision on each | Base           |
| `CHANGELOG.md`                   | Dated log of every change and why, including package upgrades                   | Base           |

Facts are kept in JSON rather than markdown because the copy checker must read them reliably. People and AI tools read the generated `facts.md`.

**The four tools**

| Tool                     | Reads from                                  | Output                                                              | Who uses it                          |
| ------------------------ | ------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------ |
| Tokens + components      | `visual-system.json`                        | CSS variables, Tailwind preset, TS, Figma variables, Vue components | Developers, designers                |
| Copy checker             | `copy-rules.json`, `facts.json`             | List of errors with location and fix                                | Writers, marketers, AI tools         |
| AI skills (make, review) | All `brand/` files, templates, rubric       | New on-brand work; a fix list for drafts                            | Anyone using Claude, ChatGPT, Cursor |
| Social tile builder      | Tokens, templates, copy checker             | PNG tiles, export blocked on errors                                 | Client marketing team                |

The copy checker is a plain script with no AI cost. The same script runs in the browser on the brand site's copy check page and inside the tile builder, so non-technical users never need to run it themselves. An optional AI tone check can be added later for things rules can't catch.

**Template format**

Every template is a folder with two parts:

- `template.json`: the slots (headline, body, CTA, image), length limits for each slot, allowed layouts and allowed image types. The copy checker, the AI skills and the tile builder all read this file.
- A render file: a Vue component for social, LinkedIn and landing sections; MJML for email; for decks, a link to the Figma frames plus a slide-by-slide spec in markdown.

## How we'll build it

Every brand rule is written once in a source file, and every tool reads from those files. Change a color or a banned word in one place, and the code, checker, AI skills and tile builder all update.

```mermaid
flowchart LR
  subgraph Sources
    BR["brand/*.md<br/>core, voice, visual"]
    VS["system/visual-system.json"]
    FA["system/facts.json"]
    CR["system/copy-rules.json"]
  end
  subgraph Scripts
    BT["build-tokens"]
    BF["build-facts"]
    CC["check-copy"]
  end
  subgraph Tools
    TC["Tokens + components"]
    SK["AI skills"]
    TB["Tile builder"]
  end
  VS --> BT --> TC
  FA --> BF --> FM["brand/facts.md"]
  FA --> CC
  CR --> CC
  BR --> SK
  FM --> SK
  CC --> SK
  TC --> TB
  CC --> TB
```

Scripts sit between the sources and the tools: one generates tokens, one generates `facts.md`, and one checks copy. Nothing in `build/` or `brand/facts.md` is edited by hand.

**Tech choices**

- **Tokens:** Style Dictionary to turn JSON into CSS variables, a Tailwind preset, TS constants and a Figma variables file. The CSS, Tailwind and TS outputs work in any stack, not only Vue.
- **Components:** Vue, to match our Nuxt client builds. Clients on React or other stacks get the tokens; React components are a paid add-on on request.
- **Figma sync:** at setup, values are imported once from the client's Figma file through the Figma MCP. After that, sync runs in one direction only, code to Figma. A COdesign designer pushes `build/` Figma variables into the client's Figma file through the Figma MCP at each release. We don't use Figma's Variables REST API by default because it needs an Enterprise plan. Design changes go back through `visual-system.json`, never edited directly in Figma.
- **Copy checker:** a Node script with JSON rules; no AI cost, same result every run. It ships with test fixtures so rule changes can't silently break it.
- **AI skills:** `SKILL.md` format for Claude, with `AGENTS.md` covering Cursor, Copilot and others. They are tested against `evals/cases/` before each release.
- **Intake tool:** a small Nuxt app in the shared package; unzips in the browser, asks Claude to pre-sort files, and writes the approved mapping into the client repo.
- **Brand site:** Nuxt Content on Vercel, built from the repo's markdown and tokens, one deployment for each client. Pages for tiers the client hasn't bought are turned off in config. Sign-in uses Google login limited to the client's domain, plus email invites for outside agencies. Each deploy that changes brand content sends the update email.
- **Tile builder:** a small Nuxt app on Vercel, rendering PNGs on the server with Satori (through `nuxt-og-image`) so every export looks the same on every machine. Satori supports only part of CSS (flexbox layout, no grid), so social templates must be written within that subset.

### Keeping kits up to date

Copying a repo cuts it off from later fixes. To avoid that:

- **Shared tools package** (`@codesign/brand-kit-tools`, private npm): the build and check scripts, the internal `extract` skill (used by COdesign only, not delivered), skill instructions, review rubric base and tile builder app. Each client kit pins a version in `package.json`.
- **Client repo** holds only brand data, templates, tile builder config and any client-specific rule overrides.
- **Upgrades:** we release new package versions with release notes. Upgrading a client kit is a version bump, a run of the evals and a `CHANGELOG.md` entry, which fits naturally into a retainer.

## Build order

1. Template repo skeleton and shared package setup: `AGENTS.md`, README routing, `brand/` files with fill-in prompts, `assets/` naming rules, `facts.json` schema, `setup/conflicts.md`, `CHANGELOG.md`
2. Upload intake (phase 1): intake screen, zip popup with keep / drop, mapping review, plus the `extract` skill, Figma import and client workshop questionnaire; tried first on Palmal Group's final assets
3. Token pipeline: JSON to CSS, Tailwind, TS and Figma variables, plus the Figma MCP sync step
4. Facts generator, copy checker with test fixtures, review rubric and the first `evals/cases/`
5. Make and review AI skills, tested on the Palmal Group brand against the eval cases
6. Brand site with the copy check page and "For AI" setup guides
7. Template format and social tile builder, built last because it depends on everything above
8. COdesign's own kit, published publicly as our sales demo
9. Drive connector (phase 2): folder picking and scheduled watching with approval

## Delivery and next steps

The recommended default is a private Git repo for each client plus a private hosted brand site built from the same markdown (see [What clients see](#what-clients-see)). Most of the client's team never opens the repo, so the site is what makes the kit usable for them. Our own kit would be public as a showcase.

**Pilot client:** Palmal Group. Their kit will be the first one built from the template.

**Packaging as a service**

Each tier needs the one before it.

| Tier           | Includes                                                                                          | Review skill checks                         |
| -------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Base kit       | `AGENTS.md`, brand files, facts, tokens, components, templates, make and review skills, evals     | Visual rules, facts, names, template limits |
| + Voice        | `voice.md`, copy rules, copy checker                                                              | Adds tone, banned words, CTA wording        |
| + Custom tools | Social tile builder and other client-specific tools (requires + Voice for export blocking)        | Same as + Voice                             |

**Open questions**

- Confirm delivery format: private repo + hosted brand site (recommended), or repo only?
- Pricing for each tier, and whether the base kit is bundled into every project
- Should Voice be part of the base kit? It would make the review skill complete out of the box, but removes an upsell
- Scope of the Palmal Group pilot: which brands and which tools
- Who maintains kits after handoff: client or COdesign retainer
- Do we offer React components, and at what price?
- Confirm Satori for the tile builder once the first social templates are designed
