function e(e,t,n,r){let i=[0,1,2].map(n=>e[n]+t[n]),a=[0,1,2].map(i=>Math.max(0,e[i]*n+t[i]*r)),o=e=>.2126*e[0]+.7152*e[1]+.0722*e[2],s=o(i)>1e-4?o(a)/o(i):1,c=Math.max(a[0],a[1],a[2],1e-4),l=Math.min(1.25,s);return[a[0]/c*l,a[1]/c*l,a[2]/c*l]}function t(t){let n=t.getContext(`webgl2`,{antialias:!1});if(!n)throw Error(`Kynesis: this browser has no WebGL2`);let r=(e,t)=>{let r=n.createShader(e);if(n.shaderSource(r,t),n.compileShader(r),!n.getShaderParameter(r,n.COMPILE_STATUS))throw Error(n.getShaderInfoLog(r)||`shader`);return r},i=n.createProgram(),a=r(n.VERTEX_SHADER,`#version 300 es
in vec2 a; out vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`),o=r(n.FRAGMENT_SHADER,`#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uColor, uUnlit, uDepth, uNormal;
uniform vec2 uSize;          // map size in pixels
uniform float uF;            // focal length in pixels
uniform vec3 uLPos, uLCol;   // the moving light: metres, camera at the origin, x right, y up, z into the picture
uniform float uOwn, uAmb, uShadow, uTime, uFlicker, uHasUnlit;
uniform vec2 uCam;           // camera offset for the parallax, metres
uniform int uMode;
uniform vec4 uFeet;          // a contact shadow on the floor: centre (uv), half width (uv), strength; strength 0 = none

float metres(vec2 uv) {      // depth_w.png: 16 bits in R,G on a rainbow path
  vec2 t = texture(uDepth, uv).rg * 255.0;
  float w = min((t.x * 256.0 + t.y) / 65535.0, 0.9995);
  return 10.0 * (inversesqrt(1.0 - w) - 1.0);
}
vec3 position(vec2 uv, float z) {
  vec2 p = (uv - 0.5) * uSize;
  return vec3(p.x / uF * z, -p.y / uF * z, z);
}
vec2 project(vec3 P) { return vec2(P.x, -P.y) / P.z * uF / uSize + 0.5; }

// Is the way from P to the light blocked? Walk it in steps; each step is projected back into the picture, and if
// the depth map says a surface stands in front of that step (within a plausible thickness), the light is cut.
// Adapted from playbanana3 (MIT), src/main.js, shadow().
float shadow(vec3 P0, vec3 n, vec3 toLight, float jitter) {
  if (uShadow <= 0.0) return 1.0;
  float occ = 0.0;
  vec3 P = P0 + n * (0.03 * max(P0.z, 0.2));
  for (int i = 0; i < 28; i++) {
    float t = (float(i) + 0.75 + 0.5 * jitter) / 28.0;
    vec3 S = P + toLight * t;
    if (S.z < 0.05) continue;
    vec2 uv = project(S);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
    float d = metres(uv), behind = S.z - d;
    float lo = 0.04 * d, hi = 0.10 * d + 0.3;
    if (behind > lo && behind < hi) occ = max(occ, smoothstep(lo, lo * 3.0, behind));
  }
  return 1.0 - uShadow * occ;
}

void main() {
  // parallax: a near pixel slides more than a far one when the camera moves sideways
  float z0 = metres(v);
  vec2 uv = v + vec2(uCam.x, -uCam.y) * uF / uSize / max(z0, 0.3);
  uv = clamp(uv, vec2(0.001), vec2(0.999));
  float z = metres(uv);
  vec3 P = position(uv, z);
  vec3 nm = texture(uNormal, uv).rgb;
  vec3 n = normalize(vec3(1.0 - 2.0 * nm.r, 2.0 * nm.g - 1.0, -(2.0 * nm.b - 1.0)));   // red = facing left; z flipped to ours
  vec3 color = texture(uColor, uv).rgb;
  vec3 unlit = mix(color * 0.55, texture(uUnlit, uv).rgb, uHasUnlit);
  vec3 own = color - unlit;                                   // the light painted into the picture, signed
  if (uMode == 1) { o = vec4(color, 1.0); return; }
  if (uMode == 2) { o = vec4(unlit, 1.0); return; }
  if (uMode == 3) { float g = clamp(1.0 - log(z) / log(45.0), 0.0, 1.0); o = vec4(vec3(g), 1.0); return; }
  if (uMode == 4) { o = vec4(n * 0.5 + 0.5, 1.0); return; }
  if (uMode == 5) { o = vec4(max(own, 0.0) * uOwn, 1.0); return; }

  float fl = 1.0;
  if (uFlicker > 0.5) fl = 0.92 + 0.05 * sin(uTime * 11.0) + 0.03 * sin(uTime * 23.7 + 1.3) + 0.02 * sin(uTime * 5.1 + uv.x * 3.0);
  vec3 col = unlit * uAmb + own * uOwn * fl;

  vec3 d = uLPos - P;
  float dist = length(d);
  vec3 L = d / max(dist, 1e-4);
  float nd = max(dot(n, L), 0.0);
  if (nd > 0.0 && dot(uLCol, vec3(1.0)) > 0.0) {
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float att = 1.0 / (1.0 + dist * dist * 0.35);
    float sh = shadow(P, n, d, jit);
    vec3 V = normalize(-P);
    float spec = pow(max(dot(n, normalize(L + V)), 0.0), 32.0) * 0.25;
    col += (unlit * 2.2 * nd + spec) * uLCol * att * sh;
  }
  if (uFeet.w > 0.0) {                                        // what stands in the room darkens the floor under it
    vec2 q = (v - uFeet.xy) / vec2(uFeet.z, uFeet.z * 0.2 * uSize.x / uSize.y);
    col *= 1.0 - uFeet.w * (1.0 - smoothstep(0.15, 1.0, length(q)));
  }
  o = vec4(col, 1.0);
}`);if(n.attachShader(i,a),n.attachShader(i,o),n.linkProgram(i),!n.getProgramParameter(i,n.LINK_STATUS))throw Error(n.getProgramInfoLog(i)||`program`);n.useProgram(i);let s=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,s),n.bufferData(n.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),n.STATIC_DRAW);let c=n.getAttribLocation(i,`a`);n.enableVertexAttribArray(c),n.vertexAttribPointer(c,2,n.FLOAT,!1,0,0);let l=e=>n.getUniformLocation(i,e),u=[0,1,2,3].map(()=>n.createTexture()),d={own:1,amb:1,str:1.4,dist:3.2,sh:.7,par:.25,mode:0,flicker:!1,sway:!0,px:.2,py:.25,col:`#ff9a4d`},f=1,p=1,m=1,h=!1,g=0,_=!0,v=!0,y=[0,0,0,0],b=[1,1,1],x=[0,0,0],S=e=>new Promise((t,n)=>{let r=new Image;r.onload=()=>t(r),r.onerror=()=>n(/* @__PURE__ */ Error(`Kynesis: cannot load ${e}`)),r.src=e});function C(e,t,r,i=!1){n.activeTexture(n.TEXTURE0+e),n.bindTexture(n.TEXTURE_2D,u[e]),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,n.NONE),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,t);let a=i?n.NEAREST:n.LINEAR;n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,a),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,a),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),n.uniform1i(l(r),e)}function w(e){try{let t=document.createElement(`canvas`);t.width=t.height=8;let n=t.getContext(`2d`,{willReadFrequently:!0});n.drawImage(e,0,0,8,8);let r=n.getImageData(0,0,8,8).data,i=0,a=0,o=0;for(let e=0;e<r.length;e+=4)i+=r[e],a+=r[e+1],o+=r[e+2];return[i/64/255,a/64/255,o/64/255]}catch{return[1,1,1]}}async function T(e){let t=++g,r=await fetch(e+`scene.json`);if(!r.ok)throw Error(`Kynesis: no room at ${e} (HTTP ${r.status})`);let i=await r.json(),a=i.files,[o,s,c,u]=await Promise.all([S(e+a.color),S(e+(a.unlit||a.color)),S(e+a.depth),S(e+a.normals)]);if(t!==g||!_)return!1;C(0,o,`uColor`),C(1,s,`uUnlit`),C(2,c,`uDepth`,!0),C(3,u,`uNormal`),[f,p]=i.size,m=f/2/Math.tan(30*Math.PI/180),n.uniform2f(l(`uSize`),f,p),n.uniform1f(l(`uF`),m),n.uniform1f(l(`uHasUnlit`),+!!a.unlit);let d=w(o);return b=a.unlit?w(s):[d[0]*.55,d[1]*.55,d[2]*.55],x=[d[0]-b[0],d[1]-b[1],d[2]-b[2]],h=!0,v=!0,!0}function E(e=performance.now()/1e3){if(!h||!_)return;let r=Math.min(devicePixelRatio||1,2),i=Math.round(t.clientWidth*r),a=Math.round(t.clientHeight*r);if(!i||!a)return;(t.width!==i||t.height!==a)&&(t.width=i,t.height=a),n.viewport(0,0,i,a);let o=d.dist,s=[1,3,5].map(e=>(parseInt(d.col.slice(e,e+2),16)||0)/255*d.str);n.uniform3f(l(`uLPos`),d.px*f/m*o,d.py*p/m*o,o),n.uniform3f(l(`uLCol`),s[0],s[1],s[2]),n.uniform1f(l(`uOwn`),d.own),n.uniform1f(l(`uAmb`),d.amb),n.uniform1f(l(`uShadow`),d.sh),n.uniform1f(l(`uTime`),e),n.uniform1f(l(`uFlicker`),+!!d.flicker),n.uniform1i(l(`uMode`),d.mode),n.uniform4f(l(`uFeet`),y[0],y[1],y[2],y[3]);let c=d.sway?[Math.sin(e*.5)*.06,Math.sin(e*.33)*.02]:[0,0];n.uniform2f(l(`uCam`),(c[0]+d.px*.12)*d.par,(c[1]+d.py*.05)*d.par),n.drawArrays(n.TRIANGLE_STRIP,0,4)}let D=e=>{_&&((v||d.sway||d.flicker)&&(v=!1,E(e/1e3)),requestAnimationFrame(D))};return requestAnimationFrame(D),{settings:d,load:T,draw:E,set(e){let t=e,n=d;for(let e in t)e in n&&typeof t[e]==typeof n[e]&&(typeof t[e]!=`number`||Number.isFinite(t[e]))&&(n[e]=t[e]);v=!0},light:()=>h?e(b,x,d.amb,d.own):[1,1,1],feet(e){let t=e?[e.x,e.y,Math.max(0,e.width),Math.max(0,Math.min(1,e.strength??.45))]:[0,0,0,0];t.some((e,t)=>Math.abs(e-y[t])>1e-4)&&(y=t,v=!0)},dispose(){_=!1,h=!1,u.forEach(e=>n.deleteTexture(e)),n.deleteBuffer(s),n.deleteProgram(i),n.deleteShader(a),n.deleteShader(o)}}}export{t as createRoom,e as roomTint};