// T046 运行时 WebGL 1.0 渲染器（含 Cover 多画幅自适应、安全降级、CPU 深度采样接口）
// 依赖同级 shaders.js 与 adapter.js（构建期统一内联，开发期标准 ES Module）。
import {SCENE_VS, SCENE_FS} from './shaders.js';
import {computeCoverTransform, screenToSceneUv, lerpSceneParams} from './adapter.js';

function sceneCompileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'WebGL shader compile failed');
  }
  return s;
}

function sceneBuildGrid(nx, ny) {
  const verts = new Float32Array((nx + 1) * (ny + 1) * 2);
  let p = 0;
  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    for (let i = 0; i <= nx; i++) {
      verts[p++] = i / nx;
      verts[p++] = v;
    }
  }
  const tris = new Uint16Array(nx * ny * 6);
  let t = 0;
  const row = nx + 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      tris[t++] = a; tris[t++] = c; tris[t++] = b;
      tris[t++] = b; tris[t++] = c; tris[t++] = d;
    }
  }
  return {verts, tris};
}

function sceneMakeTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function sceneLoadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('场景贴图解码失败'));
    img.src = src;
  });
}

function sceneExtractDepthCpu(img) {
  const maxW = 400;
  const srcW = img.naturalWidth || img.width || 400;
  const srcH = img.naturalHeight || img.height || 172;
  const w = Math.min(maxW, srcW);
  const h = Math.max(1, Math.round(srcH * (w / srcW)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
  return {width: w, height: h, data};
}

export function createSceneRenderer(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    }) || canvas.getContext('experimental-webgl', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: true,
    });
  } catch {
    gl = null;
  }
  if (!gl) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, sceneCompileShader(gl, gl.VERTEX_SHADER, SCENE_VS));
  gl.attachShader(prog, sceneCompileShader(gl, gl.FRAGMENT_SHADER, SCENE_FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || 'WebGL program link error');
  }
  gl.useProgram(prog);

  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  const aUvLoc = gl.getAttribLocation(prog, 'aUv');
  let indexCount = 0;

  function rebuildGridForAspect(aspect) {
    const safeAspect = Math.max(0.4, Math.min(3.5, aspect || 2.332));
    // 目标约 20,000 格，兼顾移动端性能与细腻 3D 深度起伏（远低于 Uint16 顶点数上限）
    const targetCells = 20000;
    let nx = Math.round(Math.sqrt(targetCells * safeAspect));
    let ny = Math.round(targetCells / Math.max(1, nx));
    nx = Math.max(64, Math.min(240, nx));
    ny = Math.max(48, Math.min(200, ny));
    while ((nx + 1) * (ny + 1) >= 65500) {
      nx = Math.floor(nx * 0.92);
      ny = Math.floor(ny * 0.92);
    }
    const {verts, tris} = sceneBuildGrid(nx, ny);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aUvLoc);
    gl.vertexAttribPointer(aUvLoc, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.STATIC_DRAW);
    indexCount = tris.length;
  }

  const U = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    U[info.name] = gl.getUniformLocation(prog, info.name);
  }

  const colorTex = sceneMakeTexture(gl);
  const depthTex = sceneMakeTexture(gl);
  const flowTex = sceneMakeTexture(gl);
  const envTex = sceneMakeTexture(gl);

  let texW = 1600;
  let texH = 686;
  let mapW = 800;
  let mapH = 343;
  let texAspect = texW / texH;
  let focusX = 0.5;
  let focusY = 0.5;
  let ready = false;
  let destroyed = false;
  let depthCpu = null;
  let lastCover = computeCoverTransform(texAspect, 16 / 9, focusX, focusY);

  let currentParams = null;
  let targetParams = null;
  let sceneConfig = null;
  let sceneId = null;

  let curX = 0;
  let curY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let simTime = 1.6;
  let lastFrameMs = 0;
  let rafId = 0;
  let paused = false;
  let reducedMotion = false;
  let viewMode = 0;
  let frameCount = 0;

  rebuildGridForAspect(texAspect);

  function uploadImage(tex, img) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  function resize(cssW, cssH, dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1) {
    const sc = Math.min(Math.max(1, dpr), 2);
    const w = Math.max(1, Math.round(cssW * sc));
    const h = Math.max(1, Math.round(cssH * sc));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    lastCover = computeCoverTransform(texAspect, w / Math.max(1, h), focusX, focusY);
    if (ready && currentParams) drawFrame();
  }

  async function loadScene(id, bundle) {
    if (!bundle || !bundle.textures) return false;
    const [colorImg, depthImg, flowImg, envImg] = await Promise.all([
      sceneLoadImage(bundle.textures.color),
      sceneLoadImage(bundle.textures.depth),
      sceneLoadImage(bundle.textures.flow),
      sceneLoadImage(bundle.textures.env),
    ]);
    if (destroyed) return false;
    texW = colorImg.naturalWidth || 1600;
    texH = colorImg.naturalHeight || 686;
    mapW = depthImg.naturalWidth || 800;
    mapH = depthImg.naturalHeight || 343;
    texAspect = texW / Math.max(1, texH);
    sceneConfig = bundle.config || null;
    sceneId = id;
    focusX = sceneConfig && sceneConfig.framing && typeof sceneConfig.framing.coverFocusX === 'number'
      ? sceneConfig.framing.coverFocusX : 0.5;
    focusY = sceneConfig && sceneConfig.framing && typeof sceneConfig.framing.coverFocusY === 'number'
      ? sceneConfig.framing.coverFocusY : 0.5;

    uploadImage(colorTex, colorImg);
    uploadImage(depthTex, depthImg);
    uploadImage(flowTex, flowImg);
    uploadImage(envTex, envImg);
    rebuildGridForAspect(texAspect);

    depthCpu = sceneExtractDepthCpu(depthImg);
    lastCover = computeCoverTransform(texAspect, canvas.width / Math.max(1, canvas.height), focusX, focusY);
    ready = true;
    if (currentParams) drawFrame();
    return true;
  }

  function setTargetParams(params, immediate = false) {
    targetParams = params;
    if (immediate || !currentParams) {
      currentParams = lerpSceneParams(null, params, 1);
    }
    if (ready) drawFrame();
  }

  function setPointer(nx, ny) {
    pointerX = Math.max(-1, Math.min(1, nx));
    pointerY = Math.max(-1, Math.min(1, ny));
  }

  function setReducedMotion(v) {
    reducedMotion = !!v;
  }

  function setViewMode(m) {
    viewMode = Number(m) || 0;
    if (ready) drawFrame();
  }

  function drawFrame() {
    if (!ready || !currentParams || destroyed) return;
    const W = Math.max(1, canvas.width);
    const H = Math.max(1, canvas.height);
    const viewAspect = W / H;
    lastCover = computeCoverTransform(texAspect, viewAspect, focusX, focusY);

    const p = currentParams;
    const flatMesh = viewMode === 1 || viewMode === 2 || reducedMotion;
    const effOrbitDeg = flatMesh ? 0 : p.orbitDeg;
    const effDepth = flatMesh ? 0 : p.depthStrength * 0.85;
    const orbitX = curX * effOrbitDeg * (Math.PI / 180.0);
    const orbitY = curY * effOrbitDeg * 0.55 * (Math.PI / 180.0);
    const panX = curX * 0.065 * (effOrbitDeg / 10.0);
    const panY = -curY * 0.032 * (effOrbitDeg / 10.0);
    // 略加余量避免极窄/极宽画幅微视差摆动时露出边线
    const zoom = flatMesh ? 1.0 : 1.0 + 0.095 * (effOrbitDeg / 10.0);

    gl.clearColor(0.08, 0.11, 0.10, 1.0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, colorTex); gl.uniform1i(U.uColorTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthTex); gl.uniform1i(U.uDepthTex, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, flowTex);  gl.uniform1i(U.uFlowTex, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, envTex);   gl.uniform1i(U.uEnvTex, 3);

    gl.uniform1f(U.uTexAspect, texAspect);
    gl.uniform1f(U.uViewAspect, viewAspect);
    gl.uniform2f(U.uFocusWorld, lastCover.focusWorldX, lastCover.focusWorldY);
    gl.uniform2f(U.uTexelSize, 1.0 / Math.max(1, mapW), 1.0 / Math.max(1, mapH));
    gl.uniform1f(U.uDepthScale, effDepth);
    gl.uniform2f(U.uOrbit, orbitX, orbitY);
    gl.uniform2f(U.uCamPan, panX, panY);
    gl.uniform1f(U.uZoom, zoom);

    gl.uniform1f(U.uTime, simTime);
    gl.uniform1f(U.uWaterSpeed, p.waterSpeed);
    gl.uniform1f(U.uFlowAmp, (p.flowAmpPx || 20) / Math.max(1, mapH));
    gl.uniform1f(U.uRippleAmp, (p.ripplePct || 0) / 100.0);
    gl.uniform1f(U.uShimmerAmp, p.shimmerAmp);

    gl.uniform1f(U.uWindSpeed, p.windSpeed);
    gl.uniform1f(U.uWindAmp, (p.windAmpPx || 0) / Math.max(1, mapW));

    gl.uniform1f(U.uMistAmp, (p.mistPct || 0) / 100.0);
    gl.uniform1f(U.uMistSpeed, p.mistSpeed);
    gl.uniform1f(U.uMistDepthThresh, p.mistDepthThresh);
    gl.uniform3fv(U.uMistColor, p.mistColor);

    gl.uniform1f(U.uLightAmp, (p.lightPct || 0) / 100.0);
    gl.uniform1f(U.uLightSpeed, p.lightSpeed);

    gl.uniform1f(U.uRainAmp, (p.rainPct || 0) / 100.0);
    gl.uniform1f(U.uDropAmp, (p.dropPct || 0) / 100.0);
    gl.uniform1f(U.uWindDir, p.windDir ?? 0.45);

    gl.uniform1f(U.uTod, p.tod);
    gl.uniform1i(U.uTodEnabled, p.todEnabled ? 1 : 0);
    gl.uniform2f(U.uMoonPos, p.moonX, p.moonY);
    gl.uniform1f(U.uMoonSize, p.moonSize);

    gl.uniform1i(U.uEnableWater, 1);
    gl.uniform1i(U.uEnableFoliage, 1);
    gl.uniform1i(U.uEnableMist, 1);
    gl.uniform1i(U.uEnableLight, 1);
    gl.uniform1i(U.uPaused, 0);
    gl.uniform1i(U.uViewMode, viewMode);

    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
    frameCount++;
  }

  function tick(now) {
    if (destroyed || paused) { rafId = 0; return; }
    const dt = lastFrameMs ? Math.min(0.1, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;

    if (!reducedMotion) {
      simTime += dt;
      const breathX = currentParams && currentParams.breathing ? Math.sin(simTime * 0.34) * 0.48 : 0;
      const breathY = currentParams && currentParams.breathing ? Math.cos(simTime * 0.23) * 0.24 : 0;
      const tx = Math.max(-1, Math.min(1, breathX + pointerX * 0.52));
      const ty = Math.max(-1, Math.min(1, breathY + pointerY * 0.36));
      const ease = 1 - Math.exp(-dt * 4.5);
      curX += (tx - curX) * ease;
      curY += (ty - curY) * ease;
    }

    if (targetParams) {
      const alpha = reducedMotion ? 1.0 : Math.min(1.0, 1 - Math.exp(-dt * 4.2));
      currentParams = lerpSceneParams(currentParams, targetParams, alpha);
    }

    if (ready && currentParams) drawFrame();
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (destroyed) return;
    paused = false;
    lastFrameMs = 0;
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function pause() {
    paused = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function stepNow(dtSec = 0.05) {
    simTime += dtSec;
    if (targetParams) currentParams = lerpSceneParams(currentParams, targetParams, 1.0);
    drawFrame();
  }

  /**
   * 供第 6 步人物层遮挡实验直接复用的屏幕归一化坐标深度采样接口。
   * 自动经由当前画幅 Cover 裁切映射到源深度图并执行双线性插值。
   * @param {number} nx - 视口归一化 X [0, 1]（左 0 -> 右 1）
   * @param {number} ny - 视口归一化 Y [0, 1]（顶 0 -> 底 1）
   * @returns {{ depth: number, uv: {u: number, v: number}, ready: boolean }}
   */
  function sampleDepthAtScreen(nx, ny) {
    const uv = screenToSceneUv(nx, ny, lastCover);
    if (!depthCpu) return {depth: 0.5, uv, ready: false};
    const {width, height, data} = depthCpu;
    const fx = uv.u * (width - 1);
    const fy = uv.v * (height - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const d00 = data[y0 * width + x0];
    const d10 = data[y0 * width + x1];
    const d01 = data[y1 * width + x0];
    const d11 = data[y1 * width + x1];
    const top = d00 + (d10 - d00) * tx;
    const bot = d01 + (d11 - d01) * tx;
    const depth = (top + (bot - top) * ty) / 255;
    return {depth, uv, ready: true};
  }

  function getInfo() {
    return {
      ready,
      webgl: true,
      sceneId,
      texSize: {width: texW, height: texH},
      canvasSize: {width: canvas.width, height: canvas.height},
      cover: {...lastCover},
      params: currentParams ? {...currentParams} : null,
      safeArea: sceneConfig ? sceneConfig.safeArea : null,
      characterAnchors: sceneConfig ? sceneConfig.characterAnchors : null,
      frameCount,
      viewMode,
    };
  }

  function destroy() {
    destroyed = true;
    pause();
    try {
      gl.deleteTexture(colorTex);
      gl.deleteTexture(depthTex);
      gl.deleteTexture(flowTex);
      gl.deleteTexture(envTex);
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteProgram(prog);
    } catch { /* ignore */ }
  }

  return {
    resize,
    loadScene,
    setTargetParams,
    setPointer,
    setReducedMotion,
    setViewMode,
    start,
    pause,
    stepNow,
    sampleDepthAtScreen,
    getInfo,
    destroy,
  };
}
