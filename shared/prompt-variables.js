/**
 * Blanks in a saved prompt: {{client}}, or {{topic:launch}} with "launch" as its default.
 * Shared by the panel and the content script.
 */
(() => {
  const read = (inside) => {
    const [name, ...rest] = inside.split(':');
    return { name: name.trim(), defaultValue: rest.join(':').trim() };
  };

  /** The blanks in a text, once each */
  function parse(text) {
    const found = [];
    if (typeof text !== 'string') return found;
    for (const [placeholder, inside] of text.matchAll(/\{\{([^}]+)\}\}/g)) {
      const { name, defaultValue } = read(inside);
      if (name && !found.some((v) => v.name === name)) found.push({ placeholder, name, defaultValue });
    }
    return found;
  }

  /** Fills every blank by its name. An empty one gets its default, or shows [its name]. */
  function fill(text, values) {
    return text.replace(/\{\{([^}]+)\}\}/g, (placeholder, inside) => {
      const { name, defaultValue } = read(inside);
      if (!name) return placeholder;
      return (Object.hasOwn(values, name) && String(values[name]).trim()) || defaultValue || `[${name}]`;
    });
  }

  globalThis.PromptProVariables = { parse, fill };
})();
