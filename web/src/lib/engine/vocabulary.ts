/**
 * PromptPro V4 Engine — Precise Vocabulary Hints (No Model Call)
 *
 * "Make it realistic" tells a model almost nothing; "procedural noise, normal and
 * roughness maps" tells it what to do. When a prompt asks for a vague quality in a
 * recognizable field, this module offers the compiler a few established terms.
 *
 * Hints are suggestions, not requirements. They name techniques only — never
 * products, libraries, or numbers — so they cannot trip the invention validators.
 * Both the field AND the vague quality must match, which keeps ordinary prompts
 * free of jargon and adds no tokens to them.
 */

export interface VocabularyHint {
  field: string;
  quality: string;
  terms: readonly string[];
}

interface FieldRule {
  field: string;
  detect: RegExp;
  /** The user has already named the exact thing, so hints would only distract */
  skip?: RegExp;
  qualities: ReadonlyArray<{
    quality: string;
    detect: RegExp;
    terms: readonly string[];
  }>;
}

export const MAX_VOCABULARY_HINTS = 2;

export const FIELD_RULES: readonly FieldRule[] = [
  {
    field: "3D and real-time graphics",
    detect:
      /\b(3d|three\.?js|blender|unity|unreal|webgl|webgpu|shaders?|game|render(?:ing|ed)?|meshe?s?|terrain)\b/i,
    qualities: [
      {
        quality: "realistic water",
        detect: /\b(water|ocean|sea|waves?)\b/i,
        terms: ["Gerstner waves", "Fresnel reflections", "depth-based absorption", "shoreline foam"],
      },
      {
        quality: "destruction or physics",
        detect: /\b(destr(?:oy|uction)\w*|break(?:s|ing)?|shatter\w*|explo(?:de|sion)\w*|physics)\b/i,
        terms: ["rigid-body dynamics", "Voronoi fracture", "constraint solving", "collision proxies"],
      },
      {
        quality: "realistic surfaces",
        detect: /\b(realistic|realism|lifelike|photo-?real\w*|look(?:s|ing)? real)\b/i,
        terms: ["physically based materials", "normal and roughness maps", "procedural noise", "subsurface scattering", "ambient occlusion"],
      },
      {
        quality: "natural character movement",
        detect: /\b(natural|smooth|fluid|believable)\b.*\b(movement|walk\w*|motion|animation)\b/i,
        terms: ["inverse kinematics", "animation blending", "root motion", "secondary motion"],
      },
      {
        quality: "atmosphere and lighting",
        detect: /\b(atmospher\w+|moody|cinematic|epic|dramatic|lighting)\b/i,
        terms: ["image-based lighting", "volumetric fog", "tone mapping", "rim light"],
      },
    ],
  },
  {
    field: "charts and diagrams",
    detect:
      /\b(charts?|graphs?|visuali[sz]\w*|diagrams?|infographics?|plot (?:my|the|this|these) (?:data|numbers|results|sales))\b/i,
    skip: /\b(?:(?:bar|column|line|pie|area|radar|spider|bubble|donut|gantt|knowledge) (?:charts?|graphs?)|histograms?|scatter|tree ?maps?|heat ?maps?|flow ?charts?|mind ?maps?|sequence diagrams?)\b/i,
    qualities: [
      {
        quality: "change over time",
        detect: /\b(over time|trends?|monthly|yearly|weekly|daily|per (?:day|week|month|year)|growth)\b/i,
        terms: ["line chart with markers", "smoothed trend line", "stacked area chart for several series"],
      },
      {
        quality: "parts of a whole",
        detect: /\b(shares?|proportions?|percent\w*|breakdown|broken down|composition|made up of)\b/i,
        terms: ["stacked bar chart", "treemap for nested categories", "pie chart for a few parts"],
      },
      {
        quality: "spread of values",
        detect: /\b(distribut\w+|spread|how (?:common|often)|frequenc\w+)\b/i,
        terms: ["histogram", "box plot"],
      },
      {
        quality: "relationship between measures",
        detect: /\b(correlat\w+|relationships?|affects?|depends? on)\b/i,
        terms: ["scatter plot", "fitted trend line"],
      },
      {
        quality: "comparison",
        detect: /\b(compar\w+|versus|vs|rank\w*|differences?)\b/i,
        terms: ["horizontal bar chart sorted by value", "grouped bar chart", "radar chart for several measures"],
      },
      {
        quality: "process or structure",
        detect: /\b(process|workflow|steps|decisions?|hierarch\w+|connect\w*|ideas|brainstorm\w*)\b/i,
        terms: ["flowchart with decision points", "node-link diagram", "mind map"],
      },
    ],
  },
  {
    field: "interface design",
    detect:
      /\b(ui|ux|website|web ?page|web ?site|landing page|css|html|front-?end|dashboard|component|button|navbar|modal|app screen|login page|sign-?up page)\b/i,
    qualities: [
      {
        quality: "glass effect",
        detect: /\b(glass\w*|frosted|translucent|blurr?y?)\b/i,
        terms: ["backdrop blur", "edge refraction", "specular highlight", "layered translucency"],
      },
      {
        quality: "content that opens and closes",
        detect: /\b(expand\w*|collaps\w*|fold\w*|(?:show|hide) (?:and|or) (?:show|hide)|faqs?)\b/i,
        terms: ["accordion", "disclosure toggle"],
      },
      {
        quality: "secondary actions",
        detect: /\b(three[- ]dots?|more (?:options|actions)|hidden (?:menu|options|actions))\b/i,
        terms: ["meatballs menu", "dropdown menu", "visible primary action"],
      },
      {
        quality: "messages on top of the page",
        detect: /\b(pop-?ups?|overlays?|alerts?|notifications?)\b/i,
        terms: ["modal dialog for decisions", "toast for status messages", "inline validation message"],
      },
      {
        quality: "long lists",
        detect: /\b(long lists?|(?:lots of|many|thousands of) (?:items|products|results|rows|posts))\b/i,
        terms: ["pagination", "filter chips", "search with autocomplete", "skeleton loading state"],
      },
      {
        quality: "finding the way",
        detect: /\b(navigat\w+|get(?:ting)? lost|find (?:things|pages|their way))\b/i,
        terms: ["breadcrumb trail", "persistent sidebar", "tabs for related views", "current-page indicator"],
      },
      {
        quality: "smooth motion",
        detect: /\b(smooth\w*|animat\w+|fluid|lively|satisfying|micro-?interactions?)\b/i,
        terms: ["spring easing", "staggered entrance", "interruptible transitions", "reduced-motion fallback"],
      },
      {
        quality: "polished look",
        detect: /\b(modern|clean|beautiful|sleek|premium|professional|nice|stunning|polished|better[- ]looking)\b/i,
        terms: ["clear visual hierarchy", "consistent spacing scale", "restrained type scale", "accessible contrast"],
      },
      {
        quality: "lively colours",
        detect: /\b(warm|energetic|vibrant|colou?rful|neon|sunset)\b/i,
        terms: ["analogous palette", "complementary accent colour", "saturated gradient"],
      },
      {
        quality: "calm colours",
        detect: /\b(calm\w*|soothing|relax\w+|earthy|organic|pastel)\b/i,
        terms: ["muted palette", "low-saturation tints", "earth tones"],
      },
      {
        quality: "dark look",
        detect: /\b(dark (?:mode|theme|look|design)|luxur\w+)\b/i,
        terms: ["near-black surfaces", "monochromatic palette", "restrained accent colour", "lighter raised layers"],
      },
      {
        quality: "adapts to screens",
        detect: /\b(responsive|mobile[- ]friendly|every (?:screen|device)|all (?:screens|devices))\b/i,
        terms: ["fluid type", "container queries", "content-driven breakpoints", "touch-size targets"],
      },
    ],
  },
  {
    field: "photography and image generation",
    detect:
      /\b(photo(?:graph\w*)?|image|picture|portrait|midjourney|stable diffusion|illustration|thumbnail)\b/i,
    qualities: [
      {
        quality: "cinematic look",
        detect: /\b(cinematic|dramatic|moody|epic|film-?like)\b/i,
        terms: ["low-key lighting", "rim light", "shallow depth of field", "colour grading"],
      },
      {
        quality: "realistic look",
        detect: /\b(realistic|realism|lifelike|natural|photo-?real\w*)\b/i,
        terms: ["natural skin texture", "soft directional light", "lens falloff", "fine film grain"],
      },
    ],
  },
  {
    field: "backend engineering",
    detect:
      /\b(api|backend|back-?end|server|database|sql|quer(?:y|ies)|endpoint|micro-?services?|queue|web ?hook)\b/i,
    qualities: [
      {
        quality: "speed",
        detect: /\b(fast(?:er)?|slow|speed\w*|performan\w+|optimi[sz]e\w*|laggy)\b/i,
        terms: ["query plan analysis", "covering indexes", "repeated query elimination", "tail latency"],
      },
      {
        quality: "scale",
        detect: /\b(scal(?:e|es|able|ability)|high traffic|lots of users|many users)\b/i,
        terms: ["stateless handlers", "connection pooling", "backpressure", "idempotent writes"],
      },
      {
        quality: "security",
        detect: /\b(secure\w*|security|safe(?:r|ly)?|hack\w*)\b/i,
        terms: ["input validation at the boundary", "parameterised queries", "least privilege", "object-level authorization"],
      },
      {
        quality: "reliability",
        detect: /\b(reliab\w+|robust|resilient|stable|never (?:fail|crash)\w*)\b/i,
        terms: ["timeouts", "retries with jittered backoff", "idempotency keys", "graceful degradation"],
      },
    ],
  },
  {
    field: "data extraction",
    detect: /\b(extract\w*|classify\w*|categori[sz]\w*)\b/i,
    qualities: [
      {
        quality: "consistent structured output",
        detect: /\b(json|csv|xml|tables?|spreadsheets?|columns?|fields?|structured)\b/i,
        terms: ["named output fields", "permitted values for each field", "explicit marker for missing values"],
      },
    ],
  },
  {
    field: "machine learning",
    detect:
      /\b(machine learning|ml model|neural net\w*|classif\w+|regression model|train(?:ing)? (?:a |the )?model|dataset)\b/i,
    qualities: [
      {
        quality: "accuracy",
        detect: /\b(accura\w+|better|improve\w*|precise|good results)\b/i,
        terms: ["simple baseline", "stratified cross-validation", "data-leakage check", "class-imbalance handling", "error analysis"],
      },
    ],
  },
  {
    field: "writing",
    detect:
      /\b(essay|blog|article|story|speech|newsletter|caption|cover letter|script|copy(?:writing)?)\b/i,
    qualities: [
      {
        quality: "engaging prose",
        detect: /\b(engaging|interesting|catchy|compelling|captivating|less boring|flows?)\b/i,
        terms: ["concrete opening hook", "active voice", "specific detail over abstraction", "varied sentence length"],
      },
      {
        quality: "persuasive argument",
        detect: /\b(persua\w+|convinc\w+|argumentative)\b/i,
        terms: ["clear central claim", "evidence for each point", "answered counterargument"],
      },
    ],
  },
];

/**
 * Things people describe because they do not know the name. The description is
 * specific enough on its own, so no field match is needed.
 */
const NAME_RULES: ReadonlyArray<{ name: string; detect: RegExp }> = [
  {
    name: "bottom sheet",
    detect: /\b(pop-?up|panel|menu|window|card|box|drawer)\b[^.\n]{0,40}\bfrom the bottom\b/i,
  },
  {
    name: "hit area",
    detect:
      /\b(button|icon|link|checkbox|toggle|control)s?\b[^.\n]{0,40}\b(easier|hard(?:er)?|difficult|tricky)\s+to\s+(tap|click|press)\b|\b(easier|hard(?:er)?|difficult|tricky)\s+to\s+(tap|click|press)\b[^.\n]{0,40}\b(button|icon|link|checkbox|toggle|control)s?\b/i,
  },
  {
    name: "toast notification",
    detect: /\b(message|notification|pop-?up|alert)\b[^.\n]{0,40}\b(disappears?|fades? (?:away|out)|goes away)\b/i,
  },
  {
    name: "skeleton loading state",
    detect: /\b(gr[ae]y|blank|placeholder)\s+(boxes|shapes|blocks|bars|lines)\b[^.\n]{0,40}\bload(?:s|ing)?\b/i,
  },
  {
    name: "sticky header",
    detect:
      /\b(header|menu|nav\w*|top bar)\b[^.\n]{0,40}\b(stays?|stuck|visible|fixed)\b[^.\n]{0,40}\bscroll\w*/i,
  },
  {
    name: "infinite scroll",
    detect: /\b(load|show)(?:s|ing)?\s+more\b[^.\n]{0,40}\bscroll\w*/i,
  },
];

/** Prompts that ask for plain language must not receive jargon. */
const PLAIN_LANGUAGE =
  /\b(simple (?:words|terms|language)|plain (?:english|language)|beginners?|eli5|like i'?m (?:five|5)|non-?technical|no jargon|for (?:a )?(?:kids?|child(?:ren)?))\b/i;

export function findVocabularyHints(protectedText: string): VocabularyHint[] {
  if (!protectedText || PLAIN_LANGUAGE.test(protectedText)) return [];
  const hints: VocabularyHint[] = [];
  const lower = protectedText.toLowerCase();
  for (const { name, detect } of NAME_RULES) {
    if (lower.includes(name) || !detect.test(protectedText)) continue;
    hints.push({ field: "interface design", quality: "standard name for what is described", terms: [name] });
    if (hints.length >= MAX_VOCABULARY_HINTS) return hints;
  }
  for (const rule of FIELD_RULES) {
    if (!rule.detect.test(protectedText) || rule.skip?.test(protectedText)) continue;
    for (const q of rule.qualities) {
      if (!q.detect.test(protectedText)) continue;
      hints.push({ field: rule.field, quality: q.quality, terms: q.terms });
      if (hints.length >= MAX_VOCABULARY_HINTS) return hints;
    }
  }
  return hints;
}

/** Prompt lines for the compiler, or [] when nothing matched. */
export function formatVocabularyHints(protectedText: string): string[] {
  const hints = findVocabularyHints(protectedText);
  if (hints.length === 0) return [];
  return [
    "PRECISE TERMS (optional): use only those that express what the user already asked for. Skip any that would change the intent or that the user has already covered.",
    ...hints.map((h) => `- ${h.quality} (${h.field}): ${h.terms.join(", ")}`),
  ];
}
