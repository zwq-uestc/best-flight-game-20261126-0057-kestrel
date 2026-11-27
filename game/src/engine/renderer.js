// The renderer. One WebGL2 scene per frame: sky, sea, island terrain, scenery, striped target
// rings, the Kestrels themselves, cumulus, runway lights and particles. Draw order is fixed
// and depth-tested; the transparent passes never write depth.

import {
  createCanvasTexture, createContext, createDataTexture, createProgram, createSpriteBatch,
  uploadMesh, uploadSpriteBatch,
} from './gl.js';
import {
  OVERLAY_FRAGMENT, OVERLAY_VERTEX, SKY_FRAGMENT, SKY_VERTEX, SPRITE_FRAGMENT, SPRITE_VERTEX,
  SURFACE_FRAGMENT, SURFACE_VERTEX, WATER_FRAGMENT, WATER_VERTEX,
} from './shaders.js';
import {
  makeCloudTexture, makeGlowTexture, makePropTexture, makeShadowTexture, makeSmokeTexture, makeStreakTexture,
} from './textures.js';
import { addQuad, createMesh, finishMesh } from './mesh.js';
import { buildKestrel, LIVERIES } from '../flight/aircraft-model.js';
import { mat4, mat4FromEuler, mat4Multiply } from '../core/math.js';
import { heightAt } from '../world/terrain.js';

const IDENTITY = mat4();

export function createRenderer(canvas) {
  const gl = createContext(canvas);
  const programs = {
    sky: createProgram(gl, SKY_VERTEX, SKY_FRAGMENT, 'sky'),
    surface: createProgram(gl, SURFACE_VERTEX, SURFACE_FRAGMENT, 'surface'),
    water: createProgram(gl, WATER_VERTEX, WATER_FRAGMENT, 'water'),
    sprite: createProgram(gl, SPRITE_VERTEX, SPRITE_FRAGMENT, 'sprite'),
    overlay: createProgram(gl, OVERLAY_VERTEX, OVERLAY_FRAGMENT, 'overlay'),
  };

  // Fullscreen triangle for the sky.
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Sea and propeller disc quads.
  const waterMesh = createMesh();
  addQuad(waterMesh, [-26000, 0, -26000], [26000, 0, -26000], [26000, 0, 26000], [-26000, 0, 26000], [1, 1, 1], [0, 1, 0]);
  const water = uploadMesh(gl, finishMesh(waterMesh));

  const propDiscMesh = createMesh();
  addQuad(propDiscMesh, [-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [1, 1, 1], [0, 0, 1]);
  const propDisc = uploadMesh(gl, finishMesh(propDiscMesh));

  const gateMesh = createMesh();
  const gateTorus = createGateMesh(gateMesh);
  const gates = uploadMesh(gl, finishMesh(gateTorus));

  const textures = {
    cloud: createCanvasTexture(gl, makeCloudTexture(256)),
    smoke: createCanvasTexture(gl, makeSmokeTexture(128)),
    glow: createCanvasTexture(gl, makeGlowTexture(64)),
    streak: createCanvasTexture(gl, makeStreakTexture()),
    shadow: createCanvasTexture(gl, makeShadowTexture(128)),
    prop: createCanvasTexture(gl, makePropTexture(128)),
  };

  const batches = {
    cloud: createSpriteBatch(gl, 260),
    alpha: createSpriteBatch(gl, 420),
    additive: createSpriteBatch(gl, 360),
    decal: createSpriteBatch(gl, 12),
    rain: createSpriteBatch(gl, 320),
  };

  const aircraftMeshes = new Map();
  const state = {
    gl,
    programs,
    skyVao,
    water,
    gates,
    propDisc,
    textures,
    batches,
    aircraftMeshes,
    world: null,
    time: 0,
    rain: createRain(260),
    stats: { triangles: 0 },
  };

  return {
    gl,
    init(world) {
      state.world = {
        terrain: uploadMesh(gl, world.terrain),
        terrainTriangles: world.terrain.indices.length / 3,
        trees: uploadMesh(gl, world.scenery.trees),
        buildings: uploadMesh(gl, world.scenery.buildings),
        runways: world.scenery.runways.map((runway) => ({
          strip: runway.strip,
          mesh: uploadMesh(gl, runway.mesh),
          texture: createCanvasTexture(gl, runway.texture),
        })),
        lightPoints: world.scenery.lights,
        heightTexture: createDataTexture(gl, world.heightMap.width, world.heightMap.height, world.heightMap.data),
        mapCenter: world.heightMap.center,
        mapSize: world.heightMap.size,
        clouds: world.clouds,
      };
    },
    draw(scene) {
      state.time = scene.time;
      drawScene(state, scene);
    },
    aircraftMesh(liveryId) {
      if (!aircraftMeshes.has(liveryId)) {
        const livery = LIVERIES.find((entry) => entry.id === liveryId) || LIVERIES[0];
        const model = buildKestrel(livery);
        aircraftMeshes.set(liveryId, {
          body: uploadMesh(gl, model.body),
          prop: uploadMesh(gl, model.prop),
          navLights: {
            left: uploadMesh(gl, model.navLights.left),
            right: uploadMesh(gl, model.navLights.right),
            tail: uploadMesh(gl, model.navLights.tail),
          },
        });
      }
      return aircraftMeshes.get(liveryId);
    },
  };
}

function createGateMesh(mesh) {
  const torusSource = createMesh();
  const radius = 24;
  const tube = 2.3;
  const tubular = 56;
  const radial = 10;
  for (let i = 0; i < tubular; i += 1) {
    const thetaA = (i / tubular) * Math.PI * 2;
    const thetaB = ((i + 1) / tubular) * Math.PI * 2;
    const color = Math.floor(i / 7) % 2 === 0 ? [1.0, 0.52, 0.10] : [1.0, 0.80, 0.42];
    for (let j = 0; j < radial; j += 1) {
      const phiA = (j / radial) * Math.PI * 2;
      const phiB = ((j + 1) / radial) * Math.PI * 2;
      const point = (theta, phi) => {
        const ring = radius + Math.cos(phi) * tube;
        return [Math.cos(theta) * ring, Math.sin(theta) * ring, Math.sin(phi) * tube];
      };
      const normalAt = (theta, phi) => {
        const normal = [Math.cos(theta) * Math.cos(phi), Math.sin(theta) * Math.cos(phi), Math.sin(phi)];
        return normal;
      };
      const a = point(thetaA, phiA);
      const b = point(thetaB, phiA);
      const c = point(thetaB, phiB);
      const d = point(thetaA, phiB);
      const first = torusSource.positions.length / 3;
      for (const [position, normal] of [[a, normalAt(thetaA, phiA)], [b, normalAt(thetaB, phiA)], [c, normalAt(thetaB, phiB)], [d, normalAt(thetaA, phiB)]]) {
        torusSource.positions.push(position[0], position[1], position[2]);
        torusSource.normals.push(normal[0], normal[1], normal[2]);
        torusSource.colors.push(color[0], color[1], color[2]);
        torusSource.uvs.push(i / tubular, j / radial);
      }
      torusSource.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  for (let index = 0; index < torusSource.positions.length; index += 1) mesh.positions.push(torusSource.positions[index]);
  for (let index = 0; index < torusSource.normals.length; index += 1) mesh.normals.push(torusSource.normals[index]);
  for (let index = 0; index < torusSource.colors.length; index += 1) mesh.colors.push(torusSource.colors[index]);
  for (let index = 0; index < torusSource.uvs.length; index += 1) mesh.uvs.push(torusSource.uvs[index]);
  for (let index = 0; index < torusSource.indices.length; index += 1) mesh.indices.push(torusSource.indices[index]);
  return mesh;
}

function createRain(count) {
  const drops = [];
  for (let index = 0; index < count; index += 1) {
    drops.push({
      x: (Math.random() - 0.5) * 160,
      y: Math.random() * 80,
      z: (Math.random() - 0.5) * 160,
      speed: 26 + Math.random() * 22,
      length: 2.4 + Math.random() * 4,
    });
  }
  return drops;
}

function drawScene(state, scene) {
  const { gl } = state;
  const { weather, width, height } = scene;
  state.scene = scene;
  gl.viewport(0, 0, width, height);
  gl.clearColor(weather.horizon[0], weather.horizon[1], weather.horizon[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawSky(state, scene);
  drawWater(state, scene);
  drawSurface(state, scene, state.world.terrain, { slopeRock: 1, specular: 0.02 });
  drawSurface(state, scene, state.world.trees, { slopeRock: 0.2, specular: 0.02 });
  drawSurface(state, scene, state.world.buildings, { slopeRock: 0.1, specular: 0.08 });
  for (const runway of state.world.runways) {
    drawSurface(state, scene, runway.mesh, {
      slopeRock: 0, specular: 0.1, texture: runway.texture, textureMix: 1,
    });
  }
  drawGates(state, scene);
  drawPlanes(state, scene);
  drawClouds(state, scene);
  drawParticles(state, scene);
  drawLights(state, scene);
  drawRain(state, scene);
  state.stats.triangles = state.world.terrainTriangles;
}

function surfaceBase(gl, program, camera, weather, time) {
  gl.uniformMatrix4fv(program.uniforms.uViewProjection, false, camera.viewProjection);
  gl.uniform3fv(program.uniforms.uCameraPos, camera.position);
  gl.uniform3fv(program.uniforms.uSunDir, weather.sunDir);
  gl.uniform3fv(program.uniforms.uSunColor, weather.sunColor);
  gl.uniform3fv(program.uniforms.uSkyColor, weather.skyAmbient);
  gl.uniform3fv(program.uniforms.uGroundColor, weather.groundAmbient);
  gl.uniform3fv(program.uniforms.uFogColor, weather.fogColor);
  gl.uniform1f(program.uniforms.uFogDensity, weather.fogDensity);
  gl.uniform1f(program.uniforms.uTime, time);
  gl.uniform3fv(program.uniforms.uEmissive, [0, 0, 0]);
  gl.uniform1f(program.uniforms.uPulse, 0);
}

function drawSky(state, scene) {
  const { gl, programs, skyVao } = state;
  const { camera, weather, time } = scene;
  const program = programs.sky;
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(program.program);
  gl.uniform3fv(program.uniforms.uRight, camera.right);
  gl.uniform3fv(program.uniforms.uUp, camera.camUp);
  gl.uniform3fv(program.uniforms.uForward, camera.forward);
  gl.uniform1f(program.uniforms.uTanHalfFov, Math.tan((camera.fov * Math.PI) / 360));
  gl.uniform1f(program.uniforms.uAspect, scene.aspect);
  gl.uniform3fv(program.uniforms.uZenith, weather.zenith);
  gl.uniform3fv(program.uniforms.uHorizon, weather.horizon);
  gl.uniform3fv(program.uniforms.uSunDir, weather.sunDir);
  gl.uniform3fv(program.uniforms.uSunColor, weather.sunColor);
  gl.uniform3fv(program.uniforms.uCloudColor, weather.cloudColor);
  gl.uniform1f(program.uniforms.uCloudiness, weather.cloudiness);
  gl.uniform1f(program.uniforms.uTime, time);
  gl.bindVertexArray(skyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
}

function drawWater(state, scene) {
  const { gl, programs, water } = state;
  const { camera, weather } = scene;
  const program = programs.water;
  gl.useProgram(program.program);
  gl.uniformMatrix4fv(program.uniforms.uViewProjection, false, camera.viewProjection);
  gl.uniform3fv(program.uniforms.uCameraPos, camera.position);
  gl.uniform3fv(program.uniforms.uSunDir, weather.sunDir);
  gl.uniform3fv(program.uniforms.uSunColor, weather.sunColor);
  gl.uniform3fv(program.uniforms.uSkyColor, weather.skyAmbient);
  gl.uniform3fv(program.uniforms.uZenith, weather.zenith);
  gl.uniform3fv(program.uniforms.uHorizon, weather.horizon);
  gl.uniform3fv(program.uniforms.uFogColor, weather.fogColor);
  gl.uniform1f(program.uniforms.uFogDensity, weather.fogDensity);
  gl.uniform1f(program.uniforms.uTime, scene.time);
  gl.uniform3fv(program.uniforms.uDeepColor, weather.waterDeep);
  gl.uniform3fv(program.uniforms.uShallowColor, weather.waterShallow);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, state.world.heightTexture);
  gl.uniform1i(program.uniforms.uHeightMap, 0);
  gl.uniform2fv(program.uniforms.uMapCenter, state.world.mapCenter);
  gl.uniform2f(program.uniforms.uMapSize, state.world.mapSize, state.world.mapSize);
  gl.bindVertexArray(water.vao);
  gl.drawElements(gl.TRIANGLES, water.indexCount, gl.UNSIGNED_INT, 0);
}

function drawSurface(state, scene, mesh, options) {
  const { gl, programs } = state;
  const { camera, weather } = scene;
  const program = programs.surface;
  gl.useProgram(program.program);
  surfaceBase(gl, program, camera, weather, scene.time);
  gl.uniformMatrix4fv(program.uniforms.uModel, false, options.model || IDENTITY);
  gl.uniform1f(program.uniforms.uSlopeRock, options.slopeRock ?? 0);
  gl.uniform1f(program.uniforms.uSpecular, options.specular ?? 0);
  gl.uniform1f(program.uniforms.uTextureMix, options.texture ? 1 : 0);
  if (options.emissive) gl.uniform3fv(program.uniforms.uEmissive, options.emissive);
  if (options.pulse) gl.uniform1f(program.uniforms.uPulse, options.pulse);
  if (options.texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, options.texture);
    gl.uniform1i(program.uniforms.uTexture, 0);
  }
  gl.bindVertexArray(mesh.vao);
  gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
}

function drawGates(state, scene) {
  const { gl } = state;
  const { camera, weather } = scene;
  if (!scene.gates || scene.gates.length === 0) return;
  gl.disable(gl.CULL_FACE);
  for (let index = 0; index < scene.gates.length; index += 1) {
    const gate = scene.gates[index];
    const model = mat4FromEuler(
      mat4(),
      Math.PI - (gate.heading * Math.PI) / 180,
      0,
      0,
      gate.position,
      (gate.radius || 24) / 24,
    );
    const status = gate.status || 'next';
    const emissive = status === 'next'
      ? [1.35, 0.62, 0.14]
      : status === 'passed'
        ? [0.16, 0.36, 0.30]
        : [0.52, 0.40, 0.22];
    drawSurface(state, scene, state.gates, {
      model,
      slopeRock: 0,
      specular: 0.35,
      emissive,
      pulse: Math.sin(scene.time * 3.2 + index) * 0.5 + 0.5,
    });
  }
  gl.enable(gl.CULL_FACE);
}

function drawPlanes(state, scene) {
  const { gl } = state;
  const { camera, weather } = scene;
  const model = mat4();
  const propModel = mat4();
  const discModel = mat4();
  const lightModel = mat4();
  const planes = scene.planes || [];

  // Ground shadows first, so they sit under the wheels and the wings.
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  let decalCount = 0;
  for (const plane of planes) {
    if (plane.hidden) continue;
    const ground = heightAt(plane.aircraft.position[0], plane.aircraft.position[2]);
    const altitude = Math.max(0, plane.aircraft.position[1] - ground);
    const alpha = 0.34 * (1 - Math.min(1, altitude / 220));
    if (alpha < 0.01) continue;
    const size = 30 + altitude * 0.12;
    pushSprite(state.batches.decal, decalCount, [
      plane.aircraft.position[0],
      Math.max(ground, 0.1) + 0.35,
      plane.aircraft.position[2],
    ], size, size * 0.7, [0, 0, 0], alpha);
    decalCount += 1;
  }
  drawBatch(state, state.batches.decal, decalCount, state.textures.shadow, { ground: 1, additive: 0 });
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);

  for (const plane of planes) {
    if (plane.hidden) continue;
    const aircraft = plane.aircraft;
    const meshes = aircraftMeshesFor(state, plane.livery);
    mat4FromEuler(model, -aircraft.heading, aircraft.pitch, -aircraft.bank, aircraft.position, 1);
    drawSurface(state, scene, meshes.body, { model, slopeRock: 0, specular: 0.42 });

    // Propeller blades.
    mat4FromEuler(propModel, 0, 0, aircraft.propAngle, [0, 0.05, -4.62], 1);
    mat4Multiply(lightModel, model, propModel);
    drawSurface(state, scene, meshes.prop, { model: lightModel, slopeRock: 0, specular: 0.3 });

    // The blurred disc in front of the blades.
    const discAlpha = Math.min(0.5, Math.max(0, (aircraft.rpm - 300) / 2400) * 0.6);
    if (discAlpha > 0.02) {
      mat4FromEuler(discModel, 0, 0, 0, [0, 0.05, -4.7], 1.5);
      mat4Multiply(lightModel, model, discModel);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(state.programs.overlay.program);
      const overlay = state.programs.overlay;
      gl.uniformMatrix4fv(overlay.uniforms.uViewProjection, false, camera.viewProjection);
      gl.uniformMatrix4fv(overlay.uniforms.uModel, false, lightModel);
      gl.uniform4f(overlay.uniforms.uColor, 1, 1, 1, discAlpha);
      gl.uniform3fv(overlay.uniforms.uCameraPos, camera.position);
      gl.uniform3fv(overlay.uniforms.uFogColor, weather.fogColor);
      gl.uniform1f(overlay.uniforms.uFogDensity, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.textures.prop);
      gl.uniform1i(overlay.uniforms.uTexture, 0);
      gl.bindVertexArray(state.propDisc.vao);
      gl.drawElements(gl.TRIANGLES, state.propDisc.indexCount, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
    }

    // Navigation lights.
    const lit = weather.glow > 0.2 ? 1 : 0.6;
    drawSurface(state, scene, meshes.navLights.left, {
      model, slopeRock: 0, emissive: [3.2 * lit, 0.25 * lit, 0.12 * lit],
    });
    drawSurface(state, scene, meshes.navLights.right, {
      model, slopeRock: 0, emissive: [0.2 * lit, 3.0 * lit, 0.5 * lit],
    });
    drawSurface(state, scene, meshes.navLights.tail, {
      model, slopeRock: 0, emissive: [2.6 * lit, 2.4 * lit, 2.0 * lit],
    });
  }
}

function pushSprite(batch, index, center, sizeX, sizeY, color, alpha) {
  const offset = index * 78;
  const data = batch.data;
  const corners = [
    [-0.5, -0.5, 0, 1], [0.5, -0.5, 1, 1], [0.5, 0.5, 1, 0],
    [-0.5, -0.5, 0, 1], [0.5, 0.5, 1, 0], [-0.5, 0.5, 0, 0],
  ];
  for (let vertex = 0; vertex < 6; vertex += 1) {
    const base = offset + vertex * 13;
    const [cx, cy, u, v] = corners[vertex];
    data[base] = center[0];
    data[base + 1] = center[1];
    data[base + 2] = center[2];
    data[base + 3] = cx;
    data[base + 4] = cy;
    data[base + 5] = sizeX;
    data[base + 6] = sizeY;
    data[base + 7] = u;
    data[base + 8] = v;
    data[base + 9] = color[0];
    data[base + 10] = color[1];
    data[base + 11] = color[2];
    data[base + 12] = alpha;
  }
  return index + 1;
}

function drawBatch(state, batch, count, texture, options = {}) {
  if (count <= 0) return;
  const { gl, programs } = state;
  const { camera, weather } = state.scene;
  const program = programs.sprite;
  gl.useProgram(program.program);
  gl.uniformMatrix4fv(program.uniforms.uViewProjection, false, camera.viewProjection);
  gl.uniform3fv(program.uniforms.uCameraRight, camera.right);
  gl.uniform3fv(program.uniforms.uCameraUp, camera.camUp);
  gl.uniform1f(program.uniforms.uGround, options.ground || 0);
  gl.uniform3fv(program.uniforms.uFogColor, weather.fogColor);
  gl.uniform1f(program.uniforms.uFogDensity, options.fogDensity ?? weather.fogDensity);
  gl.uniform3fv(program.uniforms.uCameraPos, camera.position);
  gl.uniform1f(program.uniforms.uAdditive, options.additive || 0);
  gl.uniform1f(program.uniforms.uSoftEdge, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(program.uniforms.uTexture, 0);
  uploadSpriteBatch(gl, batch, count);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, options.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(batch.vao);
  gl.drawArrays(gl.TRIANGLES, 0, count * 6);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
}

function aircraftMeshesFor(state, liveryId) {
  if (!state.aircraftMeshes.has(liveryId)) {
    const livery = LIVERIES.find((entry) => entry.id === liveryId) || LIVERIES[0];
    const model = buildKestrel(livery);
    state.aircraftMeshes.set(liveryId, {
      body: uploadMesh(state.gl, model.body),
      prop: uploadMesh(state.gl, model.prop),
      navLights: {
        left: uploadMesh(state.gl, model.navLights.left),
        right: uploadMesh(state.gl, model.navLights.right),
        tail: uploadMesh(state.gl, model.navLights.tail),
      },
    });
  }
  return state.aircraftMeshes.get(liveryId);
}

function drawClouds(state, scene) {
  const { weather, time } = scene;
  const clouds = state.world.clouds;
  const camera = scene.camera;
  const visible = [];
  for (let index = 0; index < clouds.length; index += 1) {
    const puff = clouds[index];
    const y = weather.cloudBase + puff.altitude * 900 * weather.cloudScale + puff.yOffset;
    const dx = puff.x - camera.position[0];
    const dz = puff.z - camera.position[2];
    const dy = y - camera.position[1];
    const distance = Math.hypot(dx, dy, dz);
    if (distance > 9500) continue;
    visible.push({ puff, y, distance });
  }
  visible.sort((a, b) => b.distance - a.distance);
  const limit = Math.min(visible.length, Math.round(60 + weather.cloudiness * 50));
  let count = 0;
  for (let index = 0; index < limit; index += 1) {
    const { puff, y } = visible[index];
    const drift = time * 1.6;
    const size = puff.size * weather.cloudScale;
    count = pushSprite(
      state.batches.cloud,
      count,
      [puff.x + drift, y, puff.z + drift * 0.4],
      size,
      size * puff.stretch,
      weather.cloudColor,
      puff.alpha * (0.55 + weather.cloudiness * 0.7),
    );
  }
  drawBatch(state, state.batches.cloud, count, state.textures.cloud, {});
}

function drawParticles(state, scene) {
  const effects = scene.effects;
  if (!effects) return;
  const alphaSprites = effects.alpha || [];
  let count = 0;
  for (const sprite of alphaSprites) {
    if (count >= state.batches.alpha.capacity) break;
    count = pushSprite(state.batches.alpha, count, sprite.center, sprite.size, sprite.size, sprite.color, sprite.alpha);
  }
  drawBatch(state, state.batches.alpha, count, state.textures.smoke, {});

  const additiveSprites = effects.additive || [];
  count = 0;
  for (const sprite of additiveSprites) {
    if (count >= state.batches.additive.capacity) break;
    count = pushSprite(state.batches.additive, count, sprite.center, sprite.size, sprite.size, sprite.color, sprite.alpha);
  }
  drawBatch(state, state.batches.additive, count, state.textures.glow, { additive: 1 });
}

function drawLights(state, scene) {
  const { weather, camera } = scene;
  if (weather.glow < 0.04) return;
  const lights = state.world.lightPoints;
  let count = 0;
  for (const light of lights) {
    const dx = light.position[0] - camera.position[0];
    const dy = light.position[1] - camera.position[1];
    const dz = light.position[2] - camera.position[2];
    const distance = Math.hypot(dx, dy, dz);
    if (distance > 7000) continue;
    if (count >= state.batches.additive.capacity - 8) break;
    const size = Math.max(light.size, distance * 0.006) * (light.beacon ? 2.4 : 1);
    const alpha = weather.glow * (light.beacon ? 0.85 : 0.6) * clamp01(1 - distance / 7000);
    count = pushSprite(state.batches.additive, count, light.position, size, size, light.color, alpha);
  }
  // Beacons over the next ring so it can be found before the ring itself is in sight.
  for (const gate of scene.gates || []) {
    if (gate.status !== 'next') continue;
    for (let step = 0; step < 3; step += 1) {
      const size = 4 - step;
      count = pushSprite(state.batches.additive, count, [
        gate.position[0], gate.position[1] + 30 + step * 22, gate.position[2],
      ], size * 1.7, size * 1.7, [1.0, 0.60, 0.18], 0.26 - step * 0.06);
    }
  }
  drawBatch(state, state.batches.additive, count, state.textures.glow, { additive: 1, fogDensity: weather.fogDensity * 0.55 });
}

function drawRain(state, scene) {
  const { weather, camera } = scene;
  if (weather.rain <= 0.02) return;
  const drops = state.rain;
  const points = [];
  for (const drop of drops) {
    drop.y -= drop.speed * (1 / 60);
    if (drop.y < -8) {
      drop.y += 90;
      drop.x = (Math.random() - 0.5) * 150;
      drop.z = (Math.random() - 0.5) * 150;
    }
    let x = camera.position[0] + ((drop.x % 150) + 150) % 150 - 75;
    let z = camera.position[2] + ((drop.z % 150) + 150) % 150 - 75;
    const y = camera.position[1] + drop.y - 40;
    points.push([x, y, z]);
  }
  let count = 0;
  for (const point of points) {
    count = pushSprite(state.batches.rain, count, point, 0.7, 7, [0.82, 0.88, 0.92], 0.22 * weather.rain);
  }
  drawBatch(state, state.batches.rain, count, state.textures.streak, { fogDensity: 0.00002 });
}

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
