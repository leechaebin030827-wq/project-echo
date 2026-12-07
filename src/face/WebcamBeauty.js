// Local image deformation shared by live preview and the captured source image.
export const beautyEnabled = settings => !!(settings.faceSlim || settings.eyeSize);
export function beautyAnchors(points, width, height) {
  const pixel = index => [points[index].x * width, points[index].y * height];
  const midpoint = (a, b) => { const p = pixel(a), q = pixel(b); return [(p[0]+q[0])/2, (p[1]+q[1])/2]; };
  const left = midpoint(33, 133), right = midpoint(362, 263);
  const span = (a, b) => Math.hypot(...pixel(a).map((v, i) => v-pixel(b)[i]));
  return { left, right, cheeks: [pixel(172), pixel(397)],
    eyeRadius: [span(33,133)*1.15, span(362,263)*1.15],
    faceWidth: span(234,454), axis: Math.atan2(right[1]-left[1],right[0]-left[0]) };
}

export class WebcamBeautyRenderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.gl = this.canvas.getContext('webgl', { alpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('얼굴 보정을 위한 그래픽 기능을 사용할 수 없습니다.');
    const shader = (type, code) => {
      const value = gl.createShader(type); gl.shaderSource(value, code); gl.compileShader(value);
      if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(value));
      return value;
    };
    const vertex = shader(gl.VERTEX_SHADER, 'attribute vec2 position; varying vec2 uv; void main(){uv=(position+1.0)*0.5;gl_Position=vec4(position,0,1);}');
    const fragment = shader(gl.FRAGMENT_SHADER, `precision highp float;
      varying vec2 uv; uniform sampler2D image; uniform vec2 size;
      uniform vec2 leftEye, rightEye, leftCheek, rightCheek, eyeRadius, faceAxis;
      uniform float faceWidth, slim, eyes;
      vec2 cheek(vec2 p, vec2 c, float side) {
        vec2 d=p-c; float r=length(vec2(dot(d,faceAxis),dot(d,vec2(-faceAxis.y,faceAxis.x)))*vec2(1.0,0.8))/(faceWidth*0.42);
        float weight=pow(max(0.0,1.0-r*r),2.0);
        return p+faceAxis*side*faceWidth*0.075*slim*weight;
      }
      vec2 eye(vec2 p, vec2 c, float radius) {
        vec2 d=p-c; float r=length(d)/max(radius,1.0);
        float weight=pow(max(0.0,1.0-r*r),2.0);
        return c+d/(1.0+eyes*0.4*weight);
      }
      void main(){
        vec2 p=vec2(uv.x,1.0-uv.y)*size;
        p=cheek(p,leftCheek,-1.0); p=cheek(p,rightCheek,1.0);
        p=eye(p,leftEye,eyeRadius.x); p=eye(p,rightEye,eyeRadius.y);
        vec2 source=clamp(p/size,vec2(0.0),vec2(1.0));
        gl_FragColor=texture2D(image,vec2(source.x,1.0-source.y));
      }`);
    const program = this.program = gl.createProgram();
    gl.attachShader(program,vertex); gl.attachShader(program,fragment); gl.linkProgram(program);
    gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
    const position=gl.getAttribLocation(program,'position'); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    this.texture=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  render(source, points, settings) {
    const gl=this.gl, width=source.width, height=source.height;
    if(this.canvas.width!==width || this.canvas.height!==height) { this.canvas.width=width;this.canvas.height=height; }
    gl.viewport(0,0,width,height);gl.useProgram(this.program);
    gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    const two=(key,value)=>gl.uniform2f(gl.getUniformLocation(this.program,key),...value);
    const one=(key,value)=>gl.uniform1f(gl.getUniformLocation(this.program,key),value);
    two('size',[width,height]);one('slim',points?settings.faceSlim/100:0);one('eyes',points?settings.eyeSize/100:0);
    if(points) {
      const a=beautyAnchors(points,width,height);
      two('leftEye',a.left);two('rightEye',a.right);two('leftCheek',a.cheeks[0]);two('rightCheek',a.cheeks[1]);
      two('eyeRadius',a.eyeRadius);two('faceAxis',[Math.cos(a.axis),Math.sin(a.axis)]);one('faceWidth',a.faceWidth);
    } else one('faceWidth',1);
    gl.drawArrays(gl.TRIANGLES,0,6);return this.canvas;
  }
  dispose() {
    const gl=this.gl;gl.deleteTexture(this.texture);gl.deleteBuffer(this.buffer);gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();this.canvas.remove();
  }
}
