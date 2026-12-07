import * as THREE from 'three';

export function copyFlippedRows(source, destination, width, height) {
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    destination.set(source.subarray((height-1-y)*stride,(height-y)*stride),y*stride);
  }
}

// Snapshot stays on the GPU until it has been reduced to the memory-card size.
// WebGL2's pixel-pack buffer/fence readback avoids waiting for the full 4K frame
// on the animation thread. One in-flight read owns these reusable resources.
export class AsyncFrameCapture {
  constructor(renderer, width, height) {
    this.renderer=renderer;
    this.width=width;
    this.height=height;
    this.target=new THREE.WebGLRenderTarget(width,height,{depthBuffer:false,stencilBuffer:false});
    this.pixels=new Uint8Array(width*height*4);
    this.texture=null;
    this.busy=false;
    this.disposed=false;
    this.material=new THREE.ShaderMaterial({
      uniforms:{source:{value:null},crop:{value:new THREE.Vector4(0,0,1,1)}},
      vertexShader:'varying vec2 uvOut; void main(){uvOut=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader:'uniform sampler2D source; uniform vec4 crop; varying vec2 uvOut; void main(){gl_FragColor=texture2D(source,crop.xy+uvOut*crop.zw);}',
      depthTest:false,depthWrite:false,toneMapped:false,blending:THREE.NoBlending,
    });
    this.geometry=new THREE.PlaneGeometry(2,2);
    this.scene=new THREE.Scene();
    this.scene.add(new THREE.Mesh(this.geometry,this.material));
    this.camera=new THREE.Camera();
  }

  async capture(x,y,width,height) {
    if (this.busy || this.disposed) return null;
    this.busy=true;
    const renderer=this.renderer;
    const source=renderer.domElement;
    const previous=renderer.getRenderTarget();
    try {
      if (!this.texture || this.texture.image.width!==source.width || this.texture.image.height!==source.height) {
        this.texture?.dispose();
        this.texture=new THREE.FramebufferTexture(source.width,source.height);
        this.texture.minFilter=THREE.LinearFilter;
        this.texture.magFilter=THREE.LinearFilter;
        this.material.uniforms.source.value=this.texture;
      }
      let pending;
      try {
      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(this.texture);
      this.material.uniforms.crop.value.set(x/source.width,1-(y+height)/source.height,
        width/source.width,height/source.height);
      renderer.setRenderTarget(this.target);
      renderer.render(this.scene,this.camera);
      // Queue the read before restoring, but never leave our FBO bound over await.
      pending=renderer.readRenderTargetPixelsAsync(this.target,0,0,this.width,this.height,this.pixels);
      } finally { renderer.setRenderTarget(previous); }
      await pending;
      return this.disposed ? null : this.pixels;
    } finally {
      // The async read restores renderer state before yielding. Do not reset it
      // here: another frame may already have rendered in the meantime.
      this.busy=false;
      if (this.disposed) this.release();
    }
  }

  release() {
    this.target.dispose();this.texture?.dispose();this.geometry.dispose();this.material.dispose();
  }

  dispose() {
    this.disposed=true;
    if (!this.busy) this.release();
  }
}
