import { heatmapFragmentShader } from '@paper-design/shaders';
import { describe, expect, it } from 'vitest';
import { fragmentShaderSource } from '../logo-shader-heat';
import { LOOKS, uniforms } from '../logo-shader-settings';

const OURS = /^.*\/\/ PromptPro.*\n/gm;

describe('our copy of the heatmap', () => {
  it("is Paper's code and our marked lines", () => {
    expect(fragmentShaderSource.match(OURS)).toHaveLength(5);
    expect(fragmentShaderSource.replace(OURS, '')).toBe(heatmapFragmentShader);
  });

  it('leaves out the edges of the tile everywhere but beside sign in', () => {
    expect(uniforms(LOOKS.door, '').u_open).toBe(0);
    for (const look of ['dashboard', 'home', 'welcome', 'upgrade'] as const) expect(uniforms(LOOKS[look], '').u_open).toBe(1);
  });
});
