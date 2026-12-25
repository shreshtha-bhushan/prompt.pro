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
    ],
  },
];

/** Prompts that ask for plain language must not receive jargon. */
const PLAIN_LANGUAGE =
  /\b(simple (?:words|terms|language)|plain (?:english|language)|beginners?|eli5|like i'?m (?:five|5)|non-?technical|no jargon|for (?:a )?(?:kids?|child(?:ren)?))\b/i;

export function findVocabularyHints(protectedText: string): VocabularyHint[] {
  if (!protectedText || PLAIN_LANGUAGE.test(protectedText)) return [];
  const hints: VocabularyHint[] = [];
  for (const rule of FIELD_RULES) {
    if (!rule.detect.test(protectedText)) continue;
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
