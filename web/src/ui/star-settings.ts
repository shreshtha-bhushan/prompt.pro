import { ShaderFitOptions, getShaderColorFromString } from '@paper-design/shaders';

/** The star of the dashboard, web/src/components/home/WorkspaceHero.tsx, placed for the panel, and for Home in the dashboard. */
export const STARS = {
  home: { scale: 2.1, x: 0.24, y: 0.02, frame: 3500, speed: 0.25 },
  dashboard: { scale: 2.1, x: 0.2, y: 0.05, frame: 3500, speed: 0.25 },
  welcome: { scale: 1.5, x: 0.12, y: -0.02, frame: 3500, speed: 0.25 },
  upgrade: { scale: 1.5, x: 0.12, y: -0.02, frame: 2000, speed: 1.5 }
};

export const uniforms = (place: keyof typeof STARS, image: HTMLImageElement) => ({
  u_image: image, u_contour: 1, u_angle: 90, u_noise: 1, u_innerGlow: 0.75, u_outerGlow: 0.25,
  u_colorBack: getShaderColorFromString('#080808'),
  u_colors: [getShaderColorFromString('#ffffff'), getShaderColorFromString('#000000')],
  u_colorsCount: 2, u_fit: ShaderFitOptions.contain, u_offsetX: STARS[place].x, u_offsetY: STARS[place].y,
  u_originX: 0.5, u_originY: 0.5, u_rotation: 0, u_scale: STARS[place].scale, u_worldHeight: 0, u_worldWidth: 0
});
