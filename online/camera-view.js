const vertexShader = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentShader = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying vec2 uv;
  uniform sampler2D frame;
  uniform vec2 sourceTan;
  uniform vec2 viewTan;
  uniform float yaw;
  void main() {
    vec3 ray = vec3((uv * 2.0 - 1.0) * viewTan, 1.0);
    float c = cos(yaw);
    float s = sin(yaw);
    float x = c * ray.x + s * ray.z;
    float z = -s * ray.x + c * ray.z;
    vec2 source = vec2(x, ray.y) / z / sourceTan * 0.5 + 0.5;
    gl_FragColor = texture2D(frame, source);
  }
`;

export function cameraGeometry(sourceWidth, sourceHeight, viewWidth, viewHeight, position = 0) {
  const sourceHorizontal = 1;
  const sourceVertical = sourceHeight / sourceWidth;
  const aspect = viewWidth / viewHeight;
  const minimumViewVertical = Math.min(sourceVertical * 0.7, sourceHorizontal / aspect * 0.7);
  const minimumViewHorizontal = minimumViewVertical * aspect;
  let low = 0;
  let high = Math.PI / 2;
  for (let i = 0; i < 32; i++) {
    const angle = (low + high) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const z = c - minimumViewHorizontal * s;
    const fits = z > 0
      && (s + minimumViewHorizontal * c) / z <= sourceHorizontal * 0.98
      && minimumViewVertical / z <= sourceVertical * 0.98;
    if (fits) low = angle;
    else high = angle;
  }
  const angle = low * Math.min(1, Math.abs(position));
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const sourceLimit = 0.99999;
  const verticalLimit = sourceVertical * sourceLimit * c / (1 + sourceVertical * sourceLimit * aspect * s);
  const horizontalLimit = (sourceHorizontal * sourceLimit * c - s) / (aspect * (c + sourceHorizontal * sourceLimit * s));
  const viewVertical = Math.min(verticalLimit, horizontalLimit);
  return { sourceHorizontal, sourceVertical, viewHorizontal: viewVertical * aspect, viewVertical, maxYaw: low };
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Nem hozható létre a képfeldolgozó shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader fordítási hiba: ${message}`);
  }
  return shader;
}

export function startCameraView(video, canvas, reportError) {
  let gl;
  let program;
  let texture;
  try {
    gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) throw new Error('A böngésző nem támogatja a WebGL-t.');
    program = gl.createProgram();
    if (!program) throw new Error('Nem hozható létre a képfeldolgozó program.');
    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentShader));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Képfeldolgozási hiba: ${gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('Nem hozható létre a képfeldolgozó puffer.');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture();
    if (!texture) throw new Error('Nem hozható létre a videó textúrája.');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  } catch (error) {
    reportError(error);
    return null;
  }

  const sourceTan = gl.getUniformLocation(program, 'sourceTan');
  const viewTan = gl.getUniformLocation(program, 'viewTan');
  const yaw = gl.getUniformLocation(program, 'yaw');
  let from = 0;
  let target = 0;
  let started = 0;
  let lastUpload = 0;
  let running = true;
  let hasFrame = false;

  function currentPosition(now) {
    const t = Math.min(1, Math.max(0, (now - started) / 1200));
    return from + (target - from) * (t * t * (3 - 2 * t));
  }

  canvas.addEventListener('webglcontextlost', () => {
    running = false;
    canvas.hidden = true;
    video.classList.remove('camera-rendered');
    reportError(new Error('A képfeldolgozás megszakadt. Frissítsd az oldalt.'));
  });

  function draw(now) {
    if (!running) return;
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      const width = video.clientWidth;
      const height = video.clientHeight;
      if (width && height) {
        const scale = Math.min(window.devicePixelRatio || 1, 1920 / Math.max(width, height), Math.sqrt(2073600 / (width * height)));
        const pixelWidth = Math.max(1, Math.round(width * scale));
        const pixelHeight = Math.max(1, Math.round(height * scale));
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
        }
        try {
          if (!hasFrame || now - lastUpload >= 33) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
            const error = gl.getError();
            if (error !== gl.NO_ERROR) throw new Error(`WebGL videóhiba: ${error}`);
            hasFrame = true;
            lastUpload = now;
          }
          const position = currentPosition(now);
          const geometry = cameraGeometry(video.videoWidth, video.videoHeight, width, height, position);
          gl.viewport(0, 0, pixelWidth, pixelHeight);
          gl.uniform2f(sourceTan, geometry.sourceHorizontal, geometry.sourceVertical);
          gl.uniform2f(viewTan, geometry.viewHorizontal, geometry.viewVertical);
          gl.uniform1f(yaw, position * geometry.maxYaw);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          canvas.hidden = false;
          video.classList.add('camera-rendered');
        } catch (error) {
          running = false;
          canvas.hidden = true;
          video.classList.remove('camera-rendered');
          reportError(error);
          return;
        }
      }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);

  return (position) => {
    const now = performance.now();
    from = currentPosition(now);
    target = position;
    started = now;
  };
}
