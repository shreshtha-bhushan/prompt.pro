/** Runs in the page: every visible text whose contrast with what lies behind it is below 4.5:1, or 3:1 for large text. */
module.exports = () => {
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const read = (colour) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = colour; paint.fillRect(0, 0, 1, 1); const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = ([r, g, b, a], [x, y, z]) => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
  const light = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const out = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement; // .nav, the phone's bar, draws each name twice, dark over its pill and light beside it: looked at by eye
    if (!node.data.trim() || el.closest('script,style,noscript,.sr,.nav,[disabled],:disabled,[aria-disabled=true],option')) continue;
    const box = el.getBoundingClientRect(); const own = getComputedStyle(el);
    if (!box.width || !box.height || own.visibility === 'hidden' || !el.checkVisibility({ opacityProperty: true })) continue;
    const layers = []; let clear = false; let faint = 1;
    for (let at = el; at; at = at.parentElement) {
      const style = getComputedStyle(at); faint *= Number(style.opacity);
      if (style.backgroundImage !== 'none') clear = true; // a picture or a run of colours: looked at by eye
      const back = read(style.backgroundColor); if (back[3]) layers.push(back); if (back[3] === 1) break;
    }
    if (clear) continue;
    // The pill under the chosen one of a few is a box of its own beside them
    const chosen = el.closest('.seg [aria-checked=true],.seg [aria-selected=true]');
    const back = chosen ? [229, 229, 234, 1] : layers.reverse().reduce((under, layer) => over(layer, under), [8, 8, 8, 1]);
    const ink = read(own.color); const front = over([ink[0], ink[1], ink[2], ink[3] * faint], back);
    const [a, b] = [light(front), light(back)].sort((x, y) => y - x); const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(own.fontSize); const need = size >= 24 || (size >= 18.66 && Number(own.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need) out.push(`"${node.data.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
  }
  return [...new Set(out)];
};
