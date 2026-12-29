// Draws a photo as it would look in the air of a chosen hour: haze that thickens with distance, the light of the hour,
// street lamps after dark and a few drifting grains. WebGL, one rectangle, no library. The page keeps the plain photo without it.
import { reducedMotion } from "./components/hooks";

export type Air = { pm: number; hour: number }; // hour of the day in India, 0-24
type Cut = { src: string; small: string; depth: string; wide: number; focus: [number, number]; sun?: [number, number] };
type Shot = Cut & { lamps: [number, number][]; tall?: Cut };

/** Photos with a depth picture (black = near, white = sky). `focus` is the point kept in view; `lamps` are street lamps in the photo;
 * `sun` is where a breathing sun is drawn behind the picture; `tall` is another cut of it for phones. */
export const SHOTS: Record<"campus" | "smoke" | "tree", Shot> = {
  tree: { src: "/photos/tree.webp", small: "/photos/tree-small.webp", depth: "/photos/tree-depth.webp", wide: 1.76, focus: [0.64, 0.45], sun: [0.585, 0.575], lamps: [],
    tall: { src: "/photos/tree-tall.webp", small: "/photos/tree-tall.webp", depth: "/photos/tree-tall-depth.webp", wide: 820 / 1400, focus: [0.5, 0.6], sun: [0.34, 0.595] } },
  campus: { src: "/photos/campus.webp", small: "/photos/campus-small.webp", depth: "/photos/campus-depth.webp", wide: 4 / 3, focus: [0.529, 0.4],
    lamps: [[0.15, 0.446], [0.284, 0.486], [0.351, 0.507], [0.881, 0.443], [0.761, 0.486], [0.699, 0.505]] },
  smoke: { src: "/photos/smoke.webp", small: "/photos/smoke-small.webp", depth: "/photos/smoke-depth.webp", wide: 1600 / 1064, focus: [0.62, 0.6], lamps: [] },
};
const MAX_LAMPS = 6;

/** 0 in clean air, 1 at 250 µg/m³ and above. */
export const thickness = (pm: number): number => Math.pow(Math.max(0, Math.min(1, (pm - 15) / 235)), 0.85);
const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));
/** How dark it is (0 day, 1 night) and how low the sun is (0 to 1), from the hour. Close enough for north India all year. */
export function lightAt(hour: number): { night: number; low: number } {
  const night = Math.max(1 - ramp(hour, 5.4, 7), ramp(hour, 17.6, 19));
  const low = Math.max(0, 1 - Math.abs(hour - 6.9) / 1.6, 1 - Math.abs(hour - 17.4) / 1.6);
  return { night, low };
}

const VERTEX = "attribute vec2 p;varying vec2 q;void main(){q=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FRAGMENT = `precision highp float;varying vec2 q;uniform sampler2D photo,depth;uniform vec2 size,focus;uniform float wide,bad,night,low,t,px;uniform vec2 lamps[${MAX_LAMPS}];uniform float lampCount,breath;uniform vec2 sun;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+vec2(1,1)),f.x),f.y);}
void main(){
  float a=size.x/size.y;vec2 s=a>wide?vec2(1.,wide/a):vec2(a/wide,1.);vec2 uv=clamp(focus-s*.5,vec2(0.),1.-s)+q*s;
  vec3 c=texture2D(photo,uv).rgb;float d=texture2D(depth,uv).r;
  vec3 light=mix(vec3(1.),vec3(1.05,.80,.62),low*.75);light=mix(light,vec3(.10,.145,.25),night);
  c*=light;
  float drift=soft(uv*vec2(3.,7.)+vec2(t*.05,0.))*.6+soft(uv*vec2(9.,17.)-vec2(t*.08,t*.01))*.4;
  float f=1.-exp(-(.04+bad*3.4)*d*(.72+.56*drift));
  vec3 hz=mix(vec3(.80,.83,.83),vec3(.77,.69,.56),smoothstep(0.,.7,bad))*mix(light,light*1.5,night);
  c=mix(c,hz,f);
  vec2 k=vec2(wide,1.);
  if(sun.x>0.){float r=length((uv-sun)*k),R=.085+.05*breath,open=smoothstep(.88,.99,d),day=1.-night;
    vec3 warm=mix(vec3(1.,.80,.50),vec3(1.,.56,.26),max(low,bad*.7));vec3 disc=mix(mix(vec3(1.,.95,.80),vec3(1.,.66,.36),max(low,bad*.8)),vec3(.62,.68,.78),night);
    c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.+.5*day);c*=mix(vec3(1.),vec3(1.14,1.,.80),day*open*exp(-r*2.4));
    float glow=exp(-r*(6.5-2.2*breath))*(.50+.26*breath)*(.35+.65*open);
    c+=mix(warm,vec3(.20,.26,.38),night)*glow*(1.-.35*bad);
    c=mix(c,disc,open*(1.-smoothstep(R-.004-.02*bad,R+.004+.03*bad,r))*(.92-.38*bad)*(.55+.45*day));}
  for(int i=0;i<${MAX_LAMPS};i++){if(float(i)>=lampCount)break;float r=length((uv-lamps[i])*k);
    c+=night*vec3(1.,.70,.36)*(exp(-r*r*16000.)+(.10+.55*bad)*exp(-r*(26.-12.*bad)));}
  for(int i=0;i<3;i++){float z=float(i);vec2 g=gl_FragCoord.xy/px/(26.+z*22.)+vec2(t*(.10+.07*z),-t*.04*(z+1.));vec2 cell=floor(g);
    vec2 at=.2+.6*vec2(rnd(cell+z),rnd(cell+7.+z));float on=step(1.-bad*.55,rnd(cell+3.*z+2.));
    c=mix(c,hz*1.12,on*.55*(1.-smoothstep(.03,.055+.02*z,length(fract(g)-at))));}
  gl_FragColor=vec4(c,1.);}`;

const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = fail;
  img.src = src;
});

/** Compile the program; null if the device can't. */
function prepare(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  return program;
}

/** Put a picture on texture `unit`. */
function texture(gl: WebGLRenderingContext, unit: number, img: HTMLImageElement) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
}

/** How full the breath is, 0 to 1: in for four seconds, out for six. Thicker air makes it shorter and shallower. */
export function breathAt(seconds: number, bad: number): number {
  const whole = 10 - 4 * bad, at = (seconds % whole) / whole;
  const full = at < 0.4 ? at / 0.4 : 1 - (at - 0.4) / 0.6;
  return full * full * (3 - 2 * full) * (1 - 0.55 * bad);
}

/** Start drawing on a canvas. `set` changes the air and the picture eases there. */
export function startHaze(canvas: HTMLCanvasElement, name: keyof typeof SHOTS, first: Air) {
  const upright = canvas.clientHeight > canvas.clientWidth;
  const whole = SHOTS[name], shot: Cut = (upright && whole.tall) || whole, lamps = whole.lamps, still = reducedMotion();
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  const program = gl && prepare(gl);
  const goal = { bad: 0, night: 0, low: 0 }, now = { ...goal };
  let frame = 0, last = 0, clock = 20, seen = true, ready = false, stopped = false;

  const paint = () => { if (ready && !stopped && !frame) frame = requestAnimationFrame(draw); };

  /** Draw the current state at a size, in canvas pixels. */
  function render(W: number, H: number, density: number) {
    if (!gl || !program) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
    const at = (n: string) => gl.getUniformLocation(program, n);
    gl.uniform1i(at("photo"), 0); gl.uniform1i(at("depth"), 1);
    gl.uniform2f(at("size"), W, H); gl.uniform2f(at("focus"), ...shot.focus); gl.uniform1f(at("wide"), shot.wide);
    gl.uniform1f(at("bad"), now.bad); gl.uniform1f(at("night"), now.night); gl.uniform1f(at("low"), now.low);
    gl.uniform2f(at("sun"), ...(shot.sun ?? [-1, -1] as const)); gl.uniform1f(at("breath"), still ? 0.6 : breathAt(clock, now.bad));
    gl.uniform1f(at("t"), clock); gl.uniform1f(at("px"), density); gl.uniform1f(at("lampCount"), lamps.length);
    if (lamps.length) gl.uniform2fv(at("lamps"), new Float32Array(lamps.flat()));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw(ms: number) {
    frame = 0;
    const dt = Math.min(0.05, (ms - last) / 1000 || 0.016);
    last = ms;
    const ease = still ? 1 : 1 - Math.exp(-dt * 5);
    for (const k of ["bad", "night", "low"] as const) now[k] += (goal[k] - now[k]) * ease;
    if (!still) clock += dt;
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    render(Math.round(canvas.clientWidth * density), Math.round(canvas.clientHeight * density), density);
    if (!still && seen && !document.hidden) paint();
  }

  const aim = (air: Air) => { goal.bad = thickness(air.pm); Object.assign(goal, lightAt(air.hour)); };
  const set = (air: Air) => { aim(air); paint(); };
  aim(first);
  Object.assign(now, goal);

  if (gl && program) {
    void Promise.all([load(window.innerWidth < 700 && window.devicePixelRatio < 1.5 ? shot.small : shot.src), load(shot.depth)]).then(([photo, depth]) => {
      if (stopped) return;
      texture(gl, 0, photo);
      texture(gl, 1, depth);
      ready = true;
      canvas.dataset.on = "1"; // CSS fades the canvas in over the plain photo
      paint();
    }).catch(() => undefined);
  }
  const sizes = new ResizeObserver(paint);
  sizes.observe(canvas);
  const views = new IntersectionObserver((entries) => { seen = entries[0].isIntersecting; if (seen) paint(); });
  views.observe(canvas);
  document.addEventListener("visibilitychange", paint);

  /** The picture as it is right now, for the share card; null where WebGL is missing. */
  const picture = (W: number, H: number): HTMLCanvasElement | null => {
    if (!ready) return null;
    Object.assign(now, goal);
    render(W, H, W / 420);
    const copy = document.createElement("canvas");
    copy.width = W; copy.height = H;
    copy.getContext("2d")!.drawImage(canvas, 0, 0); // same task as the drawing, so the pixels are still there
    paint();
    return copy;
  };
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    views.disconnect();
    document.removeEventListener("visibilitychange", paint);
  };
  return { set, stop, picture };
}
