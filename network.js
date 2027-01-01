/**
 * DesignSystemNetwork: a glowing neural web on a dark background (Three.js r128, vendor/three), seen in an
 * isometric (orthographic) projection.
 *
 * The scene follows the reference marketing/reference/neural-network-illuminated-stockcake.jpg:
 *  - a dense geodesic cluster with a bright core in the middle,
 *  - a sheet of nodes around it joined by thin lines (every node to its nearest neighbours, so the web is a loose
 *    triangulation), with spokes running from the cluster out into the web,
 *  - glass spheres of very different sizes, tiny bright dots and a few big soft out-of-focus orbs,
 *  - small twinkling sparks floating in the volume.
 * Signals run along the lines and light up the nodes they reach.
 *
 * Colours: half of the static elements (nodes, lines) use the triad built from the Primary colour (primary /
 * secondary / tertiary in a 60 / 30 / 10 ratio), the other half are greys tinted with the same hue. Signals and sparks
 * are always coloured. The palette is read from the CSS variables on <html>, so the Primary picker recolours it live.
 *
 * It is a fixed full-viewport background (z-index -1, never captures the pointer). Mouse movement gives a little
 * parallax. Over empty page space (not over text or controls) nodes can be hovered (highlight) and clicked (a burst
 * of signals spreads from the node).
 *
 * Options (all optional): { parent, reducedMotion, maxFps }.   <html data-no-network> disables it;
 * <html data-network-ui="off"> keeps it as a faint backdrop (used on article pages).
 */
(() => {
  'use strict';

  // ---- config ----------------------------------------------------------------------------------------------
  const NODE_SPREAD = 1.5;          // the points of the web sit this many times further from the cluster
  const Z_SPREAD = 0.3;             // the web is stretched along the Z axis (depth) by this factor
  const WEB_RADIUS = 12;            // radius of the sheet of nodes (world units)
  const WEB_NODES = 2;            // scattered nodes around the cluster
  const WEB_MIN_DIST = 0.35;        // minimum distance between scattered nodes
  const GLASS_SPHERES = 30;         // of the scattered nodes: glass spheres (the rest are small bright dots)
  const BOKEH_ORBS = 6;             // big soft out-of-focus orbs near the edges
  const CLUSTER_WEB_NODES = 30;     // extra small nodes in a halo around the cluster, so many lines run into it
  const PERIPH_NEAR = 6.5 * NODE_SPREAD;          // lines and nodes further than this from the cluster start to fade...
  const PERIPH_FAR = 15 * NODE_SPREAD;            // ...and are at their faintest at this distance
  const PERIPH_FADE = 0.75;         // how much of their brightness is lost out on the periphery
  const FILL_SHARE = 0;             // share of the possible translucent fills between the lines running out of the cluster
  const FILL_MAX = 0;               // at most this many of them
  const FILL_ALPHA = 0.055;         // their opacity (very faint)
  const CLUSTER_WEB_REACH = 7.0;    // nodes this close to the cluster get extra neighbours and several spokes
  const SPOKE_SHARE = 0.4;          // share of the cluster points that send a line out into the web (the labelled points always do)
  const SPHERE_SHARE = 0;           // share of the big spheres and orbs that are kept (1 = all the junctions that qualify)
  const WEB_WEB_LINKS = 2;          // a scattered node has at most this many lines to other scattered nodes
  const WEB_MAX_LINKS = 3;          // ...and at most this many in total (the third one is a line to the cluster)
  const NEIGHBOURS = 2;             // every scattered node is joined to this many nearest neighbours
  const BLUR_FROM = 0.22;           // glass spheres bigger than this radius start to go out of focus
  const BLUR_RANGE = 0.4;           // ...and are fully blurred (times BLUR_MAX) this much bigger
  const BLUR_MAX = 0.8;             // 0 = crisp glass, 1 = a soft flat disc
  const BLUR_SHRINK = 0.28;         // out-of-focus spheres are drawn this much smaller (at full blur)
  const CLUSTER_RADIUS = 2;      // geodesic cluster (its size before it is flattened)
  const SHELL_ALPHA = 0.06;        // opacity of the cluster's shell: a translucent surface stretched between its connecting lines
  const CLUSTER_FLAT = 0.9;        // vertical squash: 1 = a ball, smaller = a flatter disc that blends into the web
  const CLUSTER_CENTER = [2.4, 0.2, -1.6];   // the cluster sits off-centre, inside the web (world x, y, z)
  const FOCUS_NEAR = 2.5;           // depth of field: distance from the focal plane (the cluster) that stays sharp...
  const FOCUS_FAR = 11;             // ...and the distance at which things are fully out of focus
  const FAR_FADE = 0.5;             // how much the spheres behind the focal plane are dimmed
  // the cluster is a small spring-mass system: points joined by springs that can snap when overstretched, and new springs
  // form when two points come close (see _stepCluster / _clusterTopology)
  const PH_STIFFNESS = 60;          // spring stiffness of a bond
  const PH_BOND_DAMP = 1.5;         // damping of the relative motion along a bond
  const PH_DRAG = 1.3;              // drag on every point (1/s)
  const PH_ANCHOR = 5.0;            // a weak pull back towards each point's place in the shape, so the cluster keeps its form
  const PH_NOISE = 0.8;             // thermal jitter (speed gained per sqrt(second))
  const PH_REPEL = 80;              // soft repulsion between points that get too close
  const BREAK_STRAIN = 1.65;        // a bond snaps when stretched beyond this many times its rest length
  const FORM_DIST = 0.8;            // two unconnected points closer than this (times the usual bond length) may bond
  const IDLE_AFTER = 20;            // seconds without input (mouse, scroll, keys, touch) after which the scene drops to IDLE_FPS
  const IDLE_FPS = 30;              // a page left open does not need 60 fps: this halves the work of the GPU and the CPU
  const KICK_EVERY = [2.2, 4.6];    // seconds between disturbances that tear the cluster a little
  const KICK_IMPULSE = [1.5, 2.8];  // how hard they push
  const MAX_DEGREE = 6, MIN_DEGREE = 3;   // bonds per point
  const PH_SCALE = CLUSTER_RADIUS / 0.78;   // noise and kicks grow with the cluster, so it deforms by the same share of its size
  const PH_SPEED = 0.12;            // the whole cluster (motion, tears, new bonds, fades) runs at this share of real time: slow and smooth
  const PH_STEP = 1 / 90;           // physics time step (s)
  const BOND_SPARES = 160;          // spare line slots for new bonds
  const SHELL_CAP = 900;            // most triangles in the cluster's shell
  const CLUSTER_DEFORM = 0.34;     // how far the cluster departs from a sphere (0.10 = radius varies by about +-10%)
  const CLUSTER_DETAIL = 2;         // icosahedron subdivision (2 = 162 vertices)
  // texts pinned to points of the cluster (spread over it; each one fades out when its point turns to the back)
  const CLUSTER_LABELS = [
    "Tokens", "Components", "Patterns", "Consistency", "Documentation", "Testing",
    "A11Y", "Collaboration"];
  const LABEL_REACH = 30;           // px: leader line from the point to its text
  const SPARKS = 10;                 // slow free-floating particles with no lines (always visible, drifting near the cluster)
  // fixed places of particles on the screen (x: -1 left .. 1 right, y: -1 bottom .. 1 top), by index
  const SPARK_PLACES = [[0.75, -0.6], [-0.22, -0.6], [-0.66, 0.86]];   // start places on the screen (-1..1), in the order of SPARK_LABELS: "Forgotten rule" 7/8 of the width from the left and 4/5 of the height from the top; "Unused token" lower middle; "Accessibility gap" at the top left; after that they belong to the scene
  const ATTRACT_IN = 130;           // a point of the web within this many px of the pointer is drawn towards it (lightly)
  const ATTRACT_OUT = 230;          // ...and lets go when the pointer gets further than this from where the point rests
  const ATTRACT_PULL = 0.4;         // how much of the distance to the pointer the point covers
  const ATTRACT_MAX_PX = 70;        // the most a point travels towards the pointer (px on the screen)
  const ATTRACT_EASE = 5;           // how quickly it follows (1/s)
  const ATTRACT_RETURN = 2.2;       // how quickly it goes back to its place after it lets go (1/s)
  const SPARK_LABELS = ['Forgotten rule', 'Unused token', 'Accessibility gap'];
  const COLOR_SHARE = 0.5;          // share of static nodes / lines drawn in the triad colours (the rest is grey)
  const SECONDARY_HUE_SHIFT = 120;  // triad: secondary = primary hue + 120, tertiary = + 240
  const TERTIARY_HUE_SHIFT = 240;
  const WAVE_INTERVAL = 2.6;        // seconds between waves of signals
  const PULSE_SPEED = 2.0;          // world units per second (inside the cluster)
  const PULSE_OUTER = 0.6;          // outside the cluster the signals travel at this share of that speed (twice as slow)
  const CLUSTER_LINE = 0.5;         // the bonds inside the cluster are drawn at this share of their brightness (and carry no signals)
  const OUTER_LINE = 0.75;          // lines outside the cluster are drawn at this share of their brightness
  const MAX_PULSES = 160;
  const TRAIL = 1;                  // points per pulse: only a faint head, the tail is a line streak (see PULSE_SEGS)
  const RAY_MAX = 6;                // soft rays from a hovered point to its neighbours
  const RAY_SEGS = 8;
  const RAY_ALPHA = 0.24;
  const PULSE_SEGS = 10;            // segments of the streak that follows a pulse
  const PULSE_TAIL = 1.8;           // length of that streak, in world units
  const VIEW_HEIGHT = 17;           // visible height in world units (orthographic camera)
  const MIN_VIEW_WIDTH = 27;        // on portrait screens the view is widened so the whole web fits
  const ISO_ELEVATION = 0.6155;     // atan(1 / sqrt(2)): the true isometric elevation, in radians
  const ISO_AZIMUTH = Math.PI / 4;  // 45 degrees
  const ORBIT_PERIOD = 50;          // seconds for one slow sway of the view
  const AUTO_YAW = 0.03;            // rad/s: the whole scene turns slowly by itself (one turn in ~3.5 min), so every label comes to the front

  const DRAG_YAW = 0.006, DRAG_PITCH = 0.004;   // rad per pixel dragged
  const DRAG_FOLLOW = 7;            // 1/s: how fast the view follows the pointer (lower = softer; the pointer events only move a target)
  const SPIN_DECAY = 2.0;           // 1/s: how slowly the turn dies out after letting go
  const SCROLL_YAW = 0.5;           // radians the whole network turns around the vertical axis per screen height scrolled (y)
  const SCROLL_PITCH = 0.28;        // amplitude of the tilt forwards and back while scrolling (x)
  const SCROLL_ROLL = 0.14;         // amplitude of the roll while scrolling (z)
  const ORBIT_ANGLE = 0.12;         // radians, amplitude of the sway
  const ZOOM_START = 1.4;           // on arrival the view is zoomed in this much, with the whole cluster in the upper right
  const SIDE_X = 1.0;               // where the cluster ends up while scrolling: screen x (-1..1); 1 = on the right edge, so only part of it shows
  const SIDE_Y = 0.12;              // ...and its screen y
  const SIDE_ZOOM = 2.3;            // extra zoom on the cluster once it sits at the side
  const SIDE_DONE = 0.35;           // page progress (0 top .. 1 bottom) by which the cluster has settled at the side
  const DIM_MAX = 0.78;             // how dark the animation gets once the first screen is left (opacity of the veil), so the text on top is easy to read
  const DIM_FROM = 0.5, DIM_TO = 1.1;   // the dimming runs between these scroll positions, in screen heights (0.5 = half a screen down)
  const LABEL_DIM = 0.65;           // the texts of the animation fade by this much at the same time
  const START_X = 0.4;              // where the cluster sits on arrival (-1..1 across the screen, 1 = right edge)
  const START_Y = 0.3;              // ...(1 = top edge)
  const SCROLL_RANGE = 1.1;         // ...and it opens up to the whole web over this many screen heights of scrolling
  const NETWORK_SHIFT = 0.3;        // the web is moved to the right by this fraction of the half width
  const STATIC_TIME = 9;            // seconds simulated before the single frame shown to reduced-motion users

  // ---- helpers ---------------------------------------------------------------------------------------------
  function hslToRgb(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const k = (n) => (n + h / 30) % 12;
    const ch = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [ch(0), ch(8), ch(4)];
  }
  function parseColor(str) {
    const rgb = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(str);
    if (rgb) return [rgb[1] / 255, rgb[2] / 255, rgb[3] / 255];
    const srgb = /color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(str);
    if (srgb) return [+srgb[1], +srgb[2], +srgb[3]];
    return null;
  }
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Elements that count as page content: the pointer is over text or a control, not over empty background.
  const CONTENT = 'a,button,input,textarea,select,label,dialog,img,svg,p,h1,h2,h3,h4,h5,li,blockquote,.card,.row,.slider-track,.topnav,.picker';

  // ---- shaders ---------------------------------------------------------------------------------------------
  const FOG = 'uniform float uFogNear;\nuniform float uFogFar;\nuniform float uFocus;\n' +
    // the whole scene is lit from the upper left of the screen: things there are brighter, those in the lower right dimmer
    'uniform vec3 uCenter;\n' +
    // out on the periphery of the network, lines and nodes are fainter
    'float periph(vec3 p) { return 1.0 - ' + PERIPH_FADE.toFixed(2) + ' * smoothstep(' + PERIPH_NEAR.toFixed(1) + ', ' + PERIPH_FAR.toFixed(1) + ', distance(p, uCenter)); }\n' +
    'float litBy(vec4 mv) { return clamp(1.0 + 0.038 * dot(mv.xy, vec2(-0.6, 0.8)), 0.55, 1.3); }\n';

  const NODE_VS = FOG + `
attribute vec3 aColor;
attribute float aGlow;
attribute float aBlur;
varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vGlow; varying float vFade; varying float vBlur; varying float vDim;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  float dd = -mv.z - uFocus;   // > 0: behind the focal plane (further from the camera)
  float farB = smoothstep(${FOCUS_NEAR.toFixed(1)}, ${FOCUS_FAR.toFixed(1)}, dd);
  float nearB = smoothstep(${(FOCUS_NEAR * 2).toFixed(1)}, ${(FOCUS_FAR * 1.3).toFixed(1)}, -dd) * 0.6;
  vBlur = clamp(max(aBlur, max(farB, nearB) * 0.9), 0.0, 1.0);
  vDim = 1.0 - ${FAR_FADE.toFixed(2)} * farB;
  vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
  vV = vec3(0.0, 0.0, 1.0);   // orthographic camera: the view direction is the same everywhere
  vCol = aColor; vGlow = aGlow;
  vFade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv) * periph(instanceMatrix[3].xyz);
  gl_Position = projectionMatrix * mv;
}`;
  // glass: faint body, bright rim (fresnel), a small specular spot; flashes and hover brighten it
  const NODE_FS = `
varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vGlow; varying float vFade; varying float vBlur; varying float vDim;
void main() {
  vec3 n = normalize(vN); vec3 v = normalize(vV);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.0);
  float sharp = 1.0 - vBlur;
  vec3 l = normalize(vec3(-0.5, 0.7, 0.6));
  float spec = pow(max(dot(reflect(-l, n), v), 0.0), 48.0);
  vec3 col = vCol * (0.16 + 0.95 * fres * sharp + 1.0 * vGlow) + vec3(1.0) * spec * 0.6 * sharp + mix(vCol, vec3(1.0), 0.65) * fres * vGlow * sharp;
  // out of focus: no crisp rim, but still a ball. The edge fades away, light falls softly from the upper left
  // (bright side, dark side), with a broad highlight and a faint rim, so it keeps its volume
  float disc = smoothstep(0.0, 0.6, ndv);
  float lam = clamp(dot(n, l) * 0.5 + 0.5, 0.0, 1.0);
  float hi = pow(max(dot(reflect(-l, n), v), 0.0), 8.0);
  vec3 body = vCol * (0.12 + 1.05 * lam * lam);
  col += (body * disc + vec3(1.0) * hi * 0.32 + vCol * fres * 0.3) * vBlur;
  float a = mix(0.55 + 0.45 * fres, disc * 0.95, vBlur) * vFade;
  gl_FragColor = vec4(col, a * vDim);
}`;

  const POINT_VS = FOG + `
uniform float uScale;
attribute vec3 aColor;
attribute float aSize;
attribute float aGlow;
attribute float aHot;   // 1 for the small points (of the cluster and on the lines): a white-hot centre
attribute float aKeep;  // 1 for the free particles: never dimmed by fog, light or distance
varying vec3 vCol; varying float vGlow; varying float vFade; varying float vHot;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vCol = aColor; vGlow = aGlow; vHot = aHot;
  vFade = mix((1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv) * periph(position), 0.9, aKeep);
  gl_PointSize = max(aSize * uScale, aHot * 2.6 + aKeep * 4.5);   // the cluster's points never shrink below a couple of pixels   // orthographic: pixels per world unit
  gl_Position = projectionMatrix * mv;
}`;
  const POINT_FS = `
varying vec3 vCol; varying float vGlow; varying float vFade; varying float vHot;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float g = exp(-r * r * 5.0) * (1.0 - smoothstep(0.85, 1.0, r));
  // a tiny, intensely glowing centre (the cluster's points): white-hot in the middle, falling off into the colour
  float hot = exp(-r * r * 22.0) * vHot;
  vec3 col = mix(vCol, vec3(1.0), hot * 0.85);
  gl_FragColor = vec4(col, (g * vGlow + hot * (0.9 + 0.6 * vGlow)) * vFade);
}`;

  // the free particles are small cubes: flat shaded, light from the upper left (view space), never dimmed away
  const CUBE_VS = `
attribute vec3 aColor;
varying vec3 vN; varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
  vCol = aColor;
  gl_Position = projectionMatrix * mv;
}`;
  const CUBE_FS = `
varying vec3 vN; varying vec3 vCol;
void main() {
  vec3 n = normalize(vN);
  vec3 l = normalize(vec3(-0.5, 0.7, 0.6));
  float diff = max(dot(n, l), 0.0);
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.0);
  vec3 col = vCol * (0.22 + 0.7 * diff) + mix(vCol, vec3(1.0), 0.6) * rim * 0.35;
  gl_FragColor = vec4(col, 0.95);
}`;

  // the streak behind a pulse: a thin line that fades out towards its tail
  const TAIL_VS = FOG + `
attribute vec3 aColor;
attribute float aAlpha;
varying vec4 vOut;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float fade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv) * periph(position);
  vOut = vec4(aColor, aAlpha * fade);
  gl_Position = projectionMatrix * mv;
}`;

  const LINE_VS = FOG + `
attribute vec3 aColor;
attribute float aWeight;
attribute vec2 aPair;
attribute float aGlow;
attribute float aFade;   // 0..1: bonds fade in when they form and out when they snap
varying vec4 vOut;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float fade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv) * periph(position);
  float a = (0.045 + 0.34 * aWeight * aWeight) * (0.75 + aGlow * 2.2);
  vOut = vec4(aColor, a * fade * aFade);
  gl_Position = projectionMatrix * mv;
}`;
  const LINE_FS = `
varying vec4 vOut;
void main() { gl_FragColor = vOut; }`;

  // ---- component -------------------------------------------------------------------------------------------
  class DesignSystemNetwork {
    constructor(options = {}) {
      this.opts = options;
      this.parent = options.parent || document.body;
      this.mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
      this.maxFps = options.maxFps || (this.mobile ? 30 : 60);
      this.maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);   // the scene is soft glow and thin lines: 1.5x is enough, 2x draws 78% more pixels for no visible gain
      this.quality = 1;
      this.t = 0;
      this.raf = 0;
      this.last = 0;
      this.lastDraw = 0;
      this.slow = 0;
      this.running = false;
      this.destroyed = false;
      this.dim = document.documentElement.getAttribute('data-network-ui') === 'off';
      this.pointer = { x: 0, y: 0, active: false, onBackground: false };
      this.mouse = { x: 0, y: 0, sx: 0, sy: 0 };
      this.hoverNode = -1; this.rayNode = -1;
      this.autoYaw = 0; this.dragYaw = 0; this.dragPitch = 0; this.dragYawT = 0; this.dragPitchT = 0; this.spinVel = 0; this.drag = null;
      this.waveTimer = 0.3;
      this.pulses = [];
      this.rng = mulberry32(20260501);
      this.paper = [0.09, 0.09, 0.1];

      this.mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      this._onResize = this._onResize.bind(this);
      this._onVisibility = this._onVisibility.bind(this);
      this._onMotion = this._onMotion.bind(this);
      this.lastInput = performance.now();
      this._onWake = () => { this.lastInput = performance.now(); };
      this._onMove = this._onMove.bind(this);
      this._onLeave = this._onLeave.bind(this);
      this._onDown = this._onDown.bind(this);
      this._onUp = this._onUp.bind(this);
      this._onLost = (e) => { e.preventDefault(); this.stop(); };
      this._onRestored = () => { this._draw(); if (!this.reduced) this.start(); };
      this._frame = this._frame.bind(this);

      try {
        this._initThree();
      } catch (err) {
        console.warn('[DesignSystemNetwork] WebGL unavailable:', err);
        this.destroy();
        return;
      }
      this._build();
      this._readPalette();
      this._applyColors();
      this._resize();

      window.addEventListener('resize', this._onResize);
      document.addEventListener('visibilitychange', this._onVisibility);
      this.mqMotion.addEventListener('change', this._onMotion);
      ['scroll', 'wheel', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, this._onWake, { passive: true }));
      window.addEventListener('pointermove', this._onMove, { passive: true });
      window.addEventListener('pointerdown', this._onDown, { passive: true });
      window.addEventListener('pointerup', this._onUp, { passive: true });
      window.addEventListener('pointercancel', this._onUp, { passive: true });
      document.documentElement.addEventListener('mouseleave', this._onLeave);
      this.canvas.addEventListener('webglcontextlost', this._onLost);
      this.canvas.addEventListener('webglcontextrestored', this._onRestored);
      // recolour live when the Primary picker changes the CSS variables on <html>
      this.observer = new MutationObserver(() => { this._readPalette(); this._applyColors(); if (!this.running) this._draw(); });
      this.observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });

      // pre-roll, so the first frame already has signals in flight
      this._warm(this.reduced ? STATIC_TIME : 1.6);
      if (this.reduced) this._draw(); else this.start();
    }

    get reduced() {
      return this.opts.reducedMotion !== undefined ? this.opts.reducedMotion : this.mqMotion.matches;
    }

    // ---- three setup ----------------------------------------------------------------------------------
    _initThree() {
      const T = window.THREE;
      this.renderer = new T.WebGLRenderer({ antialias: !this.mobile, alpha: true, powerPreference: 'high-performance' });
      this.canvas = this.renderer.domElement;
      this.canvas.className = 'dsn-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      // reading pages (data-network-ui="off"): keep the network as a faint backdrop so it never competes with the text
      if (this.dim) this.canvas.style.opacity = '0.28';
      this.parent.insertBefore(this.canvas, this.parent.firstChild);
      if (!this.dim) {
        // a veil that darkens the whole animation while the page scrolls
        this.veil = document.createElement('div');
        this.veil.className = 'dsn-veil';
        this.veil.setAttribute('aria-hidden', 'true');
        this.parent.insertBefore(this.veil, this.canvas.nextSibling);
      }
      this.scene = new T.Scene();
      this.camera = new T.OrthographicCamera(-15, 15, 8.5, -8.5, 1, 140);
      this.group = new T.Group();
      this.scene.add(this.group);
      this.camDist = 50;
      this.uniforms = {
        uFogNear: { value: this.camDist - 6 },
        uFogFar: { value: this.camDist + 17 },
        uFocus: { value: this.camDist },
        uCenter: { value: new T.Vector3(CLUSTER_CENTER[0], CLUSTER_CENTER[1], CLUSTER_CENTER[2]) },
        uScale: { value: 50 },
      };
    }

    // blue-noise scatter in a disc: every new point keeps a minimum distance to the others
    _scatter(count) {
      const rng = this.rng;
      const pts = [];
      let tries = 0;
      const rMin = CLUSTER_RADIUS * 1.15 + 0.5, rMax = WEB_RADIUS * 0.8;
      while (pts.length < count && tries++ < 6000) {
        // all round the cluster, in 3D: a random direction on a sphere and a distance from the cluster
        const r = rMin + (rMax - rMin) * Math.pow(rng(), 0.8);
        const u = rng() * 2 - 1, a = rng() * Math.PI * 2, q = Math.sqrt(1 - u * u);
        const x = CLUSTER_CENTER[0] + Math.cos(a) * q * r * 1.12;
        const y = CLUSTER_CENTER[1] + u * r * 0.85;
        const z = CLUSTER_CENTER[2] + Math.sin(a) * q * r * 0.95 * Z_SPREAD;
        const md = WEB_MIN_DIST * (0.7 + 0.5 * (r / rMax));
        if (pts.some((p) => Math.hypot(p.x - x, p.y - y, p.z - z) < md)) continue;
        pts.push({ x, y, z, r });
      }
      return pts;
    }

    _build() {
      const T = window.THREE;
      const rng = this.rng;
      this.nodes = [];
      this.edges = [];
      const edgeKeys = new Set();
      const addNode = (n) => {
        const node = Object.assign({
          id: this.nodes.length, pos: new T.Vector3(), base: new T.Vector3(), radius: 0.1, type: 'dot',
          ph: [rng() * 6.283, rng() * 6.283, rng() * 6.283], fr: [0.3 + rng() * 0.3, 0.3 + rng() * 0.3, 0.3 + rng() * 0.3],
          wob: 1, blur: 0, colored: rng() < COLOR_SHARE, pick: rng(), grey: rng(), baseGlow: 0.4, haloMul: 1, haloGlow: 0.3,
          flash: 0, hover: 0, adj: [], near: new Set(),
        }, n);
        node.pos.copy(node.base);
        this.nodes.push(node);
        return node;
      };
      const isWeb = (n) => n.type !== 'cluster' && n.type !== 'core';
      const addEdge = (a, b, weight, cluster, force) => {
        if (a === b) return null;
        const key = a < b ? a + '-' + b : b + '-' + a;
        if (edgeKeys.has(key)) return null;
        if (!force) {   // a scattered point keeps only 2-3 lines
          const A = this.nodes[a], B = this.nodes[b];
          if (isWeb(A) && isWeb(B) && (A.adj.length >= WEB_WEB_LINKS || B.adj.length >= WEB_WEB_LINKS)) return null;
          if (isWeb(A) !== isWeb(B) && (isWeb(A) ? A : B).adj.length >= WEB_MAX_LINKS) return null;
        }
        edgeKeys.add(key);
        const e = { id: this.edges.length, a, b, weight, cluster: !!cluster, colored: cluster ? true : rng() < COLOR_SHARE, pick: rng(), grey: rng() };
        this.edges.push(e);
        this.nodes[a].adj.push({ edge: e, other: b });
        this.nodes[b].adj.push({ edge: e, other: a });
        this.nodes[a].near.add(b); this.nodes[b].near.add(a);
        return e;
      };

      // the bright core of the cluster (a halo only: it has no sphere and cannot be hovered)
      this.core = addNode({ type: 'core', radius: 0.01, baseGlow: 0, haloGlow: 0.18, haloMul: 1, wob: 0 });
      this.core.base.set(CLUSTER_CENTER[0], CLUSTER_CENTER[1], CLUSTER_CENTER[2]);

      // geodesic cluster: the vertices of a subdivided icosahedron joined along its edges
      const ico = new T.IcosahedronGeometry(1, CLUSTER_DETAIL);
      const verts = [];
      const pos = ico.attributes.position;
      const keyOf = (x, y, z) => Math.round(x * 1000) + ',' + Math.round(y * 1000) + ',' + Math.round(z * 1000);
      const index = new Map();
      for (let i = 0; i < pos.count; i++) {
        const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
        if (!index.has(k)) {
          index.set(k, verts.length);
          verts.push(new T.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
        }
      }
      // a smooth, low-frequency bump field over the sphere (fixed in the cluster's own frame, so it turns with it)
      const bump = (v) => {
        const f = Math.sin(v.x * 2.1 + 0.7) * Math.cos(v.y * 1.7 + 1.9) + 0.6 * Math.sin(v.z * 2.6 + 2.3) * Math.cos(v.x * 1.3 + 0.4)
          + 0.55 * Math.sin(v.x * 5.3 + v.z * 3.1 + 1.1) * Math.cos(v.y * 4.4 + 0.3)   // plus a finer, lumpier layer
          + 0.4 * Math.cos(v.z * 7.1 - v.x * 2.2 + 0.6) * Math.sin(v.y * 6.3 + 2.0);   // and bumps / dents on top
        return clamp(f / 1.6, -1, 1);
      };
      verts.forEach((v) => {
        const k = 1 + CLUSTER_DEFORM * bump(v);
        v.multiplyScalar(k);
        v.x *= 1.16; v.z *= 0.94; v.y *= CLUSTER_FLAT;   // practically a ball, only slightly out of round   // a flatter disc that spreads into the web instead of a ball
      });
      this.clusterCenter = new T.Vector3(CLUSTER_CENTER[0], CLUSTER_CENTER[1], CLUSTER_CENTER[2]);
      // the points on the cluster: tiny, like single bright pixels, each with its own intensity
      this.clusterNodes = verts.map((v) => {
        const inten = 0.2 + 0.8 * Math.pow(rng(), 1.6);
        return addNode({
          type: 'cluster', unit: v.clone(), radius: 0.0016 + 0.0012 * rng(), baseGlow: 0.22 + 0.6 * inten, haloMul: 15, haloGlow: 0.025 + 0.28 * inten, inten, colored: true, wob: 0.15,
        });
      });
      this.clusterFaces = [];
      for (let i = 0; i < pos.count; i += 3) {
        const ids = [0, 1, 2].map((j) => this.clusterNodes[index.get(keyOf(pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j)))].id);
        addEdge(ids[0], ids[1], 0.3, true); addEdge(ids[1], ids[2], 0.3, true); addEdge(ids[2], ids[0], 0.3, true);
        this.clusterFaces.push(ids);
      }
      ico.dispose();
      this._initClusterPhysics();

      // scattered nodes: glass spheres of very different sizes, small bright dots and big soft orbs near the edges
      const pts = this._scatter(WEB_NODES);
      const order = pts.map((p, i) => i).sort(() => rng() - 0.5);
      const kind = new Array(pts.length).fill('dot');
      let bokeh = 0, glass = 0;
      for (const i of order) {
        if (bokeh < BOKEH_ORBS && pts[i].r > WEB_RADIUS * 0.55) { kind[i] = 'bokeh'; bokeh++; }
        else if (glass < GLASS_SPHERES) { kind[i] = 'sphere'; glass++; }
      }
      // a denser halo of small nodes around the cluster (the web is thickest there)
      for (let tries = 0, added = 0; added < CLUSTER_WEB_NODES && tries < 4000; tries++) {
        const rr = CLUSTER_RADIUS * 1.25 + 0.4 + (CLUSTER_WEB_REACH - 1.2) * Math.pow(rng(), 0.8);
        const u = rng() * 2 - 1, a = rng() * Math.PI * 2, q = Math.sqrt(1 - u * u);   // any direction round the cluster
        const x = CLUSTER_CENTER[0] + Math.cos(a) * q * rr * 1.15, y = CLUSTER_CENTER[1] + u * rr * 0.85, z = CLUSTER_CENTER[2] + Math.sin(a) * q * rr * 0.95;
        if (pts.some((p) => Math.hypot(p.x - x, p.y - y, p.z - z) < 0.85)) continue;
        pts.push({ x, y, z, r: WEB_RADIUS * 0.3 }); kind.push('dot'); added++;
      }
      // the whole web is pushed outwards, away from the cluster
      pts.forEach((p) => {
        p.x = CLUSTER_CENTER[0] + (p.x - CLUSTER_CENTER[0]) * NODE_SPREAD;
        p.y = CLUSTER_CENTER[1] + (p.y - CLUSTER_CENTER[1]) * NODE_SPREAD;
        p.z = CLUSTER_CENTER[2] + (p.z - CLUSTER_CENTER[2]) * NODE_SPREAD;
      });
      pts.forEach((p, i) => {
        const base = new T.Vector3(p.x, p.y, p.z);
        if (kind[i] === 'sphere') {
          // the bigger the sphere, the more it is out of focus (small ones stay crisp)
          const r = 0.2 + 0.55 * Math.pow(rng(), 2.2);
          const blur = clamp((r - BLUR_FROM) / BLUR_RANGE, 0, 1) * BLUR_MAX;
          addNode({ type: 'sphere', base, radius: r * (1 - BLUR_SHRINK * blur), blur, baseGlow: 0.0, haloMul: 6 + blur * 4, haloGlow: 0.22 + blur * 0.1, wob: 1 });
        } else if (kind[i] === 'bokeh') {
          addNode({ type: 'bokeh', base, radius: 0.7 + 0.5 * rng(), baseGlow: 0, haloMul: 5.5, haloGlow: 0.2, wob: 0.6 });
        } else {
          addNode({ type: 'dot', base, radius: 0.045 + 0.045 * rng(), baseGlow: 0.5, haloMul: 12, haloGlow: 0.45, wob: 1 });
        }
      });

      // lines: every scattered node to its nearest neighbours (a loose triangulation), spokes from the cluster
      const scattered = this.nodes.filter((n) => n.type === 'sphere' || n.type === 'dot' || n.type === 'bokeh');
      const weightOf = (len) => clamp(1.1 - len / 5.5, 0.08, 1);
      for (const n of scattered) {
        const sorted = scattered.filter((m) => m !== n).map((m) => ({ m, d: n.base.distanceTo(m.base) })).sort((x, y) => x.d - y.d);
        const nearCl = n.base.distanceTo(this.clusterCenter) < (CLUSTER_RADIUS * 1.25 + CLUSTER_WEB_REACH) * NODE_SPREAD;
        const kn = nearCl ? NEIGHBOURS + 2 : NEIGHBOURS;
        for (let k = 0; k < kn && k < sorted.length; k++) addEdge(n.id, sorted[k].m.id, weightOf(sorted[k].d) * (nearCl ? 1.15 : 1), false);
        // a few longer, fainter connections
        if (rng() < 0.08 && sorted.length > 6) addEdge(n.id, sorted[4 + Math.floor(rng() * 3)].m.id, 0.1 + 0.15 * rng(), false);
      }
      // the cluster is woven into the web. Every point of the cluster sends out about the same number of lines
      // (SPOKE_SHARE of them, plus every labelled one): each picks a web node on its own side, preferring nodes that have few spokes already
      const vAt = (v) => v.unit.clone().multiplyScalar(CLUSTER_RADIUS).add(this.clusterCenter);
      const pool = scattered.filter((n) => n.base.distanceTo(this.clusterCenter) < 10.5 * NODE_SPREAD);
      const load = new Map(pool.map((n) => [n.id, 0]));
      const outDir = pool.map((n) => n.base.clone().sub(this.clusterCenter).normalize());
      const labelled = new Set(this._labelPoints().map((i) => this.clusterNodes[i].id));   // the pinned texts always have a line out
      const vertexOrder = this.clusterNodes.slice().sort(() => rng() - 0.5);
      for (const v of vertexOrder) {
        const vp = vAt(v), u = v.unit.clone().normalize();
        const count = labelled.has(v.id) || rng() < SPOKE_SHARE ? 1 : 0;
        for (let k = 0; k < count; k++) {
          let best = -1, bs = 1e9, bd = 0;
          pool.forEach((n, i) => {
            if (n.near.has(v.id) || n.adj.length >= WEB_MAX_LINKS) return;
            const d = n.base.distanceTo(vp);
            const sc = d + 1.6 * (1 - outDir[i].dot(u)) + 1.1 * load.get(n.id);
            if (sc < bs) { bs = sc; best = i; bd = d; }
          });
          if (best < 0) break;
          const n = pool[best];
          load.set(n.id, load.get(n.id) + 1);
          addEdge(v.id, n.id, clamp(1.0 - bd / 10, 0.14, 0.9), false);
        }
      }
      // faint translucent fills between some of the lines that run out of the cluster: triangles made of a cluster vertex and two
      // web nodes that are joined to each other, or of two neighbouring cluster vertices and one web node
      const isCl = (id) => this.nodes[id].type === 'cluster';
      const hasEdge = (a, b) => edgeKeys.has(a < b ? a + '-' + b : b + '-' + a);
      const spokesOf = (n) => n.adj.filter((x) => isCl(x.other)).map((x) => x.other);
      const cand = [];
      for (const n of scattered) {
        const S = spokesOf(n);
        for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (hasEdge(S[i], S[j])) cand.push([S[i], S[j], n.id]);
      }
      for (const e of this.edges) {
        if (e.cluster || isCl(e.a) || isCl(e.b) || this.nodes[e.a].type === 'core' || this.nodes[e.b].type === 'core') continue;
        const Sa = spokesOf(this.nodes[e.a]), Sb = spokesOf(this.nodes[e.b]);
        for (const v of Sa) if (Sb.includes(v)) cand.push([v, e.a, e.b]);
      }
      cand.sort(() => rng() - 0.5);
      this.fills = cand.slice(0, Math.min(FILL_MAX, Math.round(cand.length * FILL_SHARE))).map((ids) => ({ ids, k: 0.5 + 0.5 * rng() }));

      // every node keeps at least one line
      for (const n of scattered) {
        if (n.adj.length) continue;
        let best = null, bd = 1e9;
        for (const m of scattered) { if (m === n || m.adj.length >= WEB_WEB_LINKS) continue; const d = n.base.distanceTo(m.base); if (d < bd) { bd = d; best = m; } }
        if (!best) for (const m of scattered) { if (m === n) continue; const d = n.base.distanceTo(m.base); if (d < bd) { bd = d; best = m; } }
        if (best) addEdge(n.id, best.id, weightOf(bd), false, true);
      }

      // big spheres and orbs only sit at junctions, where several lines meet, and never near the cluster:
      // every scattered node starts as a small dot, then the best-connected ones far from the cluster become spheres
      // the points on the lines are like the cluster's: tiny, bright centres, each with its own intensity
      const dotProps = () => { const inten = 0.2 + 0.8 * Math.pow(rng(), 1.6); return { type: 'dot', radius: 0.002 + 0.0015 * rng(), baseGlow: 0.45 + 0.9 * inten, haloMul: 18, haloGlow: 0.06 + 0.4 * inten, inten, wob: 1, blur: 0 }; };
      scattered.forEach((n) => Object.assign(n, dotProps()));
      const clearOf = (CLUSTER_RADIUS * 1.25 + CLUSTER_WEB_REACH) * NODE_SPREAD + 1.0;   // keep this far from the cluster
      const picks = [];
      scattered
        .filter((n) => n.base.distanceTo(this.clusterCenter) > clearOf)
        .map((n) => ({ n, k: n.adj.length + rng() * 1.5 }))
        .sort((a, b) => b.k - a.k)
        .forEach(({ n }) => {
          if (picks.length >= GLASS_SPHERES + BOKEH_ORBS || n.adj.length < 3) return;
          if (picks.some((p) => p.base.distanceTo(n.base) < 2.4)) return;   // not two big ones on top of each other
          picks.push(n);
        });
      picks.length = Math.round(picks.length * SPHERE_SHARE);   // fewer big spheres overall (the best-connected junctions stay)
      let orbs = 0, balls = 0;
      picks.slice().sort((a, b) => b.base.length() - a.base.length()).forEach((n) => {
        if (orbs < BOKEH_ORBS && n.base.length() > WEB_RADIUS * 0.5) {
          Object.assign(n, { type: 'bokeh', radius: 0.7 + 0.5 * rng(), baseGlow: 0, haloMul: 5.5, haloGlow: 0.2, wob: 0.6, blur: 0 }); orbs++;
        } else if (balls < GLASS_SPHERES) {
          const r = 0.2 + 0.55 * Math.pow(rng(), 2.2);
          const blur = clamp((r - BLUR_FROM) / BLUR_RANGE, 0, 1) * BLUR_MAX;
          Object.assign(n, { type: 'sphere', radius: r * (1 - BLUR_SHRINK * blur), blur, baseGlow: 0.0, haloMul: 6 + blur * 4, haloGlow: 0.22 + blur * 0.1, wob: 1 }); balls++;
        }
      });

      // sphere nodes (instanced glass)
      const n = this.nodes.length;
      const sphere = new T.SphereGeometry(1, 20, 14);
      this.aNodeColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      this.aNodeGlow = new T.InstancedBufferAttribute(new Float32Array(n), 1);
      this.aNodeGlow.setUsage(T.DynamicDrawUsage);
      this.aNodeBlur = new T.InstancedBufferAttribute(new Float32Array(n), 1);
      this.nodes.forEach((nd, i) => this.aNodeBlur.setX(i, nd.blur));
      sphere.setAttribute('aBlur', this.aNodeBlur);
      sphere.setAttribute('aColor', this.aNodeColor);
      sphere.setAttribute('aGlow', this.aNodeGlow);
      this.nodeMat = new T.ShaderMaterial({
        vertexShader: NODE_VS, fragmentShader: NODE_FS, uniforms: this.uniforms,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      });
      this.nodeMesh = new T.InstancedMesh(sphere, this.nodeMat, n);
      this.nodeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.nodeMesh.frustumCulled = false;
      this.nodeMesh.renderOrder = 3;
      this.group.add(this.nodeMesh);
      this.tmpMat = new T.Matrix4();
      this.tmpScale = new T.Vector3();
      this.tmpQuat = new T.Quaternion();

      // halos: one soft sprite per node (fake bloom, also the out-of-focus orbs and the core)
      this.haloGeo = new T.BufferGeometry();
      this.haloPos = new Float32Array(n * 3);
      this.haloCol = new Float32Array(n * 3);
      this.haloSize = new Float32Array(n);
      this.haloHot = new Float32Array(n);
      this.haloGlow = new Float32Array(n);
      this.haloKeep = new Float32Array(n);   // 1 for the points that carry a text: they are never dimmed away
      this.haloGeo.setAttribute('position', new T.BufferAttribute(this.haloPos, 3).setUsage(T.DynamicDrawUsage));
      this.haloGeo.setAttribute('aColor', new T.BufferAttribute(this.haloCol, 3));
      this.haloGeo.setAttribute('aSize', new T.BufferAttribute(this.haloSize, 1));
      this.haloGeo.setAttribute('aHot', new T.BufferAttribute(this.haloHot, 1));
      this.haloGeo.setAttribute('aKeep', new T.BufferAttribute(this.haloKeep, 1));
      this.haloGeo.setAttribute('aGlow', new T.BufferAttribute(this.haloGlow, 1).setUsage(T.DynamicDrawUsage));
      this.pointMat = new T.ShaderMaterial({
        vertexShader: POINT_VS, fragmentShader: POINT_FS, uniforms: this.uniforms,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      });
      this.halos = new T.Points(this.haloGeo, this.pointMat);
      this.halos.frustumCulled = false;
      this.halos.renderOrder = 2;
      this.group.add(this.halos);

      // lines
      const m = this.edges.length;
      this.linePos = new Float32Array(m * 6);
      this.lineCol = new Float32Array(m * 6);
      this.lineWeight = new Float32Array(m * 2);
      this.linePair = new Float32Array(m * 4);
      this.lineGlow = new Float32Array(m * 2);
      this.lineFade = new Float32Array(m * 2).fill(1);
      this.edges.forEach((e, i) => {
        this.lineWeight[i * 2] = this.lineWeight[i * 2 + 1] = e.weight;
        this.lineFade[i * 2] = this.lineFade[i * 2 + 1] = e.cluster ? CLUSTER_LINE : OUTER_LINE;
        this.linePair[i * 4] = this.linePair[i * 4 + 2] = e.a;
        this.linePair[i * 4 + 1] = this.linePair[i * 4 + 3] = e.b;
      });
      this.lineGeo = new T.BufferGeometry();
      this.lineGeo.setAttribute('position', new T.BufferAttribute(this.linePos, 3).setUsage(T.DynamicDrawUsage));
      this.lineGeo.setAttribute('aColor', new T.BufferAttribute(this.lineCol, 3));
      this.lineGeo.setAttribute('aWeight', new T.BufferAttribute(this.lineWeight, 1));
      this.lineGeo.setAttribute('aPair', new T.BufferAttribute(this.linePair, 2).setUsage(T.DynamicDrawUsage));
      this.lineGeo.setAttribute('aFade', new T.BufferAttribute(this.lineFade, 1).setUsage(T.DynamicDrawUsage));
      this.lineGeo.setAttribute('aGlow', new T.BufferAttribute(this.lineGlow, 1).setUsage(T.DynamicDrawUsage));
      this.lineMat = new T.ShaderMaterial({
        vertexShader: LINE_VS, fragmentShader: LINE_FS, uniforms: this.uniforms,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      });
      this.lines = new T.LineSegments(this.lineGeo, this.lineMat);
      this.lines.frustumCulled = false;
      this.lines.renderOrder = 1;
      this.group.add(this.lines);

      // sparks: tiny twinkling points floating in the volume
      this.sparks = [];
      for (let i = 0; i < SPARKS; i++) {
        // spread evenly round the cluster (by angle), at different distances and heights, so they stay in view
        this.sparks.push({
          a0: ((i + 0.3 * rng()) / SPARKS) * Math.PI * 2 + 0.5,   // direction from the cluster (on the screen)
          rho: i < SPARK_LABELS.length ? 1.2 + 0.4 * rng() : 0.95 + 0.3 * rng(),   // distance from the cluster, as a share of the screen height (the ones with a text are the furthest)
          spin: (rng() < 0.5 ? -1 : 1) * (0.012 + 0.02 * rng()),   // slow circling (rad/s)
          ph: rng() * 6.283, size: 0.13 + 0.07 * rng(), r1: rng(), r2: rng(),
          fix: SPARK_PLACES[i] || null,   // a start place on the screen (-1..1), turned into a place in the scene; null: hangs round the cluster
        });
      }
      this.sparkPos = new Float32Array(SPARKS * 3);
      this.sparkCol = new Float32Array(SPARKS * 3);
      this.sparkSize = new Float32Array(SPARKS);
      this.sparkGlow = new Float32Array(SPARKS);
      this.sparkGeo = new T.BufferGeometry();
      this.sparkGeo.setAttribute('position', new T.BufferAttribute(this.sparkPos, 3).setUsage(T.DynamicDrawUsage));
      this.sparkGeo.setAttribute('aColor', new T.BufferAttribute(this.sparkCol, 3));
      this.sparkGeo.setAttribute('aSize', new T.BufferAttribute(this.sparkSize, 1));
      this.sparkGeo.setAttribute('aGlow', new T.BufferAttribute(this.sparkGlow, 1).setUsage(T.DynamicDrawUsage));
      this.sparkGeo.setAttribute('aHot', new T.BufferAttribute(new Float32Array(this.sparkGlow.length), 1));
      this.sparkGeo.setAttribute('aKeep', new T.BufferAttribute(new Float32Array(this.sparkGlow.length).fill(1), 1));
      this.sparkPoints = new T.Points(this.sparkGeo, this.pointMat);
      this.sparkPoints.frustumCulled = false;
      this.sparkPoints.renderOrder = 4;
      this.sparkPoints.visible = false;   // (the particles are drawn as cubes below; the points only keep their data)
      this.group.add(this.sparkPoints);
      const box = new T.BoxGeometry(1, 1, 1);
      this.cubeCol = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3);
      box.setAttribute('aColor', this.cubeCol);
      this.cubeMat = new T.ShaderMaterial({ vertexShader: CUBE_VS, fragmentShader: CUBE_FS, transparent: true, depthWrite: false });
      this.cubeMesh = new T.InstancedMesh(box, this.cubeMat, SPARKS);
      this.cubeMesh.frustumCulled = false;
      this.cubeMesh.renderOrder = 5;
      this.group.add(this.cubeMesh);
      this._buildLabels();   // after the sparks exist: some of them carry a text too

      // pulses: a pool of points (TRAIL points per pulse)
      const pc = MAX_PULSES * TRAIL;
      this.pPos = new Float32Array(pc * 3);
      this.pCol = new Float32Array(pc * 3);
      this.pSize = new Float32Array(pc);
      this.pGlow = new Float32Array(pc);
      this.pulseGeo = new T.BufferGeometry();
      this.pulseGeo.setAttribute('position', new T.BufferAttribute(this.pPos, 3).setUsage(T.DynamicDrawUsage));
      this.pulseGeo.setAttribute('aColor', new T.BufferAttribute(this.pCol, 3).setUsage(T.DynamicDrawUsage));
      this.pulseGeo.setAttribute('aSize', new T.BufferAttribute(this.pSize, 1).setUsage(T.DynamicDrawUsage));
      this.pulseGeo.setAttribute('aGlow', new T.BufferAttribute(this.pGlow, 1).setUsage(T.DynamicDrawUsage));
      this.pulseGeo.setAttribute('aHot', new T.BufferAttribute(new Float32Array(this.pGlow.length), 1));
      this.pulsePoints = new T.Points(this.pulseGeo, this.pointMat);
      this.pulsePoints.frustumCulled = false;
      this.pulsePoints.renderOrder = 5;
      this.group.add(this.pulsePoints);

      const ts = MAX_PULSES * PULSE_SEGS + RAY_MAX * RAY_SEGS;   // the streaks of the pulses, then the hover rays
      this.tailPos = new Float32Array(ts * 6);
      this.tailCol = new Float32Array(ts * 6);
      this.tailAlpha = new Float32Array(ts * 2);
      this.tailGeo = new T.BufferGeometry();
      this.tailGeo.setAttribute('position', new T.BufferAttribute(this.tailPos, 3).setUsage(T.DynamicDrawUsage));
      this.tailGeo.setAttribute('aColor', new T.BufferAttribute(this.tailCol, 3).setUsage(T.DynamicDrawUsage));
      this.tailGeo.setAttribute('aAlpha', new T.BufferAttribute(this.tailAlpha, 1).setUsage(T.DynamicDrawUsage));
      this.tailMat = new T.ShaderMaterial({
        vertexShader: TAIL_VS, fragmentShader: LINE_FS, uniforms: this.uniforms,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      });
      this.tails = new T.LineSegments(this.tailGeo, this.tailMat);
      this.tails.frustumCulled = false;
      this.tails.renderOrder = 5;
      this.group.add(this.tails);

      // the cluster's shell: one translucent triangle per face, so the surface fills the space between the lines
      const fc = SHELL_CAP + this.fills.length;
      this.shellPos = new Float32Array(fc * 9);
      this.shellCol = new Float32Array(fc * 9);
      this.shellAlpha = new Float32Array(fc * 3);
      this.shellGeo = new T.BufferGeometry();
      this.shellGeo.setAttribute('position', new T.BufferAttribute(this.shellPos, 3).setUsage(T.DynamicDrawUsage));
      this.shellGeo.setAttribute('aColor', new T.BufferAttribute(this.shellCol, 3).setUsage(T.DynamicDrawUsage));
      this.shellGeo.setAttribute('aAlpha', new T.BufferAttribute(this.shellAlpha, 1).setUsage(T.DynamicDrawUsage));
      this.shellMat = new T.ShaderMaterial({
        vertexShader: TAIL_VS, fragmentShader: LINE_FS, uniforms: this.uniforms,
        transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      });
      this.shell = new T.Mesh(this.shellGeo, this.shellMat);
      this.shell.frustumCulled = false;
      this.shell.renderOrder = 1;
      this.group.add(this.shell);
    }

    // ---- palette --------------------------------------------------------------------------------------
    _readPalette() {
      const cs = getComputedStyle(document.documentElement);
      let h = parseFloat(cs.getPropertyValue('--g-color-primary-h'));
      let s = parseFloat(cs.getPropertyValue('--g-color-primary-s')) / 100;
      let l = parseFloat(cs.getPropertyValue('--g-color-primary-l')) / 100;
      if (isNaN(h)) h = 48;
      if (isNaN(s)) s = 0.8;
      if (isNaN(l)) l = 0.5;
      this.primary = hslToRgb(h, s, l);
      this.secondary = hslToRgb((h + SECONDARY_HUE_SHIFT) % 360, s, l);
      this.tertiary = hslToRgb((h + TERTIARY_HUE_SHIFT) % 360, s, l);
      // every connecting line has the same colour (a pale tint of the primary); signals are a lighter shade of it
      this.lineColor = mix3(this.primary, [1, 1, 1], 0.4);
      this.pulseColor = mix3(this.primary, [1, 1, 1], 0.7);
      // greys share the hue of the primary colour
      this.greys = [0.55, 0.72, 0.9].map((v) => hslToRgb(h, 0.1, v));
      const c = parseColor(getComputedStyle(document.body).backgroundColor) || parseColor(cs.backgroundColor);
      if (c) this.paper = c;
      // light theme: the scene is drawn as before (light on dark) and the canvas is inverted by CSS, so the lines and points
      // end up dark on a light page; the clear colour is then the inverse of the page colour
      this.light = document.documentElement.getAttribute('data-theme') === 'light';
      const pr = this.light ? [1 - this.paper[0], 1 - this.paper[1], 1 - this.paper[2]] : this.paper;
      this.renderer.setClearColor(new window.THREE.Color(pr[0], pr[1], pr[2]), this.light ? 1 : 0);   // dark: transparent, so the page gradient and grain show through under the animation; light: opaque (the canvas is inverted, which needs a solid base)
      this.canvas.style.filter = this.light ? 'invert(1) hue-rotate(180deg)' : '';
    }

    // triad in a 60 / 30 / 10 ratio: r in [0, 1)
    _triad(r) { return r < 0.6 ? this.primary : (r < 0.9 ? this.secondary : this.tertiary); }

    _greyOf(item) { return this.greys[Math.min(2, Math.floor(item.grey * 3))]; }

    _nodeColor(node) {
      if (node.type === 'core') return mix3(this.primary, [1, 1, 1], 0.45);
      if (node.type === 'cluster') return mix3(this.secondary, [1, 1, 1], 0.3);   // the cluster is in the Secondary colour
      if (node.colored) return this._triad(node.pick);
      return this._greyOf(node);
    }

    _applyColors() {
      this.nodes.forEach((n, i) => {
        const c = this._nodeColor(n);
        this.aNodeColor.setXYZ(i, c[0], c[1], c[2]);
        // halos are tinted with a brighter version of the node colour
        const hc = mix3(c, [1, 1, 1], 0.25);
        this.haloCol[i * 3] = hc[0]; this.haloCol[i * 3 + 1] = hc[1]; this.haloCol[i * 3 + 2] = hc[2];
        this.haloSize[i] = n.type === 'core' ? 5.2 : n.radius * n.haloMul;
        this.haloHot[i] = (n.type === 'cluster' || n.type === 'dot') ? 1 : 0;
      });
      this.aNodeColor.needsUpdate = true;
      this.haloGeo.attributes.aColor.needsUpdate = true;
      this.haloGeo.attributes.aSize.needsUpdate = true;
      this.edges.forEach((e, i) => {
        const c = this.lineColor;
        for (let k = 0; k < 2; k++) {
          this.lineCol[i * 6 + k * 3] = c[0]; this.lineCol[i * 6 + k * 3 + 1] = c[1]; this.lineCol[i * 6 + k * 3 + 2] = c[2];
        }
      });
      this.lineGeo.attributes.aColor.needsUpdate = true;
      // sparks: the ones with a text are in Primary, the loose ones alternate between Secondary and Tertiary (each a little lighter or darker)
      this.sparks.forEach((s, i) => {
        const base = i < SPARK_LABELS.length ? this.primary : (i % 2 ? this.tertiary : this.secondary);
        const c = mix3(base, [1, 1, 1], 0.2 + 0.2 * s.r1);
        this.sparkCol[i * 3] = c[0]; this.sparkCol[i * 3 + 1] = c[1]; this.sparkCol[i * 3 + 2] = c[2];
        this.sparkSize[i] = s.size;
      });
      this.sparkGeo.attributes.aColor.needsUpdate = true;
      this.sparkGeo.attributes.aSize.needsUpdate = true;
      this.cubeCol.array.set(this.sparkCol);
      this.cubeCol.needsUpdate = true;
    }

    // ---- simulation -----------------------------------------------------------------------------------
    _rand() { return this.rng(); }

    // a signal leaves node `from` along one of its lines
    _spawn(from, item, kind, hops) {
      if (this.pulses.length >= MAX_PULSES || !item) return;
      if (this.pulses.some((q) => q.edge === item.edge)) return;   // only one light at a time on a line
      this.pulses.push({ edge: item.edge, from, to: item.other, t: 0, kind, hops, power: kind === 'cascade' ? 1.3 : 1 });
    }

    // a line that may carry a signal: outside the cluster, and not running into it
    _signalEdge(node, it) {
      return node.type !== 'cluster' && !it.edge.cluster && this.nodes[it.other].type !== 'cluster';
    }

    _randomItem(node, avoid) {
      const open = node.adj.filter((it) => this._signalEdge(node, it));   // signals never touch the cluster: not its bonds, not its points, not the lines into it
      const list = open.filter((it) => it.other !== avoid);
      const pool = list.length ? list : open;
      if (!pool.length) return null;
      // stronger lines are picked more often
      let sum = 0;
      for (const it of pool) sum += 0.15 + it.edge.weight;
      let r = this._rand() * sum;
      for (const it of pool) { r -= 0.15 + it.edge.weight; if (r <= 0) return it; }
      return pool[pool.length - 1];
    }

    _wave() {
      const walkers = this.nodes.filter((n) => n.type !== 'core' && n.type !== 'bokeh' && n.type !== 'cluster' && n.adj.length);
      const count = 2 + Math.floor(this._rand() * 2);
      for (let i = 0; i < count; i++) {
        const start = walkers[Math.floor(this._rand() * walkers.length)];   // waves start outside the cluster
        start.flash = Math.max(start.flash, 0.6);
        this._spawn(start.id, this._randomItem(start, -1), 'forward', 0);
      }
    }

    // click: a burst of signals spreads from the node
    cascade(nodeId) {
      const n = this.nodes[nodeId];
      if (!n || this.reduced || !n.adj.length) return;
      n.flash = 1;
      for (const it of n.adj.filter((x) => this._signalEdge(n, x)).slice(0, 6)) this._spawn(n.id, it, 'cascade', 0);
      if (!this.running) this.start();
    }

    _sim(dt) {
      if (this.bonds) {
        const sdt = dt * PH_SPEED;
        if (!this.reduced) {
          this.phAcc += sdt;
          let steps = 0;
          while (this.phAcc >= PH_STEP && steps < 4) { this._stepCluster(PH_STEP); this.phAcc -= PH_STEP; steps++; }
          if (this.phAcc > PH_STEP * 4) this.phAcc = 0;
          this._clusterTopology(sdt);
        }
        this._fadeCluster(sdt);
      }
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) { this._wave(); this.waveTimer += WAVE_INTERVAL; }

      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const p = this.pulses[i];
        const len = this.nodes[p.from].base.distanceTo(this.nodes[p.to].base) || 1;
        const inside = this.nodes[p.from].type === 'cluster' && this.nodes[p.to].type === 'cluster';
        p.t += (dt * PULSE_SPEED * (inside ? 1 : PULSE_OUTER)) / len;
        if (p.t < 1) continue;
        // arrived: flash the node, then pass the signal on along a line (never straight back)
        const to = this.nodes[p.to];
        to.flash = Math.max(to.flash, 0.9);
        const maxHops = p.kind === 'cascade' ? 4 : 6;
        if (p.hops < maxHops && to.adj.length) {
          if (p.kind === 'cascade') {
            const branches = Math.min(2, to.adj.length);
            for (let j = 0; j < branches; j++) this._spawn(to.id, this._randomItem(to, p.from), 'cascade', p.hops + 1);
          } else if (this._rand() < 0.88) {
            this._spawn(to.id, this._randomItem(to, p.from), 'forward', p.hops + 1);
            if (this._rand() < 0.3) this._spawn(to.id, this._randomItem(to, p.from), 'forward', p.hops + 1);
          }
        }
        this.pulses.splice(i, 1);
      }

      const decay = Math.exp(-dt * 3.2);
      for (const n of this.nodes) n.flash = (n.type === 'cluster' || n.type === 'core') ? 0 : n.flash * decay;   // the cluster never flashes
      // smooth hover highlight
      const k = 1 - Math.exp(-dt * 10);
      const hov = this.hoverNode >= 0 ? this.nodes[this.hoverNode] : null;
      for (const n of this.nodes) {
        const target = hov ? (n === hov ? 1 : (hov.near.has(n.id) ? 0.35 : 0)) : 0;
        n.hover += (target - n.hover) * k;
      }
      this.t += dt;
    }

    // run the simulation without drawing (initial state, reduced motion)
    _warm(seconds) {
      const step = 1 / 30;
      for (let s = 0; s < seconds; s += step) this._sim(step);
    }

    // ---- per-frame buffers ----------------------------------------------------------------------------
    _update() {
      const t = this.t;
      const move = this.reduced ? 0 : 1;
      const spin = 0.7;   // the cluster does not rotate (a fixed angle); it only breathes a little
      const cs = Math.cos(spin), sn = Math.sin(spin);

      this._attract();
      this.nodes.forEach((n, i) => {
        if (n.type === 'cluster') n.base.copy(n.q);   // placed by the physics
        n.pos.set(
          n.base.x + Math.sin(t * n.fr[0] + n.ph[0]) * 0.1 * n.wob * move + (n.off ? n.off.x : 0),
          n.base.y + Math.cos(t * n.fr[1] + n.ph[1]) * 0.14 * n.wob * move + (n.off ? n.off.y : 0),
          n.base.z + Math.sin(t * n.fr[2] + n.ph[2]) * 0.1 * n.wob * move + (n.off ? n.off.z : 0));
        // the cluster does not pulse: no twinkling, and signals do not make its points flash
        const still = n.type === 'cluster' || n.type === 'core';
        const glow = Math.min(2.6, n.baseGlow + (still ? 0 : n.flash) + n.hover * 1.6);
        // bokeh orbs and the core are drawn only as halos
        const sc = (n.type === 'bokeh' || n.type === 'core') ? 0 : n.radius * (1 + 0.3 * n.flash + 1.0 * n.hover);
        this.tmpScale.set(sc, sc, sc);
        this.tmpMat.compose(n.pos, this.tmpQuat, this.tmpScale);
        this.nodeMesh.setMatrixAt(i, this.tmpMat);
        this.aNodeGlow.setX(i, glow);
        this.haloPos[i * 3] = n.pos.x; this.haloPos[i * 3 + 1] = n.pos.y; this.haloPos[i * 3 + 2] = n.pos.z;
        const breathe = 1;   // the core does not pulse
        this.haloGlow[i] = (n.haloGlow + (n.baseGlow * 0.3) + glow * 0.8 * (n.type === 'bokeh' ? 0.4 : 1)) * breathe;
      });
      this.nodeMesh.instanceMatrix.needsUpdate = true;
      this.aNodeGlow.needsUpdate = true;
      this.haloGeo.attributes.position.needsUpdate = true;
      this.haloGeo.attributes.aGlow.needsUpdate = true;

      // lines follow the nodes; a flashing node lights its lines a little
      this.edges.forEach((e, i) => {
        const a = this.nodes[e.a], b = this.nodes[e.b];
        const o = i * 6;
        const gone = e.dyn && !e.live && !(e.fade > 0);   // an unused slot: a zero-length line
        this.linePos[o] = a.pos.x; this.linePos[o + 1] = a.pos.y; this.linePos[o + 2] = a.pos.z;
        this.linePos[o + 3] = gone ? a.pos.x : b.pos.x; this.linePos[o + 4] = gone ? a.pos.y : b.pos.y; this.linePos[o + 5] = gone ? a.pos.z : b.pos.z;
        const g = (e.cluster || a.type === 'cluster' || b.type === 'cluster') ? 0 : Math.max(a.flash, b.flash) * 0.35;   // no light on any line that touches the cluster
        this.lineGlow[i * 2] = this.lineGlow[i * 2 + 1] = g;
        if (e.dyn) this.lineFade[i * 2] = this.lineFade[i * 2 + 1] = e.fade * CLUSTER_LINE;
      });
      this.lineGeo.attributes.position.needsUpdate = true;
      this.lineGeo.attributes.aFade.needsUpdate = true;
      if (this.linePairDirty) { this.lineGeo.attributes.aPair.needsUpdate = true; this.linePairDirty = false; }
      this.lineGeo.attributes.aGlow.needsUpdate = true;
      this._updateFocus();
      this._updateCamera();
      this._updateShell();

      // the free particles twinkle softly (their positions are set after the camera, in _placeSparks)
      this.sparks.forEach((s, i) => {
        this.sparkGlow[i] = 0.75 + 0.25 * (0.5 + 0.5 * Math.sin(t * 1.2 * move + s.ph * 5));   // always clearly visible
      });
      this.sparkGeo.attributes.aGlow.needsUpdate = true;

      // pulses: a faint head and a thin streak that fades out behind it
      const pc = this.pulseColor;
      let w = 0;
      this.pulses.forEach((p, pi) => {
        const a = this.nodes[p.from].pos, b = this.nodes[p.to].pos;
        const len = a.distanceTo(b) || 1;
        const lp = Math.min(PULSE_TAIL / len, 1);
        const at = (u, out) => {
          const q = Math.max(0, Math.min(1, u));
          out[0] = a.x + (b.x - a.x) * q; out[1] = a.y + (b.y - a.y) * q; out[2] = a.z + (b.z - a.z) * q;
        };
        const p0 = this._p0 || (this._p0 = [0, 0, 0]), p1 = this._p1 || (this._p1 = [0, 0, 0]);
        // head
        at(p.t, p0);
        const o = w * 3;
        this.pPos[o] = p0[0]; this.pPos[o + 1] = p0[1]; this.pPos[o + 2] = p0[2];
        this.pCol[o] = pc[0]; this.pCol[o + 1] = pc[1]; this.pCol[o + 2] = pc[2];
        this.pSize[w] = 0.1;   // a small head
        this.pGlow[w] = 0.14 * p.power;
        w++;
        // streak
        for (let j = 0; j < PULSE_SEGS; j++) {
          const u0 = p.t - lp * j / PULSE_SEGS, u1 = p.t - lp * (j + 1) / PULSE_SEGS;
          at(u0, p0); at(u1, p1);
          const v = (pi * PULSE_SEGS + j) * 6;
          this.tailPos[v] = p0[0]; this.tailPos[v + 1] = p0[1]; this.tailPos[v + 2] = p0[2];
          this.tailPos[v + 3] = p1[0]; this.tailPos[v + 4] = p1[1]; this.tailPos[v + 5] = p1[2];
          for (let k = 0; k < 2; k++) { this.tailCol[v + k * 3] = pc[0]; this.tailCol[v + k * 3 + 1] = pc[1]; this.tailCol[v + k * 3 + 2] = pc[2]; }
          const ai = (pi * PULSE_SEGS + j) * 2;
          this.tailAlpha[ai] = u0 < 0 ? 0 : Math.pow(1 - j / PULSE_SEGS, 1.8) * 0.29 * p.power;
          this.tailAlpha[ai + 1] = u1 < 0 ? 0 : Math.pow(1 - (j + 1) / PULSE_SEGS, 1.8) * 0.29 * p.power;
        }
      });
      for (let i = w; i < MAX_PULSES * TRAIL; i++) { this.pGlow[i] = 0; this.pSize[i] = 0; }
      for (let i = this.pulses.length * PULSE_SEGS * 2; i < MAX_PULSES * PULSE_SEGS * 2; i++) this.tailAlpha[i] = 0;
      // hover: soft rays that leave the hovered point towards its neighbours and fade out on the way
      {
        const R0 = MAX_PULSES * PULSE_SEGS;
        if (this.hoverNode >= 0) this.rayNode = this.hoverNode;
        let src = this.rayNode >= 0 ? this.nodes[this.rayNode] : null;
        if (src && this.hoverNode < 0 && src.hover < 0.02) { this.rayNode = -1; src = null; }
        let ri = 0;
        if (src) {
          const amt = src.hover, rc = this.pulseColor;
          for (const x of src.adj) {
            if (ri >= RAY_MAX) break;
            const o = this.nodes[x.other].pos, a = src.pos;
            for (let j = 0; j < RAY_SEGS; j++) {
              const s0 = j / RAY_SEGS, s1 = (j + 1) / RAY_SEGS, v = (R0 + ri * RAY_SEGS + j) * 6, ai = (R0 + ri * RAY_SEGS + j) * 2;
              this.tailPos[v] = a.x + (o.x - a.x) * s0; this.tailPos[v + 1] = a.y + (o.y - a.y) * s0; this.tailPos[v + 2] = a.z + (o.z - a.z) * s0;
              this.tailPos[v + 3] = a.x + (o.x - a.x) * s1; this.tailPos[v + 4] = a.y + (o.y - a.y) * s1; this.tailPos[v + 5] = a.z + (o.z - a.z) * s1;
              for (let k = 0; k < 2; k++) { this.tailCol[v + k * 3] = rc[0]; this.tailCol[v + k * 3 + 1] = rc[1]; this.tailCol[v + k * 3 + 2] = rc[2]; }
              this.tailAlpha[ai] = Math.pow(1 - s0, 1.7) * RAY_ALPHA * amt;
              this.tailAlpha[ai + 1] = Math.pow(1 - s1, 1.7) * RAY_ALPHA * amt;
            }
            ri++;
          }
        }
        for (let i = (R0 + ri * RAY_SEGS) * 2; i < this.tailAlpha.length; i++) this.tailAlpha[i] = 0;
      }
      this.tailGeo.attributes.position.needsUpdate = true;
      this.tailGeo.attributes.aColor.needsUpdate = true;
      this.tailGeo.attributes.aAlpha.needsUpdate = true;
      this.pulseGeo.attributes.position.needsUpdate = true;
      this.pulseGeo.attributes.aColor.needsUpdate = true;
      this.pulseGeo.attributes.aSize.needsUpdate = true;
      this.pulseGeo.attributes.aGlow.needsUpdate = true;

      // camera: the isometric view, a slow sway and a little parallax from the mouse
      const k = this.reduced ? 1 : 0.06;
      const dragging = this.drag && this.drag.moved;   // while dragging, the pointer must not also move the view through the parallax
      this.mouse.sx += ((dragging ? 0 : this.mouse.x) - this.mouse.sx) * k;
      this.mouse.sy += ((dragging ? 0 : this.mouse.y) - this.mouse.sy) * k;
      const sway = Math.sin((t / ORBIT_PERIOD) * Math.PI * 2) * ORBIT_ANGLE * move;
      // while the page scrolls the whole network turns in all three axes (smoothed, so wheel steps do not jerk it)
      const still = this.dim || this.reduced;
      const sTarget = still ? 0 : (window.scrollY || 0) / Math.max(1, window.innerHeight);
      const sdt = this.running ? (this.dt || 0) : 0;
      if (this.scrollRot === undefined || sdt === 0) this.scrollRot = sTarget;
      else this.scrollRot += (sTarget - this.scrollRot) * (1 - Math.exp(-sdt * 4));
      const sr = this.scrollRot;
      const yaw = sr * SCROLL_YAW, pitch = Math.sin(sr * 0.8) * SCROLL_PITCH, roll = Math.sin(sr * 0.55) * SCROLL_ROLL;
      // slow turn by itself, plus whatever the visitor has dragged (with a little inertia after letting go)
      const adt = this.running ? (this.dt || 0) : 0;
      if (!this.dim && !this.reduced && !this.drag) this.autoYaw += adt * AUTO_YAW;
      // the pointer only moves a TARGET; the view eases towards it every frame (no jumps from bursty mouse events), and keeps coasting after letting go
      if (!this.drag && Math.abs(this.spinVel) > 1e-4) { this.dragYawT += this.spinVel * adt; this.spinVel *= Math.exp(-adt * SPIN_DECAY); }
      if (adt > 0) {
        const f = 1 - Math.exp(-adt * DRAG_FOLLOW);
        this.dragYaw += (this.dragYawT - this.dragYaw) * f;
        this.dragPitch += (this.dragPitchT - this.dragPitch) * f;
      } else { this.dragYaw = this.dragYawT; this.dragPitch = this.dragPitchT; }
      const az = ISO_AZIMUTH + sway + this.mouse.sx * 0.08 + yaw + this.autoYaw + this.dragYaw;
      const el = Math.max(0.12, Math.min(1.2, ISO_ELEVATION + Math.sin((t / ORBIT_PERIOD) * Math.PI * 2 + 1.3) * 0.03 * move - this.mouse.sy * 0.05 + pitch + this.dragPitch));
      const D = this.camDist;
      this.camera.position.set(D * Math.sin(az) * Math.cos(el), D * Math.sin(el), D * Math.cos(az) * Math.cos(el));
      this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);   // roll around the view axis
      this.camera.lookAt(0, 0, 0);
      this.camera.updateMatrixWorld();
    }

    // ---- texts pinned to points of the cluster -----------------------------------------------------------
    // the points are picked by farthest-point sampling, so the texts are spread evenly over the ball
    _labelPoints() {
      if (this.dim || !CLUSTER_LABELS.length) return [];
      const P = this.clusterNodes;
      const U = P.map((n) => n.unit.clone().normalize());
      const dir = new window.THREE.Vector3(-0.55, 0.5, 0.65).normalize();   // the first text sits towards the upper left, facing the viewer
      let first = 0, best = -2;
      U.forEach((u, i) => { const d = u.dot(dir); if (d > best) { best = d; first = i; } });
      const chosen = [first];
      const minD = U.map((u) => u.distanceTo(U[first]));
      while (chosen.length < CLUSTER_LABELS.length && chosen.length < P.length) {
        let k = 0, bd = -1;
        minD.forEach((d, i) => { if (d > bd) { bd = d; k = i; } });
        chosen.push(k);
        U.forEach((u, i) => { minD[i] = Math.min(minD[i], u.distanceTo(U[k])); });
      }
      return chosen;
    }

    _buildLabels() {
      const P = this.clusterNodes;
      const chosen = this._labelPoints();
      if (!chosen.length) return;
      this.labelBox = document.createElement("div");
      this.labelBox.className = "dsn-labels";
      this.labelBox.setAttribute("aria-hidden", "true");
      this.labels = chosen.map((i, j) => {
        const el = document.createElement("div");
        el.className = "dsn-label";
        el.innerHTML = '<i class="dsn-pin"></i><i class="dsn-tick"></i><span></span>';
        el.lastChild.textContent = CLUSTER_LABELS[j];
        this.labelBox.appendChild(el);
        this.haloKeep[P[i].id] = 1;
        return { node: P[i], el, tick: el.children[1], text: el.lastChild, op: -1, order: j };
      });
      this.haloGeo.attributes.aKeep.needsUpdate = true;
      // the free particles carry the "problems" of a design system: a smaller, dimmer text, no leader line
      SPARK_LABELS.slice(0, this.sparks.length).forEach((txt, i) => {
        const el = document.createElement("div");
        el.className = "dsn-label dsn-label--spark";
        el.innerHTML = '<i class="dsn-tick"></i><span></span>';
        el.lastChild.textContent = txt;
        this.labelBox.appendChild(el);
        this.labels.push({ spark: i, el, tick: el.firstChild, text: el.lastChild, op: -1, order: 100 + i });
      });
      this.parent.insertBefore(this.labelBox, (this.veil || this.canvas).nextSibling);
    }

    // the free particles float well away from the cluster but always stay on the canvas: each one circles the cluster
    // very slowly at its own distance (on the screen), and its place is kept inside the visible area
    _placeSparks() {
      if (!this.sparks || !this.camera) return;
      const cam = this.camera, T = window.THREE;
      const p = this._sp || (this._sp = new T.Vector3());
      const w = document.documentElement.clientWidth || window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight;   // the canvas is 100% of this (without a scrollbar)
      this._project(this.clusterCenter, p);
      const cx = p.x, cy = p.y, k = h / w;
      const t = this.t;
      const move = this.reduced ? 0 : 1;
      const mx = Math.min(0.9, 1 - 150 / w), my = 0.9;
      const pxPerUnit = this.uniforms.uScale.value / this.renderer.getPixelRatio();   // CSS pixels per world unit
      const q = this._sq || (this._sq = new T.Quaternion()), eu = this._se || (this._se = new T.Euler()), sc = this._ss || (this._ss = new T.Vector3()), m4 = this._sm || (this._sm = new T.Matrix4());
      const dp = clamp(((this.diveP || 0) - 0.02) / 0.2, 0, 1), free = dp * dp * (3 - 2 * dp);   // 0 at the top of the page, 1 a little way into it
      this.sparks.forEach((s, i) => {
        // each one hangs at its own place on the screen, round the cluster, and only levitates a little (a slow bob)
        let nx0, ny0;
        if (s.fix) {
          // a fixed one is placed once, as an offset from the cluster in the scene, so it turns with the camera like the rest of the web
          if (!s.off && this.base) {
            // the place is given on the arrival view (cluster at START_X/START_Y, zoom ZOOM_START), whatever the zoom is right now
            // the camera's own axes on arrival (the plain isometric view), so it does not depend on how far the camera has got yet
            const fwd = new T.Vector3(-Math.sin(ISO_AZIMUTH) * Math.cos(ISO_ELEVATION), -Math.sin(ISO_ELEVATION), -Math.cos(ISO_AZIMUTH) * Math.cos(ISO_ELEVATION));
            const rt = new T.Vector3().crossVectors(fwd, new T.Vector3(0, 1, 0)).normalize(), up = new T.Vector3().crossVectors(rt, fwd).normalize();
            const hw = this.base.halfW / ZOOM_START, hh = this.base.halfH / ZOOM_START;
            const dx = (s.fix[0] - START_X) * hw, dy = (s.fix[1] - START_Y) * hh;
            s.off = rt.multiplyScalar(dx).add(up.multiplyScalar(dy));
          }
          if (!s.off) { nx0 = s.fix[0]; ny0 = s.fix[1]; } else {
          p.copy(this.clusterCenter).add(s.off);
          this._project(p, p);
          nx0 = p.x; ny0 = p.y; }
        } else { nx0 = cx + Math.cos(s.a0) * s.rho * k * 1.2; ny0 = cy + Math.sin(s.a0) * s.rho; }
        // on arrival the cubes are kept inside the visible area; once the page scrolls they are free to drift out of view
        const fx = nx0 + Math.sin(t * 0.4 + s.ph * 1.3) * 0.004 * move, fy = ny0 + Math.sin(t * 0.55 + s.ph) * 0.016 * move;
        const nx = clamp(fx, -mx, mx) + (fx - clamp(fx, -mx, mx)) * free, ny = clamp(fy, -my, my) + (fy - clamp(fy, -my, my)) * free;
        p.set(cam.left + (nx * 0.5 + 0.5) * (cam.right - cam.left), cam.bottom + (ny * 0.5 + 0.5) * (cam.top - cam.bottom), -this.camDist).applyMatrix4(cam.matrixWorld);
        this.sparkPos[i * 3] = p.x; this.sparkPos[i * 3 + 1] = p.y; this.sparkPos[i * 3 + 2] = p.z;
        // the small cube turns slowly about all three axes
        eu.set(s.ph + t * (0.28 + 0.2 * s.r1), s.ph * 2 + t * (0.4 + 0.25 * s.r2), t * 0.17);
        q.setFromEuler(eu);
        sc.setScalar((5 + 3 * s.r2) / pxPerUnit);   // a constant size on the screen: edge of 5-8 px, at any zoom
        m4.compose(p, q, sc);
        this.cubeMesh.setMatrixAt(i, m4);
      });
      this.cubeMesh.instanceMatrix.needsUpdate = true;
      this.sparkGeo.attributes.position.needsUpdate = true;
    }

    _updateLabels() {
      if (!this.labels) return;
      const w = document.documentElement.clientWidth || window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight;   // the canvas is 100% of this (without a scrollbar)
      const T = window.THREE;
      const c = this._lc || (this._lc = new T.Vector3());
      const v = this._lv || (this._lv = new T.Vector3());
      const p = this._lp || (this._lp = new T.Vector3());
      const R = CLUSTER_RADIUS;
      c.copy(this.clusterCenter).applyMatrix4(this.camera.matrixWorldInverse);
      this._project(this.clusterCenter, p);
      const cx = (p.x * 0.5 + 0.5) * w, cy = (-p.y * 0.5 + 0.5) * h;
      const vis = [];
      const sv = this._ls || (this._ls = new T.Vector3());
      for (const L of this.labels) {
        const isSpark = L.spark !== undefined;
        const pos = isSpark ? sv.set(this.sparkPos[L.spark * 3], this.sparkPos[L.spark * 3 + 1], this.sparkPos[L.spark * 3 + 2]) : L.node.pos;
        v.copy(pos).applyMatrix4(this.camera.matrixWorldInverse);
        const k = clamp((v.z - c.z + 0.35 * R) / (0.6 * R), 0, 1);
        const front = isSpark ? 1 : k * k * (3 - 2 * k);   // 1 on the near side of the ball, 0 behind it (free particles are always shown)
        this._project(pos, p);
        const x = (p.x * 0.5 + 0.5) * w, y = (-p.y * 0.5 + 0.5) * h;
        const off = x < -40 || x > w + 40 || y < -20 || y > h + 20;
        const op = off ? 0 : Math.round((isSpark ? 1 : 0.3 + 0.7 * front) * 100) / 100;   // a text never disappears: at the back it is only dimmer
        if (op !== L.op) { L.el.style.opacity = op; L.op = op; }
        if (op === 0) continue;
        let dx = x - cx, dy = y - cy;
        const len = Math.hypot(dx, dy);
        if (len < 6) { dx = 0.7; dy = -0.7; } else { dx /= len; dy /= len; }
        if (!L.w) L.w = L.text.offsetWidth || 0;
        if (isSpark) {   // to the right of the particle, or to the left when there is no room before the screen edge
          L.x = x; L.y = y; L.side = x + 17 + L.w < w - 12; L.ex = 0; L.ey = -9; L.gap = 17; vis.push(L); continue;
        }
        // the side of the text only changes once the point is clearly on the other side of the cluster (no flicker near the middle)
        if (L.side === undefined || Math.abs(dx) > 0.3) L.side = dx >= 0;
        L.x = x; L.y = y; L.ex = dx * LABEL_REACH; L.ey = dy * LABEL_REACH; L.gap = 6;
        vis.push(L);
      }
      // the texts stay where their points put them (they may overlap): nothing is moved aside, so nothing jumps
      const ease = this.running ? 1 - Math.exp(-(this.dt || 0) * 7) : 1;   // small changes of direction are eased
      for (const L of vis) {
        // the side of the text is a continuous value (0 = the text runs to the left of its point, 1 = to the right), eased,
        // so when it changes sides the text glides across instead of jumping
        // a text that would run off the right edge of the screen goes to the left of its point (and the other way round on the left)
        const room = (this.sizeW || document.documentElement.clientWidth) - 12;
        const needR = L.x + L.ex + L.gap + (L.w || 0), needL = L.x + L.ex - L.gap - (L.w || 0);
        let side = L.side;
        if (side && needR > room && needL > 8) side = false;
        else if (!side && needL < 8 && needR <= room) side = true;
        const tSide = side ? 1 : 0;
        if (L.sx === undefined) { L.sx = L.ex; L.sy = L.ey; L.sa = tSide; }
        else { L.sx += (L.ex - L.sx) * ease; L.sy += (L.ey - L.sy) * ease; L.sa += (tSide - L.sa) * Math.min(1, ease * 0.7); }
        const px = L.x.toFixed(1), py = L.y.toFixed(1);
        L.el.style.transform = "translate(" + px + "px," + py + "px)";
        const reach = Math.hypot(L.sx, L.sy);
        L.tick.style.width = reach.toFixed(1) + "px";
        L.tick.style.transform = "rotate(" + Math.atan2(L.sy, L.sx).toFixed(3) + "rad)";
        // the whole text stays on the screen even when its point is at (or just beyond) the edge: it is pushed inwards
        const tw = L.w || 0, tx0 = L.x + L.sx + (L.sa * 2 - 1) * L.gap - (1 - L.sa) * tw;
        const shiftX = clamp(tx0, 8, Math.max(8, w - 12 - tw)) - tx0;
        L.text.style.transform = "translate(" + (L.sx + (L.sa * 2 - 1) * L.gap + shiftX).toFixed(1) + "px," + L.sy.toFixed(1) + "px) translate(" + (-(1 - L.sa) * 100).toFixed(1) + "%,-50%)";
      }
    }

    _project(v, out) {
      out.copy(v).project(this.camera);
      return out;
    }

    // points of the web (not the cluster) are drawn lightly towards the pointer when it comes near; when the pointer gets too far from
    // where a point rests, the point lets go of it and eases back to its place
    _attract() {
      const dt = this.running ? Math.min(this.dt || 0, 0.1) : 0;
      const T = window.THREE;
      const w = document.documentElement.clientWidth || window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight;
      const pr = this.pointer;
      const live = !this.reduced && pr.active && pr.onBackground && !(this.drag && this.drag.moved);
      const tmp = this._av || (this._av = new T.Vector3());
      const el = this.camera.matrixWorld.elements;
      const kPx = this.renderer.getPixelRatio() / this.uniforms.uScale.value;   // world units per CSS pixel
      for (const n of this.nodes) {
        if (n.type === 'core' || n.type === 'bokeh' || n.type === 'cluster') continue;
        if (!n.off && !live) continue;
        let tx = 0, ty = 0, follow = false;
        if (live) {
          this._project(n.base, tmp);
          const dx = pr.x - (tmp.x * 0.5 + 0.5) * w, dy = pr.y - (-tmp.y * 0.5 + 0.5) * h;
          const d = Math.hypot(dx, dy);
          if (n.att && d > ATTRACT_OUT) n.att = false;   // too far from its place: it lets go
          else if (!n.att && d < ATTRACT_IN) n.att = true;
          if (n.att) {
            follow = true;
            const m = Math.min(d * ATTRACT_PULL, ATTRACT_MAX_PX) / (d || 1);
            tx = dx * m; ty = dy * m;
          }
        } else n.att = false;
        if (!n.off) n.off = new T.Vector3();
        const o = n.off, r = 1 - Math.exp(-dt * (follow ? ATTRACT_EASE : ATTRACT_RETURN));
        const gx = follow ? (el[0] * tx - el[4] * ty) * kPx : 0, gy = follow ? (el[1] * tx - el[5] * ty) * kPx : 0, gz = follow ? (el[2] * tx - el[6] * ty) * kPx : 0;
        o.x += (gx - o.x) * r; o.y += (gy - o.y) * r; o.z += (gz - o.z) * r;
        if (!follow && o.lengthSq() < 1e-6) n.off = null;
      }
    }

    // hover: the nearest node under the pointer (only over empty page space)
    _updateHover() {
      const w = document.documentElement.clientWidth || window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight;   // the canvas is 100% of this (without a scrollbar)
      const tmp = this._tmpV || (this._tmpV = new window.THREE.Vector3());
      let best = -1;
      if (this.pointer.active && this.pointer.onBackground && !(this.drag && this.drag.moved)) {
        let bd = 1e9;
        const pr = this.renderer.getPixelRatio();
        for (const n of this.nodes) {
          if (n.type === 'core' || n.type === 'bokeh' || n.type === 'cluster') continue;   // the points of the cluster do not react to the pointer
          this._project(n.pos, tmp);
          const sx = (tmp.x * 0.5 + 0.5) * w, sy = (-tmp.y * 0.5 + 0.5) * h;
          const rpx = Math.max(9, n.radius * 1.6 * this.uniforms.uScale.value / pr);
          const d = Math.hypot(sx - this.pointer.x, sy - this.pointer.y);
          if (d < rpx + 5 && d < bd) { bd = d; best = n.id; }
        }
      }
      if (best !== this.hoverNode) {
        this.hoverNode = best;
      }
    }

    // ---- events ---------------------------------------------------------------------------------------
    _isBackground(target) {
      return !(target && target.closest && target.closest(CONTENT));
    }

    _onMove(e) {
      this.lastInput = performance.now();
      if (e.pointerType === 'touch') return;
      if (this.drag) {
        const d = this.drag, now = performance.now();
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        d.path += Math.abs(dx) + Math.abs(dy);
        if (!d.moved && d.path > 5) {
          d.moved = true;
          document.documentElement.classList.add('dsn-dragging');
          if (window.getSelection) window.getSelection().removeAllRanges();
          this.hoverNode = -1;
        }
        if (d.moved) {
          this.dragYawT += dx * DRAG_YAW;
          this.dragPitchT = clamp(this.dragPitchT + dy * DRAG_PITCH, -0.55, 0.7);
          // velocity: averaged over ~120 ms of real time, so one burst of events does not launch the scene
          const dt = Math.max(0.016, (now - d.t) / 1000);
          const w = 1 - Math.exp(-dt / 0.12);
          this.spinVel = clamp(this.spinVel + ((dx * DRAG_YAW) / dt - this.spinVel) * w, -1.6, 1.6);
          d.lastMove = now;
        }
        d.x = e.clientX; d.y = e.clientY; d.t = now;
      }
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.active = true;
      this.pointer.onBackground = this._isBackground(e.target);
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!this.running) this._draw();
    }

    _onLeave() {
      this.pointer.active = false;
      this.mouse.x = this.mouse.y = 0;
      if (!this.running) this._draw();
    }

    _onDown(e) {
      this.lastInput = performance.now();
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.active = true;
      this.pointer.onBackground = this._isBackground(e.target);
      if (!this.pointer.onBackground) return;
      if (e.pointerType === 'touch' || this.dim) return;   // touch keeps scrolling the page
      if (e.button !== 0) return;
      // mouse / pen: drag turns the scene; a click without moving still fires a cascade on a cluster point under the pointer
      this.drag = { x: e.clientX, y: e.clientY, t: performance.now(), path: 0, moved: false };
      this.spinVel = 0;
    }

    _onUp() {
      const d = this.drag;
      if (!d) return;
      if (performance.now() - (d.lastMove || 0) > 90) this.spinVel = 0;   // the pointer rested before letting go: stay still
      this.drag = null;
      document.documentElement.classList.remove('dsn-dragging');
      if (!this.running) this._draw();
    }

    // ---- loop -----------------------------------------------------------------------------------------
    start() {
      if (this.running || this.destroyed || this.reduced || document.hidden) return;
      this.running = true;
      this.last = 0;
      this.raf = requestAnimationFrame(this._frame);
    }

    stop() {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    }

    _frame(now) {
      if (!this.running) return;
      this.raf = requestAnimationFrame(this._frame);
      const fps = now - this.lastInput > IDLE_AFTER * 1000 ? Math.min(IDLE_FPS, this.maxFps) : this.maxFps;   // idle: fewer frames
      const minDt = 1000 / fps - 1;
      if (this.lastDraw && now - this.lastDraw < minDt) return;
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.dt = dt;
      // adaptive resolution: if frames keep arriving late, draw fewer pixels
      if (this.lastDraw) {
        const late = now - this.lastDraw > 1000 / fps * 1.6;
        this.slow = late ? this.slow + 1 : Math.max(0, this.slow - 1);
        if (this.slow > 25 && this.quality > 0.55) { this.quality = Math.max(0.55, this.quality * 0.85); this.slow = 0; this._resize(); }
      }
      this.last = now; this.lastDraw = now;
      this._sim(dt);
      this._draw();
    }

    // ---- the cluster as a spring-mass system --------------------------------------------------------------
    _bk(a, b) { return a < b ? a + '-' + b : b + '-' + a; }

    _initClusterPhysics() {
      const T = window.THREE;
      const R = CLUSTER_RADIUS, sp = 0.7, cs = Math.cos(sp), sn = Math.sin(sp);
      this.clusterNodes.forEach((n) => {
        n.rest = new T.Vector3(n.unit.x * cs + n.unit.z * sn, n.unit.y, -n.unit.x * sn + n.unit.z * cs).multiplyScalar(R).add(this.clusterCenter);
        n.q = n.rest.clone();
        n.vel = new T.Vector3();
        n.force = new T.Vector3();
        n.bdeg = 0;
        n.base.copy(n.q);
      });
      this.bonds = new Map();
      this.dynEdges = [];
      let sum = 0, cnt = 0;
      for (const e of this.edges) {
        if (!e.cluster) continue;
        const A = this.nodes[e.a], B = this.nodes[e.b];
        const L = A.rest.distanceTo(B.rest);
        this.bonds.set(this._bk(e.a, e.b), { a: e.a, b: e.b, L, edge: e, age: 99 });
        A.bdeg++; B.bdeg++;
        e.dyn = true; e.live = true; e.fade = 1;
        this.dynEdges.push(e);
        sum += L; cnt++;
      }
      this.bondL = sum / Math.max(1, cnt);
      // spare slots for the bonds that will form later (zero-length lines until used)
      this.freeEdges = [];
      for (let i = 0; i < BOND_SPARES; i++) {
        const e = { id: this.edges.length, a: this.clusterNodes[0].id, b: this.clusterNodes[0].id, weight: 0.3, cluster: true, spare: true, dyn: true, live: false, fade: 0, colored: true, pick: 0.5, grey: 0.5 };
        this.edges.push(e); this.dynEdges.push(e); this.freeEdges.push(e);
      }
      this.cooldown = new Map();
      this.phAcc = 0;
      this.kickTimer = KICK_EVERY[0] + this._rand() * (KICK_EVERY[1] - KICK_EVERY[0]);
      this.formTimer = 0;
      this.tris = new Map();
      this._rebuildTris();
      this.tris.forEach((t) => { t.f = 1; });
    }

    // the triangles of the shell are the closed triangles of bonds
    _rebuildTris() {
      const nb = new Map();
      for (const b of this.bonds.values()) {
        if (!nb.has(b.a)) nb.set(b.a, new Set());
        if (!nb.has(b.b)) nb.set(b.b, new Set());
        nb.get(b.a).add(b.b); nb.get(b.b).add(b.a);
      }
      const now = new Set();
      for (const b of this.bonds.values()) {
        const lo = Math.min(b.a, b.b), hi = Math.max(b.a, b.b);
        for (const c of nb.get(lo)) {
          if (c > hi && nb.get(hi).has(c)) {
            const key = lo + '-' + hi + '-' + c;
            now.add(key);
            const t = this.tris.get(key);
            if (t) t.on = true;
            else if (this.tris.size < SHELL_CAP) this.tris.set(key, { ids: [lo, hi, c], f: 0, on: true });
          }
        }
      }
      this.tris.forEach((t, key) => { if (!now.has(key)) t.on = false; });
    }

    _fadeCluster(dt) {
      for (const e of this.dynEdges) {
        if (e.live) e.fade = Math.min(1, e.fade + dt * 2.5);
        else if (e.fade > 0) {
          e.fade = Math.max(0, e.fade - dt * 4);
          if (e.fade === 0) this.freeEdges.push(e);   // the slot can be used again
        }
      }
      this.tris.forEach((t, key) => {
        if (t.on) t.f = Math.min(1, t.f + dt * 3);
        else { t.f -= dt * 3; if (t.f <= 0) this.tris.delete(key); }
      });
    }

    // one fixed step: springs along the bonds, a weak pull back into the shape, soft repulsion, drag and thermal jitter
    _stepCluster(h) {
      const P = this.clusterNodes;
      const n = P.length;
      for (let i = 0; i < n; i++) {
        const p = P[i];
        p.force.set((p.rest.x - p.q.x) * PH_ANCHOR, (p.rest.y - p.q.y) * PH_ANCHOR, (p.rest.z - p.q.z) * PH_ANCHOR);
      }
      // soft repulsion (so the points never pile up)
      const r0 = this.bondL * 0.55, r02 = r0 * r0;
      for (let i = 0; i < n; i++) {
        const a = P[i];
        for (let j = i + 1; j < n; j++) {
          const b = P[j];
          const dx = b.q.x - a.q.x, dy = b.q.y - a.q.y, dz = b.q.z - a.q.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r02 || d2 === 0) continue;
          const d = Math.sqrt(d2), f = PH_REPEL * (r0 - d) / d;
          a.force.x -= dx * f; a.force.y -= dy * f; a.force.z -= dz * f;
          b.force.x += dx * f; b.force.y += dy * f; b.force.z += dz * f;
        }
      }
      for (const bd of this.bonds.values()) {
        const A = this.nodes[bd.a], B = this.nodes[bd.b];
        const dx = B.q.x - A.q.x, dy = B.q.y - A.q.y, dz = B.q.z - A.q.z;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const ux = dx / len, uy = dy / len, uz = dz / len;
        const rv = (B.vel.x - A.vel.x) * ux + (B.vel.y - A.vel.y) * uy + (B.vel.z - A.vel.z) * uz;
        const f = PH_STIFFNESS * (len - bd.L) + PH_BOND_DAMP * rv;
        A.force.x += ux * f; A.force.y += uy * f; A.force.z += uz * f;
        B.force.x -= ux * f; B.force.y -= uy * f; B.force.z -= uz * f;
      }
      const drag = Math.exp(-PH_DRAG * h), jig = PH_NOISE * PH_SCALE * Math.sqrt(h);
      for (let i = 0; i < n; i++) {
        const p = P[i];
        p.vel.x = (p.vel.x + p.force.x * h + (this._rand() - 0.5) * 2 * jig) * drag;
        p.vel.y = (p.vel.y + p.force.y * h + (this._rand() - 0.5) * 2 * jig) * drag;
        p.vel.z = (p.vel.z + p.force.z * h + (this._rand() - 0.5) * 2 * jig) * drag;
        const sp = p.vel.length();
        if (sp > 12) p.vel.multiplyScalar(12 / sp);
        p.q.x += p.vel.x * h; p.q.y += p.vel.y * h; p.q.z += p.vel.z * h;
      }
    }

    // bonds snap when overstretched, new ones form between points that come close; now and then something tears the cluster
    _clusterTopology(dt) {
      const P = this.clusterNodes;
      let changed = false, breaks = 0;
      for (const bd of this.bonds.values()) {
        bd.age += dt;
        if (breaks >= 2 || bd.age < 0.8) continue;
        const A = this.nodes[bd.a], B = this.nodes[bd.b];
        if (A.q.distanceTo(B.q) > bd.L * BREAK_STRAIN && A.bdeg > MIN_DEGREE && B.bdeg > MIN_DEGREE) { this._breakBond(bd); breaks++; changed = true; }
      }
      this.formTimer -= dt;
      if (this.formTimer <= 0) {
        this.formTimer = 0.12;
        let forms = 0;
        for (let i = 0; i < P.length && forms < 2; i++) {
          const a = P[i];
          if (a.bdeg >= MAX_DEGREE) continue;
          for (let j = i + 1; j < P.length && forms < 2; j++) {
            const b = P[j];
            if (b.bdeg >= MAX_DEGREE) continue;
            const reach = (a.bdeg < MIN_DEGREE || b.bdeg < MIN_DEGREE ? 1.5 : FORM_DIST) * this.bondL;
            if (a.q.distanceTo(b.q) > reach) continue;
            const key = this._bk(a.id, b.id);
            const cd = this.cooldown.get(key);
            if (cd !== undefined && cd <= this.t) this.cooldown.delete(key);   // an expired entry is removed, so the map does not grow
            if (this.bonds.has(key) || (cd || 0) > this.t) continue;
            if (this._formBond(a, b)) { forms++; changed = true; }
          }
        }
      }
      // a disturbance: two neighbouring points are pushed apart (like a collision), which can overstretch their bonds
      this.kickTimer -= dt;
      if (this.kickTimer <= 0) {
        this.kickTimer = KICK_EVERY[0] + this._rand() * (KICK_EVERY[1] - KICK_EVERY[0]);
        const list = Array.from(this.bonds.values());
        if (list.length) {
          const bd = list[Math.floor(this._rand() * list.length)];
          const A = this.nodes[bd.a], B = this.nodes[bd.b];
          const J = (KICK_IMPULSE[0] + this._rand() * (KICK_IMPULSE[1] - KICK_IMPULSE[0])) * PH_SCALE;
          const d = B.q.clone().sub(A.q).normalize();
          A.vel.addScaledVector(d, -J); B.vel.addScaledVector(d, J);
        }
      }
      if (changed) this._rebuildTris();
    }

    _breakBond(bd) {
      const key = this._bk(bd.a, bd.b);
      this.bonds.delete(key);
      const e = bd.edge;
      e.live = false;
      const A = this.nodes[bd.a], B = this.nodes[bd.b];
      A.bdeg--; B.bdeg--;
      A.adj = A.adj.filter((it) => it.edge !== e); B.adj = B.adj.filter((it) => it.edge !== e);
      A.near.delete(B.id); B.near.delete(A.id);
      this.pulses = this.pulses.filter((p) => p.edge !== e);   // a signal on a snapped line ends there
      this.cooldown.set(key, this.t + 2.5);
    }

    _formBond(a, b) {
      const e = this.freeEdges.pop();
      if (!e) return false;
      e.a = a.id; e.b = b.id; e.live = true; e.fade = 0;
      this.linePair[e.id * 4] = this.linePair[e.id * 4 + 2] = a.id;
      this.linePair[e.id * 4 + 1] = this.linePair[e.id * 4 + 3] = b.id;
      this.linePairDirty = true;
      a.adj.push({ edge: e, other: b.id }); b.adj.push({ edge: e, other: a.id });
      a.near.add(b.id); b.near.add(a.id);
      a.bdeg++; b.bdeg++;
      this.bonds.set(this._bk(a.id, b.id), { a: a.id, b: b.id, L: this.bondL, edge: e, age: 0 });
      return true;
    }

    // the shell follows the vertices; faces turned to the light are a little brighter, and the faces that overlap at the
    // outline add up, which gives the surface a soft bright edge
    _updateShell() {
      if (!this.tris || !this.shellGeo) return;
      const faces = [];
      this.tris.forEach((t) => faces.push(t));
      const T = window.THREE;
      const c = this.clusterCenter, lc = this.lineColor;
      // the light comes from the upper left of the screen, towards the viewer; turn it into the cluster's own frame
      if (!this._lm) { this._lm = new T.Matrix3(); this._ld = new T.Vector3(); }
      this._lm.setFromMatrix4(this.camera.matrixWorldInverse.clone().multiply(this.group.matrixWorld)).transpose();
      this._ld.set(-0.55, 0.65, 0.52).applyMatrix3(this._lm).normalize();
      const L = this._ld;
      // the shell is in the Secondary colour: shadowed faces deep and saturated, lit ones lighter
      const pr = this.secondary;
      const dark = [pr[0] * 0.5, pr[1] * 0.5, pr[2] * 0.5];
      const bright = mix3(pr, [1, 1, 1], 0.3);
      for (let f = 0; f < faces.length; f++) {
        const tri = faces[f], A = this.nodes[tri.ids[0]].pos, B = this.nodes[tri.ids[1]].pos, C = this.nodes[tri.ids[2]].pos;
        const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const mx = (A.x + B.x + C.x) / 3 - c.x, my = (A.y + B.y + C.y) / 3 - c.y, mz = (A.z + B.z + C.z) / 3 - c.z;
        if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }   // outward
        const lam = Math.max(0, nx * L.x + ny * L.y + nz * L.z);   // 0 = turned away from the light, 1 = facing it
        const t = Math.pow(lam, 0.8);
        // a wide spread of opacity: by the light, and by a fixed random share per face; triangles fade in and out as bonds form and snap
        const jit = (Math.sin(tri.ids[0] * 12.9898 + tri.ids[1] * 78.233 + tri.ids[2] * 37.719) * 43758.5453) % 1;
        const a = SHELL_ALPHA * (0.12 + 2.6 * t) * (0.45 + 1.1 * Math.abs(jit)) * tri.f;
        for (let k = 0; k < 3; k++) {
          const o = f * 9 + k * 3, P = k === 0 ? A : k === 1 ? B : C;
          this.shellPos[o] = P.x; this.shellPos[o + 1] = P.y; this.shellPos[o + 2] = P.z;
          // each face has its own shade: lit faces are bright and pale, the ones in shadow dark and saturated
          this.shellCol[o] = dark[0] + (bright[0] - dark[0]) * t;
          this.shellCol[o + 1] = dark[1] + (bright[1] - dark[1]) * t;
          this.shellCol[o + 2] = dark[2] + (bright[2] - dark[2]) * t;
          this.shellAlpha[f * 3 + k] = a;
        }
      }
      for (let f = faces.length; f < SHELL_CAP; f++) { this.shellAlpha[f * 3] = this.shellAlpha[f * 3 + 1] = this.shellAlpha[f * 3 + 2] = 0; }
      // the fills: very faint, fading out with the distance from the cluster
      const fl = this.fills, pale = mix3(lc, [1, 1, 1], 0.2);
      for (let i = 0; i < fl.length; i++) {
        const P = [this.nodes[fl[i].ids[0]].pos, this.nodes[fl[i].ids[1]].pos, this.nodes[fl[i].ids[2]].pos];
        const d = Math.hypot((P[0].x + P[1].x + P[2].x) / 3 - c.x, (P[0].y + P[1].y + P[2].y) / 3 - c.y, (P[0].z + P[1].z + P[2].z) / 3 - c.z);
        const x = Math.min(1, Math.max(0, (d - 3) / 9));
        const a = FILL_ALPHA * fl[i].k * (1 - x * x * (3 - 2 * x));
        for (let k = 0; k < 3; k++) {
          const o = (SHELL_CAP + i) * 9 + k * 3;
          this.shellPos[o] = P[k].x; this.shellPos[o + 1] = P[k].y; this.shellPos[o + 2] = P[k].z;
          this.shellCol[o] = pale[0]; this.shellCol[o + 1] = pale[1]; this.shellCol[o + 2] = pale[2];
          this.shellAlpha[(SHELL_CAP + i) * 3 + k] = a;
        }
      }
      this.shellGeo.attributes.position.needsUpdate = true;
      this.shellGeo.attributes.aColor.needsUpdate = true;
      this.shellGeo.attributes.aAlpha.needsUpdate = true;
    }

    // camera: on arrival the view is zoomed in with the whole cluster in the upper right;
    // scrolling eases the zoom out and slides the cluster to its place in the whole web
    _updateCamera(snap) {
      const base = this.base;
      if (!base) return;
      const cam = this.camera;
      const cv = this.clusterView;
      const reading = this.dim || this.reduced;
      const target = reading ? 1 : Math.max(0, Math.min(1, (window.scrollY || 0) / (window.innerHeight * SCROLL_RANGE)));
      const dt = this.running && !snap ? (this.dt || 0) : 0;
      if (this.scrollP === undefined || dt === 0) this.scrollP = target;
      else this.scrollP += (target - this.scrollP) * (1 - Math.exp(-dt * 5));
      const e = this.scrollP * this.scrollP * (3 - 2 * this.scrollP);
      // progress through the whole page, eased: while scrolling the cluster slides to the right edge and the view zooms in on it
      const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pRaw = reading ? 0 : clamp((window.scrollY || 0) / maxS, 0, 1);
      if (this.diveP === undefined || dt === 0) this.diveP = pRaw;
      else this.diveP += (pRaw - this.diveP) * (1 - Math.exp(-dt * 4));
      const p = this.diveP;
      const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      const side = sm(0.02, SIDE_DONE, p);                                                   // 0 at the top -> 1 once the cluster sits at the side
      const zoom = (ZOOM_START + (1 - ZOOM_START) * e) * (1 + (SIDE_ZOOM - 1) * side);
      // the whole animation (the scene and its texts) dims once the first screen is left, and stays dim
      const dimTarget = reading ? 0 : sm(DIM_FROM, DIM_TO, (window.scrollY || 0) / Math.max(1, window.innerHeight));
      if (this.dimK === undefined || dt === 0) this.dimK = dimTarget;
      else this.dimK += (dimTarget - this.dimK) * (1 - Math.exp(-dt * 6));
      if (this.veil) this.veil.style.opacity = (DIM_MAX * this.dimK).toFixed(3);
      if (this.labelBox) { const lo = (1 - LABEL_DIM * this.dimK).toFixed(3); if (lo !== this._lo) { this.labelBox.style.opacity = lo; this._lo = lo; } }
      const hw = base.halfW / zoom, hh = base.halfH / zoom;
      let cx = -base.shift, cy = 0;
      if (cv) {
        // where the cluster sits on the screen (-1..1): in the upper right first, then at its place in the whole web
        const tx1 = (cv.x + base.shift) / base.halfW, ty1 = cv.y / base.halfH;
        const bx = START_X + (tx1 - START_X) * e, by = START_Y + (ty1 - START_Y) * e;
        const tx = bx + (SIDE_X - bx) * side, ty = by + (SIDE_Y - by) * side;
        cx = cv.x - tx * hw; cy = cv.y - ty * hh;
      }
      cam.left = cx - hw; cam.right = cx + hw; cam.top = cy + hh; cam.bottom = cy - hh;
      cam.updateProjectionMatrix();
      this.uniforms.uScale.value = this.renderer.domElement.height / (2 * hh);   // pixels per world unit
    }

    // the focal plane is the cluster: its distance from the camera (the view is orthographic, so this is just the depth)
    _updateFocus() {
      if (!this.clusterCenter) return;
      this.group.updateMatrixWorld(true);
      this.camera.updateMatrixWorld(true);
      const v = this._fv || (this._fv = new window.THREE.Vector3());
      v.copy(this.clusterCenter).applyMatrix4(this.group.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
      this.uniforms.uFocus.value = -v.z;
      this.clusterView = { x: v.x, y: v.y };   // the cluster in the camera's own plane (used to pin it to a screen position)
    }

    _draw() {
      if (!this.renderer || this.destroyed) return;
      const gl = this.renderer.getContext();
      if (gl.isContextLost()) return;
      this._update();
      this._placeSparks();
      this._updateHover();
      this.renderer.render(this.scene, this.camera);
      this._updateLabels();
    }

    _resize() {
      if (!this.renderer) return;
      const w = document.documentElement.clientWidth || window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight;   // the canvas is 100% of this (without a scrollbar)
      this.renderer.setPixelRatio(this.maxDpr * this.quality);
      this.renderer.setSize(w, h, false);
      const aspect = w / h;
      // orthographic view; on portrait screens it is widened so the whole web fits
      let viewH = VIEW_HEIGHT;
      if (viewH * aspect < MIN_VIEW_WIDTH) viewH = MIN_VIEW_WIDTH / aspect;
      const halfH = viewH / 2, halfW = halfH * aspect;
      const shift = aspect > 1.1 ? halfW * NETWORK_SHIFT : 0;   // moves the web to the right
      this.base = { halfW, halfH, shift };
      this._updateCamera(true);
      if (!this.running) this._draw();
    }

    _onResize() {
      if (this._resizeRaf) return;
      this._resizeRaf = requestAnimationFrame(() => { this._resizeRaf = 0; this._resize(); });
    }

    _onVisibility() {
      if (document.hidden) this.stop(); else this.start();
    }

    _onMotion() {
      if (this.reduced) { this.stop(); this._warm(STATIC_TIME); this._draw(); }
      else this.start();
    }

    destroy() {
      if (this.destroyed && !this.renderer) return;
      this.stop();
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVisibility);
      if (this.mqMotion) this.mqMotion.removeEventListener('change', this._onMotion);
      ['scroll', 'wheel', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, this._onWake));
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('pointerdown', this._onDown);
      window.removeEventListener('pointerup', this._onUp);
      window.removeEventListener('pointercancel', this._onUp);
      document.documentElement.classList.remove('dsn-dragging');
      document.documentElement.removeEventListener('mouseleave', this._onLeave);
      document.documentElement.style.cursor = '';
      if (this.canvas) {
        this.canvas.removeEventListener('webglcontextlost', this._onLost);
        this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
      }
      if (this.observer) this.observer.disconnect();
      const geos = [this.nodeMesh && this.nodeMesh.geometry, this.haloGeo, this.lineGeo, this.pulseGeo, this.sparkGeo, this.tailGeo, this.shellGeo, this.cubeMesh && this.cubeMesh.geometry];
      geos.forEach((g) => g && g.dispose());
      const mats = [this.nodeMat, this.pointMat, this.lineMat, this.tailMat, this.shellMat];
      mats.forEach((m) => m && m.dispose());
      if (this.nodeMesh && this.nodeMesh.dispose) this.nodeMesh.dispose();
      if (this.renderer) {
        this.renderer.dispose();
        this.renderer.forceContextLoss();
      }
      if (this.veil) this.veil.remove();
      if (this.labelBox) this.labelBox.remove();
      this.labelBox = this.labels = null;
      if (this.canvas) this.canvas.remove();
      this.renderer = this.canvas = null;
      this.destroyed = true;
    }
  }

  window.DesignSystemNetwork = DesignSystemNetwork;

  // Auto-start on pages that load this file (add data-no-network to <html> to opt out).
  // The animation is only for screens of 1024 px and wider: below that it is not created at all (and it is
  // removed again if the window is made narrower, or created if it is made wider).
  const MIN_WIDTH = 1024;
  const wide = window.matchMedia('(min-width: ' + MIN_WIDTH + 'px)');
  const boot = () => {
    if (document.documentElement.hasAttribute('data-no-network')) return;
    if (!wide.matches || window.designSystemNetwork) return;
    if (!window.THREE) { console.warn('[DesignSystemNetwork] three.js is not loaded'); return; }
    window.designSystemNetwork = new DesignSystemNetwork();
  };
  const onWidth = () => {
    if (wide.matches) boot();
    else if (window.designSystemNetwork) { window.designSystemNetwork.destroy(); window.designSystemNetwork = null; }
  };
  if (wide.addEventListener) wide.addEventListener('change', onWidth); else if (wide.addListener) wide.addListener(onWidth);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
