import {
  BoxGeometry,
  BufferGeometry,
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

// One small shader for the limited ceramic palette and soft billboards.
// Three handles the geometry, camera and scene graph. No general-purpose
// material library, texture loader or postprocessing pipeline is needed.
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
uniform mat4 clip;
uniform mat3 normals;
out vec3 n;
out vec2 local;
void main(){
  local = position.xy;
  n = normals * normal;
  gl_Position = clip * vec4(position,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 n;
in vec2 local;
uniform vec4 paint;
uniform vec3 light;
out vec4 pixel;
void main(){
  if (paint.a < 0.) {
    float falloff = max(0., 1. - dot(local,local));
    float opacity = -paint.a * falloff * falloff;
    vec3 color = paint.rgb + vec3(.1,.3,.55) * smoothstep(.86,1.1,opacity);
    pixel = vec4(color, min(opacity, 1.));
    return;
  }
  vec3 N = normalize(n);
  float key = max(0., dot(N, normalize(vec3(-.55,.84,.65))));
  float rim = pow(1. - abs(N.z), 3.);
  float reflection = pow(max(0., dot(N, normalize(vec3(-.32,.5,.85)))), 38.);
  vec3 warm = vec3(1.,.42,.09) * max(0.,-N.y) * .29;
  vec3 glaze = paint.rgb * (light * (.68 + .46 * key) + warm)
             + vec3(1.,.87,.57) * (.24 * rim + reflection * paint.a);
  pixel = vec4(paint.a == 0. ? paint.rgb : glaze, 1.);
}`;

export function createHearth(gl: WebGL2RenderingContext, celebrate: boolean) {
  const program = gl.createProgram()!;
  const shapes = new Map<
    BufferGeometry,
    { vao: WebGLVertexArrayObject; count: number }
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
    normals = uniform("normals"),
    paint = uniform("paint"),
    light = uniform("light");
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA,
    gl.ONE,
    gl.ONE_MINUS_SRC_ALPHA,
  );

  function upload(geometry: BufferGeometry) {
    const existing = shapes.get(geometry);
    if (existing) return existing;
    const indices = geometry.getIndex()!;
    const shape = { vao: gl.createVertexArray()!, count: indices.count };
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
  const sphere = new SphereGeometry(1, 20, 14);
  const quad = new PlaneGeometry(2, 2);
  const solids: (() => void)[] = [];
  const sprites: (() => void)[] = [];
  function part(
    parent: Object3D,
    geometry: BufferGeometry,
    color: number,
    finish = 0.16,
  ) {
    const shape = upload(geometry);
    const node = new Object3D();
    parent.add(node);
    const rgb = new Vector3()
      .fromArray([color >> 16, (color >> 8) & 255, color & 255])
      .divideScalar(255);
    const item = { node, rgb, finish };
    (geometry === quad ? sprites : solids).push(() => {
      if (!node.visible || !parent.visible) return;
      mvp.multiplyMatrices(view, node.matrixWorld);
      gl.uniformMatrix4fv(clip, false, mvp.elements);
      if (geometry !== quad) {
        normal.getNormalMatrix(node.matrixWorld);
        gl.uniformMatrix3fv(normals, false, normal.elements);
      }
      gl.uniform4f(paint, rgb.x, rgb.y, rgb.z, item.finish);
      gl.bindVertexArray(shape.vao);
      gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_SHORT, 0);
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
    gloss = 0.2,
  ) {
    const { node } = part(parent, sphere, color, gloss);
    node.position.set(x, y, z);
    node.scale.set(w, h, d);
    return node;
  }
  function lathe(parent: Object3D, color: number, points: number[][]) {
    return part(
      parent,
      new LatheGeometry(
        points.map(([x, y]) => new Vector2(x, y)),
        48,
      ),
      color,
    ).node;
  }
  function ring(
    parent: Object3D,
    color: number,
    y: number,
    radius: number,
    thickness: number,
    gloss = 0.16,
  ) {
    const { node } = part(
      parent,
      new TorusGeometry(radius, thickness, 10, 48),
      color,
      gloss,
    );
    node.rotation.x = Math.PI / 2;
    node.position.y = y;
    return node;
  }

  // Positions in normalized screen space keep the shelf legible on narrow cards.
  const shelf = part(scene, new BoxGeometry(2, 0.19, 3.45), 0xffedca);
  shelf.node.position.y = -0.105;
  const shelves = [
    [1, 0.921, 0.787],
    [0.64, 0.42, 0.36],
    [0.51, 0.21, 0.19],
  ];
  // Match these x coordinates to the tap regions below.
  const anchors = [-0.8, 0.64, -0.49, 0.408, 0.876];
  const minis = anchors.map((x, i) => {
    const root = new Group();
    scene.add(root);
    const shadow = part(root, quad, 0x321719, -0.55);
    shadow.node.position.set(0, 0.018, 0.18);
    shadow.node.scale.set(0.68, 0.13, 1);
    const sparkle = part(root, quad, 0xffdd65, -1);
    sparkle.node.position.set(0.24, 1.2, 0.57);
    return { root, sparkle, x, age: 2, z: [-0.45, -0.42, 0.6, 0.43, 0.55][i] };
  });
  const [herb, kettle, jars, whisk, soy] = minis.map((m) => m.root);
  lathe(herb, 0xe27c50, [
    [0, 0],
    [0.29, 0],
    [0.42, 0.64],
    [0, 0.64],
  ]);
  ring(herb, 0xffcd7c, 0.59, 0.406, 0.055);
  ring(herb, 0xffefd0, 0.25, 0.34, 0.034);
  for (let i = -2; i <= 2; i++) {
    oval(
      herb,
      i % 2 ? 0x428551 : 0x84b551,
      i * 0.191,
      1.01 - i * i * 0.052,
      (i % 2) * 0.09,
      0.144,
      0.424,
      0.11,
    ).rotation.z = -i * 0.54;
  }
  oval(kettle, 0xd9713c, 0, 0.42, 0, 0.49, 0.44, 0.45, 0.65);
  ring(kettle, 0x4e2422, 0.7, 0.39, 0.053).rotation.x = 0;
  ring(kettle, 0xffbc68, 0.736, 0.31, 0.041);
  oval(kettle, 0x542525, 0, 0.86, 0, 0.106, 0.1, 0.11);
  oval(kettle, 0xc47442, -0.46, 0.46, 0, 0.115, 0.32, 0.121).rotation.z = 0.73;
  for (let i = 0; i < 2; i++) {
    const x = i * 0.46 - 0.23,
      h = 0.57 + i * 0.19;
    oval(jars, i ? 0xb63d2d : 0xffbd36, x, h / 2, 0, 0.24, h * 0.56, 0.23);
    oval(jars, 0xffedc8, x, h * 0.5, 0.205, 0.128, 0.11, 0.043);
    oval(jars, 0x793e28, x, h, 0, 0.19, 0.085, 0.19);
  }
  lathe(whisk, 0x4b9281, [
    [0, 0],
    [0.222, 0],
    [0.29, 0.59],
    [0, 0.59],
  ]);
  ring(whisk, 0xffdd9c, 0.56, 0.29, 0.025);
  oval(whisk, 0xcb813f, 0, 0.71, 0, 0.094, 0.47, 0.096);
  for (let j = -3; j < 4; j++)
    oval(whisk, 0xffc568, j * 0.049, 1.22, 0, 0.027, 0.267, 0.04).rotation.z =
      -j * 0.17;
  lathe(soy, 0x572427, [
    [0, 0],
    [0.25, 0.031],
    [0.23, 0.37],
    [0.117, 0.73],
    [0.11, 0.94],
    [0, 0.94],
  ]);
  ring(soy, 0xffe1ae, 0.3, 0.234, 0.053);
  oval(soy, 0xe03c25, 0, 0.935, 0, 0.219, 0.115, 0.22);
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
  // Lacquer trivet, ember core, rounded ceramic belly and bamboo binding.
  lathe(scene, 0x583023, [
    [0, 0],
    [0.94, 0],
    [1.06, 0.05],
    [1.08, 0.14],
    [1.04, 0.19],
    [0, 0.19],
  ]);
  ring(scene, 0xff7031, 0.2, 0.88, 0.092, 0);
  ring(scene, 0xffdf66, 0.225, 0.95, 0.033, 0);
  lathe(pot, 0xffcd7c, [
    [0, 0.29],
    [0.68, 0.29],
    [0.85, 0.34],
    [0.98, 0.47],
    [1.03, 0.69],
    [1.07, 1.46],
    [1.05, 1.55],
    [0.96, 1.56],
    [0.93, 1.45],
    [0.9, 0.5],
    [0, 0.44],
  ]);
  ring(pot, toast, 0.45, 0.934, 0.063);
  ring(pot, honey, 0.57, 0.985, 0.043);
  ring(pot, toast, 1.53, 1.056, 0.048);
  lathe(lid, honey, [
    [0, 0],
    [1.06, 0],
    [1.14, 0.07],
    [1.14, 0.21],
    [1.07, 0.28],
    [0.84, 0.44],
    [0.45, 0.54],
    [0, 0.57],
  ]);
  ring(lid, 0xffdc92, 0.075, 1.107, 0.05);
  ring(lid, toast, 0.236, 1.095, 0.032);
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI) / 12;
    const rib = oval(
      lid,
      0xd98536,
      Math.sin(angle) * 0.82,
      0.404,
      Math.cos(angle) * 0.82,
      0.028,
      0.022,
      0.31,
      0.06,
    );
    rib.rotation.order = "YXZ";
    rib.rotation.set(0.38, angle, 0);
  }
  oval(lid, 0xdb4225, 0, 0.565, 0, 0.302, 0.22, 0.302, 0.55);
  const eyes = [-1, 1].map((side) => {
    oval(pot, honey, side * 1.13, 0.98, 0, 0.225, 0.32, 0.24).rotation.z =
      side * 0.55;
    oval(
      pot,
      0xf47c52,
      side * 0.659,
      0.91,
      0.806,
      0.164,
      0.076,
      0.049,
      0.03,
    ).rotation.y = side * 0.66;
    const eye = new Group();
    pot.add(eye);
    eye.position.set(side * 0.45, 1.15, 0.96);
    eye.rotation.y = side * 0.43;
    oval(eye, cocoa, 0, 0, 0, 0.129, 0.173, 0.082, 0.25);
    oval(eye, 0xfffcf3, -0.035, 0.067, 0.074, 0.043, 0.049, 0.022, 0);
    oval(eye, 0xffd99b, 0.049, -0.052, 0.077, 0.021, 0.021, 0.012, 0);
    oval(
      sprout,
      side === 1 ? 0x59963c : 0x97c845,
      side * 0.24,
      0.835,
      0,
      0.32,
      0.125,
      0.148,
    ).rotation.z = side * 0.53;
    oval(toque, 0xfff4df, side * 0.32, 0.88, 0, 0.273, 0.225, 0.32);
    return eye;
  });
  const smile = part(
    pot,
    new TorusGeometry(0.14, 0.036, 8, 24, Math.PI * 0.82),
    cocoa,
    0.04,
  ).node;
  smile.rotation.z = Math.PI * 1.09;
  smile.position.set(0, 1.086, 1.057);
  lathe(toque, 0xfff4df, [
    [0.37, 0.48],
    [0.43, 0.53],
    [0.44, 0.87],
    [0, 0.87],
  ]);
  oval(toque, 0xfff9e9, 0, 0.976, 0, 0.32, 0.25, 0.37);
  ring(toque, 0xe9c587, 0.62, 0.426, 0.025);
  ring(band, 0xba2333, 0.17, 1.1, 0.118);
  ring(band, 0xffdd81, 0.17, 1.212, 0.018);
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
    ).rotation.z = 0.73;
  }
  oval(band, 0xffc24a, 0.92, 0.35, 0.84, 0.106, 0.106, 0.08);
  const apron = ring(pot, 0x287558, 0.54, 0.966, 0.095);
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
    new Vector3(1.07, 1, 0.94),
    new Vector3(0.86, 0.92, 1.13),
    new Vector3(1.02, 0.77, 0.87),
  ];
  const tint = new Vector3();
  let time = 0,
    hop = 2,
    lit = false;
  const input = {
    yaw: 0,
    pitch: 0,
    x: 0,
    y: 0,
    tap: (x = 0, y = 0) => {
      const mini = minis.find(
        (m) =>
          m.root.visible && Math.abs(m.x - x) < 0.115 && y > 0.46 && y < 0.98,
      );
      if (mini) {
        mini.age = 0;
        return true;
      }
      hop = 0;
      return false;
    },
  };
  function draw(
    dt: number,
    counter: number,
    outfit: number,
    rescues: number,
    stamps: number,
    fade = 1,
  ) {
    time += dt;
    hop += dt;
    const width = camera.right;
    shelf.node.scale.x = width;
    shelf.rgb.fromArray(shelves[counter] ?? shelves[0]);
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
    const target = lights[counter] ?? lights[0];
    tint.lerp(target, lit ? 1 - Math.exp(-4 * dt) : 1);
    lit = true;
    const joy = celebrate ? Math.min(1, time / 1.2) : 1;
    const pop = Math.sin(Math.PI * Math.pow(joy, 0.62));
    const bounce = Math.sin(
      Math.PI * Math.min(1, Math.max(0, (hop - 0.09) / 0.36)),
    );
    const stretch =
      0.085 * bounce - 0.14 * Math.sin(Math.PI * Math.min(1, hop / 0.15));
    pot.rotation.y += (input.yaw - pot.rotation.y) * ease;
    pot.rotation.x += (input.pitch - pot.rotation.x) * ease;
    pot.scale.set(1 - stretch * 0.6, 1 + stretch, 1 - stretch * 0.6);
    pot.position.y = 0.36 * bounce + 0.26 * pop;
    const lift = outfit === 2 ? 0.34 : outfit === 1 ? 0.49 : 0.63;
    lid.position.y =
      1.568 + 0.031 * Math.sin(time * 3) + lift * pop + 0.11 * bounce;
    lid.rotation.z = -0.29 * pop;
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
    ember.finish = -0.45 - 0.09 * Math.sin(time * 6);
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
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const render of solids) render();
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    for (const render of sprites) render();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  return { draw, resize, dispose, input };
}
