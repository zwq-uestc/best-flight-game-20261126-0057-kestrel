// Every GLSL source the game needs, in one place. The look: warm low sun, hazy blue-green
// sea, ochre rock and cream aeroplanes, with distance fog that matches the sky's horizon.

const HEADER = `#version 300 es
precision highp float;
`;

export const SKY_VERTEX = `${HEADER}
in vec2 aPosition;
out vec2 vNDC;
void main() {
  vNDC = aPosition;
  gl_Position = vec4(aPosition, 0.999, 1.0);
}`;

export const SKY_FRAGMENT = `${HEADER}
in vec2 vNDC;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudColor;
uniform float uCloudiness;
uniform float uTime;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec3 dir = normalize(uForward + uRight * (vNDC.x * uAspect * uTanHalfFov) + uUp * (vNDC.y * uTanHalfFov));
  float above = dir.y;
  vec3 sky = mix(uHorizon, uZenith, pow(clamp(above, 0.0, 1.0), 0.40));
  sky = mix(uHorizon * 0.82, sky, smoothstep(-0.10, 0.04, above));

  float sunAmount = max(dot(dir, uSunDir), 0.0);
  sky += uSunColor * pow(sunAmount, 2600.0) * 5.0;
  sky += uSunColor * pow(sunAmount, 46.0) * 0.30;
  sky += uSunColor * pow(sunAmount, 7.0) * 0.16;
  sky += uSunColor * pow(sunAmount, 2.0) * 0.05;

  // Cirrus smeared across a high, tilted plane.
  vec2 cloudUV = dir.xz / max(above + 0.12, 0.06);
  float n = noise(cloudUV * 0.55 + vec2(uTime * 0.006, 0.0)) * 0.60
          + noise(cloudUV * 1.45 + vec2(uTime * 0.011, 3.7)) * 0.28
          + noise(cloudUV * 3.30 + vec2(uTime * 0.02, 8.1)) * 0.12;
  float veil = smoothstep(0.54, 0.86, n) * uCloudiness * smoothstep(0.02, 0.30, above) * (0.35 + 0.65 * pow(max(sunAmount, 0.0), 0.5));
  sky = mix(sky, uCloudColor, veil * 0.62);

  // A warmer band right on the horizon keeps the land from meeting a hard line.
  sky += uSunColor * 0.045 * exp(-abs(above) * 26.0);
  // A touch of dithering removes banding in the long gradients.
  float dither = (hash(vNDC * 917.0) - 0.5) * 0.004;
  sky += dither;
  outColor = vec4(pow(max(sky, vec3(0.0)), vec3(0.4545)), 1.0);
}`;

export const SURFACE_VERTEX = `${HEADER}
in vec3 aPosition;
in vec3 aNormal;
in vec3 aColor;
in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProjection;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vUV = aUV;
  gl_Position = uViewProjection * world;
}`;

export const SURFACE_FRAGMENT = `${HEADER}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uEmissive;
uniform float uPulse;
uniform float uSpecular;
uniform float uTime;
uniform float uTextureMix;
uniform sampler2D uTexture;
uniform float uSlopeRock;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Two octaves of cheap value noise: enough to read as fields, scrub and bare ground from
// the air without carrying a single texture byte.
float groundNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec3 normal = normalize(vNormal);
  vec3 albedo = uTextureMix > 0.001 ? mix(vColor, texture(uTexture, vUV).rgb, uTextureMix) : vColor;
  float slope = 1.0 - clamp(normal.y, 0.0, 1.0);
  albedo = mix(albedo, vec3(0.30, 0.275, 0.245), smoothstep(0.24, 0.55, slope) * uSlopeRock);
  // A little grain so large painted surfaces never read as plastic.
  float grain = fract(sin(dot(floor(vWorld.xz * 0.35), vec2(12.9898, 78.233))) * 43758.5453);
  albedo *= 0.94 + grain * 0.10;
  if (uTextureMix < 0.001) {
    float broad = groundNoise(vWorld.xz * 0.012);
    float fine = groundNoise(vWorld.xz * 0.075);
    float tint = groundNoise(vWorld.xz * 0.004 + 31.7);
    albedo *= 0.82 + broad * 0.24 + fine * 0.10;
    albedo = mix(albedo, albedo * vec3(0.86, 1.02, 0.72), smoothstep(0.52, 0.86, tint) * 0.55);
  }

  vec3 viewDir = normalize(uCameraPos - vWorld);
  float sun = max(dot(normal, uSunDir), 0.0);
  vec3 ambient = mix(uGroundColor, uSkyColor, clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
  vec3 color = albedo * (uSunColor * (sun * 0.86 + 0.05) + ambient * 0.46);
  vec3 halfDir = normalize(uSunDir + viewDir);
  color += uSunColor * pow(max(dot(normal, halfDir), 0.0), 56.0) * uSpecular * sun;
  color += uEmissive * (0.82 + 0.30 * uPulse);
  color += uSkyColor * pow(1.0 - max(dot(normal, viewDir), 0.0), 3.5) * 0.14;

  float distance = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-pow(distance * uFogDensity, 2.0));
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  outColor = vec4(pow(max(color, vec3(0.0)), vec3(0.4545)), 1.0);
}`;

export const WATER_VERTEX = `${HEADER}
in vec3 aPosition;
in vec3 aNormal;
in vec3 aColor;
in vec2 aUV;
uniform mat4 uViewProjection;
out vec3 vWorld;
out vec2 vUV;
void main() {
  vWorld = aPosition;
  vUV = aUV;
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}`;

export const WATER_FRAGMENT = `${HEADER}
in vec3 vWorld;
in vec2 vUV;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform sampler2D uHeightMap;
uniform vec2 uMapCenter;
uniform vec2 uMapSize;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  float nearFade = 1.0 - smoothstep(180.0, 2200.0, length(uCameraPos - vWorld));

  // Long, lazy ocean swell with only a whisper of detail close to the camera.
  vec3 normal = normalize(vec3(
    sin(p.x * 0.018 + p.y * 0.009 + t * 0.42) * 0.020
      + sin(p.x * 0.041 - p.y * 0.028 + t * 0.71) * 0.010
      + sin(p.x * 0.11 + p.y * 0.08 + t * 1.5) * 0.004 * nearFade,
    1.0,
    cos(p.y * 0.016 - p.x * 0.007 - t * 0.36) * 0.020
      + cos(p.y * 0.038 + p.x * 0.024 - t * 0.63) * 0.010
      + cos(p.y * 0.10 - p.x * 0.07 + t * 1.4) * 0.004 * nearFade));

  vec2 mapUV = (vWorld.xz - uMapCenter) / uMapSize + 0.5;
  vec4 map = texture(uHeightMap, clamp(mapUV, 0.0, 1.0));
  float seaDepth = map.g * 70.0;
  float shallow = 1.0 - smoothstep(1.0, 26.0, seaDepth);
  vec3 water = mix(uDeepColor, uShallowColor, shallow * shallow);

  vec3 viewDir = normalize(uCameraPos - vWorld);
  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 4.5);
  vec3 skyReflect = mix(uHorizon, uZenith, 0.5);
  vec3 color = mix(water, skyReflect, clamp(fresnel * 0.62, 0.0, 0.55));

  vec3 halfDir = normalize(uSunDir + viewDir);
  float facing = max(dot(normal, halfDir), 0.0);
  color += uSunColor * pow(facing, 900.0) * 2.2;
  color += uSunColor * pow(facing, 48.0) * 0.08;

  // A soft sparkle only in the near field, never a tiled fabric.
  float sparkle = smoothstep(0.995, 1.0, noise(p * 1.7 + vec2(t * 0.6, -t * 0.4)));
  color += uSunColor * sparkle * 0.09 * nearFade * pow(max(dot(normal, uSunDir), 0.0), 2.0);

  // Surf: a narrow band of white where the sea floor is almost dry.
  float foamNoise = noise(p * 0.12 + t * 0.22) * 0.6 + noise(p * 0.4 - t * 0.16) * 0.4;
  float foam = smoothstep(0.58, 1.0, foamNoise) * smoothstep(1.6, 0.1, seaDepth) * 0.55;
  color = mix(color, vec3(0.78, 0.83, 0.80), clamp(foam, 0.0, 0.55));

  float distance = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-pow(distance * uFogDensity, 2.0));
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));
  outColor = vec4(pow(max(color, vec3(0.0)), vec3(0.4545)), 1.0);
}`;

export const SPRITE_VERTEX = `${HEADER}
in vec3 aCenter;
in vec2 aCorner;
in vec2 aSize;
in vec2 aUV;
in vec3 aColor;
in float aAlpha;
uniform mat4 uViewProjection;
uniform vec3 uCameraRight;
uniform vec3 uCameraUp;
uniform float uGround;
out vec2 vUV;
out vec3 vColor;
out float vAlpha;
out vec3 vWorld;
void main() {
  vec3 right = mix(uCameraRight, vec3(1.0, 0.0, 0.0), uGround);
  vec3 up = mix(uCameraUp, vec3(0.0, 0.0, 1.0), uGround);
  vec3 world = aCenter + right * (aCorner.x * aSize.x) + up * (aCorner.y * aSize.y);
  vWorld = world;
  vUV = aUV;
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = uViewProjection * vec4(world, 1.0);
}`;

export const SPRITE_FRAGMENT = `${HEADER}
in vec2 vUV;
in vec3 vColor;
in float vAlpha;
in vec3 vWorld;
uniform sampler2D uTexture;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCameraPos;
uniform float uAdditive;
uniform float uSoftEdge;
out vec4 outColor;
void main() {
  vec4 texel = texture(uTexture, vUV);
  float alpha = texel.a * vAlpha;
  if (alpha < 0.004) discard;
  vec3 color = vColor * texel.rgb;
  float distance = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-pow(distance * uFogDensity, 2.0));
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0) * (1.0 - uAdditive));
  outColor = vec4(pow(max(color, vec3(0.0)), vec3(0.4545)), alpha);
}`;

export const OVERLAY_VERTEX = `${HEADER}
in vec3 aPosition;
in vec3 aNormal;
in vec3 aColor;
in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProjection;
out vec2 vUV;
out vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vUV = aUV;
  gl_Position = uViewProjection * world;
}`;

export const OVERLAY_FRAGMENT = `${HEADER}
in vec2 vUV;
in vec3 vWorld;
uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec3 uCameraPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
out vec4 outColor;
void main() {
  vec4 texel = texture(uTexture, vUV);
  float alpha = texel.a * uColor.a;
  if (alpha < 0.004) discard;
  float distance = length(uCameraPos - vWorld);
  float fog = 1.0 - exp(-pow(distance * uFogDensity, 2.0));
  vec3 color = mix(texel.rgb * uColor.rgb, uFogColor, clamp(fog, 0.0, 1.0) * 0.6);
  outColor = vec4(color, alpha);
}`;
