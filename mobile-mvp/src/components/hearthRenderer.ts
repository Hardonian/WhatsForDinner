import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Matrix3,
  Matrix4,
  Object3D,
  OrthographicCamera,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";

// Studio PBR-lite ceramic, wood & metallic shader with hemisphere ambient,
// wrapped subsurface warmth, dual-lobe clearcoat specular, Schlick Fresnel rim,
// dynamic hearth ember point light, contact grounding AO, and filmic tone map.
// Zero external textures or postprocessing passes; Three.js manages geometry & scene graph.
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform mat4 clip;
uniform mat4 model;
uniform mat3 normals;
out vec3 n;
out vec3 wPos;
out vec2 local;
void main(){
  local = position.xy;
  vec4 wp = model * vec4(position, 1.);
  wPos = wp.xyz;
  n = normals * normal;
  gl_Position = clip * vec4(position, 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 n;
in vec3 wPos;
in vec2 local;
uniform vec4 paint;
uniform vec3 light;
uniform vec3 sky;
uniform vec3 rimTint;
uniform float emberPulse;
out vec4 pixel;
void main(){
  if (paint.a < 0.) {
    float r2 = dot(local, local);
    float falloff = max(0., 1. - r2);
    float soft = falloff * falloff * (1.25 - 0.25 * r2);
    float opacity = -paint.a * soft;
    vec3 core = paint.rgb + vec3(.14, .34, .56) * smoothstep(.76, 1.12, opacity);
    pixel = vec4(core, min(opacity, 1.));
    return;
  }
  if (paint.a == 0.) {
    pixel = vec4(paint.rgb, 1.);
    return;
  }
  vec3 N = normalize(n);
  vec3 V = normalize(vec3(0., 0.14, 0.99));
  vec3 L = normalize(vec3(-.52, .85, .68));
  vec3 H = normalize(L + V);
  vec3 fillL = normalize(vec3(.66, .42, .62));
  vec3 fillH = normalize(fillL + V);

  // Subtle procedural micro-texture: wood grain on counter, kiln speckle on ceramics.
  vec3 albedo = paint.rgb;
  if (wPos.y < 0.008) {
    float grain = sin(wPos.z * 20. + sin(wPos.x * 1.7) * 1.6) * 0.032
                + sin(wPos.x * 9.5 + wPos.z * 3.2) * 0.014;
    albedo *= (1. + grain);
  } else if (paint.a < 0.45) {
    float speck = fract(sin(dot(floor(wPos * 38.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    albedo *= (0.985 + 0.03 * step(0.84, speck));
  }

  // Wrapped diffuse for warm ceramic subsurface softness + hemisphere sky/ground ambient.
  float wrapDiff = clamp((dot(N, L) + 0.22) / 1.22, 0., 1.);
  float fillDiff = max(0., dot(N, fillL)) * 0.22;
  vec3 groundBounce = vec3(0.95, 0.48, 0.20) * 0.30;
  vec3 hemi = mix(groundBounce, sky * 0.56, N.y * 0.5 + 0.5);

  // Real 3D flickering hearth ember point-light casting warm underside bounce.
  vec3 toEmber = vec3(0., 0.24, 0.28) - wPos;
  float dist2 = dot(toEmber, toEmber) + 0.55;
  vec3 emberDir = normalize(toEmber);
  float emberDiff = max(0., dot(N, emberDir) * 0.72 + 0.28) / dist2;
  vec3 emberLight = vec3(1.0, 0.44, 0.11) * emberDiff * 0.46 * emberPulse;

  // Dual-lobe specular: satin stoneware sheen + crisp enamel/copper clearcoat.
  float gloss = paint.a;
  float ndoth = max(0., dot(N, H));
  float specBroad = pow(ndoth, 18.) * (0.12 + 0.28 * gloss);
  float specSharp = pow(ndoth, 72.) * gloss * 1.05;
  float specFill = pow(max(0., dot(N, fillH)), 26.) * gloss * 0.24;

  // Schlick Fresnel grazing rim light tinted by scene atmosphere.
  float fresnel = pow(1. - clamp(abs(N.z), 0., 1.), 3.1);
  vec3 rim = rimTint * fresnel * (0.22 + 0.24 * gloss);

  // Subtle metallic tinting for copper/brass high-gloss finishes (gloss >= 0.75).
  float metal = smoothstep(0.68, 0.92, gloss);
  vec3 specColor = mix(vec3(1., 0.92, 0.74), albedo * 1.25 + vec3(0.25, 0.18, 0.08), metal);

  // Height-based grounded contact ambient occlusion near the countertop plane.
  float contactAO = wPos.y < 0.005 ? 1.0 : mix(0.78, 1.0, smoothstep(0.0, 0.34, wPos.y));

  vec3 lit = albedo * (hemi + light * (0.58 * wrapDiff + fillDiff) + emberLight) * contactAO
           + specColor * (specBroad + specSharp + specFill)
           + rim;

  // Soft filmic tone-map keeps highlights luminous without chalky white clipping.
  vec3 mapped = lit / (vec3(1.) + lit * 0.15);
  pixel = vec4(mapped, 1.);
}`;

export function createHearth(gl: WebGL2RenderingContext, celebrate: boolean) {
  const program = gl.createProgram()!;
  const shapes = new Map<
    BufferGeometry,
    { vao: WebGLVertexArrayObject; count: number; cull: boolean }
  >();
  const buffers: WebGLBuffer[] = [];
  function dispose() {
    for (const [geometry, shape] of shapes) {
      gl.deleteVertexArray(shape.vao);
      geometry.dispose();
    }
    buffers.forEach((b) => gl.deleteBuffer(b));
    gl.useProgram(null);
    gl.deleteProgram(program);
  }
  function shader(type: number, source: string) {
    const part = gl.createShader(type)!;
    gl.shaderSource(part, source);
    gl.compileShader(part);
    gl.attachShader(program, part);
    gl.deleteShader(part);
  }
  shader(gl.VERTEX_SHADER, vertex);
  shader(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    throw new Error("Hearth shader unavailable");
  }
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const clip = uniform("clip"),
    model = uniform("model"),
    normals = uniform("normals"),
    paint = uniform("paint"),
    light = uniform("light"),
    sky = uniform("sky"),
    rimTint = uniform("rimTint"),
    emberPulse = uniform("emberPulse");
  gl.enable(gl.DEPTH_TEST);
  gl.cullFace(gl.BACK);
  gl.blendFuncSeparate(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA,
    gl.ONE,
    gl.ONE_MINUS_SRC_ALPHA,
  );

  function upload(geometry: BufferGeometry, cull = true) {
    const existing = shapes.get(geometry);
    if (existing) return existing;
    const indices = geometry.getIndex()!;
    const shape = { vao: gl.createVertexArray()!, count: indices.count, cull };
    shapes.set(geometry, shape);
    gl.bindVertexArray(shape.vao);
    function buffer(target: number, data: Float32Array | Uint16Array) {
      const handle = gl.createBuffer()!;
      buffers.push(handle);
      gl.bindBuffer(target, handle);
      gl.bufferData(target, data, gl.STATIC_DRAW);
    }
    for (const [index, name] of ["position", "normal"].entries()) {
      buffer(
        gl.ARRAY_BUFFER,
        geometry.getAttribute(name).array as Float32Array,
      );
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 0, 0);
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices.array as Uint16Array);
    return shape;
  }

  const scene = new Group();
  const camera = new OrthographicCamera(-1, 1, 3.38, -0.58, 0.1, 30);
  camera.position.set(0, 1.65, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const view = new Matrix4(),
    mvp = new Matrix4(),
    normal = new Matrix3();
  function resize(width: number, height: number) {
    gl.viewport(0, 0, width, height);
    camera.right = ((camera.top - camera.bottom) * width) / height / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
  const sphere = new SphereGeometry(1, 22, 16);
  const quad = new PlaneGeometry(2, 2);
  const disc = new CylinderGeometry(1, 1, 0.04, 32);
  const solids: (() => boolean)[] = [];
  const sprites: (() => boolean)[] = [];
  let activeVao: WebGLVertexArrayObject | null = null;
  let cullingOn = false;

  function bindShape(shape: {
    vao: WebGLVertexArrayObject;
    count: number;
    cull: boolean;
  }) {
    if (shape.cull !== cullingOn) {
      if (shape.cull) gl.enable(gl.CULL_FACE);
      else gl.disable(gl.CULL_FACE);
      cullingOn = shape.cull;
    }
    if (activeVao !== shape.vao) {
      gl.bindVertexArray(shape.vao);
      activeVao = shape.vao;
    }
  }

  function part(
    parent: Object3D,
    geometry: BufferGeometry,
    color: number,
    finish = 0.22,
    cull = true,
  ) {
    const isQuad = geometry === quad;
    const shape = upload(geometry, isQuad ? false : cull);
    const node = new Object3D();
    parent.add(node);
    const rgb = new Vector3()
      .fromArray([color >> 16, (color >> 8) & 255, color & 255])
      .divideScalar(255);
    const item = { node, rgb, finish };
    (isQuad ? sprites : solids).push(() => {
      if (!node.visible || !parent.visible) return false;
      mvp.multiplyMatrices(view, node.matrixWorld);
      gl.uniformMatrix4fv(clip, false, mvp.elements);
      gl.uniformMatrix4fv(model, false, node.matrixWorld.elements);
      if (!isQuad) {
        normal.getNormalMatrix(node.matrixWorld);
        gl.uniformMatrix3fv(normals, false, normal.elements);
      }
      gl.uniform4f(paint, rgb.x, rgb.y, rgb.z, item.finish);
      bindShape(shape);
      gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_SHORT, 0);
      return true;
    });
    return item;
  }
  function oval(
    parent: Object3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    gloss = 0.24,
  ) {
    const { node } = part(parent, sphere, color, gloss, true);
    node.position.set(x, y, z);
    node.scale.set(w, h, d);
    return node;
  }
  function lathe(
    parent: Object3D,
    color: number,
    points: number[][],
    gloss = 0.26,
  ) {
    return part(
      parent,
      new LatheGeometry(
        points.map(([x, y]) => new Vector2(x, y)),
        48,
      ),
      color,
      gloss,
      false,
    ).node;
  }
  function ring(
    parent: Object3D,
    color: number,
    y: number,
    radius: number,
    thickness: number,
    gloss = 0.24,
  ) {
    const { node } = part(
      parent,
      new TorusGeometry(radius, thickness, 12, 48),
      color,
      gloss,
      true,
    );
    node.rotation.x = Math.PI / 2;
    node.position.y = y;
    return node;
  }

  // Warm wooden countertop slab + beveled front edge rail + ceramic backsplash molding.
  const shelf = part(scene, new BoxGeometry(2, 0.19, 3.45), 0xf4cfa0, 0.28);
  shelf.node.position.y = -0.105;
  const shelfRail = part(scene, new BoxGeometry(2, 0.055, 0.14), 0xc7814b, 0.36);
  shelfRail.node.position.set(0, -0.025, 1.72);
  const shelfBack = part(scene, new BoxGeometry(2, 0.09, 0.08), 0xd8a875, 0.22);
  shelfBack.node.position.set(0, 0.035, -1.67);
  const shelves = [
    [0.95, 0.81, 0.63],
    [0.58, 0.39, 0.34],
    [0.46, 0.20, 0.19],
  ];
  const shelfRails = [
    [0.78, 0.51, 0.30],
    [0.41, 0.25, 0.23],
    [0.32, 0.13, 0.14],
  ];
  // Match these x coordinates to the tap regions below.
  const anchors = [-0.8, 0.64, -0.49, 0.408, 0.876];
  const minis = anchors.map((x, i) => {
    const root = new Group();
    scene.add(root);
    const shadow = part(root, quad, 0x2c1415, -0.58);
    shadow.node.position.set(0, 0.018, 0.18);
    shadow.node.scale.set(0.72, 0.14, 1);
    const sparkle = part(root, quad, 0xffdd65, -1);
    sparkle.node.position.set(0.24, 1.2, 0.57);
    return { root, sparkle, x, age: 2, z: [-0.45, -0.42, 0.6, 0.43, 0.55][i] };
  });
  const [herb, kettle, jars, whisk, soy] = minis.map((m) => m.root);

  // 1. Terracotta Herb Pot with soil mound & gently swaying layered basil leaves
  lathe(
    herb,
    0xdf7648,
    [
      [0, 0],
      [0.29, 0],
      [0.42, 0.64],
      [0, 0.64],
    ],
    0.22,
  );
  ring(herb, 0xffcb78, 0.59, 0.41, 0.056, 0.3);
  ring(herb, 0xffefd0, 0.25, 0.34, 0.034, 0.25);
  const soil = part(herb, disc, 0x4b2a1c, 0.08).node;
  soil.position.set(0, 0.635, 0);
  soil.scale.set(0.36, 1, 0.36);
  const herbLeaves: Array<{ node: Object3D; baseZ: number; idx: number }> = [];
  for (let i = -2; i <= 2; i++) {
    const leaf = oval(
      herb,
      i % 2 ? 0x3b814d : 0x7fb44b,
      i * 0.191,
      1.01 - i * i * 0.052,
      (i % 2) * 0.09,
      0.148,
      0.43,
      0.112,
      0.34,
    );
    const baseZ = -i * 0.54;
    leaf.rotation.z = baseZ;
    herbLeaves.push({ node: leaf, baseZ, idx: i });
  }

  // 2. Spun Copper Kettle with high-gloss copper sheen, arched handle, brass collar & gooseneck spout
  oval(kettle, 0xd96b34, 0, 0.42, 0, 0.49, 0.44, 0.45, 0.92);
  ring(kettle, 0x3d1c1b, 0.72, 0.4, 0.052, 0.35).rotation.x = 0;
  ring(kettle, 0xffc66e, 0.736, 0.31, 0.042, 0.88);
  oval(kettle, 0x4a1f1f, 0, 0.87, 0, 0.108, 0.105, 0.11, 0.6);
  oval(kettle, 0xe0844a, -0.47, 0.48, 0, 0.11, 0.33, 0.115, 0.88).rotation.z =
    0.72;
  oval(kettle, 0xf29f5e, -0.61, 0.63, 0, 0.075, 0.13, 0.078, 0.92).rotation.z =
    0.25;

  // 3. Glass Spice Jars with glossy specular sheen & cork stoppers
  for (let i = 0; i < 2; i++) {
    const x = i * 0.46 - 0.23,
      h = 0.57 + i * 0.19;
    oval(jars, i ? 0xbd3a28 : 0xffb82e, x, h / 2, 0, 0.24, h * 0.56, 0.23, 0.78);
    oval(jars, 0xffedc8, x, h * 0.5, 0.205, 0.132, 0.114, 0.044, 0.12);
    oval(jars, 0x8a5134, x, h + 0.015, 0, 0.185, 0.09, 0.185, 0.1);
  }

  // 4. Celadon Whisk Stand & Carved Bamboo Chasen
  lathe(
    whisk,
    0x469280,
    [
      [0, 0],
      [0.222, 0],
      [0.29, 0.59],
      [0, 0.59],
    ],
    0.58,
  );
  ring(whisk, 0xffdd9c, 0.56, 0.292, 0.026, 0.45);
  oval(whisk, 0xcb813f, 0, 0.71, 0, 0.094, 0.47, 0.096, 0.22);
  for (let j = -3; j < 4; j++)
    oval(
      whisk,
      0xffc96d,
      j * 0.049,
      1.22,
      0,
      0.028,
      0.27,
      0.04,
      0.24,
    ).rotation.z = -j * 0.17;

  // 5. Glazed Soy Cruet with lacquered collar & vermilion cap
  lathe(
    soy,
    0x4d1e22,
    [
      [0, 0],
      [0.25, 0.031],
      [0.23, 0.37],
      [0.117, 0.73],
      [0.11, 0.94],
      [0, 0.94],
    ],
    0.86,
  );
  ring(soy, 0xffe1ae, 0.3, 0.236, 0.052, 0.35);
  oval(soy, 0xe03c25, 0, 0.94, 0, 0.22, 0.118, 0.22, 0.72);
  oval(soy, 0xf25638, 0.14, 0.97, 0, 0.085, 0.05, 0.055, 0.72).rotation.z = 0.42;

  const glow = part(scene, quad, 0xff9737, -0.6);
  const weather = Array.from({ length: 28 }, () =>
    part(scene, quad, 0xffda83, -1),
  );
  const lanterns = Array.from({ length: 5 }, () => {
    const node = new Group();
    scene.add(node);
    oval(node, 0xffa340, 0, 0, 0, 1, 1, 0.9, 0);
    oval(node, 0xffdf87, -0.16, 0, 0.75, 0.55, 0.68, 0.25, 0);
    for (const side of [-1, 1]) {
      oval(node, 0x9e3921, 0, side * 0.88, 0, 0.66, 0.13, 0.58, 0);
    }
    const halo = part(scene, quad, 0xff7430, -0.8);
    halo.node.scale.set(0.56, 0.62, 1);
    return { node, halo };
  });

  const pot = new Group(),
    lid = new Group(),
    sprout = new Group(),
    toque = new Group(),
    band = new Group();
  scene.add(pot);
  pot.add(lid);
  lid.add(sprout, toque, band);
  const cocoa = 0x371925,
    honey = 0xffb759,
    toast = 0xad5025;

  // Lacquer trivet, glowing ember rings, rounded glazed ceramic belly & simmering golden broth interior.
  lathe(
    scene,
    0x583023,
    [
      [0, 0],
      [0.94, 0],
      [1.06, 0.05],
      [1.08, 0.14],
      [1.04, 0.19],
      [0, 0.19],
    ],
    0.34,
  );
  ring(scene, 0xff7031, 0.2, 0.88, 0.092, 0);
  ring(scene, 0xffdf66, 0.225, 0.95, 0.033, 0);
  // Clean non-overlapping ceramic body profile (eliminates rim Z-fighting during lid lift)
  lathe(
    pot,
    0xffcd7c,
    [
      [0, 0.29],
      [0.68, 0.29],
      [0.85, 0.34],
      [0.98, 0.47],
      [1.03, 0.69],
      [1.035, 1.42],
      [0.985, 1.505],
      [0.935, 1.505],
      [0.895, 1.42],
      [0.885, 0.52],
      [0, 0.44],
    ],
    0.42,
  );
  // Warm golden broth & floating herb/carrot garnishes revealed inside pot when Braise hops/celebrates!
  const broth = part(pot, disc, 0xf6a93b, 0.72).node;
  broth.position.set(0, 1.34, 0);
  broth.scale.set(0.88, 1, 0.88);
  oval(pot, 0x569643, -0.34, 1.38, 0.24, 0.14, 0.04, 0.1, 0.3).rotation.y = 0.6;
  oval(pot, 0x7cb74a, 0.28, 1.38, -0.18, 0.13, 0.04, 0.09, 0.3).rotation.y =
    -0.5;
  oval(pot, 0xef6c2f, 0.14, 1.38, 0.36, 0.11, 0.04, 0.11, 0.35);

  ring(pot, toast, 0.45, 0.96, 0.056, 0.32);
  ring(pot, honey, 0.57, 1.008, 0.042, 0.38);
  ring(pot, toast, 1.505, 1.032, 0.05, 0.38);

  // Domed bamboo-bound stoneware lid with glossy vermilion finial & brass collar
  lathe(
    lid,
    honey,
    [
      [0, 0],
      [1.06, 0],
      [1.13, 0.07],
      [1.13, 0.21],
      [1.06, 0.28],
      [0.84, 0.44],
      [0.45, 0.54],
      [0, 0.57],
    ],
    0.44,
  );
  ring(lid, 0xffdc92, 0.075, 1.125, 0.046, 0.36);
  ring(lid, toast, 0.236, 1.105, 0.032, 0.32);
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI) / 12;
    const rib = oval(
      lid,
      0xd98536,
      Math.sin(angle) * 0.82,
      0.408,
      Math.cos(angle) * 0.82,
      0.028,
      0.022,
      0.31,
      0.16,
    );
    rib.rotation.order = "YXZ";
    rib.rotation.set(0.38, angle, 0);
  }
  ring(lid, 0xffc763, 0.555, 0.26, 0.045, 0.88);
  oval(lid, 0xdb4225, 0, 0.59, 0, 0.302, 0.22, 0.302, 0.72);

  // Sculpted 3D curved ear handles + rosy cheeks + expressive eyes with double catchlights
  const handleGeo = new TorusGeometry(0.24, 0.088, 12, 24, Math.PI);
  const eyes = [-1, 1].map((side) => {
    const ear = part(pot, handleGeo, honey, 0.42).node;
    ear.position.set(side * 1.03, 0.99, 0);
    ear.rotation.z = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    ear.scale.set(1.15, 0.95, 1.05);
    oval(
      pot,
      0xf47c52,
      side * 0.659,
      0.91,
      0.806,
      0.164,
      0.076,
      0.049,
      0.08,
    ).rotation.y = side * 0.66;
    const eye = new Group();
    pot.add(eye);
    eye.position.set(side * 0.45, 1.15, 0.96);
    eye.rotation.y = side * 0.43;
    oval(eye, cocoa, 0, 0, 0, 0.129, 0.173, 0.082, 0.58);
    oval(eye, 0xfffcf3, -0.035, 0.067, 0.074, 0.045, 0.052, 0.022, 0);
    oval(eye, 0xffd99b, 0.049, -0.052, 0.077, 0.022, 0.022, 0.012, 0);
    oval(
      sprout,
      side === 1 ? 0x59963c : 0x97c845,
      side * 0.24,
      0.845,
      0,
      0.32,
      0.125,
      0.148,
      0.3,
    ).rotation.z = side * 0.53;
    oval(toque, 0xfff4df, side * 0.32, 0.89, 0, 0.273, 0.225, 0.32, 0.14);
    return eye;
  });
  const smile = part(
    pot,
    new TorusGeometry(0.14, 0.036, 10, 24, Math.PI * 0.82),
    cocoa,
    0.1,
  ).node;
  smile.rotation.z = Math.PI * 1.09;
  smile.position.set(0, 1.086, 1.057);
  lathe(
    toque,
    0xfff4df,
    [
      [0.37, 0.48],
      [0.43, 0.53],
      [0.44, 0.88],
      [0, 0.88],
    ],
    0.14,
  );
  oval(toque, 0xfff9e9, 0, 0.985, 0, 0.32, 0.25, 0.37, 0.14);
  ring(toque, 0xe9c587, 0.62, 0.426, 0.025, 0.22);
  ring(band, 0xba2333, 0.17, 1.108, 0.116, 0.26);
  ring(band, 0xffdd81, 0.17, 1.22, 0.018, 0.72);
  for (const side of [-1, 1]) {
    oval(
      band,
      0xe83932,
      0.92 + side * 0.13,
      0.35 + side * 0.12,
      0.78,
      0.225,
      0.099,
      0.085,
      0.28,
    ).rotation.z = 0.73;
  }
  oval(band, 0xffc24a, 0.92, 0.35, 0.84, 0.106, 0.106, 0.08, 0.78);
  const apron = ring(pot, 0x287558, 0.54, 0.974, 0.094, 0.16);
  const ember = part(scene, quad, 0xff7931, -0.5);
  ember.node.position.set(0, 0.16, 1.1);
  ember.node.scale.set(1.6, 0.36, 1);
  const particles = Array.from({ length: 44 }, (_, i) =>
    part(
      scene,
      quad,
      i < 10 ? 0xfff9e7 : i < 16 ? 0xffb619 : i % 2 ? 0xff7634 : 0xffed89,
      -0.5,
    ),
  );
  const lights = [
    new Vector3(1.12, 1.03, 0.92),
    new Vector3(0.84, 0.92, 1.16),
    new Vector3(1.06, 0.79, 0.88),
  ];
  const skies = [
    new Vector3(0.82, 0.96, 0.95),
    new Vector3(0.55, 0.64, 0.96),
    new Vector3(0.42, 0.30, 0.68),
  ];
  const rims = [
    new Vector3(1.0, 0.91, 0.64),
    new Vector3(0.74, 0.86, 1.0),
    new Vector3(1.0, 0.62, 0.38),
  ];
  const tint = new Vector3();
  const skyTint = new Vector3();
  const rimColor = new Vector3();
  let time = 0,
    hop = 2,
    lit = false,
    yawVel = 0;
  const input = {
    yaw: 0,
    pitch: 0,
    x: 0,
    y: 0,
    flick: (vx: number) => {
      yawVel = Math.max(-7, Math.min(7, vx));
    },
    tap: (x = 0, y = 0): number => {
      const idx = minis.findIndex(
        (m) =>
          m.root.visible && Math.abs(m.x - x) < 0.115 && y > 0.46 && y < 0.98,
      );
      if (idx >= 0) {
        minis[idx].age = 0;
        return idx;
      }
      hop = 0;
      return -1;
    },
  };
  function draw(
    dt: number,
    counter: number,
    outfit: number,
    rescues: number,
    stamps: number,
    fade = 1,
  ): number {
    time += dt;
    hop += dt;
    const width = camera.right;
    shelf.node.scale.x = width;
    shelfRail.node.scale.x = width;
    shelfBack.node.scale.x = width;
    shelf.rgb.fromArray(shelves[counter] ?? shelves[0]);
    shelfRail.rgb.fromArray(shelfRails[counter] ?? shelfRails[0]);
    glow.node.position.set(counter === 1 ? width * 0.57 : 0, 0.16, 1.4);
    glow.node.scale.set(
      counter === 1 ? 2.3 : 3.5,
      counter === 1 ? 1.26 : 0.58,
      1,
    );
    glow.finish = counter === 1 ? -0.47 : counter === 2 ? -0.78 : -0.16;
    minis.forEach((m, i) => {
      const { root, sparkle } = m;
      root.visible = i < stamps;
      if (!root.visible) return;
      m.age += dt;
      const u = Math.min(1, m.age / 0.64);
      root.position.set(m.x * width, Math.sin(Math.PI * u) * 0.1, m.z);
      root.scale.setScalar(Math.min(1.2, width * 0.214));
      root.rotation.z = 0.28 * Math.sin(4 * Math.PI * u) * (1 - u);
      sparkle.node.visible = u < 1;
      sparkle.node.scale.setScalar(0.48 * Math.sin(u * Math.PI));
      sparkle.node.position.y = 1.08 + u * 0.63;
    });
    // Gentle breeze sway on unlocked herb pot leaves
    if (herb.visible) {
      for (const leaf of herbLeaves) {
        leaf.node.rotation.z =
          leaf.baseZ + Math.sin(time * 2.1 + leaf.idx * 0.9) * 0.045;
      }
    }
    lanterns.forEach(({ node, halo }, i) => {
      node.visible = halo.node.visible = counter === 2;
      const u = (i * 0.223 + time * 0.036) % 1;
      node.position.set(
        width * (i * 0.39 - 0.81) + 0.13 * Math.sin(time + i),
        0.28 + u * 3.02,
        -1.8,
      );
      halo.node.position.copy(node.position);
      halo.finish = -0.88 * Math.sin(u * Math.PI);
      node.scale.setScalar(0.185 * Math.sin(u * Math.PI));
      node.scale.y *= 1.42;
    });
    weather.forEach(({ node, rgb }, i) => {
      const rain = counter === 1;
      node.visible = counter !== 2 && (!(i % 2) || fade > 0);
      if (!node.visible) return;
      const u =
        (time * (rain ? 0.19 : 0.063) * (1 + (i % 4) * 0.32) + i * 0.413) % 1;
      node.position.set(
        width * (((i * 0.618) % 1) * 1.9 - 0.95) +
          Math.sin(time * 0.85 + i) * (rain ? 0.018 : 0.18),
        rain ? 3.22 - u * 3 : 0.25 + u * 2.92,
        -1.61,
      );
      node.scale.set(rain ? 0.033 : 0.061, rain ? 0.213 : 0.065, 1);
      node.rotation.z = rain ? -0.1 : 0;
      if (rain) rgb.set(0.84, 0.94, 1);
      else rgb.set(1, 0.87, 0.44);
      weather[i].finish =
        -(rain ? 0.79 : 1.24) * Math.sin(u * Math.PI) * (i % 2 ? fade : 1);
    });
    const ease = 1 - Math.exp(-12 * dt);
    const blend = lit ? 1 - Math.exp(-4 * dt) : 1;
    tint.lerp(lights[counter] ?? lights[0], blend);
    skyTint.lerp(skies[counter] ?? skies[0], blend);
    rimColor.lerp(rims[counter] ?? rims[0], blend);
    lit = true;

    const joy = celebrate ? Math.min(1, time / 1.2) : 1;
    const pop = Math.sin(Math.PI * Math.pow(joy, 0.62));
    const bounce = Math.sin(
      Math.PI * Math.min(1, Math.max(0, (hop - 0.09) / 0.36)),
    );
    const breathe = 0.012 * Math.sin(time * 2.2);
    const stretch =
      0.085 * bounce -
      0.14 * Math.sin(Math.PI * Math.min(1, hop / 0.15)) +
      breathe;
    if (Math.abs(yawVel) > 0.01) {
      pot.rotation.y += yawVel * dt;
      yawVel *= Math.exp(-5.5 * dt);
    } else {
      yawVel = 0;
    }
    pot.rotation.y += (input.yaw - pot.rotation.y) * ease;
    pot.rotation.x += (input.pitch - pot.rotation.x) * ease;
    pot.scale.set(1 - stretch * 0.55, 1 + stretch, 1 - stretch * 0.55);
    pot.position.y = 0.36 * bounce + 0.26 * pop;
    const lift = outfit === 2 ? 0.34 : outfit === 1 ? 0.49 : 0.63;
    lid.position.y =
      1.555 + 0.032 * Math.sin(time * 3) + lift * pop + 0.12 * bounce;
    lid.rotation.z = -0.29 * pop + 0.015 * Math.sin(time * 2.6);
    band.visible = outfit === 3;
    sprout.visible = outfit === 1;
    apron.visible = toque.visible = outfit === 2;
    const blink = Math.max(
      0.06,
      Math.min(1, Math.abs(((time + 1) % 4) - 2) * 10),
    );
    eyes.forEach((eye, i) => {
      const side = i * 2 - 1;
      eye.position.x += (side * 0.45 + input.x * 0.086 - eye.position.x) * ease;
      eye.position.y += (1.15 + input.y * 0.076 - eye.position.y) * ease;
      eye.position.z = Math.sqrt(1.12 - eye.position.x ** 2);
      eye.scale.y = blink;
    });
    const pulse =
      0.88 +
      0.12 * Math.sin(time * 5.8) +
      0.05 * Math.sin(time * 13.4) +
      (counter === 2 ? 0.25 : 0);
    ember.finish = -0.45 - 0.1 * Math.sin(time * 6);
    particles.forEach((p, i) => {
      const { node } = p;
      // Interleave the survivors across both steam jets and spark colors.
      const surplus = i < 10 ? i >= 5 : i % 2 === 1;
      node.visible = !surplus || fade > 0;
      if (!node.visible) return;
      if (i < 10) {
        const u = (time * 0.48 + i * 0.381) % 1;
        const size = (0.12 + 0.3 * u) * (1 + pop + 0.5 * bounce);
        node.position.set(
          (i % 2 ? 1 : -1) * (0.38 + u * 0.37) + 0.13 * Math.sin(time * 2 + i),
          1.89 + u * 1.57 + pop * 0.2,
          0.84,
        );
        node.scale.set(size, size * 1.37, 1);
        p.finish = -(0.47 + 0.4 * pop) * Math.sin(u * Math.PI);
        p.rgb.set(
          1 - 0.39 * pop * (i % 2),
          0.98 - 0.36 * pop * (i % 3 === 0 ? 1 : 0),
          0.9 + 0.1 * pop,
        );
      } else if (i < 16) {
        node.visible = i - 10 < rescues;
        const angle = time * 0.87 + (i - 10) * 2.4;
        node.position.set(
          1.8 * Math.sin(angle),
          1.46 + 0.87 * Math.cos(angle) + 0.13 * Math.sin(angle * 3),
          1.62 * Math.cos(angle),
        );
        const size = 0.19 + 0.042 * Math.sin(time * 4 + i);
        node.scale.set(size, size, 1);
        p.finish = -1.1;
      } else {
        node.visible = joy < 1;
        if (!node.visible) return;
        const speed = 1 + (i % 5) * 0.19;
        node.position.set(
          Math.cos(i * 2.4) * (0.5 + joy * 2.35) * speed,
          1.52 + joy * speed * 3 - joy * joy * 4.8,
          1.25,
        );
        node.scale.set(0.082, 0.138, 1);
        node.rotation.z = i + joy * 7;
        p.finish = -1.6 * (1 - joy);
      }
      if (surplus) p.finish *= fade;
    });
    scene.updateMatrixWorld();
    gl.uniform3f(light, tint.x, tint.y, tint.z);
    gl.uniform3f(sky, skyTint.x, skyTint.y, skyTint.z);
    gl.uniform3f(rimTint, rimColor.x, rimColor.y, rimColor.z);
    gl.uniform1f(emberPulse, pulse);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let draws = 0;
    for (const render of solids) {
      if (render()) draws++;
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    for (const render of sprites) {
      if (render()) draws++;
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return draws;
  }
  return { draw, resize, dispose, input };
}
