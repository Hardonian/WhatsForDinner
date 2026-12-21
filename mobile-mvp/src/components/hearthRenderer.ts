import {
  BufferGeometry, Group, LatheGeometry, Matrix3, Matrix4, Object3D,
  OrthographicCamera, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3,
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
    pixel = vec4(paint.rgb, -paint.a * falloff * falloff);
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
  const shapes = new Map<BufferGeometry, {vao: WebGLVertexArrayObject; count: number}>();
  const buffers: WebGLBuffer[] = [];
  function dispose() {
    for (const [geometry, shape] of shapes) {
      gl.deleteVertexArray(shape.vao);
      geometry.dispose();
    }
    buffers.forEach(b => gl.deleteBuffer(b));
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
  const clip = uniform("clip"), normals = uniform("normals"), paint = uniform("paint"), light = uniform("light");
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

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
    for (const [index, name] of ["position","normal"].entries()) {
      buffer(gl.ARRAY_BUFFER, geometry.getAttribute(name).array as Float32Array);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 0, 0);
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices.array as Uint16Array);
    return shape;
  }

  const scene = new Group();
  const camera = new OrthographicCamera(-1,1,3.38,-.58,.1,30);
  camera.position.set(0,1.65,10);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const view = new Matrix4(), mvp = new Matrix4(), normal = new Matrix3();
  function resize(width: number, height: number) {
    gl.viewport(0,0,width,height);
    camera.right = (camera.top - camera.bottom) * width / height / 2;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
  const sphere = new SphereGeometry(1,20,14);
  const quad = new PlaneGeometry(2,2);
  const solids: (()=>void)[] = [];
  const sprites: (()=>void)[] = [];
  function part(parent: Object3D, geometry: BufferGeometry, color: number, finish = .16) {
    const shape = upload(geometry);
    const node = new Object3D();
    parent.add(node);
    const rgb = new Vector3().fromArray([color >> 16, (color >> 8) & 255, color & 255]).divideScalar(255);
    const item = { node, rgb, finish };
    (geometry === quad ? sprites : solids).push(() => {
      if (!node.visible || !parent.visible) return;
      mvp.multiplyMatrices(view,node.matrixWorld);
      gl.uniformMatrix4fv(clip,false,mvp.elements);
      if (geometry !== quad) {
        normal.getNormalMatrix(node.matrixWorld);
        gl.uniformMatrix3fv(normals,false,normal.elements);
      }
      gl.uniform4f(paint,rgb.x,rgb.y,rgb.z,item.finish);
      gl.bindVertexArray(shape.vao);
      gl.drawElements(gl.TRIANGLES,shape.count,gl.UNSIGNED_SHORT,0);
    });
    return item;
  }
  function oval(parent: Object3D, color: number, x: number,y: number,z: number, w: number,h: number,d: number, gloss = .2) {
    const {node} = part(parent,sphere,color,gloss);
    node.position.set(x,y,z);
    node.scale.set(w,h,d);
    return node;
  }
  function lathe(parent: Object3D, color: number, points: number[][]) {
    return part(parent, new LatheGeometry(points.map(([x,y])=>new Vector2(x,y)),48),color).node;
  }
  function ring(parent: Object3D, color: number, y: number, radius: number, thickness: number, gloss = .16) {
    const {node} = part(parent,new TorusGeometry(radius,thickness,10,48),color,gloss);
    node.rotation.x = Math.PI / 2;
    node.position.y = y;
    return node;
  }

  const pot = new Group(), lid = new Group(), sprout = new Group(), toque = new Group();
  scene.add(pot);
  pot.add(lid);
  lid.add(sprout,toque);
  const cocoa = 0x371925, honey = 0xffb759, toast = 0xad5025;
  // Lacquer trivet, ember core, rounded ceramic belly and bamboo binding.
  lathe(scene,0x583023,[[0,0],[.94,0],[1.06,.05],[1.08,.14],[1.04,.19],[0,.19]]);
  ring(scene,0xff7031,.2,.88,.092,0);
  ring(scene,0xffdf66,.225,.95,.033,0);
  lathe(pot,0xffcd7c,[[0,.29],[.68,.29],[.85,.34],[.98,.47],[1.03,.69],[1.07,1.46],[1.05,1.55],[.96,1.56],[.93,1.45],[.9,.5],[0,.44]]);
  ring(pot,toast,.45,.934,.063);
  ring(pot,honey,.57,.985,.043);
  ring(pot,toast,1.53,1.056,.048);
  lathe(lid,honey,[[0,0],[1.06,0],[1.14,.07],[1.14,.21],[1.07,.28],[.84,.44],[.45,.54],[0,.57]]);
  ring(lid,0xffdc92,.075,1.107,.05);
  ring(lid,toast,.236,1.095,.032);
  for(let i=0;i<24;i++){
    const angle = i*Math.PI/12;
    const rib = oval(lid,0xd98536,Math.sin(angle)*.82,.404,Math.cos(angle)*.82,.028,.022,.31,.06);
    rib.rotation.order = "YXZ";
    rib.rotation.set(.38,angle,0);
  }
  oval(lid,0xdb4225,0,.565,0,.302,.22,.302,.55);
  const eyes = [-1,1].map(side=>{
    oval(pot,honey,side*1.13,.98,0,.225,.32,.24).rotation.z = side*.55;
    oval(pot,0xf47c52,side*.659,.91,.806,.164,.076,.049,.03).rotation.y = side*.66;
    const eye = new Group();
    pot.add(eye);
    eye.position.set(side*.45,1.15,.96);
    eye.rotation.y = side*.43;
    oval(eye,cocoa,0,0,0,.129,.173,.082,.25);
    oval(eye,0xfffcf3,-.035,.067,.074,.043,.049,.022,0);
    oval(eye,0xffd99b,.049,-.052,.077,.021,.021,.012,0);
    oval(sprout,side===1?0x59963c:0x97c845,side*.24,.835,0,.32,.125,.148).rotation.z = side*.53;
    oval(toque,0xfff4df,side*.32,.88,0,.273,.225,.32);
    return eye;
  });
  const smile = part(pot,new TorusGeometry(.14,.036,8,24,Math.PI*.82),cocoa,.04).node;
  smile.rotation.z = Math.PI*1.09;
  smile.position.set(0,1.086,1.057);
  lathe(toque,0xfff4df,[[.37,.48],[.43,.53],[.44,.87],[0,.87]]);
  oval(toque,0xfff9e9,0,.976,0,.32,.25,.37);
  ring(toque,0xe9c587,.62,.426,.025);
  const apron = ring(pot,0x287558,.54,.966,.095);
  const ember = part(scene,quad,0xff7931,-.5);
  ember.node.position.set(0,.16,1);
  ember.node.scale.set(1.6,.36,1);
  const particles = Array.from({length:44},(_,i)=>part(scene,quad,i<10 ? 0xfff9e7 : i<16 ? 0xffb619 : i%2 ? 0xff7634 : 0xffed89,-.5));
  const lights = [new Vector3(1.07,1,.94),new Vector3(.86,.92,1.13),new Vector3(1.02,.77,.87)];
  const tint = new Vector3();
  let time = 0, hop = 2, lit = false;
  const input = { yaw:0, pitch:0, x:0, y:0, tap:()=>{hop=0;} };
  function draw(dt:number, counter:number, outfit:number, rescues:number) {
    time += dt;
    hop += dt;
    const ease = 1 - Math.exp(-12*dt);
    const target = lights[counter] ?? lights[0];
    tint.lerp(target,lit ? 1-Math.exp(-4*dt) : 1);
    lit = true;
    const joy = celebrate ? Math.min(1,time/1.2) : 1;
    const pop = Math.sin(Math.PI*Math.pow(joy,.62));
    const bounce = Math.sin(Math.PI*Math.min(1,Math.max(0,(hop-.09)/.36)));
    const stretch = .085*bounce - .14*Math.sin(Math.PI*Math.min(1,hop/.15));
    pot.rotation.y += (input.yaw - pot.rotation.y)*ease;
    pot.rotation.x += (input.pitch - pot.rotation.x)*ease;
    pot.scale.set(1-stretch*.6,1+stretch,1-stretch*.6);
    pot.position.y = .36*bounce+.12*pop;
    lid.position.y = 1.568+.031*Math.sin(time*3)+.63*pop+.11*bounce;
    lid.rotation.z = -.29*pop;
    sprout.visible = outfit===1;
    apron.visible = toque.visible = outfit===2;
    const blink = Math.max(.06,Math.min(1, Math.abs((time+1)%4-2)*10));
    eyes.forEach((eye,i)=>{
      const side = i*2-1;
      eye.position.x += (side*.45+input.x*.086-eye.position.x)*ease;
      eye.position.y += (1.15+input.y*.076-eye.position.y)*ease;
      eye.position.z = Math.sqrt(1.12-eye.position.x**2);
      eye.scale.y = blink;
    });
    ember.finish = -.52-.09*Math.sin(time*6);
    particles.forEach((p,i)=>{
      const {node}=p;
      node.visible = true;
      if(i<10){
        const u = (time*.48+i*.381)%1;
        const size = (.12+.3*u)*(1+pop+.5*bounce);
        node.position.set((i%2?1:-1)*(.38+u*.37)+.13*Math.sin(time*2+i),1.89+u*1.57+pop*.2,.84);
        node.scale.set(size,size*1.37,1);
        p.finish = -(.47+.4*pop)*Math.sin(u*Math.PI);
        p.rgb.set(1-.39*pop*(i%2),.98-.36*pop*(i%3===0?1:0),.9+.1*pop);
      } else if(i<16){
        node.visible = i-10 < rescues;
        const angle = time*.87+(i-10)*2.4;
        node.position.set(1.8*Math.sin(angle),1.1+.65*Math.sin(angle*2.4),1.62*Math.cos(angle));
        const size = .19+.042*Math.sin(time*4+i);
        node.scale.set(size,size,1);
        p.finish = -1.9;
      } else {
        node.visible = joy<1;
        if(!node.visible) return;
        const speed = 1+(i%5)*.19;
        node.position.set(Math.cos(i*2.4)*(.5+joy*2.35)*speed,1.52+joy*speed*3-joy*joy*4.8,1.25);
        node.scale.set(.082,.138,1);
        node.rotation.z = i+joy*7;
        p.finish = -2.4*(1-joy);
      }
    });
    scene.updateMatrixWorld();
    gl.uniform3f(light,tint.x,tint.y,tint.z);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for(const render of solids) render();
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    for(const render of sprites) render();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  return { draw, resize, dispose, input };
}
