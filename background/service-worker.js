/**
 * PromptPro — Background Service Worker (Phase 1)
 * 
 * Advanced prompt optimization engine with:
 * - 5-component structured rewriting (ROLE, TASK, CONTEXT, FORMAT, CONSTRAINTS)
 * - 6 tone presets (professional, casual, academic, creative, technical, direct)
 * - Multi-dimensional scoring (clarity, specificity, structure, intent)
 * 
 * ZERO network calls for local optimization. ZERO external dependencies.
 * PostHog analytics uses the lightweight HTTP transport in analytics.js.
 */

// ── Analytics (MV3-safe lightweight PostHog HTTP transport) ─────────────────
// Inline the analytics module functions to avoid importScripts() CSP issues.
// Each service worker context initializes its own analytics instance.

const _POSTHOG_KEY_SW = 'phc_q3ax276fidL5wqRAE3ub48D2b7iSdVLVNeDLcY3TgATR';
const _POSTHOG_HOST_SW = 'https://app.promptpro.one/ingest';
const _SW_VERSION = chrome.runtime.getManifest().version;

let _sw_distinctId = null;
let _sw_anonId = null;
let _sw_optedOut = false;
let _sw_initPromise = null;

function _swUuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function _swStripContent(props) {
  if (!props || typeof props !== 'object') return {};
  const safe = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'string' && v.length > 200) continue;
    safe[k] = v;
  }
  return safe;
}

async function _swSend(eventName, properties) {
  await swInitAnalytics();
  if (!_POSTHOG_KEY_SW || _POSTHOG_KEY_SW === 'phc_placeholder' || _sw_optedOut) return;
  const distinctId = _sw_distinctId || _sw_anonId || 'anonymous';
  const payload = {
    api_key: _POSTHOG_KEY_SW,
    batch: [{
      event: eventName,
      distinct_id: distinctId,
      timestamp: new Date().toISOString(),
      properties: {
        $lib: 'promptpro-extension-sw',
        $lib_version: _SW_VERSION,
        extension_version: _SW_VERSION,
        ..._swStripContent(properties || {}),
      },
    }],
  };
  try {
    const endpoint = _POSTHOG_HOST_SW.replace(/\/+$/, '') + '/batch/';
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch (_e) {}
}

async function swInitAnalytics() {
  if (_sw_initPromise) return _sw_initPromise;
  _sw_initPromise = (async () => {
    try {
      const stored = await new Promise((resolve) =>
        chrome.storage.local.get(['pp_anon_id', 'pp_analytics_opt_out', 'authSession'], resolve)
      );
      _sw_optedOut = stored.pp_analytics_opt_out === true;
      _sw_anonId = stored.pp_anon_id || _swUuid();
      if (!stored.pp_anon_id) {
        chrome.storage.local.set({ pp_anon_id: _sw_anonId });
      }
      // Hydrate authenticated user identity on worker wakeup
      if (stored.authSession?.user?.id) {
        _sw_distinctId = stored.authSession.user.id;
      }
    } catch (_e) {
      _sw_anonId = _swUuid();
    }
  })();
  return _sw_initPromise;
}

async function swIdentifyUser(clerkUserId, properties) {
  await swInitAnalytics();
  if (!clerkUserId || _sw_optedOut || _POSTHOG_KEY_SW === 'phc_placeholder') return;
  _sw_distinctId = clerkUserId;
  const payload = {
    api_key: _POSTHOG_KEY_SW,
    batch: [{
      event: '$identify',
      distinct_id: clerkUserId,
      timestamp: new Date().toISOString(),
      properties: {
        $anon_distinct_id: _sw_anonId || clerkUserId,
        $lib: 'promptpro-extension-sw',
        $lib_version: _SW_VERSION,
        ..._swStripContent(properties || {}),
      },
    }],
  };
  try {
    const endpoint = _POSTHOG_HOST_SW.replace(/\/+$/, '') + '/batch/';
    await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true });
  } catch (_e) {}
}

function swTrack(eventName, properties) { _swSend(eventName, properties); }

// Initialize analytics and hydrate identity when service worker starts
swInitAnalytics();

// Reactively keep analytics opt-out preference and user identity in sync with storage
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.pp_analytics_opt_out) {
      _sw_optedOut = changes.pp_analytics_opt_out.newValue === true;
    }
    if (changes.authSession) {
      _sw_distinctId = changes.authSession.newValue?.user?.id || null;
    }
  }
});


// ═══════════════════════════════════════════════════════════════
// PROMPT ANALYZER — Decompose raw prompt into components
// ═══════════════════════════════════════════════════════════════

const ANALYSIS_PATTERNS = {
  hasRole: /^(you are|act as|as a|pretend|imagine you're|your role|you're a)/im,
  hasContext: /(context|background|given that|considering|based on|regarding|about|in the context of)/i,
  hasFormat: /(format|bullet|list|table|step|structured|markdown|json|code|paragraph|heading|number)/i,
  hasConstraints: /(don't|avoid|must|limit|only|do not|never|within|at most|at least|no more|keep it|maximum|minimum|restrict|exclude)/i,
  hasExamples: /(example|e\.g\.|for instance|such as|like this|here's|sample|demo|illustration)/i,
  hasQuestion: /\?/,
  hasNumbers: /\b\d+\b/,
  isCodeRelated: /(code|function|class|api|debug|error|bug|implement|refactor|algorithm|syntax|compile|runtime|variable|method|script)/i,
  isWriting: /(write|essay|article|blog|story|email|letter|summary|review|report|paragraph|content|copy|draft)/i,
  isAnalysis: /(analyze|compare|evaluate|assess|review|critique|explain|break down|pros and cons|advantages|difference)/i,
  isCreative: /(creative|brainstorm|idea|imagine|design|invent|generate|suggest|come up with|think of)/i,
};

function analyzePrompt(text) {
  const t = text.trim();
  const lower = t.toLowerCase();

  return {
    text: t,
    length: t.length,
    lineCount: t.split('\n').length,
    sentenceCount: t.split(/[.!?]+/).filter(s => s.trim().length > 0).length,
    wordCount: t.split(/\s+/).filter(w => w.length > 0).length,
    hasRole: ANALYSIS_PATTERNS.hasRole.test(t),
    hasContext: ANALYSIS_PATTERNS.hasContext.test(t),
    hasFormat: ANALYSIS_PATTERNS.hasFormat.test(t),
    hasConstraints: ANALYSIS_PATTERNS.hasConstraints.test(t),
    hasExamples: ANALYSIS_PATTERNS.hasExamples.test(t),
    hasQuestion: ANALYSIS_PATTERNS.hasQuestion.test(t),
    hasNumbers: ANALYSIS_PATTERNS.hasNumbers.test(t),
    isCodeRelated: ANALYSIS_PATTERNS.isCodeRelated.test(lower),
    isWriting: ANALYSIS_PATTERNS.isWriting.test(lower),
    isAnalysis: ANALYSIS_PATTERNS.isAnalysis.test(lower),
    isCreative: ANALYSIS_PATTERNS.isCreative.test(lower),
  };
}

// ═══════════════════════════════════════════════════════════════
// ROLE INFERENCE — Determine the best expert persona
// ═══════════════════════════════════════════════════════════════

function inferRole(analysis) {
  if (analysis.hasRole) return null; // User already specified a role

  if (analysis.isCodeRelated) {
    return 'You are a senior software engineer with deep expertise in writing clean, efficient, and well-documented code.';
  }
  if (analysis.isWriting) {
    return 'You are an expert writer and editor skilled at producing clear, engaging, and well-structured content.';
  }
  if (analysis.isAnalysis) {
    return 'You are a thorough analytical thinker who excels at breaking down complex topics and providing balanced evaluations.';
  }
  if (analysis.isCreative) {
    return 'You are a highly creative thinker who generates original, diverse, and actionable ideas.';
  }

  return 'You are a knowledgeable and precise expert assistant.';
}

// ═══════════════════════════════════════════════════════════════
// TASK CLARIFICATION — Sharpen the core ask
// ═══════════════════════════════════════════════════════════════

function clarifyTask(analysis) {
  const { text } = analysis;

  // If prompt is already well-structured (3+ sentences), return as-is
  if (analysis.sentenceCount >= 3 && analysis.wordCount > 30) {
    return text;
  }

  // For very short prompts, wrap with explicit task framing
  if (analysis.wordCount < 10) {
    return `Provide a comprehensive and detailed response to the following:\n\n${text}`;
  }

  return text;
}

// ═══════════════════════════════════════════════════════════════
// FORMAT INFERENCE — Add output structure hints
// ═══════════════════════════════════════════════════════════════

function inferFormat(analysis) {
  if (analysis.hasFormat) return null; // User already specified format

  if (analysis.isCodeRelated) {
    return 'Provide your response with code blocks, inline comments, and a brief explanation of the approach.';
  }
  if (analysis.isAnalysis) {
    return 'Structure your response with clear sections, use comparisons where relevant, and end with a concise summary.';
  }
  if (analysis.isWriting) {
    return 'Organize your response with clear paragraphs and logical flow.';
  }
  if (analysis.isCreative) {
    return 'Present ideas as a numbered list with a brief description for each.';
  }
  if (analysis.wordCount < 15) {
    return 'Provide a well-structured, clear, and comprehensive response.';
  }

  return null;
}

// ═══════════════════════════════════════════════════════════════
// CONSTRAINTS INFERENCE — Add quality boundaries
// ═══════════════════════════════════════════════════════════════

function inferConstraints(analysis) {
  if (analysis.hasConstraints) return null;

  const constraints = [];

  if (analysis.isCodeRelated) {
    constraints.push('Follow best practices and include error handling where appropriate.');
  }

  if (!analysis.hasExamples && analysis.wordCount > 10) {
    constraints.push('Include a concrete example where it aids understanding.');
  }

  constraints.push('Be specific and provide actionable details rather than vague generalities.');

  return constraints.length > 0 ? constraints.join(' ') : null;
}

// ═══════════════════════════════════════════════════════════════
// REWRITE STRATEGIES — 3 strategies using 5-component model
// ═══════════════════════════════════════════════════════════════

const REWRITE_STRATEGIES = {

  /**
   * Enhance: Full 5-component decomposition.
   * ROLE → TASK → CONTEXT(preserved) → FORMAT → CONSTRAINTS
   */
  enhance(text) {
    let activeText = text;
    let extractedRole = null;

    // Extract user custom role if present
    const sentences = text.split(/(?<=[.!?])\s+/);
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i].trim();
      if (ANALYSIS_PATTERNS.hasRole.test(s)) {
        extractedRole = s;
        // Re-join remaining sentences as the core text
        activeText = sentences.filter((_, idx) => idx !== i).join(' ');
        break;
      }
    }

    const analysis = analyzePrompt(activeText);
    const parts = [];

    // 1. ROLE (use extracted user role, or infer one if user didn't specify one)
    if (extractedRole) {
      parts.push(extractedRole);
    } else {
      const inferred = inferRole(analysis);
      if (inferred) parts.push(inferred);
    }

    // 2. TASK (clarified core prompt using remaining activeText)
    parts.push(clarifyTask(analysis));

    // 3. CONTEXT — already embedded in the user's text, we don't fabricate

    // 4. FORMAT
    const format = inferFormat(analysis);
    if (format) parts.push(format);

    // 5. CONSTRAINTS
    const constraints = inferConstraints(analysis);
    if (constraints) parts.push(constraints);

    return parts.join('\n\n');
  },

  /**
   * Elaborate: Add chain-of-thought + reasoning scaffold.
   */
  elaborate(text) {
    let activeText = text;
    let extractedRole = null;

    // Extract user custom role if present
    const sentences = text.split(/(?<=[.!?])\s+/);
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i].trim();
      if (ANALYSIS_PATTERNS.hasRole.test(s)) {
        extractedRole = s;
        activeText = sentences.filter((_, idx) => idx !== i).join(' ');
        break;
      }
    }

    const analysis = analyzePrompt(activeText);
    const parts = [];

    if (extractedRole) {
      parts.push(extractedRole);
    } else {
      const role = inferRole(analysis);
      if (role) parts.push(role);
    }

    parts.push(analysis.text);

    parts.push(
      'Please think through this systematically:\n' +
      '1. Begin by identifying the core question or problem.\n' +
      '2. Analyze it from multiple angles or perspectives.\n' +
      '3. Provide detailed reasoning with supporting evidence or examples.\n' +
      '4. Address potential counterarguments or edge cases.\n' +
      '5. Conclude with a clear, actionable summary.'
    );

    return parts.join('\n\n');
  },

  /**
   * Concise: Strip fluff, add focus constraints.
   */
  concise(text) {
    const analysis = analyzePrompt(text);
    const parts = [];

    // No role for concise — keep it tight
    parts.push(analysis.text);

    parts.push(
      'Be concise and direct:\n' +
      '• Lead with the answer or key point.\n' +
      '• Use bullet points for multiple items.\n' +
      '• Omit preamble, filler, and unnecessary qualifications.\n' +
      '• Keep total response under 200 words unless complexity demands more.'
    );

    return parts.join('\n\n');
  }
};
REWRITE_STRATEGIES.cot = REWRITE_STRATEGIES.elaborate;

// ═══════════════════════════════════════════════════════════════
// TONE PRESETS — Post-processing transformations
// ═══════════════════════════════════════════════════════════════

const TONE_PRESETS = {

  professional(text) {
    return text + '\n\nUse a professional, business-appropriate tone throughout. Maintain clarity and precision.';
  },

  casual(text) {
    return text + '\n\nUse a friendly, conversational tone. Explain things as if talking to a curious friend.';
  },

  academic(text) {
    return text + '\n\nUse a formal academic tone. Be rigorous and precise. Cite relevant concepts or frameworks where applicable.';
  },

  creative(text) {
    return text + '\n\nBe imaginative and original. Use vivid language, metaphors, and unexpected angles to make the response engaging.';
  },

  technical(text) {
    return text + '\n\nUse precise technical terminology. Assume the reader has domain expertise. Prioritize accuracy and depth over simplicity.';
  },

  direct(text) {
    return text + '\n\nBe extremely direct. No hedging, no caveats, no filler. State facts and opinions plainly.';
  },

  humorous(text) {
    return text + '\n\nUse a light, witty tone with tasteful humor. Keep jokes secondary to clarity.';
  },

  formal(text) {
    return text + '\n\nUse a formal register: precise wording, complete sentences, and respectful phrasing.';
  }
};

// ═══════════════════════════════════════════════════════════════
// MULTI-DIMENSIONAL SCORING (4 axes × 25 points = 100)
// ═══════════════════════════════════════════════════════════════

/**
 * Score prompt clarity (0-25).
 * Measures: sentence completeness, question presence, low ambiguity.
 */
function scoreClarity(text, analysis) {
  let score = 0;

  // Has at least one complete sentence
  if (analysis.sentenceCount >= 1) score += 5;
  if (analysis.sentenceCount >= 2) score += 3;

  // Reasonable length (not too short, not too long)
  if (analysis.wordCount >= 5) score += 3;
  if (analysis.wordCount >= 15) score += 2;
  if (analysis.wordCount >= 30) score += 2;

  // Has clear question or imperative
  if (analysis.hasQuestion) score += 4;
  if (/^(explain|describe|list|create|write|build|design|compare|analyze|help|show|tell)/im.test(text)) score += 3;

  // Low ambiguity markers (absence of vague words)
  const vagueWords = (text.match(/\b(stuff|things|something|somehow|whatever|etc|kind of|sort of)\b/gi) || []).length;
  if (vagueWords === 0) score += 3;

  return Math.min(score, 25);
}

/**
 * Score prompt specificity (0-25).
 * Measures: numbers, proper nouns, concrete details, domain terms.
 */
function scoreSpecificity(text, analysis) {
  let score = 0;

  // Contains numbers or quantities
  if (analysis.hasNumbers) score += 4;

  // Contains proper nouns (capitalized words not at start of sentence)
  const properNouns = (text.match(/(?<=[.!?\s])[A-Z][a-z]{2,}/g) || []).length;
  if (properNouns >= 1) score += 3;
  if (properNouns >= 3) score += 2;

  // Contains quoted terms or specific references
  if (/["'`]/.test(text)) score += 2;

  // Domain-specific terminology
  if (analysis.isCodeRelated || analysis.isAnalysis) score += 3;

  // Has examples
  if (analysis.hasExamples) score += 5;

  // Word diversity (unique words / total words)
  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  const unique = new Set(words).size;
  const diversity = words.length > 0 ? unique / words.length : 0;
  if (diversity > 0.6) score += 3;
  if (diversity > 0.8) score += 3;

  return Math.min(score, 25);
}

/**
 * Score prompt structure (0-25).
 * Measures: format instructions, logical markers, multi-section.
 */
function scoreStructure(text, analysis) {
  let score = 0;

  // Has format instructions
  if (analysis.hasFormat) score += 6;

  // Has multiple lines (structured input)
  if (analysis.lineCount >= 2) score += 3;
  if (analysis.lineCount >= 4) score += 2;

  // Has numbered items or bullets
  if (/^\s*[\d]+[.)]\s/m.test(text) || /^\s*[-*•]\s/m.test(text)) score += 4;

  // Has logical flow markers
  if (/\b(first|then|next|finally|also|additionally|moreover|however|specifically)\b/i.test(text)) score += 3;

  // Has section breaks or clear delineation
  if (/\n\n/.test(text)) score += 2;

  // Prompt length suggests thoughtful structure
  if (analysis.wordCount > 50) score += 3;
  if (analysis.wordCount > 100) score += 2;

  return Math.min(score, 25);
}

/**
 * Score prompt intent (0-25).
 * Measures: role assignment, constraints, output spec, context setting.
 */
function scoreIntent(text, analysis) {
  let score = 0;

  // Has explicit role assignment
  if (analysis.hasRole) score += 6;

  // Has constraints or boundaries
  if (analysis.hasConstraints) score += 5;

  // Has context or background setting
  if (analysis.hasContext) score += 4;

  // Has output specification
  if (/\b(output|result|response|answer|return|give me|provide|deliver|produce)\b/i.test(text)) score += 3;

  // Has scope definition
  if (/\b(focus on|specifically|in particular|regarding|about|concerning)\b/i.test(text)) score += 3;

  // Has success criteria
  if (/\b(should|must|need to|important|critical|essential|key|required)\b/i.test(text)) score += 2;

  // Has audience specification
  if (/\b(for a|audience|reader|beginner|expert|team|developer|student|manager)\b/i.test(text)) score += 2;

  return Math.min(score, 25);
}

/**
 * Full multi-dimensional score.
 * Returns total (0-100) plus per-axis breakdown.
 */
function scorePrompt(text) {
  if (!text || typeof text !== 'string') {
    return { total: 0, clarity: 0, specificity: 0, structure: 0, intent: 0 };
  }

  const analysis = analyzePrompt(text);
  const clarity = scoreClarity(text, analysis);
  const specificity = scoreSpecificity(text, analysis);
  const structure = scoreStructure(text, analysis);
  const intent = scoreIntent(text, analysis);

  return {
    total: clarity + specificity + structure + intent,
    clarity,
    specificity,
    structure,
    intent
  };
}

// ═══════════════════════════════════════════════════════════════
// INTELLIGENCE LAYER: MEMORY & PROFILING (Phase 3)
// ═══════════════════════════════════════════════════════════════

const IntelligenceMemory = {
  async getSession() {
    if (!chrome.storage.session) return null; // Safety fallback
    const data = await chrome.storage.session.get(['activeSession']);
    return data.activeSession || {
      sessionId: `sess_${Date.now()}`,
      promptCount: 0,
      recentTopics: [],
      currentIntent: null
    };
  },

  async updateSession(promptData) {
    if (!chrome.storage.session) return null;
    const session = await this.getSession();
    session.promptCount += 1;
    await chrome.storage.session.set({ activeSession: session });
    return session;
  },

  async getProfile() {
    const data = await chrome.storage.local.get(['userProfile']);
    return data.userProfile || {
      preferences: {
        dominantTone: null,
        favoredFormat: null
      },
      adaptiveWeights: {
        brevity_modifier: 0.5,
        detail_modifier: 0.5
      },
      acceptedSuggestions: {}
    };
  },

  async registerAction(actionType, value, weightDelta = 0.1) {
    const profile = await this.getProfile();
    
    if (actionType === 'tone_accept') {
      profile.preferences.dominantTone = value;
      profile.acceptedSuggestions[`tone:${value}`] = (profile.acceptedSuggestions[`tone:${value}`] || 0) + 1;
    } else if (actionType === 'strategy_accept') {
      // V3: Track strategy usage for recommendation
      profile.preferences.dominantStrategy = value;
      profile.acceptedSuggestions[`strategy:${value}`] = (profile.acceptedSuggestions[`strategy:${value}`] || 0) + 1;
    } else if (actionType === 'suggestion_click') {
      profile.acceptedSuggestions[value] = (profile.acceptedSuggestions[value] || 0) + 1;
    }
    
    await chrome.storage.local.set({ userProfile: profile });
  },

  /**
   * V3: Get recommended tone/strategy from historical usage.
   * Returns the most-used tone and strategy based on acceptedSuggestions counts.
   * Used as the lowest-priority fallback in the style resolution chain.
   */
  async getRecommendation() {
    const profile = await this.getProfile();
    const suggestions = profile.acceptedSuggestions || {};

    let bestTone = profile.preferences.dominantTone || null;
    let bestStrategy = profile.preferences.dominantStrategy || null;

    // Re-derive from raw counts in case dominantTone/Strategy fell out of sync
    let maxToneCount = 0;
    let maxStrategyCount = 0;
    for (const [key, count] of Object.entries(suggestions)) {
      if (key.startsWith('tone:')) {
        const t = key.slice(5);
        if (count > maxToneCount) { maxToneCount = count; bestTone = t; }
      } else if (key.startsWith('strategy:')) {
        const s = key.slice(9);
        if (count > maxStrategyCount) { maxStrategyCount = count; bestStrategy = s; }
      }
    }

    return {
      recommendedTone: bestTone,
      recommendedStrategy: bestStrategy || 'enhance'
    };
  }
};

// ═══════════════════════════════════════════════════════════════
// V3: AUTOMATIC STYLE DETECTION ENGINE
// Detects writing style from lexical cues. Returns confidence score and signals.
// ═══════════════════════════════════════════════════════════════

const STYLE_PATTERNS = {
  academic: {
    patterns: [
      /\b(thesis|dissertation|literature review|methodology|scholarly|hypothesis|peer.reviewed|citation|academic|empirical|theoretical framework|research paper|journal|survey|meta.analysis)\b/i,
      /\b(analyze critically|critical analysis|discourse analysis|epistemology|ontology|hermeneutics|positivism|qualitative|quantitative research)\b/i
    ],
    weight: 1.2
  },
  technical: {
    patterns: [
      /\b(function|algorithm|api|debug|implement|typescript|python|javascript|runtime|codebase|refactor|deploy|microservice|database|sql|regex|endpoint|library|framework|module|class|interface|recursion)\b/i,
      /\b(time complexity|big o|memory leak|race condition|concurrency|async|await|promise|dependency injection|unit test|integration test|ci\/cd)\b/i
    ],
    weight: 1.0
  },
  creative: {
    patterns: [
      /\b(story|poem|narrative|character|scene|dialogue|plot|fiction|metaphor|prose|screenplay|novel|short story|creative writing|imagery|setting|protagonist|antagonist|arc)\b/i,
      /\b(evocative|vivid|lyrical|voice|tone of voice|write a|craft a|compose a)\b/i
    ],
    weight: 1.0
  },
  professional: {
    patterns: [
      /\b(email|client|stakeholder|proposal|executive summary|meeting|deliverable|action item|project plan|business case|roi|kpi|strategy|roadmap|quarterly|annual report|memo|briefing)\b/i,
      /\b(best practices|professional tone|corporate|enterprise|b2b|b2c|revenue|budget|forecast|milestone)\b/i
    ],
    weight: 0.9
  },
  casual: {
    patterns: [
      /\b(btw|lol|kinda|gonna|wanna|idk|fyi|ngl|tbh|omg|hey|asap|super|awesome|cool|basically|literally|stuff|thing|get the gist)\b/i,
      /[?!]{2,}|\.\.\.|\bgotta\b|\byeah\b|\bnope\b/i
    ],
    weight: 0.8
  }
};

/**
 * detectPromptStyle — V3 Automatic Style Detection Engine.
 *
 * @param {string} text  — Raw prompt text
 * @param {object} analysis  — Pre-computed analyzePrompt() result
 * @returns {{ detectedStyle: string|null, confidence: number, signals: string[] }}
 */
function detectPromptStyle(text, analysis) {
  if (!text || text.trim().length < 8) {
    return { detectedStyle: null, confidence: 0, signals: [] };
  }

  const scores = {};
  const signals = {};

  for (const [style, config] of Object.entries(STYLE_PATTERNS)) {
    let hits = 0;
    const matchedTerms = [];
    for (const pattern of config.patterns) {
      const matches = text.match(new RegExp(pattern.source, 'gi')) || [];
      hits += matches.length;
      matchedTerms.push(...matches.slice(0, 3));
    }
    scores[style] = hits * config.weight;
    signals[style] = [...new Set(matchedTerms.map(m => m.toLowerCase()))].slice(0, 5);
  }

  // Also factor in existing analysis signals
  if (analysis) {
    if (analysis.isCodeRelated) scores.technical = (scores.technical || 0) + 1.5;
    if (analysis.isWriting) scores.creative = (scores.creative || 0) + 0.5;
    if (analysis.isCreative) scores.creative = (scores.creative || 0) + 1.0;
  }

  // Find highest scoring style
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!sorted.length || sorted[0][1] === 0) {
    return { detectedStyle: null, confidence: 0, signals: [] };
  }

  const [topStyle, topScore] = sorted[0];
  const secondScore = sorted[1]?.[1] || 0;
  const totalScore = sorted.reduce((acc, [, s]) => acc + s, 0);

  // Confidence: weighted combination of absolute score and separation from second-best
  const absoluteConf = Math.min(1, topScore / 6);
  const separationConf = totalScore > 0 ? Math.min(1, (topScore - secondScore) / Math.max(1, topScore)) : 0;
  const confidence = Math.round(((absoluteConf * 0.6) + (separationConf * 0.4)) * 100) / 100;

  return {
    detectedStyle: topStyle,
    confidence,
    signals: signals[topStyle] || []
  };
}

// ═══════════════════════════════════════════════════════════════
// INTELLIGENCE LAYER: SUGGESTION ENGINE (Phase 3)
// ═══════════════════════════════════════════════════════════════

async function generateSmartSuggestions(text, analysis) {
  // Edge heuristics: extremely fast (<5ms) generation
  const suggestions = [];
  
  // 1. Format Suggestions
  if (analysis.isCodeRelated && !analysis.hasFormat) {
    suggestions.push({ id: 'fmt_code', type: 'format', text: 'Ask for code blocks' });
  } else if (analysis.isAnalysis && !analysis.hasFormat) {
    suggestions.push({ id: 'fmt_table', type: 'format', text: 'Format as table' });
  } else if (!analysis.hasFormat && analysis.wordCount > 30 && analysis.sentenceCount >= 3) {
    suggestions.push({ id: 'fmt_bullet', type: 'format', text: 'Use bullet points' });
  }

  // 2. Constraint Suggestions
  if (analysis.isCodeRelated && !analysis.hasConstraints) {
    suggestions.push({ id: 'cnst_types', type: 'constraint', text: 'Include TS types' });
  } else if (analysis.isWriting && !analysis.hasConstraints) {
    suggestions.push({ id: 'cnst_concise', type: 'constraint', text: 'Be short & concise' });
  } else if (!analysis.isCodeRelated && analysis.wordCount > 15 && !analysis.hasConstraints) {
    suggestions.push({ id: 'cnst_n_hall', type: 'constraint', text: 'No hallucinations' });
  }

  // 3. Clarity Hooks
  if (!analysis.hasRole) {
    suggestions.push({ id: 'role_expert', type: 'clarity', text: 'Assign Expert Role' });
  }

  // Profile injection will happen here later
  return suggestions.slice(0, 3);
}

// ═══════════════════════════════════════════════════════════════
// PROMPT MANAGEMENT DATABASE (Phase 4)
// ═══════════════════════════════════════════════════════════════

/** Jobs run one at a time, in order. A failed job does not stop the next one. */
function createQueue() {
  let last = Promise.resolve();
  return (job) => {
    const result = last.then(job);
    last = result.catch(() => {});
    return result;
  };
}

// Every write to promptDb and the project keys goes through here, so two of them can't
// overwrite each other. Keep network calls out: ticks and history wait on this queue.
const inStorageQueue = createQueue();

const PromptDatabase = {
  async getDB() {
    const data = await chrome.storage.local.get(['promptDb']);
    return data.promptDb || {
      history: [],
      historyLimit: 50,
      library: [
        { id: 'lib_1', title: 'Example: Senior Review', text: 'Review this code for edge cases and efficiency. Ensure it follows modern standards.', tags: ['code'] }
      ],
      contextBlocks: []
    };
  },

  /** `change` edits the database in place. Return false from it to skip the write. */
  update(change) {
    return inStorageQueue(async () => {
      const db = await this.getDB();
      if (change(db) !== false) await chrome.storage.local.set({ promptDb: db });
      return db;
    });
  },

  addHistory({ text, score, originalText, scoreBefore, site, strategy, forAccount }) {
    return updatePrompts(forAccount, (db, owner) => {
      // Prepend to history, ensure no exact consecutive duplicates
      if (db.history[0]?.text === text && db.history[0].owner === owner) return;
      db.history.unshift({
        id: `h_${Date.now()}`,
        text,
        score,
        originalText: originalText || text,
        scoreBefore: scoreBefore || 0,
        site: site || 'unknown',
        strategy: strategy || 'enhance',
        timestamp: Date.now(),
        owner
      });
      if (db.history.length > db.historyLimit) db.history.pop();
    });
  },

  saveToLibrary({ title, text, tags = [], forAccount }) {
    return updatePrompts(forAccount, (db, owner) => {
      db.library = [
        { id: `lib_${Date.now()}`, title: String(title || '').trim() || 'Untitled', text: String(text || ''), tags: Array.isArray(tags) ? tags : [], owner },
        ...(db.library || [])
      ];
    });
  },

  /** The account has this prompt now, so the popup's merge won't send it again. */
  markLibrarySynced({ id, forAccount }) {
    return updatePrompts(forAccount, (db) => { db.library = db.library.map((e) => (e.id === id ? { ...e, synced: true } : e)); });
  },

  deleteLibraryEntries({ ids, forAccount }) {
    return updatePrompts(forAccount, (db) => { db.library = db.library.filter((e) => !ids.includes(e.id)); });
  },

  /** By its words, as the account does: a merge may have changed its id. */
  deleteHistoryEntries({ text, forAccount }) {
    return updatePrompts(forAccount, (db) => { db.history = db.history.filter((h) => h.text !== text); });
  },

  clearHistory() {
    return this.update((db) => { db.history = []; });
  },

  /**
   * For the popup's merge with the account. Its copy of the context blocks may be old, so it is ignored.
   * With `forAccount`, both are that account's.
   */
  saveHistoryAndLibrary({ history, library, forAccount }) {
    return updatePrompts(forAccount, (db, owner) => {
      const owned = (items) => (forAccount ? items.map((item) => ({ ...item, owner })) : items);
      if (Array.isArray(history)) db.history = owned(history);
      if (Array.isArray(library)) db.library = owned(library);
    });
  }
};

// ═══════════════════════════════════════════════════════════════
// UPGRADE RESULT CACHE (LRU, in-memory — no network)
// ═══════════════════════════════════════════════════════════════

const UPGRADE_CACHE_MAX = 64;
const upgradeResultCache = new Map();

function upgradeCacheKey(text, mode, strategy, tone, noFluff, lowTokenEnabled, contextBlocks, siteId) {
  const ctxKey = Array.isArray(contextBlocks)
    ? contextBlocks.map((b) => `${b?.title || ''}:${b?.content || ''}`).join('\x01')
    : '';
  return `${siteId || ''}\0${mode}\0${strategy}\0${tone == null ? '' : String(tone)}\0${noFluff}\0${lowTokenEnabled}\0${ctxKey}\0${text}`;
}

// The server's limits (web/src/lib/engine/types.ts). It rejects a request above any of them.
const CONTEXT_MAX_BLOCKS = 10;
const CONTEXT_MAX_CHARS = 4000;
const CONTEXT_MAX_TOTAL_CHARS = 12000;

/** Cut context blocks to what the server accepts, and say so when something was lost. */
function fitContextBlocks(contextBlocks) {
  const usable = (Array.isArray(contextBlocks) ? contextBlocks : [])
    .filter((b) => b && typeof b.content === 'string' && b.content.trim().length > 0);
  const blocks = [];
  let room = CONTEXT_MAX_TOTAL_CHARS;
  let shortened = 0;
  for (const b of usable.slice(0, CONTEXT_MAX_BLOCKS)) {
    const content = b.content.slice(0, Math.min(CONTEXT_MAX_CHARS, room));
    if (!content.trim()) continue;
    if (content.length < b.content.length) shortened += 1;
    room -= content.length;
    blocks.push({ title: String(b.title || 'Context').slice(0, 200), content });
  }
  const dropped = usable.length - blocks.length;
  const parts = [];
  if (shortened) parts.push(`${shortened} shortened`);
  if (dropped) parts.push(`${dropped} left out`);
  return {
    blocks,
    notice: parts.length ? `Your context is too long: ${parts.join(', ')}.` : null
  };
}

function appendContextBlocksForFallback(text, contextBlocks) {
  if (!Array.isArray(contextBlocks) || contextBlocks.length === 0) return text;
  const blocksText = contextBlocks
    .filter((b) => b && typeof b.content === 'string' && b.content.trim().length > 0)
    .map((b) => `[Context: ${b.title || 'Context'}]\n${b.content}`)
    .join('\n\n');
  return blocksText ? `${String(text || '').trim()}\n\n${blocksText}` : text;
}

function cacheUpgradeGet(key) {
  if (!upgradeResultCache.has(key)) return null;
  const val = upgradeResultCache.get(key);
  upgradeResultCache.delete(key);
  upgradeResultCache.set(key, val);
  return val;
}

function cacheUpgradeSet(key, payload) {
  if (upgradeResultCache.has(key)) upgradeResultCache.delete(key);
  upgradeResultCache.set(key, payload);
  while (upgradeResultCache.size > UPGRADE_CACHE_MAX) {
    const first = upgradeResultCache.keys().next().value;
    upgradeResultCache.delete(first);
  }
}

function isTrustedSender(sender) {
  return sender.id === chrome.runtime.id;
}

function fallbackLocal(text, strategy, tone, lowTokenEnabled = false) {
  const rewriteFn = REWRITE_STRATEGIES[strategy] || REWRITE_STRATEGIES.enhance;
  let rewritten = rewriteFn(text);
  if (tone && TONE_PRESETS[tone]) {
    rewritten = TONE_PRESETS[tone](rewritten);
  }
  if (lowTokenEnabled) {
    rewritten = rewritten + '\n\nConform to these token-saving parameters:\n• Keep the entire response under 150 words.\n• Avoid verbose introductions, conversational preamble, or redundant phrasing.\n• State key points directly and concisely, utilizing bullet points where helpful.';
  }
  return rewritten;
}


// ═══════════════════════════════════════════════════════════════
// SCORE DIAGNOSTIC ENGINE — Granular Quality Insights (AskWeave-level details)
// ═══════════════════════════════════════════════════════════════

function getScoreDiagnostics(originalText, rewrittenText, beforeScore, afterScore) {
  const originalAnalysis = analyzePrompt(originalText);
  const rewrittenAnalysis = analyzePrompt(rewrittenText);
  
  const diagnostics = {
    Clarity: [],
    Specificity: [],
    Structure: [],
    Intent: []
  };

  // 1. CLARITY DIAGNOSTICS
  if (originalAnalysis.wordCount < 6) {
    diagnostics.Clarity.push({
      type: 'tip',
      message: 'Initial prompt was extremely short. Expanded core instructions for better clarity.'
    });
  } else {
    diagnostics.Clarity.push({
      type: 'success',
      message: 'Original request was concise and easy to parse.'
    });
  }
  const vagueWords = (originalText.match(/\b(stuff|things|something|somehow|whatever|etc|kind of|sort of)\b/gi) || []).length;
  if (vagueWords > 0) {
    diagnostics.Clarity.push({
      type: 'tip',
      message: `Detected ${vagueWords} vague placeholder words (e.g. 'stuff', 'things'). Removed them to prevent model confusion.`
    });
  } else {
    diagnostics.Clarity.push({
      type: 'success',
      message: 'Zero ambiguous placeholder words detected.'
    });
  }

  // 2. SPECIFICITY DIAGNOSTICS
  if (rewrittenAnalysis.hasNumbers && !originalAnalysis.hasNumbers) {
    diagnostics.Specificity.push({
      type: 'success',
      message: 'Added precise quantity, length, or boundary constraints to guide the output.'
    });
  } else if (!rewrittenAnalysis.hasNumbers) {
    diagnostics.Specificity.push({
      type: 'tip',
      message: 'Lacks numeric constraints (e.g., "300 words", "top 5"). Added default focus limits.'
    });
  } else {
    diagnostics.Specificity.push({
      type: 'success',
      message: 'Maintained specific quantitative parameters.'
    });
  }
  if (originalAnalysis.hasExamples) {
    diagnostics.Specificity.push({
      type: 'success',
      message: 'Kept the helpful sample/example structure you provided.'
    });
  } else {
    diagnostics.Specificity.push({
      type: 'tip',
      message: 'No examples provided. Prompt upgraded to ask for contextual illustrations.'
    });
  }

  // 3. STRUCTURE DIAGNOSTICS
  if (rewrittenAnalysis.hasFormat && !originalAnalysis.hasFormat) {
    diagnostics.Structure.push({
      type: 'success',
      message: 'Injected specific structure instructions (e.g., bulleted lists, clean markdown headings).'
    });
  } else if (originalAnalysis.hasFormat) {
    diagnostics.Structure.push({
      type: 'success',
      message: 'Preserved your custom formatting criteria.'
    });
  } else {
    diagnostics.Structure.push({
      type: 'tip',
      message: 'Implicit formatting. Added structured markdown layouts to prevent wall-of-text responses.'
    });
  }

  // 4. INTENT DIAGNOSTICS
  if (!originalAnalysis.hasRole) {
    diagnostics.Intent.push({
      type: 'success',
      message: 'Assigned an expert professional persona to tap into high-quality training weights.'
    });
  } else {
    diagnostics.Intent.push({
      type: 'success',
      message: 'Retained your custom expert role assignment.'
    });
  }
  if (rewrittenAnalysis.hasConstraints && !originalAnalysis.hasConstraints) {
    diagnostics.Intent.push({
      type: 'success',
      message: 'Added negative constraints ("do not", "avoid") to prevent hallucinations or generic filler.'
    });
  } else if (!rewrittenAnalysis.hasConstraints) {
    diagnostics.Intent.push({
      type: 'tip',
      message: 'No negative constraints defined. Added default boundaries to exclude filler.'
    });
  }

  return diagnostics;
}

// ═══════════════════════════════════════════════════════════════
// JWT & AUTH RESILIENCE UTILITIES (Risk R-1 Mitigation)
// ═══════════════════════════════════════════════════════════════

function decodeJWTPayload(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json);
  } catch (_e) {
    return null;
  }
}

function isJwtExpired(token) {
  if (!token || typeof token !== 'string') return true;
  const payload = decodeJWTPayload(token);
  if (!payload || !payload.exp) return false;
  return Date.now() >= (payload.exp * 1000 - 5000); // Expired or expiring within 5s
}

function getCookieDomainMatches(cookieDomain, targetHostname) {
  if (!cookieDomain || !targetHostname) return false;
  const cd = cookieDomain.replace(/^\./, '').toLowerCase();
  const th = targetHostname.toLowerCase();
  return th === cd || th.endsWith(`.${cd}`);
}

// ═══════════════════════════════════════════════════════════════
// API ORIGIN ALLOWLIST
// Prompts and session tokens are sent to session.apiBase, so it must never be
// taken from a page. Localhost is accepted only in an unpacked dev build
// (store builds always carry update_url).
// ═══════════════════════════════════════════════════════════════

const PROD_API_BASE = 'https://app.promptpro.one';

function isDevBuild() {
  try { return !chrome.runtime.getManifest().update_url; } catch { return false; }
}

function isAllowedApiBase(value) {
  try {
    const url = new URL(value);
    if (url.origin === PROD_API_BASE) return true;
    return isDevBuild() && url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

function safeApiBase(value) {
  return isAllowedApiBase(value) ? new URL(value).origin : PROD_API_BASE;
}

async function getCookieToken(apiBase = PROD_API_BASE) {
  if (typeof chrome === 'undefined' || !chrome.cookies) return null;
  let targetHostname = '';
  try {
    targetHostname = new URL(apiBase).hostname;
  } catch (_e) {}

  try {
    // 1. Exact URL lookup for apiBase FIRST (never mix localhost and production cookies!)
    if (chrome.cookies.get) {
      const exact = await new Promise(r => chrome.cookies.get({ url: apiBase, name: '__session' }, r));
      if (exact?.value && !isJwtExpired(exact.value)) {
        return exact.value;
      }
    }

    // 2. Fallback: scan __session cookies strictly matching apiBase hostname, preferring non-expired
    if (chrome.cookies.getAll && targetHostname) {
      const cookies = await new Promise(r => chrome.cookies.getAll({ name: '__session' }, r));
      if (cookies && cookies.length > 0) {
        const domainMatches = cookies.filter(c => c?.value && getCookieDomainMatches(c.domain, targetHostname));
        const freshMatch = domainMatches.find(c => !isJwtExpired(c.value));
        if (freshMatch?.value) return freshMatch.value;
      }
    }
  } catch (_e) {}
  return null;
}

// ─── Session renewal without an open dashboard ───────────────────
// Clerk session tokens last about a minute. The server gives us a refresh token for
// the current session, and swaps it for a new session token when we need one. It is
// kept in IndexedDB because content scripts can read chrome.storage.local.

const REFRESH_DB = 'promptpro-auth';
const REFRESH_STORE = 'refresh';

function withRefreshStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(REFRESH_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(REFRESH_STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(REFRESH_STORE, mode);
      const req = run(tx.objectStore(REFRESH_STORE));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

const refreshRecord = {
  get: () => withRefreshStore('readonly', (s) => s.get('current')).catch(() => null),
  set: (record) => withRefreshStore('readwrite', (s) => s.put(record, 'current')).catch(() => {}),
  clear: () => withRefreshStore('readwrite', (s) => s.delete('current')).catch(() => {})
};

async function postExtensionToken(apiBase, { token = null, refreshToken = null }) {
  return fetch(`${apiBase}/api/extension/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    },
    body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    signal: AbortSignal.timeout(CONTEXT_TIMEOUT_MS) // the popup's merges and sign-out wait for this
  });
}

/** Get a refresh token for the session behind `token`, unless we already hold one. */
async function ensureRefreshToken(token, apiBase) {
  const claims = decodeJWTPayload(token);
  if (!claims?.sub || !claims.sid || isJwtExpired(token)) return;
  const held = await refreshRecord.get();
  if (held && held.sessionId === claims.sid && held.apiBase === apiBase) return;
  try {
    const resp = await postExtensionToken(apiBase, { token });
    const data = resp.ok ? await resp.json() : null;
    if (!data?.refreshToken) return;
    // The user may have signed out while we waited
    const { authSession } = await chrome.storage.local.get(['authSession']);
    if (authSession?.user?.id !== claims.sub) return;
    await refreshRecord.set({
      userId: claims.sub,
      sessionId: claims.sid,
      apiBase,
      refreshToken: data.refreshToken
    });
  } catch (_e) {
    // Tried again on the next dashboard sync
  }
}

/** Keeps a new token for `userId`, the account that asked for it. */
async function saveSessionToken(token, userId) {
  const { authSession } = await chrome.storage.local.get(['authSession']);
  // Never bring back a session that was signed out, or mix two users: another account may
  // have signed in since the request that needs this token was made
  if (!userId || authSession?.user?.id !== userId || decodeJWTPayload(token)?.sub !== userId) return false;
  await chrome.storage.local.set({ authSession: { ...authSession, token }, authExpired: false });
  return true;
}

const renewalsInFlight = new Map(); // by account

/**
 * A new session token from our refresh token.
 * null: the session is over. undefined: could not ask right now.
 */
function renewSessionToken(session, apiBase) {
  const userId = session?.user?.id;
  if (renewalsInFlight.has(userId)) return renewalsInFlight.get(userId);
  const renewal = (async () => {
    const held = await refreshRecord.get();
    if (!held || held.userId !== userId || held.apiBase !== apiBase) return null;
    try {
      const resp = await postExtensionToken(apiBase, { refreshToken: held.refreshToken });
      if (resp.status === 401) {
        // Another account may have stored its own by now
        if ((await refreshRecord.get())?.refreshToken === held.refreshToken) await refreshRecord.clear();
        return null;
      }
      const data = resp.ok ? await resp.json() : null;
      if (!data?.token) return undefined;
      return (await saveSessionToken(data.token, userId)) ? data.token : null;
    } catch (_e) {
      return undefined;
    }
  })().finally(() => { renewalsInFlight.delete(userId); });
  renewalsInFlight.set(userId, renewal);
  return renewal;
}

/** A session token other than `rejected`: from the dashboard's cookie, else renewed. */
async function getNewToken(session, apiBase, rejected = null) {
  const cookieToken = await getCookieToken(apiBase);
  if (cookieToken && cookieToken !== rejected && (await saveSessionToken(cookieToken, session?.user?.id))) {
    return cookieToken;
  }
  return renewSessionToken(session, apiBase);
}

async function resolveFreshToken(session, apiBase) {
  const token = session?.token;
  if (!token) return null;
  if (!isJwtExpired(token)) return token;
  const fresh = await getNewToken(session, apiBase);
  // When we could not ask, let the request itself show whether we are offline
  return fresh === undefined ? token : fresh;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.authSession && !changes.authSession.newValue) {
    refreshRecord.clear();
  }
});

// ═══════════════════════════════════════════════════════════════
// PROJECTS & CONTEXT BLOCKS
// The service worker is the only writer. The popup and the pages send CONTEXT_* messages.
// Projects and blocks belong to the account and are saved on the server first; ticks and
// the current project stay on this device.
//
// Storage: promptDb.contextBlocks [{ id, title, content, projectId, active, createdAt, source?, pending? }]
//          projects, currentProjectId
//          contextMeta { ownerId, checkedAt, failed }  whose data this is, and the last refresh
//          parkedContext { ownerId, blocks }  unsaved blocks of an account that signed out
//          promptDb.library and promptDb.history [{ …, owner?, synced? }]  the account that saved the prompt or
//          made the upgrade, null when signed out. Those from before this have no owner: the popup's
//          merge decides by lastUserId. `synced` is true once the account has it.
// ═══════════════════════════════════════════════════════════════

const CONTEXT_STALE_MS = 60 * 1000;
const CONTEXT_TIMEOUT_MS = 15 * 1000;
const CONTEXT_MAX_CONTENT = 20000;
const CONTEXT_KEYS = ['promptDb', 'projects', 'currentProjectId', 'contextMeta', 'parkedContext', 'pendingDeletes', 'authSession', 'authExpired', 'lastUserId'];
// Older versions put these in every new install
const OLD_EXAMPLE_BLOCKS = {
  ctx_react: 'Using React 18, Tailwind, TypeScript.',
  ctx_tone: 'Brand voice is extremely energetic and concise.'
};
const CONTEXT_ERRORS = {
  PROJECT_GONE: 'That project no longer exists. Choose another.',
  SIGNED_OUT: 'Sign in to use projects.',
  ACCOUNT_CHANGED: "You've switched accounts. Select the text again to save it.",
  OFFLINE: "Couldn't save. Check your connection and try again.",
  REFUSED: "PromptPro couldn't accept this. Shorten it and try again.",
  BUSY: 'Too many changes at once. Try again in a minute.',
  TOO_LATE: 'This is deleted already.',
  UNSAVED: "Some changes haven't reached your account yet."
};

/** Changes that need the server run one at a time, so a refresh never meets a half-finished save. */
const inContextQueue = createQueue();

const isUuid = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '');

function contextError(code, message = CONTEXT_ERRORS[code] || CONTEXT_ERRORS.OFFLINE) {
  return { ok: false, code, message };
}

const isLeftover = (block) => OLD_EXAMPLE_BLOCKS[block.id] === block.content || !String(block.content || '').trim();
/** True for a block that may exist only on this device: an old one may never have been uploaded. */
const isUnsaved = (block) => !!block.pending || (!isUuid(block.id) && !isLeftover(block));

/** Blocks from before projects have a ctx_ id the server does not know. Here none matched the server's. */
function adoptOldBlock({ savedAs, ...block }) {
  if (isUuid(block.id)) return block;
  if (isLeftover(block)) return null;
  return { ...block, oldId: block.id, id: crypto.randomUUID(), projectId: null, pending: true, createdAt: new Date().toISOString() };
}

/** The device's blocks after a refresh: the server decides which exist, the device which are ticked. */
function mergeContext(local, server) {
  const left = new Set(local);
  const take = (test) => {
    for (const block of left) if (test(block)) { left.delete(block); return block; }
    return null;
  };
  const merged = server.blocks.map((b) => {
    const mine = take((l) => l.id === b.id)
      || take((l) => !isUuid(l.id) && (l.savedAs || l).title === b.title && (l.savedAs || l).content === b.content);
    if (mine?.pending) { // an edit that has not reached the server
      const { savedAs, ...edit } = mine;
      return mine.id === b.id ? edit : { ...edit, id: b.id, oldId: mine.id };
    }
    const moved = !mine || (mine.projectId ?? null) !== b.projectId;
    return {
      ...b,
      active: moved ? !!b.projectId : !!mine.active,
      ...(mine && mine.id !== b.id ? { oldId: mine.id } : {})
    };
  });
  for (const block of left) {
    if (block.pending || !isUuid(block.id)) merged.push(adoptOldBlock(block));
    else if (!server.complete) merged.push(block);
  }
  return merged.filter(Boolean).sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
}

/**
 * Makes the stored context belong to whoever is signed in now. Sign-in and sign-out happen in
 * several places, so this runs before every use of the context instead of in each of them.
 */
function applyOwner(s) {
  const userId = s.authSession?.user?.id || null;
  const owner = s.contextMeta ? s.contextMeta.ownerId : (s.lastUserId || null);
  let blocks = s.promptDb.contextBlocks || [];

  if (owner && owner !== userId) {
    const unsaved = blocks.filter(isUnsaved);
    s.parkedContext = !userId && unsaved.length ? { ownerId: owner, blocks: unsaved } : null;
    s.projects = [];
    s.currentProjectId = null;
    s.contextMeta = null;
    blocks = [];
  }
  if (userId && s.parkedContext) {
    if (s.parkedContext.ownerId === userId) blocks = [...s.parkedContext.blocks, ...blocks];
    s.parkedContext = null;
  }
  // The popup sends saved prompts and history to the account later, so none may be left for another
  // one. Those saved signed out go to whoever signs in, as the blocks do.
  for (const key of ['library', 'history']) {
    s.promptDb[key] ??= [];
    if (!userId) continue;
    s.promptDb[key] = s.promptDb[key]
      .filter((item) => !item.owner || item.owner === userId)
      .map((item) => (item.owner === null ? { ...item, owner: userId } : item));
  }
  // Signed out there is no server copy to match old blocks with
  if (!userId) blocks = blocks.map(adoptOldBlock).filter(Boolean);

  s.contextMeta = { checkedAt: 0, failed: false, ...s.contextMeta, ownerId: userId };
  s.promptDb.contextBlocks = blocks;
}

/** Reads the context, lets `change` edit it in place, and stores what changed. */
function withContext(change = () => {}) {
  return inStorageQueue(async () => {
    const s = await chrome.storage.local.get(CONTEXT_KEYS);
    const before = {};
    for (const key of CONTEXT_KEYS) before[key] = JSON.stringify(s[key]);
    s.promptDb ??= await PromptDatabase.getDB();
    applyOwner(s);
    s.projects ??= [];
    s.currentProjectId ??= null;
    s.pendingDeletes ??= [];
    const result = await change(s);
    if (!s.projects.some((p) => p.id === s.currentProjectId)) s.currentProjectId = null;

    const changed = {};
    for (const key of ['promptDb', 'projects', 'currentProjectId', 'contextMeta', 'parkedContext', 'pendingDeletes', 'lastUserId']) {
      if (JSON.stringify(s[key]) !== before[key]) changed[key] = s[key];
    }
    if (Object.keys(changed).length) await chrome.storage.local.set(changed);

    if (result && result.ok === false) return result;
    return {
      ok: true,
      userId: s.contextMeta.ownerId,
      checkedAt: s.contextMeta.checkedAt,
      state: {
        accountId: s.contextMeta.ownerId,
        projects: s.projects,
        currentProjectId: s.currentProjectId,
        blocks: s.promptDb.contextBlocks,
        signedIn: !!s.authSession?.token && !s.authExpired,
        refreshFailed: !!s.contextMeta.failed
      }
    };
  });
}

/**
 * Changes history and saved prompts. `forAccount` is the account the change was made for, null when
 * signed out; it is checked in the same job as the write. Without it, any account will do.
 */
async function updatePrompts(forAccount, change) {
  let promptDb;
  const res = await withContext((s) => {
    const owner = s.contextMeta.ownerId;
    if (forAccount !== undefined && forAccount !== owner) return contextError('ACCOUNT_CHANGED');
    change(s.promptDb, owner);
    promptDb = s.promptDb;
  });
  return res.ok ? { ok: true, promptDb } : res;
}

const callContextApi = (userId, action = null) => callAccountApi('/api/extension/context', userId, action);

/** Calls a route as `userId`. Resolves to { data } or { code }, with `noConnection` when nothing answered. */
async function callAccountApi(path, userId, action = null) {
  const { authSession: session } = await chrome.storage.local.get(['authSession']);
  // The account may have changed since this change was asked for
  if (!userId || session?.user?.id !== userId) return { code: 'SIGNED_OUT' };
  const apiBase = safeApiBase(session.apiBase);
  const send = (token) => fetch(`${apiBase}${path}`, {
    method: action ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    ...(action ? { body: JSON.stringify(action) } : {}),
    signal: AbortSignal.timeout(CONTEXT_TIMEOUT_MS)
  });
  const signedOut = async () => {
    const { authSession: now } = await chrome.storage.local.get(['authSession']);
    if (now?.user?.id === userId) await chrome.storage.local.set({ authExpired: true });
    return { code: 'SIGNED_OUT' };
  };
  try {
    const token = await resolveFreshToken(session, apiBase);
    if (!token) return await signedOut();
    if (decodeJWTPayload(token)?.sub !== userId) return { code: 'SIGNED_OUT' };
    let resp = await send(token);
    if (resp.status === 401) {
      const renewed = await getNewToken(session, apiBase, token);
      if (renewed === undefined) return { code: 'OFFLINE' };
      if (!renewed) return await signedOut();
      resp = await send(renewed);
    }
    if (resp.status === 409) return { code: (await resp.json()).code };
    if (!resp.ok) return { code: { 400: 'REFUSED', 413: 'REFUSED', 429: 'BUSY' }[resp.status] || 'OFFLINE' };
    return { data: await resp.json() };
  } catch (_e) {
    return { code: 'OFFLINE', noConnection: true };
  }
}

const saveBlockAction = (b) => ({
  action: 'saveBlock',
  id: b.id,
  title: String(b.title || '').trim().slice(0, 200) || 'Context',
  content: b.content,
  projectId: b.projectId ?? null,
  source: b.source ?? null
});

/** Sends the blocks that exist only on this device. False when one did not get through. */
async function uploadPending(userId) {
  const { state } = await withContext();
  let allSaved = true;
  for (const block of state.blocks.filter((b) => b.pending && isUuid(b.id))) {
    let sent = block;
    let result = await callContextApi(userId, saveBlockAction(sent));
    if (result.code === 'PROJECT_GONE') {
      sent = { ...sent, projectId: null };
      result = await callContextApi(userId, saveBlockAction(sent));
    }
    if (!result.data) {
      allSaved = false;
      if (result.code === 'OFFLINE' || result.code === 'BUSY') break; // the next one would wait just as long
      continue;
    }
    await withContext((s) => {
      const mine = s.promptDb.contextBlocks.find((b) => b.id === block.id);
      if (!mine) return;
      delete mine.pending;
      if (mine.projectId && !sent.projectId) mine.active = false; // moved to General
      mine.projectId = sent.projectId ?? null;
    });
  }
  return allSaved;
}

/** Call inside inContextQueue. True when the device and the server agree. */
async function refreshContext() {
  const { userId } = await withContext((s) => { s.contextMeta.checkedAt = Date.now(); });
  if (!userId) return false;
  await uploadPending(userId);
  const { data } = await callContextApi(userId);
  const valid = Array.isArray(data?.projects) && Array.isArray(data?.blocks);
  const { state } = await withContext((s) => {
    if (s.contextMeta.ownerId !== userId) return; // another account's answer
    s.contextMeta.failed = !valid;
    if (!valid) return;
    s.promptDb.contextBlocks = mergeContext(s.promptDb.contextBlocks, { ...data, blocks: withoutDeleted(s, 'note', data.blocks) });
    s.projects = data.projects;
  });
  if (!valid) return false;
  // Old blocks the server turned out not to have
  return state.blocks.some((b) => b.pending) ? uploadPending(userId) : true;
}

/** Old blocks need the server's id before they can be changed there. */
async function ensureNoOldBlocks() {
  const { state } = await withContext();
  if (state.blocks.some((b) => !isUuid(b.id))) await refreshContext();
}

const queuedRefreshes = new Map(); // by account

const ContextStore = {
  async get({ refresh } = {}) {
    const { ok, state, userId, checkedAt } = await withContext();
    const wanted = refresh === 'always' || (refresh === 'stale' && Date.now() - checkedAt > CONTEXT_STALE_MS);
    if (wanted && userId) this.refresh(userId);
    return { ok, state };
  },

  /** Not awaited by callers: the result reaches them through storage. */
  refresh(userId) {
    if (!queuedRefreshes.has(userId)) {
      queuedRefreshes.set(userId, inContextQueue(refreshContext).catch(() => false).finally(() => queuedRefreshes.delete(userId)));
    }
    return queuedRefreshes.get(userId);
  },

  setProject({ id, site }) {
    return withContext((s) => {
      if (id && !s.projects.some((p) => p.id === id)) return contextError('PROJECT_GONE');
      s.currentProjectId = id || null;
      if (id) swTrack('project_selected', { site });
    });
  },

  setActive({ id, active }) {
    return withContext((s) => {
      const block = s.promptDb.contextBlocks.find((b) => b.id === id || b.oldId === id);
      if (block) block.active = !!active;
    });
  },

  /** Callers make the id of a new project or block, so that repeating a save can't add a second one. */
  async saveProject({ id, name }) {
    const clean = String(name || '').trim();
    if (!clean || clean.length > 60) return contextError('INVALID', 'Project names are 1 to 60 characters.');
    return inContextQueue(async () => {
      const { userId } = await withContext();
      const projectId = id || crypto.randomUUID();
      const { data, code } = await callContextApi(userId, { action: 'saveProject', id: projectId, name: clean });
      if (code === 'NAME_TAKEN') return contextError(code, `You already have a project called ${clean}.`);
      if (!data) return contextError(code);
      return withContext((s) => {
        if (s.contextMeta.ownerId !== userId) return contextError('SIGNED_OUT');
        const existing = s.projects.find((p) => p.id === projectId);
        if (existing) {
          existing.name = clean;
          return;
        }
        s.projects.push({ id: projectId, name: clean, createdAt: new Date().toISOString() });
        s.currentProjectId = projectId;
        swTrack('project_created', {});
      });
    });
  },

  async deleteProject({ id }) {
    return inContextQueue(async () => {
      const { userId } = await withContext();
      const { data, code } = await callContextApi(userId, { action: 'deleteProject', id });
      if (!data) return contextError(code);
      return withContext((s) => {
        s.projects = s.projects.filter((p) => p.id !== id);
        s.promptDb.contextBlocks = s.promptDb.contextBlocks.filter((b) => b.projectId !== id);
      });
    });
  },

  async saveBlock({ id, title, content, projectId = null, source, active, forAccount }) {
    const text = String(content || '').trim();
    if (!text) return contextError('INVALID', 'Add some text first.');
    if (text.length > CONTEXT_MAX_CONTENT) return contextError('INVALID', 'Context can be up to 20,000 characters.');
    return inContextQueue(async () => {
      await ensureNoOldBlocks();
      const { userId, state } = await withContext();
      // Checked here, in this save's own turn: the account may change while it waits in the queue.
      // null means "asked while signed out"; the popup leaves it out.
      if (forAccount !== undefined && forAccount !== userId) return contextError('ACCOUNT_CHANGED');
      const old = id && state.blocks.find((b) => b.id === id || b.oldId === id);
      const block = {
        id: old?.id || (isUuid(id) ? id : crypto.randomUUID()),
        title: String(title || '').trim().slice(0, 200) || 'Context',
        content: text,
        // Signed out there are no projects
        projectId: userId ? projectId || null : null,
        createdAt: old?.createdAt || new Date().toISOString(),
        source: old?.source ?? source ?? null // where it first came from
      };

      const { data, code } = await callContextApi(userId, saveBlockAction(block));
      if (code === 'SIGNED_OUT') {
        block.pending = true;
        // The next refresh finds the server's copy of an old block by what it said before
        if (old && !isUuid(old.id)) block.savedAs = old.savedAs || { title: old.title, content: old.content };
      }
      else if (!data) return contextError(code);

      return withContext((s) => {
        if (s.contextMeta.ownerId !== userId) return contextError(forAccount === undefined ? 'SIGNED_OUT' : 'ACCOUNT_CHANGED');
        const blocks = s.promptDb.contextBlocks;
        const index = blocks.findIndex((b) => b.id === block.id);
        const now = blocks[index];
        const moved = !now || (now.projectId ?? null) !== block.projectId;
        if (typeof active === 'boolean') block.active = active;
        else block.active = moved ? !!block.projectId : !!now.active;
        if (now) blocks[index] = block;
        else blocks.push(block);
      });
    });
  },

  async deleteBlock({ id }) {
    return inContextQueue(async () => {
      await ensureNoOldBlocks();
      const { userId, state } = await withContext();
      const block = state.blocks.find((b) => b.id === id || b.oldId === id);
      if (userId && block) {
        const { data, code } = await callContextApi(userId, { action: 'deleteBlock', id: block.id });
        if (!data) return contextError(code);
      }
      return withContext((s) => {
        s.promptDb.contextBlocks = s.promptDb.contextBlocks.filter((b) => b.id !== block?.id);
      });
    });
  },

  /** Before sign-out. Fails when a block exists only on this device. */
  async flush() {
    return inContextQueue(async () => {
      const { userId, state } = await withContext();
      if (!state.blocks.some(isUnsaved)) return { ok: true, state };
      if (state.blocks.some((b) => !isUuid(b.id))) await refreshContext();
      else await uploadPending(userId);
      const after = await withContext();
      return after.state.blocks.some(isUnsaved) ? contextError('OFFLINE') : after;
    });
  },

  clear() {
    return withContext((s) => {
      s.promptDb.contextBlocks = [];
      s.projects = [];
      s.currentProjectId = null;
      s.parkedContext = null;
    });
  }
};

const CONTEXT_MESSAGES = {
  GET_CONTEXT: 'get',
  CONTEXT_SET_PROJECT: 'setProject',
  CONTEXT_SET_ACTIVE: 'setActive',
  CONTEXT_SAVE_PROJECT: 'saveProject',
  CONTEXT_DELETE_PROJECT: 'deleteProject',
  CONTEXT_SAVE_BLOCK: 'saveBlock',
  CONTEXT_DELETE_BLOCK: 'deleteBlock',
  CONTEXT_FLUSH: 'flush',
  CONTEXT_CLEAR: 'clear'
};

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const { oldValue, newValue } = changes.authSession || {};
  const switched = oldValue?.user?.id !== newValue?.user?.id; // otherwise it is only a new token
  if (switched) withContext(); // hides the last account's blocks at once
  const signedInAgain = changes.authExpired?.oldValue && !changes.authExpired.newValue;
  if (switched && newValue) ContextStore.refresh(newValue.user?.id);
  else if (signedInAgain) ContextStore.get({ refresh: 'always' });
  if ((switched && newValue) || signedInAgain) resumeDeletes(); // what this account deleted before
});

importScripts('account-sync.js');

// ═══════════════════════════════════════════════════════════════
// THE PLAN AND THE BALANCE
// ═══════════════════════════════════════════════════════════════

/** Shown until the server says more */
const NO_PLAN = {
  tier: 'free',
  planStatus: 'none',
  creditsBalance: 50,
  monthlyCredits: 50,
  creditsResetAt: null,
  allowedModes: ['quick'],
  isAdmin: false
};

/**
 * Stores what `userId` (nobody when signed out) got from the server, unless another account signed in
 * meanwhile. `pick` makes the new snapshot from the one stored for this account; nothing leaves it as it is.
 */
function saveEntitlement(userId, pick, more = {}) {
  const owner = userId || null;
  return inStorageQueue(async () => {
    const { authSession, entitlementSnapshot: now } = await chrome.storage.local.get(['authSession', 'entitlementSnapshot']);
    if ((authSession?.user?.id || null) !== owner) return false;
    const next = pick(now && (now.owner === undefined || now.owner === owner) ? now : null);
    await chrome.storage.local.set({ ...(next ? { entitlementSnapshot: { ...next, owner } } : {}), ...more });
    return true;
  });
}

// ═══════════════════════════════════════════════════════════════
// MESSAGE HANDLER
// ═══════════════════════════════════════════════════════════════

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isTrustedSender(sender)) {
    sendResponse({ error: 'Invalid sender' });
    return true;
  }

  // ─────────────────────────────────────────────────────────────
  // PAYWALL: Entitlement cache management
  // ─────────────────────────────────────────────────────────────

  /**
   * GET_AUTH_TOKEN — A working session token for the popup, or null when the user has
   * to sign in. `rejected` is a token the server just refused. With `forAccount`, never
   * the token of another account.
   */
  if (message.type === 'GET_AUTH_TOKEN') {
    // Content scripts run inside chat sites and never need the token
    if (sender.tab) {
      sendResponse({ token: null });
      return false;
    }
    const { rejected = null, forAccount } = message.payload || {};
    chrome.storage.local.get(['authSession'], async ({ authSession: session }) => {
      if (forAccount !== undefined && session?.user?.id !== forAccount) {
        sendResponse({ token: null });
        return;
      }
      const apiBase = safeApiBase(session?.apiBase);
      const token = rejected
        ? await getNewToken(session, apiBase, rejected)
        : await resolveFreshToken(session, apiBase);
      sendResponse({ token: token || null });
    });
    return true;
  }

  /**
   * REFRESH_ENTITLEMENT — Fetch /api/entitlement and cache the result.
   * Called on popup open and after every optimize response.
   */
  if (message.type === 'REFRESH_ENTITLEMENT') {
    chrome.storage.local.get(['authSession'], async (result) => {
      const session = result.authSession;
      /** Answers with the plan as it is stored now: another account's when someone else signed in meanwhile. */
      const finish = async (pick, more = {}) => {
        const saved = await saveEntitlement(session?.user?.id, pick, more);
        const now = await chrome.storage.local.get(['entitlementSnapshot', 'authExpired']);
        const expired = saved ? !!more.authExpired : !!now.authExpired;
        sendResponse({ success: !expired, authExpired: expired, snapshot: now.entitlementSnapshot || NO_PLAN });
      };

      if (!session || !session.token) {
        await finish(() => NO_PLAN, { authExpired: false });
        return;
      }

      const primaryBase = safeApiBase(session.apiBase);
      const token = await resolveFreshToken(session, primaryBase);
      if (!token) {
        await finish(() => NO_PLAN, { authExpired: true });
        return;
      }

      const endpoints = [primaryBase];
      // Any program can listen on this port, so a store build must never send a token there
      if (isDevBuild() && !session.apiBase) endpoints.push('http://localhost:3000');

      let snapshot = null;
      let gotUnauthorized = false;
      for (const base of endpoints) {
        try {
          const resp = await fetch(`${base}/api/entitlement`, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          if (resp.ok) {
            snapshot = await resp.json();
            break;
          }
          if (resp.status === 401) {
            gotUnauthorized = true;
            break;
          }
        } catch (e) {
          // try next endpoint only on network error
        }
      }

      // Admin status is determined exclusively by the server-returned snapshot.
      // publicMetadata.role is set via Clerk Dashboard only — never trust client-side signals.
      if (snapshot) {
        await finish(() => snapshot, { authExpired: false });
      } else if (gotUnauthorized) {
        // Clear stale snapshot (e.g. old ADMIN badge) so popup matches inline popover 401 state
        await finish(() => NO_PLAN, { authExpired: true });
      } else {
        await finish((now) => now || NO_PLAN);
      }
    });
    return true; // async
  }

  /**
   * GET_ENTITLEMENT_CACHE — Return the cached entitlement snapshot.
   * Popup reads this on open to avoid a blocking fetch.
   */
  if (message.type === 'GET_ENTITLEMENT_CACHE') {
    chrome.storage.local.get(['entitlementSnapshot'], (result) => {
      sendResponse(result.entitlementSnapshot || NO_PLAN);
    });
    return true;
  }

  /**
   * OPTIMIZE_GATED — Credit-metered optimization via /api/optimize.
   * Only called for Plus/Ultra modes (quick, advanced, max).
   * Free-tier "Basic" enhancement still uses the local engine (UPGRADE_PROMPT).
   *
   * On success: returns { rewritten, creditsBalance } and updates the cache.
   * On 402 (out of credits): returns { error: 'INSUFFICIENT_CREDITS', ... }
   * On 403 (mode locked): returns { error: 'MODE_NOT_AVAILABLE', ... }
   */
  if (message.type === 'OPTIMIZE_GATED') {
    const { text, mode } = message.payload || {};

    if (!text || !mode || typeof text !== 'string' || text.trim().length === 0) {
      sendResponse({ error: 'INVALID_REQUEST' });
      return true;
    }

    if (text.length > 10000) {
      sendResponse({ error: 'TOO_LONG', message: 'Prompt too long (max 10,000 characters)' });
      return true;
    }

    chrome.storage.local.get(['authSession'], async (result) => {
      const session = result.authSession || {};
      const API_BASE = PROD_API_BASE;

      let token = await resolveFreshToken(session, API_BASE);
      if (!token) {
        token = await getCookieToken(API_BASE);
      }

      if (!token) {
        console.warn('[PromptPro] No auth token found for optimize, falling back to local synthesis');
        sendResponse({
          success: true,
          rewritten: fallbackLocal(text, 'enhance', null, false),
          isLocalFallback: true,
          notice: 'Please sign in via PromptPro dashboard. Upgraded with local engine.'
        });
        return;
      }

      const executeOptimize = async (activeToken) => {
        return fetch(`${API_BASE}/api/optimize`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${activeToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ prompt: text, mode })
        });
      };

      try {
        let response = await executeOptimize(token);

        // Transparent 401 retry: JWT might have expired during session
        if (response.status === 401) {
          console.warn('[PromptPro] OPTIMIZE_PROMPT 401, checking for fresh session cookie...');
          const freshToken = await getNewToken(session, API_BASE, token);
          if (freshToken) {
            token = freshToken;
            response = await executeOptimize(token);
          }
        }

        const payload = await response.json();

        if (response.status === 402) {
          swTrack('optimization_failed', { mode, error_type: 'INSUFFICIENT_CREDITS' });
          sendResponse({
            error: 'INSUFFICIENT_CREDITS',
            balance: payload.balance,
            required: payload.required,
            message: `You're out of credits (${payload.balance || 0} left, ${payload.required} needed).`
          });
          return;
        }

        if (response.status === 403) {
          swTrack('optimization_failed', { mode, error_type: 'MODE_NOT_AVAILABLE', required_tier: payload.requiredTier });
          sendResponse({
            error: 'MODE_NOT_AVAILABLE',
            requiredTier: payload.requiredTier,
            message: `This mode requires ${payload.requiredTier === 'max' ? 'Ultra' : 'Plus'} — upgrade to unlock it.`
          });
          return;
        }

        if (!response.ok) {
          if (response.status === 401) {
            swTrack('optimization_fallback_local', { mode, error_type: 'SESSION_EXPIRED' });
            sendResponse({
              success: true,
              rewritten: fallbackLocal(text, 'enhance', null, false),
              isLocalFallback: true,
              notice: 'Your session expired. Upgraded using local engine — open dashboard to re-sync credits.'
            });
            return;
          }
          swTrack('optimization_failed', { mode, error_type: 'OPTIMIZE_FAILED', status: response.status });
          sendResponse({
            error: 'OPTIMIZE_FAILED',
            message: payload.detail || payload.error || `Server error ${response.status}`
          });
          return;
        }

        // Update cached credit balance from the response (no second fetch needed)
        saveEntitlement(session.user?.id, (now) => ({ ...now, creditsBalance: payload.creditsBalance, checkedAt: new Date().toISOString() }));

        swTrack('optimization_run', { mode, source: 'extension', credits_balance: payload.creditsBalance });

        sendResponse({
          success: true,
          rewritten: payload.result,
          creditsBalance: payload.creditsBalance
        });
      } catch (err) {
        swTrack('optimization_failed', { mode, error_type: 'NETWORK_ERROR', error_message: err.message });
        sendResponse({ error: 'NETWORK_ERROR', message: err.message });
      }
    });
    return true; // async
  }

  // ─────────────────────────────────────────────────────────────
  // Existing handlers below — unchanged
  // ─────────────────────────────────────────────────────────────

  if (message.type === 'UPGRADE_PROMPT') {
    const {
      text,
      siteId,
      strategy = 'enhance',
      tone = null,
      style = null,
      contextBlocks = [],
      basic = false // rewritten on this device: free, and no server call
    } = message.payload || {};

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      sendResponse({ error: 'EMPTY', message: 'Please type a prompt first' });
      return true;
    }

    if (text.length > 10000) {
      sendResponse({ error: 'TOO_LONG', message: 'Prompt too long (max 10,000 characters)' });
      return true;
    }

    const { blocks: safeContextBlocks, notice: contextNotice } = fitContextBlocks(contextBlocks);

    const beforeScore = scorePrompt(text);
    const analysis = analyzePrompt(text);

    IntelligenceMemory.updateSession(text);
    const suggestionsPromise = generateSmartSuggestions(text, analysis);

    // Retrieve settings dynamically to handle OpenRouter API & preferences
    chrome.storage.local.get(['settings', 'authSession', 'selectedOptimizeMode'], (result) => {
      const settings = result.settings || {};
      const session = result.authSession || {};
      const selectedMode = result.selectedOptimizeMode || 'quick';
      const openrouterEnabled = settings.openrouterEnabled !== false;
      const noFluff = settings.noFluff !== false;
      const lowTokenEnabled = !!settings.lowTokenEnabled;
      const apiBase = safeApiBase(session.apiBase);
      const fallbackText = appendContextBlocksForFallback(text, safeContextBlocks);

      const cKey = upgradeCacheKey(text, basic ? 'basic' : selectedMode, strategy, tone, noFluff, lowTokenEnabled, safeContextBlocks, siteId);
      const cached = cacheUpgradeGet(cKey);
      if (cached) {
        sendResponse(cached);
        return;
      }

      let rewrittenPromise;

      if (openrouterEnabled && !basic) {
        // Call backend upgrade API (handles both localhost dev and production)
        // All AI optimizations run through server-side OPENROUTER_API_KEY
        const apiUrl = `${apiBase}/api/upgrade`;
        console.log('[PromptPro] Sending request to upgrade API...', apiUrl);

        rewrittenPromise = (async () => {
          let tokenToSend = await resolveFreshToken(session, apiBase);
          if (!tokenToSend) {
            tokenToSend = await getCookieToken(apiBase);
          }

          // Generate client-side request ID for end-to-end trace correlation
          const requestId = 'pp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

          const headers = {
            'Content-Type': 'application/json',
            'X-Request-Id': requestId,
            ...(tokenToSend ? { 'Authorization': `Bearer ${tokenToSend}` } : {})
          };

          const body = JSON.stringify({
            text: text,
            strategy: strategy,
            tone: tone,
            style: style,
            site: siteId || null,
            contextBlocks: safeContextBlocks,
            lowTokenEnabled: lowTokenEnabled,
            noFluff: noFluff,
            mode: selectedMode
          });

          let response;
          try {
            response = await fetch(apiUrl, { method: 'POST', headers, body });
          } catch (netErr) {
            console.warn('[PromptPro] Primary API fetch failed with network error:', netErr);
            if (!apiUrl.startsWith(PROD_API_BASE)) {
              try {
                response = await fetch(`${PROD_API_BASE}/api/upgrade`, { method: 'POST', headers, body });
              } catch (_fbErr) {
                return { text: fallbackLocal(fallbackText, strategy, tone, lowTokenEnabled), isLlmApi: false, path: 'fallback' };
              }
            } else {
              return { text: fallbackLocal(fallbackText, strategy, tone, lowTokenEnabled), isLlmApi: false, path: 'fallback' };
            }
          }

          // Transparent 401 retry: Check fresh cookie if token expired mid-session
          if (response.status === 401) {
            console.warn('[PromptPro] UPGRADE_PROMPT 401 received, checking for fresh session cookie...');
            const freshToken = await getNewToken(session, apiBase, tokenToSend);
            if (freshToken) {
              tokenToSend = freshToken;
              headers['Authorization'] = `Bearer ${freshToken}`;
              try {
                response = await fetch(apiUrl, { method: 'POST', headers, body });
              } catch (_retryErr) {}
            }
          }

          // Never silently swallow auth/billing/tier/rate-limit errors behind local fallback
          if ([401, 402, 403, 413, 429].includes(response.status)) {
            const errPayload = await response.json().catch(() => ({}));
            if (response.status === 401) {
              // Keep popup and inline popover in sync when session expires/invalidates
              await saveEntitlement(session.user?.id, () => NO_PLAN, { authExpired: true });
            }
            const defaultMsgs = {
              401: 'Please sign in to PromptPro to optimize prompts.',
              402: 'You are out of credits for this billing period.',
              403: 'This optimization mode requires a higher plan tier.',
              413: 'This prompt is too long for this mode on your plan.',
              429: 'Rate limit reached. Please wait a moment and try again.'
            };
            return {
              error: errPayload.code || errPayload.error || `HTTP_${response.status}`,
              status: response.status,
              message: errPayload.message || defaultMsgs[response.status],
              balance: errPayload.balance,
              required: errPayload.required,
              requiredTier: errPayload.requiredTier,
              retryAfter: errPayload.retryAfter,
              path: 'error'
            };
          }

          if (!response.ok) {
            console.warn(`[PromptPro] API returned HTTP ${response.status}, gracefully falling back to local optimization engine`);
            return { text: fallbackLocal(fallbackText, strategy, tone, lowTokenEnabled), isLlmApi: false, path: 'fallback' };
          }

          const data = await response.json();
          if (!data.success && !data.rewritten) {
            return { text: fallbackLocal(fallbackText, strategy, tone, lowTokenEnabled), isLlmApi: false, path: 'fallback' };
          }
          if (data.creditsBalance !== undefined) {
            saveEntitlement(session.user?.id, (now) => now && { ...now, creditsBalance: data.creditsBalance, checkedAt: new Date().toISOString() });
          }
          const resultPath = data.path === 'v4' ? 'v4' : 'legacy';
          return { text: data.rewritten, isLlmApi: true, path: resultPath };
        })();
      } else {
        console.log('[PromptPro] Using local engine');
        rewrittenPromise = Promise.resolve({
          text: fallbackLocal(fallbackText, strategy, tone, lowTokenEnabled),
          isLlmApi: false,
          path: 'fallback'
        });
      }

      Promise.all([rewrittenPromise, suggestionsPromise])
        .then(([rewrittenResult, suggestions]) => {
          if (rewrittenResult && rewrittenResult.error) {
            swTrack('optimization_failed', {
              mode: selectedMode,
              error_type: rewrittenResult.error,
              status: rewrittenResult.status,
              source: 'extension'
            });
            sendResponse(rewrittenResult);
            return;
          }

          const rewritten = (typeof rewrittenResult === 'object' && rewrittenResult !== null && 'text' in rewrittenResult)
            ? rewrittenResult.text
            : rewrittenResult;
          const isLlmApi = (typeof rewrittenResult === 'object' && rewrittenResult !== null && 'isLlmApi' in rewrittenResult)
            ? !!rewrittenResult.isLlmApi
            : false;
          const resultPath = (typeof rewrittenResult === 'object' && rewrittenResult !== null && rewrittenResult.path)
            ? rewrittenResult.path
            : (isLlmApi ? 'legacy' : 'fallback');
          const afterScore = scorePrompt(rewritten);
          const diagnostics = getScoreDiagnostics(text, rewritten, beforeScore, afterScore);

          const payload = {
            rewritten,
            original: text,
            score: {
              before: beforeScore,
              after: afterScore
            },
            suggestions,
            diagnostics,
            strategy,
            tone: tone || null,
            isLlmApi,
            path: resultPath,
            applied: true,
            contextUsed: safeContextBlocks.map((b) => b.title),
            ...(contextNotice ? { contextNotice } : {})
          };
          console.log(`[PromptPro] Optimization completed via path=${resultPath} mode=${selectedMode}`);
          // An answer made here because the server didn't reply must not stand in the way of the next try
          if (isLlmApi || basic) cacheUpgradeSet(cKey, payload);
          swTrack('optimization_run', { mode: selectedMode, source: 'extension', is_local: !isLlmApi, path: resultPath, strategy, tone });
          sendResponse(payload);
        })
        .catch(err => {
          swTrack('optimization_failed', { mode: selectedMode, error_type: 'UPGRADE_FAILED', error_message: err.message });
          sendResponse({ error: 'UPGRADE_FAILED', message: err.message });
        });
    });

    return true;
  }

  if (message.type === 'REGISTER_ACTION') {
    const { actionType, value } = message.payload || {};
    if (actionType != null && value != null) {
      IntelligenceMemory.registerAction(actionType, value);
    }
    sendResponse({ success: true });
    return true;
  }


  // V3: DETECT_STYLE - Automatic style detection engine
  if (message.type === 'DETECT_STYLE') {
    const { text } = message.payload || {};
    if (!text || typeof text !== 'string') {
      sendResponse({ detectedStyle: null, confidence: 0, signals: [] });
      return true;
    }
    const analysis = analyzePrompt(text);
    const result = detectPromptStyle(text, analysis);
    sendResponse(result);
    return true;
  }

  // V3: GET_RECOMMENDATION - Return learned style preferences
  if (message.type === 'GET_RECOMMENDATION') {
    IntelligenceMemory.getRecommendation().then(sendResponse);
    return true;
  }
  if (message.type === 'TRACK_EVENT') {
    const { eventName, properties } = message.payload || {};
    if (eventName && typeof swTrack === 'function') {
      swTrack(eventName, properties || {});
    }
    sendResponse({ success: true });
    return true;
  }

  if (message.type === 'OPEN_LIBRARY' || message.type === 'OPEN_UPGRADE') {
    const page = message.type === 'OPEN_LIBRARY' ? '/dashboard/library' : '/upgrade';
    chrome.storage.local.get(['authSession'], ({ authSession }) => {
      chrome.tabs.create({ url: `${safeApiBase(authSession?.apiBase)}${page}` });
      sendResponse({ success: true });
    });
    return true;
  }

  if (Object.hasOwn(ACCOUNT_MESSAGES, message.type)) {
    if (!isOwnPage(sender)) {
      sendResponse(contextError('REFUSED'));
      return true;
    }
    ACCOUNT_MESSAGES[message.type](message.payload || {})
      .then(sendResponse)
      .catch(() => sendResponse(contextError('OFFLINE')));
    return true;
  }

  if (Object.hasOwn(CONTEXT_MESSAGES, message.type)) {
    ContextStore[CONTEXT_MESSAGES[message.type]](message.payload || {})
      .then((res) => sendResponse(res.ok ? { ok: true, state: res.state } : res))
      .catch(() => sendResponse(contextError('OFFLINE')));
    return true;
  }

  if (message.type === 'SAVE_HISTORY_LIBRARY') {
    PromptDatabase.saveHistoryAndLibrary(message.payload || {})
      .then(sendResponse)
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'GET_DATABASE') {
    PromptDatabase.getDB().then(sendResponse);
    return true;
  }

  if (message.type === 'ADD_HISTORY') {
    if (message.payload?.text) {
      PromptDatabase.addHistory(message.payload)
        .then((res) => sendResponse(res.ok ? { success: true } : res))
        .catch(err => sendResponse({ error: err.message }));
      return true;
    }
  }

  if (message.type === 'CLEAR_HISTORY') {
    PromptDatabase.clearHistory()
      .then((db) => sendResponse({ ok: true, promptDb: db }))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'SAVE_LIBRARY_ENTRY') {
    PromptDatabase.saveToLibrary(message.payload || {})
      .then(sendResponse)
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'MARK_LIBRARY_SYNCED') {
    PromptDatabase.markLibrarySynced(message.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'DELETE_HISTORY_ENTRIES') {
    PromptDatabase.deleteHistoryEntries(message.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'DELETE_LIBRARY_ENTRIES') {
    PromptDatabase.deleteLibraryEntries(message.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }

  if (message.type === 'GET_SETTINGS') {
    chrome.storage.local.get(['settings'], (result) => {
      sendResponse(result.settings || {
        defaultStrategy: 'enhance',
        defaultTone: null,
        showScoreBadge: true,
        enabled: true
      });
    });
    return true;
  }

  if (message.type === 'SAVE_SETTINGS') {
    chrome.storage.local.set({ settings: message.payload }, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === 'UPDATE_SETTINGS') {
    const updates = message.payload || {};
    chrome.storage.local.get(['settings'], (res) => {
      const current = res.settings || {};
      const newSettings = { ...current, ...updates };
      chrome.storage.local.set({ settings: newSettings, ...updates }, () => {
        sendResponse({ success: true, settings: newSettings });
      });
    });
    return true;
  }

  if (message.type === 'AUTOCOMPLETE_PREDICT') {
    const { text } = message.payload || {};
    if (!text || typeof text !== 'string') {
      sendResponse({ completion: null });
      return true;
    }

    chrome.storage.local.get(['settings', 'authSession'], (res) => {
      const settings = res.settings || {};
      if (settings.autocompleteEnabled === false) {
        sendResponse({ completion: null });
        return;
      }

      const session = res.authSession || {};
      const apiBase = safeApiBase(session.apiBase);

      fetch(`${apiBase}/api/autocomplete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      })
      .then(r => r.ok ? r.json() : { completion: null })
      .then(data => sendResponse({ completion: data?.completion || null }))
      .catch(() => sendResponse({ completion: null }));
    });
    return true;
  }

  if (message.type === 'SYNC_CLERK_TOKEN') {
    // Only the dashboard may hand over a session
    if (!isAllowedApiBase(sender.origin || sender.url || '')) {
      sendResponse({ error: 'Untrusted origin' });
      return false;
    }
    const { token, user } = message.payload || {};
    const apiBase = safeApiBase(sender.origin || sender.url);
    if (token && user) {
      chrome.storage.local.get(['authSession', 'ignoreSyncUntil'], (result) => {
        if (result.ignoreSyncUntil && Date.now() < result.ignoreSyncUntil) {
          sendResponse({ success: false });
          return;
        }

        const oldSession = result.authSession;
        if (oldSession && oldSession.token === token && (!apiBase || oldSession.apiBase === apiBase)) {
          // Token and apiBase are the same, do nothing to prevent infinite onChanged loops
          ensureRefreshToken(token, apiBase);
          sendResponse({ success: true });
          return;
        }

        const authSession = {
          token: token,
          user: user,
          apiBase,
          linkedAt: Date.now()
        };
        chrome.storage.local.set({ authSession, authExpired: false, skipLogin: false }, () => {
          console.log('[PromptPro] Extension synced with Clerk session, apiBase:', authSession.apiBase);
          ensureRefreshToken(token, apiBase);
        });

        // Track extension authentication — user linked dashboard session to extension
        if (user.id) {
          swIdentifyUser(user.id, { email: user.email });
          swTrack('extension_authenticated', { clerk_user_id: user.id });
        }

        sendResponse({ success: true });
      });
    } else {
      sendResponse({ error: 'Missing token or user' });
    }
    return true;
  }

  if (message.type === 'CLEAR_AUTH_SESSION') {
    chrome.storage.local.remove(['authSession'], () => {
      console.log('[PromptPro] Extension auth session cleared by dashboard logout');
      sendResponse({ success: true });
    });
    return true;
  }

  return false;
});

// ═══════════════════════════════════════════════════════════════
// INSTALL / UPDATE
// ═══════════════════════════════════════════════════════════════

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set({
      settings: {
        defaultStrategy: 'enhance',
        defaultTone: null,
        showScoreBadge: true,
        enabled: true,
        autocompleteEnabled: true,
        lowTokenEnabled: false
      }
    });
    // Track fresh install — fires only once per device
    swTrack('extension_installed', { extension_version: _SW_VERSION });
  }
});

// ═══════════════════════════════════════════════════════════════
// AUTH CALLBACK — Watch for dashboard URL with extensionToken param
// ═══════════════════════════════════════════════════════════════


chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  if (!tab.url) return;

  let token = null;
  let callbackOrigin = null;
  try {
    const url = new URL(tab.url);
    if (!isAllowedApiBase(url.origin)) return;
    token = url.searchParams.get('extensionToken') || url.searchParams.get('token');
    if (!token) return;
    callbackOrigin = url.origin;
  } catch (e) {
    return;
  }

  console.log('[PromptPro] Auth callback detected — linking extension...');

  const payload = decodeJWTPayload(token);
  if (!payload || !payload.sub) {
    console.warn('[PromptPro] Invalid auth token payload');
    return;
  }

  const authSession = {
    token: token,
    user: {
      id: payload.sub,
      email: payload.email || '',
      name: payload.name || '',
      picture: payload.picture || null
    },
    apiBase: safeApiBase(callbackOrigin),
    linkedAt: Date.now()
  };

  chrome.storage.local.set({ authSession, authExpired: false, skipLogin: false }, () => {
    console.log('[PromptPro] Extension linked successfully');
    ensureRefreshToken(token, authSession.apiBase);
    // Do NOT close the tab — user stays on the PromptPro dashboard
  });
});

