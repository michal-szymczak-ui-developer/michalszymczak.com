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
  const WEB_RADIUS = 11;            // radius of the sheet of nodes (world units)
  const WEB_NODES = 72;            // scattered nodes around the cluster
  const WEB_MIN_DIST = 1.35;        // minimum distance between scattered nodes
  const GLASS_SPHERES = 30;         // of the scattered nodes: glass spheres (the rest are small bright dots)
  const BOKEH_ORBS = 6;             // big soft out-of-focus orbs near the edges
  const CLUSTER_WEB_NODES = 20;     // extra small nodes in a halo around the cluster, so many lines run into it
  const CLUSTER_WEB_REACH = 5.5;    // nodes this close to the cluster get extra neighbours and several spokes
  const SPOKE_SHARE = 0.8;          // share of the lines from the cluster into the web that are kept (1 = all)
  const SPHERE_SHARE = 0;           // share of the big spheres and orbs that are kept (1 = all the junctions that qualify)
  const NEIGHBOURS = 3;             // every scattered node is joined to this many nearest neighbours
  const BLUR_FROM = 0.22;           // glass spheres bigger than this radius start to go out of focus
  const BLUR_RANGE = 0.4;           // ...and are fully blurred (times BLUR_MAX) this much bigger
  const BLUR_MAX = 0.8;             // 0 = crisp glass, 1 = a soft flat disc
  const BLUR_SHRINK = 0.28;         // out-of-focus spheres are drawn this much smaller (at full blur)
  const CLUSTER_RADIUS = 0.78;      // geodesic cluster (its size before it is flattened)
  const SHELL_ALPHA = 0.16;         // opacity of the cluster's shell: a translucent surface stretched between its connecting lines
  const CLUSTER_FLAT = 0.55;        // vertical squash: 1 = a ball, smaller = a flatter disc that blends into the web
  const CLUSTER_CENTER = [2.4, 0.2, -1.6];   // the cluster sits off-centre, inside the web (world x, y, z)
  const FOCUS_NEAR = 2.5;           // depth of field: distance from the focal plane (the cluster) that stays sharp...
  const FOCUS_FAR = 11;             // ...and the distance at which things are fully out of focus
  const FAR_FADE = 0.5;             // how much the spheres behind the focal plane are dimmed
  const CLUSTER_DEFORM = 0.24;     // how far the cluster departs from a sphere (0.10 = radius varies by about +-10%)
  const CLUSTER_DETAIL = 2;         // icosahedron subdivision (2 = 162 vertices)
  const SPARKS = 150;               // tiny twinkling sparks
  const COLOR_SHARE = 0.5;          // share of static nodes / lines drawn in the triad colours (the rest is grey)
  const SECONDARY_HUE_SHIFT = 120;  // triad: secondary = primary hue + 120, tertiary = + 240
  const TERTIARY_HUE_SHIFT = 240;
  const WAVE_INTERVAL = 1.4;        // seconds between waves of signals
  const PULSE_SPEED = 5.0;          // world units per second
  const MAX_PULSES = 160;
  const TRAIL = 1;                  // points per pulse: only a faint head, the tail is a line streak (see PULSE_SEGS)
  const PULSE_SEGS = 10;            // segments of the streak that follows a pulse
  const PULSE_TAIL = 1.8;           // length of that streak, in world units
  const VIEW_HEIGHT = 17;           // visible height in world units (orthographic camera)
  const MIN_VIEW_WIDTH = 27;        // on portrait screens the view is widened so the whole web fits
  const ISO_ELEVATION = 0.6155;     // atan(1 / sqrt(2)): the true isometric elevation, in radians
  const ISO_AZIMUTH = Math.PI / 4;  // 45 degrees
  const ORBIT_PERIOD = 50;          // seconds for one slow sway of the view
  const SCROLL_YAW = 0.5;           // radians the whole network turns around the vertical axis per screen height scrolled (y)
  const SCROLL_PITCH = 0.28;        // amplitude of the tilt forwards and back while scrolling (x)
  const SCROLL_ROLL = 0.14;         // amplitude of the roll while scrolling (z)
  const ORBIT_ANGLE = 0.12;         // radians, amplitude of the sway
  const ZOOM_START = 1.8;           // on arrival the view is zoomed in this much, with the whole cluster in the upper right
  const START_X = 0.58;             // where the cluster sits on arrival (-1..1 across the screen, 1 = right edge)
  const START_Y = 0.36;             // ...(1 = top edge)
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
  vFade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv);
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
varying vec3 vCol; varying float vGlow; varying float vFade;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vCol = aColor; vGlow = aGlow;
  vFade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv);
  gl_PointSize = max(aSize * uScale, 0.0);   // orthographic: pixels per world unit
  gl_Position = projectionMatrix * mv;
}`;
  const POINT_FS = `
varying vec3 vCol; varying float vGlow; varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float g = exp(-r * r * 5.0) * (1.0 - smoothstep(0.85, 1.0, r));
  gl_FragColor = vec4(vCol, g * vGlow * vFade);
}`;

  // the streak behind a pulse: a thin line that fades out towards its tail
  const TAIL_VS = FOG + `
attribute vec3 aColor;
attribute float aAlpha;
varying vec4 vOut;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float fade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv);
  vOut = vec4(aColor, aAlpha * fade);
  gl_Position = projectionMatrix * mv;
}`;

  const LINE_VS = FOG + `
attribute vec3 aColor;
attribute float aWeight;
attribute vec2 aPair;
attribute float aGlow;
uniform float uHover;
varying vec4 vOut;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float fade = (1.0 - smoothstep(uFogNear, uFogFar, -mv.z)) * litBy(mv);
  float hot = min(step(abs(aPair.x - uHover), 0.5) + step(abs(aPair.y - uHover), 0.5), 1.0);
  float a = (0.07 + 0.55 * aWeight * aWeight) * (0.75 + aGlow * 2.2);
  a = mix(a, 0.35 + 0.5 * aWeight, hot);
  vec3 col = mix(aColor, mix(aColor, vec3(1.0), 0.5), hot);
  vOut = vec4(col, a * fade);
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
      this.maxDpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2);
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
      this.hoverNode = -1;
      this.waveTimer = 0.3;
      this.pulses = [];
      this.rng = mulberry32(20260501);
      this.paper = [0.09, 0.09, 0.1];

      this.mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      this._onResize = this._onResize.bind(this);
      this._onVisibility = this._onVisibility.bind(this);
      this._onMotion = this._onMotion.bind(this);
      this._onMove = this._onMove.bind(this);
      this._onLeave = this._onLeave.bind(this);
      this._onDown = this._onDown.bind(this);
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
      window.addEventListener('pointermove', this._onMove, { passive: true });
      window.addEventListener('pointerdown', this._onDown, { passive: true });
      document.documentElement.addEventListener('mouseleave', this._onLeave);
      this.canvas.addEventListener('webglcontextlost', this._onLost);
      this.canvas.addEventListener('webglcontextrestored', this._onRestored);
      // recolour live when the Primary picker changes the CSS variables on <html>
      this.observer = new MutationObserver(() => { this._readPalette(); this._applyColors(); if (!this.running) this._draw(); });
      this.observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });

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
      this.renderer = new T.WebGLRenderer({ antialias: !this.mobile, alpha: false, powerPreference: 'high-performance' });
      this.canvas = this.renderer.domElement;
      this.canvas.className = 'dsn-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      // reading pages (data-network-ui="off"): keep the network as a faint backdrop so it never competes with the text
      if (this.dim) this.canvas.style.opacity = '0.28';
      this.parent.insertBefore(this.canvas, this.parent.firstChild);
      this.scene = new T.Scene();
      this.camera = new T.OrthographicCamera(-15, 15, 8.5, -8.5, 1, 140);
      this.group = new T.Group();
      this.scene.add(this.group);
      this.camDist = 50;
      this.uniforms = {
        uFogNear: { value: this.camDist - 6 },
        uFogFar: { value: this.camDist + 17 },
        uFocus: { value: this.camDist },
        uScale: { value: 50 },
        uHover: { value: -1 },
      };
    }

    // blue-noise scatter in a disc: every new point keeps a minimum distance to the others
    _scatter(count) {
      const rng = this.rng;
      const pts = [];
      let tries = 0;
      while (pts.length < count && tries++ < 6000) {
        const r = WEB_RADIUS * Math.pow(rng(), 0.62);
        const a = rng() * Math.PI * 2;
        const x = Math.cos(a) * r * 1.12, z = Math.sin(a) * r * 0.95;
        if (Math.hypot(x - CLUSTER_CENTER[0], z - CLUSTER_CENTER[2]) < CLUSTER_RADIUS * 1.15 + 0.5) continue;
        const md = WEB_MIN_DIST * (0.7 + 0.5 * (r / WEB_RADIUS));
        if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < md)) continue;
        // a gently undulating sheet
        const y = Math.sin(x * 0.33) * 0.7 + Math.cos(z * 0.41) * 0.6 + (rng() - 0.5) * 0.9;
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
      const addEdge = (a, b, weight, cluster) => {
        if (a === b) return null;
        const key = a < b ? a + '-' + b : b + '-' + a;
        if (edgeKeys.has(key)) return null;
        edgeKeys.add(key);
        const e = { id: this.edges.length, a, b, weight, cluster: !!cluster, colored: cluster ? true : rng() < COLOR_SHARE, pick: rng(), grey: rng() };
        this.edges.push(e);
        this.nodes[a].adj.push({ edge: e, other: b });
        this.nodes[b].adj.push({ edge: e, other: a });
        this.nodes[a].near.add(b); this.nodes[b].near.add(a);
        return e;
      };

      // the bright core of the cluster (a halo only: it has no sphere and cannot be hovered)
      this.core = addNode({ type: 'core', radius: 0.01, baseGlow: 0, haloGlow: 0.4, haloMul: 1, wob: 0 });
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
        const f = Math.sin(v.x * 2.1 + 0.7) * Math.cos(v.y * 1.7 + 1.9) + 0.6 * Math.sin(v.z * 2.6 + 2.3) * Math.cos(v.x * 1.3 + 0.4);
        return clamp(f / 1.3, -1, 1);
      };
      verts.forEach((v) => {
        const k = 1 + CLUSTER_DEFORM * bump(v);
        v.multiplyScalar(k);
        v.x *= 1.22; v.z *= 1.08; v.y *= CLUSTER_FLAT;   // a flatter disc that spreads into the web instead of a ball
      });
      this.clusterCenter = new T.Vector3(CLUSTER_CENTER[0], CLUSTER_CENTER[1], CLUSTER_CENTER[2]);
      this.clusterNodes = verts.map((v) => addNode({
        type: 'cluster', unit: v.clone(), radius: 0.022 + 0.014 * rng(), baseGlow: 0.2, haloMul: 4, haloGlow: 0.02, colored: true, wob: 0.15,
      }));
      this.clusterFaces = [];
      for (let i = 0; i < pos.count; i += 3) {
        const ids = [0, 1, 2].map((j) => this.clusterNodes[index.get(keyOf(pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j)))].id);
        addEdge(ids[0], ids[1], 0.5, true); addEdge(ids[1], ids[2], 0.5, true); addEdge(ids[2], ids[0], 0.5, true);
        this.clusterFaces.push(ids);
      }
      ico.dispose();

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
        const a = rng() * Math.PI * 2;
        const x = CLUSTER_CENTER[0] + Math.cos(a) * rr * 1.15, z = CLUSTER_CENTER[2] + Math.sin(a) * rr * 0.95;
        if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < 0.85)) continue;
        const y = CLUSTER_CENTER[1] + Math.sin(x * 0.33) * 0.5 + (rng() - 0.5) * 1.1;
        pts.push({ x, y, z, r: WEB_RADIUS * 0.3 }); kind.push('dot'); added++;
      }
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
        const nearCl = n.base.distanceTo(this.clusterCenter) < CLUSTER_RADIUS * 1.25 + CLUSTER_WEB_REACH;
        const kn = nearCl ? NEIGHBOURS + 3 : NEIGHBOURS;
        for (let k = 0; k < kn && k < sorted.length; k++) addEdge(n.id, sorted[k].m.id, weightOf(sorted[k].d) * (nearCl ? 1.15 : 1), false);
        // a few longer, fainter connections
        if (rng() < 0.18 && sorted.length > 6) addEdge(n.id, sorted[4 + Math.floor(rng() * 3)].m.id, 0.1 + 0.15 * rng(), false);
      }
      // the cluster is woven into the web: nearby nodes attach to the nearest vertices (the closest ones to two of them),
      // so its outline dissolves into the rest of the network instead of standing alone in the middle
      const vAt = (v) => v.unit.clone().multiplyScalar(CLUSTER_RADIUS).add(this.clusterCenter);
      for (const n of scattered) {
        const ranked = this.clusterNodes.map((v) => ({ v, d: n.base.distanceTo(vAt(v)) })).sort((x, y) => x.d - y.d);
        const bd = ranked[0].d;
        if (bd > 7.5) continue;
        if (rng() < SPOKE_SHARE) addEdge(ranked[0].v.id, n.id, clamp(1.0 - bd / 8, 0.2, 0.9), false);
        // the closer a node is to the cluster, the more vertices it attaches to (up to 4, spread around)
        const want = bd < 2.2 ? 4 : bd < 3.6 ? 3 : bd < 5.2 ? 2 : 1;
        const used = [ranked[0].v];
        for (let i = 1; i < ranked.length && used.length < want; i++) {
          if (used.every((u) => u.unit.distanceTo(ranked[i].v.unit) * CLUSTER_RADIUS > 0.55)) {
            used.push(ranked[i].v);
            if (rng() < SPOKE_SHARE) addEdge(ranked[i].v.id, n.id, clamp(0.85 - ranked[i].d / 9, 0.15, 0.75), false);
          }
        }
      }
      // every node keeps at least one line
      for (const n of scattered) {
        if (n.adj.length) continue;
        let best = null, bd = 1e9;
        for (const m of scattered) { if (m === n) continue; const d = n.base.distanceTo(m.base); if (d < bd) { bd = d; best = m; } }
        if (best) addEdge(n.id, best.id, weightOf(bd), false);
      }

      // big spheres and orbs only sit at junctions, where several lines meet, and never near the cluster:
      // every scattered node starts as a small dot, then the best-connected ones far from the cluster become spheres
      const dotProps = () => ({ type: 'dot', radius: 0.032 + 0.03 * rng(), baseGlow: 0.3, haloMul: 8, haloGlow: 0.2, wob: 1, blur: 0 });
      scattered.forEach((n) => Object.assign(n, dotProps()));
      const clearOf = CLUSTER_RADIUS * 1.25 + CLUSTER_WEB_REACH + 1.0;   // keep this far from the cluster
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
      this.haloGlow = new Float32Array(n);
      this.haloGeo.setAttribute('position', new T.BufferAttribute(this.haloPos, 3).setUsage(T.DynamicDrawUsage));
      this.haloGeo.setAttribute('aColor', new T.BufferAttribute(this.haloCol, 3));
      this.haloGeo.setAttribute('aSize', new T.BufferAttribute(this.haloSize, 1));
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
      this.edges.forEach((e, i) => {
        this.lineWeight[i * 2] = this.lineWeight[i * 2 + 1] = e.weight;
        this.linePair[i * 4] = this.linePair[i * 4 + 2] = e.a;
        this.linePair[i * 4 + 1] = this.linePair[i * 4 + 3] = e.b;
      });
      this.lineGeo = new T.BufferGeometry();
      this.lineGeo.setAttribute('position', new T.BufferAttribute(this.linePos, 3).setUsage(T.DynamicDrawUsage));
      this.lineGeo.setAttribute('aColor', new T.BufferAttribute(this.lineCol, 3));
      this.lineGeo.setAttribute('aWeight', new T.BufferAttribute(this.lineWeight, 1));
      this.lineGeo.setAttribute('aPair', new T.BufferAttribute(this.linePair, 2));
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
        const a = rng() * Math.PI * 2, r = WEB_RADIUS * 1.15 * Math.sqrt(rng());
        this.sparks.push({
          x: Math.cos(a) * r * 1.1, y: (rng() - 0.35) * 7, z: Math.sin(a) * r, ph: rng() * 6.283, size: 0.07 + 0.09 * rng(),
          r1: rng(), r2: rng(),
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
      this.sparkPoints = new T.Points(this.sparkGeo, this.pointMat);
      this.sparkPoints.frustumCulled = false;
      this.sparkPoints.renderOrder = 4;
      this.group.add(this.sparkPoints);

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
      this.pulsePoints = new T.Points(this.pulseGeo, this.pointMat);
      this.pulsePoints.frustumCulled = false;
      this.pulsePoints.renderOrder = 5;
      this.group.add(this.pulsePoints);

      const ts = MAX_PULSES * PULSE_SEGS;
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
      const fc = this.clusterFaces.length;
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
      this.hue = h;
      const c = parseColor(getComputedStyle(document.body).backgroundColor) || parseColor(cs.backgroundColor);
      if (c) this.paper = c;
      this.renderer.setClearColor(new window.THREE.Color(this.paper[0], this.paper[1], this.paper[2]), 1);
    }

    // triad in a 60 / 30 / 10 ratio: r in [0, 1)
    _triad(r) { return r < 0.6 ? this.primary : (r < 0.9 ? this.secondary : this.tertiary); }

    _greyOf(item) { return this.greys[Math.min(2, Math.floor(item.grey * 3))]; }

    _nodeColor(node) {
      if (node.type === 'core') return mix3(this.primary, [1, 1, 1], 0.45);
      if (node.type === 'cluster') return mix3(this.primary, [1, 1, 1], 0.3);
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
      // sparks: warm accents of the triad (mostly secondary and tertiary), a few light primary ones
      this.sparks.forEach((s, i) => {
        const c = mix3(s.r1 < 0.3 ? this.primary : (s.r1 < 0.75 ? this.secondary : this.tertiary), [1, 1, 1], 0.4);
        this.sparkCol[i * 3] = c[0]; this.sparkCol[i * 3 + 1] = c[1]; this.sparkCol[i * 3 + 2] = c[2];
        this.sparkSize[i] = s.size;
      });
      this.sparkGeo.attributes.aColor.needsUpdate = true;
      this.sparkGeo.attributes.aSize.needsUpdate = true;
    }

    // ---- simulation -----------------------------------------------------------------------------------
    _rand() { return this.rng(); }

    // a signal leaves node `from` along one of its lines
    _spawn(from, item, kind, hops) {
      if (this.pulses.length >= MAX_PULSES || !item) return;
      this.pulses.push({ edge: item.edge, from, to: item.other, t: 0, kind, hops, power: kind === 'cascade' ? 1.3 : 1 });
    }

    _randomItem(node, avoid) {
      const list = node.adj.filter((it) => it.other !== avoid);
      const pool = list.length ? list : node.adj;
      if (!pool.length) return null;
      // stronger lines are picked more often
      let sum = 0;
      for (const it of pool) sum += 0.15 + it.edge.weight;
      let r = this._rand() * sum;
      for (const it of pool) { r -= 0.15 + it.edge.weight; if (r <= 0) return it; }
      return pool[pool.length - 1];
    }

    _wave() {
      const walkers = this.nodes.filter((n) => n.type !== 'core' && n.type !== 'bokeh' && n.adj.length);
      const count = 2 + Math.floor(this._rand() * 2);
      for (let i = 0; i < count; i++) {
        // half of the waves start inside the cluster and spread outwards
        const start = this._rand() < 0.5
          ? this.clusterNodes[Math.floor(this._rand() * this.clusterNodes.length)]
          : walkers[Math.floor(this._rand() * walkers.length)];
        start.flash = Math.max(start.flash, 0.6);
        this._spawn(start.id, this._randomItem(start, -1), 'forward', 0);
      }
      this.core.flash = Math.max(this.core.flash, 0.5);
    }

    // click: a burst of signals spreads from the node
    cascade(nodeId) {
      const n = this.nodes[nodeId];
      if (!n || this.reduced || !n.adj.length) return;
      n.flash = 1;
      for (const it of n.adj.slice(0, 6)) this._spawn(n.id, it, 'cascade', 0);
      if (!this.running) this.start();
    }

    _sim(dt) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) { this._wave(); this.waveTimer += WAVE_INTERVAL; }

      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const p = this.pulses[i];
        const len = this.nodes[p.from].base.distanceTo(this.nodes[p.to].base) || 1;
        p.t += (dt * PULSE_SPEED) / len;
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
      for (const n of this.nodes) n.flash *= decay;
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

      this.nodes.forEach((n, i) => {
        if (n.type === 'cluster') {
          // the cluster turns slowly and breathes a little
          const R = CLUSTER_RADIUS * (1 + 0.04 * Math.sin(t * 0.8 * move + n.ph[0]));
          n.base.set(n.unit.x * cs + n.unit.z * sn, n.unit.y, -n.unit.x * sn + n.unit.z * cs).multiplyScalar(R)
            .add(this.clusterCenter);
        }
        n.pos.set(
          n.base.x + Math.sin(t * n.fr[0] + n.ph[0]) * 0.1 * n.wob * move,
          n.base.y + Math.cos(t * n.fr[1] + n.ph[1]) * 0.14 * n.wob * move,
          n.base.z + Math.sin(t * n.fr[2] + n.ph[2]) * 0.1 * n.wob * move);
        const glow = Math.min(1.6, n.baseGlow + n.flash + n.hover * 0.9);
        // bokeh orbs and the core are drawn only as halos
        const sc = (n.type === 'bokeh' || n.type === 'core') ? 0 : n.radius * (1 + 0.3 * n.flash + 0.3 * n.hover);
        this.tmpScale.set(sc, sc, sc);
        this.tmpMat.compose(n.pos, this.tmpQuat, this.tmpScale);
        this.nodeMesh.setMatrixAt(i, this.tmpMat);
        this.aNodeGlow.setX(i, glow);
        this.haloPos[i * 3] = n.pos.x; this.haloPos[i * 3 + 1] = n.pos.y; this.haloPos[i * 3 + 2] = n.pos.z;
        const breathe = n.type === 'core' ? 0.85 + 0.15 * Math.sin(t * 1.3 * move) : 1;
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
        this.linePos[o] = a.pos.x; this.linePos[o + 1] = a.pos.y; this.linePos[o + 2] = a.pos.z;
        this.linePos[o + 3] = b.pos.x; this.linePos[o + 4] = b.pos.y; this.linePos[o + 5] = b.pos.z;
        const g = Math.max(a.flash, b.flash) * 0.5;
        this.lineGlow[i * 2] = this.lineGlow[i * 2 + 1] = g;
      });
      this.lineGeo.attributes.position.needsUpdate = true;
      this.lineGeo.attributes.aGlow.needsUpdate = true;
      this.uniforms.uHover.value = this.hoverNode;
      this._updateFocus();
      this._updateCamera();
      this._updateShell();

      // sparks drift a little and twinkle
      this.sparks.forEach((s, i) => {
        this.sparkPos[i * 3] = s.x + Math.sin(t * 0.3 * move + s.ph) * 0.3;
        this.sparkPos[i * 3 + 1] = s.y + Math.cos(t * 0.4 * move + s.ph * 1.7) * 0.35;
        this.sparkPos[i * 3 + 2] = s.z + Math.sin(t * 0.25 * move + s.ph * 0.6) * 0.3;
        this.sparkGlow[i] = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.7 * move + s.ph * 5));
      });
      this.sparkGeo.attributes.position.needsUpdate = true;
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
        this.pSize[w] = 0.2;
        this.pGlow[w] = 0.45 * p.power;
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
          this.tailAlpha[ai] = u0 < 0 ? 0 : Math.pow(1 - j / PULSE_SEGS, 1.8) * 0.75 * p.power;
          this.tailAlpha[ai + 1] = u1 < 0 ? 0 : Math.pow(1 - (j + 1) / PULSE_SEGS, 1.8) * 0.75 * p.power;
        }
      });
      for (let i = w; i < MAX_PULSES * TRAIL; i++) { this.pGlow[i] = 0; this.pSize[i] = 0; }
      for (let i = this.pulses.length * PULSE_SEGS * 2; i < this.tailAlpha.length; i++) this.tailAlpha[i] = 0;
      this.tailGeo.attributes.position.needsUpdate = true;
      this.tailGeo.attributes.aColor.needsUpdate = true;
      this.tailGeo.attributes.aAlpha.needsUpdate = true;
      this.pulseGeo.attributes.position.needsUpdate = true;
      this.pulseGeo.attributes.aColor.needsUpdate = true;
      this.pulseGeo.attributes.aSize.needsUpdate = true;
      this.pulseGeo.attributes.aGlow.needsUpdate = true;

      // camera: the isometric view, a slow sway and a little parallax from the mouse
      const k = this.reduced ? 1 : 0.06;
      this.mouse.sx += (this.mouse.x - this.mouse.sx) * k;
      this.mouse.sy += (this.mouse.y - this.mouse.sy) * k;
      const sway = Math.sin((t / ORBIT_PERIOD) * Math.PI * 2) * ORBIT_ANGLE * move;
      // while the page scrolls the whole network turns in all three axes (smoothed, so wheel steps do not jerk it)
      const still = this.dim || this.reduced;
      const sTarget = still ? 0 : (window.scrollY || 0) / Math.max(1, window.innerHeight);
      const sdt = this.running ? (this.dt || 0) : 0;
      if (this.scrollRot === undefined || sdt === 0) this.scrollRot = sTarget;
      else this.scrollRot += (sTarget - this.scrollRot) * (1 - Math.exp(-sdt * 4));
      const sr = this.scrollRot;
      const yaw = sr * SCROLL_YAW, pitch = Math.sin(sr * 0.8) * SCROLL_PITCH, roll = Math.sin(sr * 0.55) * SCROLL_ROLL;
      const az = ISO_AZIMUTH + sway + this.mouse.sx * 0.08 + yaw;
      const el = Math.max(0.12, Math.min(1.2, ISO_ELEVATION + Math.sin((t / ORBIT_PERIOD) * Math.PI * 2 + 1.3) * 0.03 * move - this.mouse.sy * 0.05 + pitch));
      const D = this.camDist;
      this.camera.position.set(D * Math.sin(az) * Math.cos(el), D * Math.sin(el), D * Math.cos(az) * Math.cos(el));
      this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);   // roll around the view axis
      this.camera.lookAt(0, 0, 0);
      this.camera.updateMatrixWorld();
    }

    _project(v, out) {
      out.copy(v).project(this.camera);
      return out;
    }

    // hover: the nearest node under the pointer (only over empty page space)
    _updateHover() {
      const w = window.innerWidth, h = window.innerHeight;
      const tmp = this._tmpV || (this._tmpV = new window.THREE.Vector3());
      let best = -1;
      if (this.pointer.active && this.pointer.onBackground) {
        let bd = 1e9;
        const pr = this.renderer.getPixelRatio();
        for (const n of this.nodes) {
          if (n.type === 'core' || n.type === 'bokeh') continue;
          this._project(n.pos, tmp);
          const sx = (tmp.x * 0.5 + 0.5) * w, sy = (-tmp.y * 0.5 + 0.5) * h;
          const rpx = Math.max(9, n.radius * 1.6 * this.uniforms.uScale.value / pr);
          const d = Math.hypot(sx - this.pointer.x, sy - this.pointer.y);
          if (d < rpx + 5 && d < bd) { bd = d; best = n.id; }
        }
      }
      if (best !== this.hoverNode) {
        this.hoverNode = best;
        document.documentElement.style.cursor = best >= 0 ? 'pointer' : '';
      }
    }

    // ---- events ---------------------------------------------------------------------------------------
    _isBackground(target) {
      return !(target && target.closest && target.closest(CONTENT));
    }

    _onMove(e) {
      if (e.pointerType === 'touch') return;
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
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.active = true;
      this.pointer.onBackground = this._isBackground(e.target);
      if (!this.pointer.onBackground) return;
      this._updateHover();
      if (this.hoverNode >= 0) this.cascade(this.hoverNode);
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
      const minDt = 1000 / this.maxFps - 1;
      if (this.lastDraw && now - this.lastDraw < minDt) return;
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.dt = dt;
      // adaptive resolution: if frames keep arriving late, draw fewer pixels
      if (this.lastDraw) {
        const late = now - this.lastDraw > 1000 / this.maxFps * 1.6;
        this.slow = late ? this.slow + 1 : Math.max(0, this.slow - 1);
        if (this.slow > 25 && this.quality > 0.55) { this.quality = Math.max(0.55, this.quality * 0.85); this.slow = 0; this._resize(); }
      }
      this.last = now; this.lastDraw = now;
      this._sim(dt);
      this._draw();
    }

    // the shell follows the vertices; faces turned to the light are a little brighter, and the faces that overlap at the
    // outline add up, which gives the surface a soft bright edge
    _updateShell() {
      const faces = this.clusterFaces;
      if (!faces || !this.shellGeo) return;
      const T = window.THREE;
      const c = this.clusterCenter, lc = this.lineColor;
      // the light comes from the upper left of the screen, towards the viewer; turn it into the cluster's own frame
      if (!this._lm) { this._lm = new T.Matrix3(); this._ld = new T.Vector3(); }
      this._lm.setFromMatrix4(this.camera.matrixWorldInverse.clone().multiply(this.group.matrixWorld)).transpose();
      this._ld.set(-0.55, 0.65, 0.52).applyMatrix3(this._lm).normalize();
      const L = this._ld;
      const dark = [lc[0] * 0.25, lc[1] * 0.25, lc[2] * 0.3];
      const bright = mix3(lc, [1, 1, 1], 0.6);
      for (let f = 0; f < faces.length; f++) {
        const A = this.nodes[faces[f][0]].pos, B = this.nodes[faces[f][1]].pos, C = this.nodes[faces[f][2]].pos;
        const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const mx = (A.x + B.x + C.x) / 3 - c.x, my = (A.y + B.y + C.y) / 3 - c.y, mz = (A.z + B.z + C.z) / 3 - c.z;
        if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }   // outward
        const lam = Math.max(0, nx * L.x + ny * L.y + nz * L.z);   // 0 = turned away from the light, 1 = facing it
        const t = Math.pow(lam, 0.8);
        const a = SHELL_ALPHA * (0.35 + 1.5 * t);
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
      const zoom = ZOOM_START + (1 - ZOOM_START) * e;
      const hw = base.halfW / zoom, hh = base.halfH / zoom;
      let cx = -base.shift, cy = 0;
      if (cv) {
        // where the cluster sits on the screen (-1..1): in the upper right first, then at its place in the whole web
        const tx1 = (cv.x + base.shift) / base.halfW, ty1 = cv.y / base.halfH;
        const tx = START_X + (tx1 - START_X) * e, ty = START_Y + (ty1 - START_Y) * e;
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
      this._updateHover();
      this.renderer.render(this.scene, this.camera);
    }

    _resize() {
      if (!this.renderer) return;
      const w = window.innerWidth, h = window.innerHeight;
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
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('pointerdown', this._onDown);
      document.documentElement.removeEventListener('mouseleave', this._onLeave);
      document.documentElement.style.cursor = '';
      if (this.canvas) {
        this.canvas.removeEventListener('webglcontextlost', this._onLost);
        this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
      }
      if (this.observer) this.observer.disconnect();
      const geos = [this.nodeMesh && this.nodeMesh.geometry, this.haloGeo, this.lineGeo, this.pulseGeo, this.sparkGeo, this.tailGeo, this.shellGeo];
      geos.forEach((g) => g && g.dispose());
      const mats = [this.nodeMat, this.pointMat, this.lineMat, this.tailMat, this.shellMat];
      mats.forEach((m) => m && m.dispose());
      if (this.nodeMesh && this.nodeMesh.dispose) this.nodeMesh.dispose();
      if (this.renderer) {
        this.renderer.dispose();
        this.renderer.forceContextLoss();
      }
      if (this.canvas) this.canvas.remove();
      this.renderer = this.canvas = null;
      this.destroyed = true;
    }
  }

  window.DesignSystemNetwork = DesignSystemNetwork;

  // Auto-start on pages that load this file (add data-no-network to <html> to opt out).
  const boot = () => {
    if (document.documentElement.hasAttribute('data-no-network')) return;
    if (!window.THREE) { console.warn('[DesignSystemNetwork] three.js is not loaded'); return; }
    window.designSystemNetwork = new DesignSystemNetwork();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
