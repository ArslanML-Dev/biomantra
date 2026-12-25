// The dust field behind the page: grains hang in the air when it is dirty and settle into calm ripples when it
// is clean. WebGL, one draw call, no library. Without WebGL the page keeps its plain background colour.
import { reducedMotion } from "./components/hooks";

export type Spot = { id: number; waiting: number }; // waiting: 1 = just reported, 0 = clean
export type DustScene = { bad: number; spots: Spot[]; onDark: boolean }; // bad: 0 = clean air, 1 = very bad air
const MAX_SPOTS = 14;

const vertexShader = (rows: number) => `attribute vec4 s;attribute vec3 e;uniform float t,o,px;uniform vec2 v;uniform float hz,foc;uniform vec3 lo,hi,fly;uniform vec3 sp[${MAX_SPOTS}];varying vec4 col;
float swell(vec2 p){return .20*sin(p.x*1.05+p.y*.8+t*.16)+.13*sin(p.x*.43-p.y*1.5-t*.11)+.05*sin(p.x*2.3+p.y*2.9+t*.2);}
void main(){float u=(floor(s.x*${rows}.)+.5+(e.x-.5)*.34)/${rows}.;
float Z=.5/(1.-u*.94);float half_=v.x/v.y*Z/foc*1.12;float X=(s.y*2.-1.)*half_;vec2 g=vec2(X,Z);
float y=swell(g);float slope=(swell(g+vec2(.12,-.05))-y)/.12;
float calm=o;for(int i=0;i<${MAX_SPOTS};i++){vec2 d=(vec2(s.y,u)-sp[i].xy)*vec2(clamp(v.x/v.y,.8,1.7),1.);calm=min(calm,1.-sp[i].z*exp(-dot(d,d)*70.));}
float th=s.z*.84;float k=smoothstep(th,th+.16,calm);float up=1.-k;
float T=t*.14;float rise=(.12+2.3*e.y*e.y)*(.75+.25*sin(T*3.+s.w*40.));
vec3 q=vec3(X,y,Z);q.y+=up*rise;q.x+=up*(.5*sin(T*2.+e.z*30.+q.y*1.6)+.3*sin(T*1.1+s.w*20.));q.z=max(.55,q.z+up*.5*sin(T*1.6+e.y*25.));
vec2 xy=vec2(q.x/q.z*foc*v.y/v.x,hz+(q.y-1.)/q.z*foc);gl_Position=vec4(xy,0.,1.);
float near=1./q.z;float soft=1.+up*2.6*e.z*e.z*near;gl_PointSize=px*min(.95+.95*near,2.5)*soft*(1.+step(.985,s.w));
float lit=smoothstep(-.28,.3,slope);float deep=smoothstep(0.,.12,1.-u);
col=vec4(mix(mix(lo,hi,lit),fly,up*.8),mix((.42+.58*lit)*deep,.5/soft,up)*mix(1.,.4,up*smoothstep(hz+.1,hz+.7,xy.y)));}`;
const FRAGMENT_SHADER = `precision mediump float;varying vec4 col;void main(){float d=length(gl_PointCoord-.5);float a=col.a*(1.-smoothstep(.3,.5,d));gl_FragColor=vec4(col.rgb*a,a);}`;
const UNIFORMS = ["t", "o", "px", "v", "hz", "foc", "lo", "hi", "fly", "sp"] as const;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Compile the two shaders and fill the random numbers every grain is placed with; null if the device can't. */
function prepare(gl: WebGLRenderingContext, grains: number, rows: number) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertexShader(rows)], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  for (const [name, size] of [["s", 4], ["e", 3]] as const) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(grains * size).map(Math.random), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation>;
}

/** Start the field on a canvas. `stage` gets --dust (0 to 1) so CSS can tint the sky with it;
 *  `words` is the text block the ground must stay below. */
export function startDust(canvas: HTMLCanvasElement, stage: HTMLElement, words: HTMLElement, first: DustScene) {
  const still = reducedMotion();
  const small = window.innerWidth < 700;
  const grains = small ? 34000 : 80000;
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
  const at = gl && prepare(gl, grains, small ? 62 : 84);
  const spots = new Float32Array(MAX_SPOTS * 3);
  const spotGoal = new Float32Array(MAX_SPOTS);
  let scene = first, calm = 0, haze = 1, clock = 12, last = 0, frame = 0, seen = true;

  const paint = () => { if (!frame) frame = requestAnimationFrame(draw); };

  /** One frame: ease towards the scene, then draw every grain. */
  function draw(ms: number) {
    frame = 0;
    const dt = Math.min(0.05, (ms - last) / 1000 || 0.016);
    last = ms;
    const ease = still ? 1 : 1 - Math.exp(-dt * 2.4);
    const calmGoal = Math.max(0.03, 1 - scene.bad);
    calm += (calmGoal - calm) * ease;
    haze += (scene.bad - haze) * ease;
    spotGoal.forEach((goal, i) => { spots[i * 3 + 2] += (goal - spots[i * 3 + 2]) * ease; });
    if (!still) clock += dt;
    stage.style.setProperty("--dust", haze.toFixed(3));
    if (gl && at) {
      const density = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
      const W = Math.round(w * density), H = Math.round(h * density);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const [lo, hi, fly] = scene.onDark ? ["#1f7257", "#f8d267", "#c99255"] : ["#0a4a39", "#b9780f", "#8b5a2b"];
      const textEnd = words.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top;
      gl.uniform1f(at.t, clock); gl.uniform1f(at.o, calm); gl.uniform1f(at.px, density); gl.uniform2f(at.v, w, h);
      gl.uniform1f(at.hz, Math.min(0.1, 1.07 - (2 * (textEnd + 8)) / h)); gl.uniform1f(at.foc, 0.95);
      gl.uniform3fv(at.lo, rgb(lo)); gl.uniform3fv(at.hi, rgb(hi)); gl.uniform3fv(at.fly, rgb(fly)); gl.uniform3fv(at.sp, spots);
      gl.drawArrays(gl.POINTS, 0, grains);
    }
    const moving = Math.abs(calmGoal - calm) + Math.abs(scene.bad - haze) > 0.002;
    if (!still && !document.hidden && (moving || (seen && at))) paint();
  }

  /** Change what the field shows; the grains ease there. */
  const set = (next: DustScene) => {
    scene = next;
    for (let i = 0; i < MAX_SPOTS; i++) { // each report has its own place on the ground
      spots[i * 3] = 0.1 + 0.8 * ((i * 0.618 + 0.22) % 1);
      spots[i * 3 + 1] = 0.12 + 0.5 * ((i * 0.37 + 0.1) % 1);
      spotGoal[i] = 0;
    }
    next.spots.forEach((s) => { const i = s.id % MAX_SPOTS; spotGoal[i] = Math.max(spotGoal[i], s.waiting); });
    paint();
  };

  const sizes = new ResizeObserver(paint);
  sizes.observe(canvas);
  sizes.observe(words);
  const views = new IntersectionObserver((entries) => { seen = entries[0].isIntersecting; if (seen) paint(); });
  views.observe(canvas);
  document.addEventListener("visibilitychange", paint);
  set(first);

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = -1; // paint() does nothing from here on
    sizes.disconnect();
    views.disconnect();
    document.removeEventListener("visibilitychange", paint);
  };
  return { set, stop };
}
