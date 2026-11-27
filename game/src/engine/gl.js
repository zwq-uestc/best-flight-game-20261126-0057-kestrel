// WebGL2 plumbing: one context, shader programs with readable compile errors, static mesh
// uploads in a fixed vertex layout, canvas textures and a per-frame sprite batch. No library.

const VERTEX_ATTRIBS = [
  { name: 'aPosition', size: 3 },
  { name: 'aNormal', size: 3 },
  { name: 'aColor', size: 3 },
  { name: 'aUV', size: 2 },
];

export function createContext(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.clearColor(0.1, 0.2, 0.24, 1);
  return gl;
}

export function createProgram(gl, vertexSource, fragmentSource, label = 'program') {
  const program = gl.createProgram();
  const stages = [
    [gl.VERTEX_SHADER, vertexSource, `${label}.vert`],
    [gl.FRAGMENT_SHADER, fragmentSource, `${label}.frag`],
  ];
  for (const [type, source, stageLabel] of stages) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`${stageLabel} failed to compile:\n${log}\n${numberLines(source)}`);
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`${label} failed to link: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let index = 0; index < count; index += 1) {
    const info = gl.getActiveUniform(program, index);
    if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

function numberLines(source) {
  return source
    .split('\n')
    .map((line, index) => `${String(index + 1).padStart(3, ' ')} | ${line}`)
    .join('\n');
}

/** Upload a MeshData (see engine/mesh.js) into a VAO, interleaving its channels. */
export function uploadMesh(gl, mesh) {
  const vertexCount = mesh.positions.length / 3;
  const floatsPerVertex = VERTEX_ATTRIBS.reduce((sum, attribute) => sum + attribute.size, 0);
  const data = new Float32Array(vertexCount * floatsPerVertex);
  let offset = 0;
  for (let index = 0; index < vertexCount; index += 1) {
    for (const attribute of VERTEX_ATTRIBS) {
      const source = attribute.name === 'aPosition' ? mesh.positions
        : attribute.name === 'aNormal' ? mesh.normals
          : attribute.name === 'aColor' ? mesh.colors
            : mesh.uvs;
      const sourceOffset = index * attribute.size;
      for (let component = 0; component < attribute.size; component += 1) {
        data[offset] = source ? source[sourceOffset + component] : attribute.name === 'aUV' ? 0 : 1;
        offset += 1;
      }
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  let attributeOffset = 0;
  let attributeIndex = 0;
  for (const attribute of VERTEX_ATTRIBS) {
    gl.enableVertexAttribArray(attributeIndex);
    gl.vertexAttribPointer(attributeIndex, attribute.size, gl.FLOAT, false, floatsPerVertex * 4, attributeOffset * 4);
    attributeOffset += attribute.size;
    attributeIndex += 1;
  }

  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  return { vao, vertexBuffer, indexBuffer, indexCount: mesh.indices.length };
}

export function createCanvasTexture(gl, canvas, options = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, options.mipmap === false ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  if (options.mipmap !== false) gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

export function createDataTexture(gl, width, height, data) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/**
 * A GPU sprite batch: two triangles per sprite, rebuilt each frame. Used for clouds,
 * smoke, fire, rain and wing-tip vapour.
 */
export function createSpriteBatch(gl, capacity) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(capacity * 6 * 13), gl.DYNAMIC_DRAW);
  const layout = [
    [0, 3, 0],   // centre xyz
    [1, 2, 3],   // corner xy
    [2, 2, 5],   // size xy
    [3, 2, 7],   // uv xy
    [4, 3, 9],   // colour rgb
    [5, 1, 12],  // alpha
  ];
  for (const [index, size, offset] of layout) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 13 * 4, offset * 4);
  }
  gl.bindVertexArray(null);
  return { vao, buffer, capacity, data: new Float32Array(capacity * 6 * 13) };
}

export function uploadSpriteBatch(gl, batch, count) {
  gl.bindVertexArray(batch.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, count * 6 * 13);
  gl.bindVertexArray(null);
}

export function resizeCanvas(canvas, maxPixelRatio = 2) {
  const ratio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    return true;
  }
  return false;
}
