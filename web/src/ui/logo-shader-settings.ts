import { ShaderFitOptions, getShaderColorFromString } from '@paper-design/shaders';

/** What can be set on the logo's shader. A place starts from its row in `LOOKS` and may change any of it. */
export interface LogoSettings {
  /** Grain, from 0 (none) to 1 */
  noise: number;
  contour: number; angle: number; innerGlow: number; outerGlow: number;
  /** 1: the star alone, its heat ends softly in the ground. 0: cut out of our round tile, whose edges glow too. */
  open: number;
  /** The colour behind it */
  back: string;
  scale: number; x: number; y: number;
  /** The moment of its movement at which it starts. The still pictures show this one. */
  frame: number;
  speed: number;
  /** Points it draws for each point of the page, at least, and never more than `most` in all */
  points: number; most: number;
  /** It starts this many ms after its place is ready: starting costs the graphics card a moment */
  after: number;
  /** It stops when nobody has done anything for 20 seconds. A side panel stays open for hours. */
  rests: boolean;
  /** Without a graphics card, or with graphics acceleration turned off in the browser: at most this many points and pictures a second */
  few: number; pictures: number;
}

/** Our trademark: the settings of the first dashboard's heatmap, to the letter. A place may change them. */
export const TRADEMARK: LogoSettings = {
  noise: 1, contour: 1, angle: 90, innerGlow: 0.75, outerGlow: 0.25, open: 0, back: '#111111', scale: 2, x: 0, y: 0, speed: 0.25,
  frame: 3500, points: 2, most: 1920 * 1080 * 4, after: 350, rests: false, few: 5e5, pictures: 20
};
/** The side panel is open for hours, on a darker ground, and often on computers without a graphics card */
const PANEL: LogoSettings = { ...TRADEMARK, open: 1, back: '#080808', most: 1.5e6, after: 3000, rests: true, few: 7e4, pictures: 15 };

export const LOOKS = {
  /** Behind the greeting of the dashboard, on black. It fills the whole card, so that the grain goes from edge to edge; the logo is above the numbers. */
  dashboard: { ...TRADEMARK, speed: 0.1, contour: 2, open: 1, back: '#000000', scale: 1.45, y: -0.08 },
  /** Beside sign in and sign up. Its box is a square, so the logo is smaller to be seen whole. */
  door: { ...TRADEMARK, scale: 1.4, contour: 2, outerGlow: 0.15, innerGlow: 0.85, angle: 270 },
  /** The side panel's Home, with room for the greeting at the left */
  home: { ...PANEL, x: 0.24 },
  /** The side panel's Welcome */
  welcome: { ...PANEL, scale: 1.5, x: 0.12, y: -0.02 },
  /** Where an upgrade is made, in the side panel and in Studio. It moves faster: it says that something happens. */
  upgrade: { ...PANEL, scale: 1.5, x: 0.12, y: -0.02, frame: 2000, speed: 1.5, after: 0, rests: false },
} satisfies Record<string, LogoSettings>;
export type LogoLook = keyof typeof LOOKS;

/** Our logo as the shader reads it: in its tile, or alone */
export const picture = (s: LogoSettings) => (s.open ? '/star-open.png' : '/star.png');
/** `image`: that picture */
export const uniforms = <T,>(s: LogoSettings, image: T) => ({
  u_image: image, u_contour: s.contour, u_angle: s.angle, u_noise: s.noise, u_innerGlow: s.innerGlow, u_outerGlow: s.outerGlow, u_open: s.open,
  u_colorBack: getShaderColorFromString(s.back),
  u_colors: [getShaderColorFromString('#ffffff'), getShaderColorFromString('#000000')],
  u_colorsCount: 2, u_fit: ShaderFitOptions.contain, u_offsetX: s.x, u_offsetY: s.y,
  u_originX: 0.5, u_originY: 0.5, u_rotation: 0, u_scale: s.scale, u_worldHeight: 0, u_worldWidth: 0
});
