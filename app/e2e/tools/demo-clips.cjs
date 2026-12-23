// Draws the clips used in screenshots, tests and on the website: original scenes made with shaders, so no
// one else's video ever appears in our material.
//   node_modules/.bin/electron e2e/tools/demo-clips.cjs <out-folder> [seconds] [only,these]
const { app, BrowserWindow } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ffmpeg = require('ffmpeg-static');

const COMMON = `precision highp float;
uniform vec2 R; uniform float T;
#define PI 3.14159265
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
vec3 fin(vec3 c,vec2 u){c*=1.-.28*dot(u-.5,u-.5)*2.;c+=(h2(gl_FragCoord.xy+T)-.5)*.025;return pow(clamp(c,0.,1.),vec3(.95));}
`;

// name: [width, height, body]. The body sets `vec3 c` from u (0..1, y up) and p (aspect-correct, centred).
const SCENES = {
  dunes: [540, 960, `
    float y=u.y; c=mix(vec3(.98,.72,.45),vec3(.36,.55,.72),smoothstep(.55,1.,y));
    c=mix(c,vec3(1.,.93,.78),smoothstep(.13,.115,length(p-vec2(.12,.42))));
    for(int i=0;i<6;i++){float f=float(i);float r=.63-f*.1+.09*sin(p.x*(2.2+f*.5)+f*2.1+T*.05*(f+1.))+.05*sin(p.x*4.7-f);
      float s=smoothstep(r+.003,r-.003,y);float side=smoothstep(-.12,.2,cos(p.x*(2.2+f*.5)+f*2.1+T*.05*(f+1.))+.25*fbm(vec2(p.x*7.,y*30.)));
      vec3 d=mix(vec3(.42,.17,.12),vec3(.95,.56,.28),side)*(1.05-f*.08);d+=.05*sin(y*420.+p.x*40.+fbm(p*9.)*9.)*side;c=mix(c,d,s);}`],
  sea: [540, 960, `
    float hz=.6;vec3 sky=mix(vec3(1.,.67,.42),vec3(.16,.27,.45),smoothstep(hz,1.,u.y));float sun=length(p-vec2(0.,.2));sky+=vec3(1.,.55,.25)*exp(-sun*5.)*.9;sky=mix(sky,vec3(1.,.95,.8),smoothstep(.075,.07,sun));
    float d=(hz-u.y);float z=1./(d+.02);float w=fbm(vec2(p.x*z*1.6,z*2.2+T*1.1))+.5*fbm(vec2(p.x*z*4.,z*6.-T*1.6));
    vec3 sea=mix(vec3(.05,.16,.24),vec3(.12,.36,.42),w*.8);float gl=smoothstep(.72,1.05,w+exp(-abs(p.x)*(5.+d*4.))*.55);sea+=vec3(1.,.66,.36)*gl*(1.-d);
    c=u.y>hz?sky:mix(sea,sky,smoothstep(.02,0.,d)*.7);`],
  peaks: [960, 540, `
    c=mix(vec3(.93,.83,.76),vec3(.35,.52,.68),u.y);
    for(int i=0;i<6;i++){float f=float(i);float x=p.x*(1.+f*.25)+f*9.3+T*.03*(f+1.);float r=.76-f*.125+(fbm(vec2(x*1.7,f*3.))-.5)*(.5-f*.03);
      vec3 m=mix(vec3(.6,.7,.78),vec3(.05,.14,.16),f/5.);float sn=smoothstep(.62,.8,u.y+fbm(vec2(x*9.,u.y*14.))*.12)*step(f,2.);m=mix(m,vec3(.97,.95,.94),sn*.85);
      m=mix(m,vec3(.9,.84,.8),smoothstep(r,r-.3,u.y)*(.6-f*.09));c=mix(c,m,smoothstep(r+.002,r-.002,u.y));}`],
  night: [540, 960, `
    c=mix(vec3(.05,.05,.11),vec3(.2,.1,.22),u.y);
    for(int i=0;i<4;i++){float f=float(i);vec2 q=vec2(p.x*(7.-f*1.3)+f*3.7,u.y);float id=floor(q.x);float hgt=.86-f*.17+(h1(id+f*17.)-.5)*.3;
      if(u.y<hgt){vec2 g=vec2(fract(q.x)*5.,u.y*(74.-f*11.));vec2 gi=floor(g);float on=step(.62,h2(gi+id*7.+f*31.+floor(T*.25+h2(gi)*9.)*.013));
        vec2 gf=fract(g);float win=step(.2,gf.x)*step(gf.x,.8)*step(.25,gf.y)*step(gf.y,.75)*step(.5,g.x)*step(g.x,4.6);
        vec3 lit=mix(vec3(1.,.72,.36),vec3(.55,.8,1.),step(.86,h2(gi*1.7+id)));c=mix(vec3(.045,.05,.085)*(1.7-f*.3),lit,win*on*.9);}}
    float road=smoothstep(.15,0.,u.y);c=mix(c,vec3(.04),road);c+=vec3(1.,.25,.12)*road*exp(-60.*abs(fract(p.x*3.-T*.35)-.5))*.0+vec3(1.,.7,.35)*exp(-abs(u.y-.07-.02*sin(p.x*3.))*90.)*(.6+.4*sin(p.x*18.+T*5.));`],
  coffee: [720, 720, `
    float r=length(p);float a=atan(p.y,p.x);c=mix(vec3(.72,.56,.42),vec3(.6,.43,.3),fbm(vec2(p.x*1.6,p.y*26.)));
    vec2 sh=p-vec2(.05,-.07);c*=mix(.45,1.,smoothstep(.36,.52,length(sh)));
    c=mix(c,vec3(.95,.93,.89)*(1.-.25*smoothstep(.36,.44,r)),smoothstep(.442,.436,r));c=mix(c,vec3(.84,.81,.77),smoothstep(.335,.33,r));
    if(r<.31){float s=a+7.*r-T*.5+1.7*fbm(p*6.+T*.05);float m=smoothstep(-.1,.5,sin(s*2.)*.6+fbm(p*9.+vec2(cos(s),sin(s)))-.35);c=mix(vec3(.26,.13,.07),vec3(.93,.78,.58),m*(1.-r*1.4));c+=.12*smoothstep(.1,0.,length(p-vec2(-.12,.16)));}`],
  aurora: [960, 540, `
    c=mix(vec3(.02,.06,.1),vec3(.03,.04,.12),u.y);c+=step(.9975,h2(floor(gl_FragCoord.xy/2.)))*vec3(.8)*step(.25,u.y);
    for(int i=0;i<3;i++){float f=float(i);float x=p.x*1.5+f*1.9;float y0=.42+.12*f+.13*sin(x*1.6+T*.25+f)+.12*fbm(vec2(x*2.,T*.1+f));float d=u.y-y0;
      float cur=smoothstep(0.,.03,d)*exp(-d*(5.5-f));cur*=.55+.6*fbm(vec2(x*13.+T*.3,f));c+=mix(vec3(.1,.95,.55),vec3(.5,.25,.9),clamp(d*2.6,0.,1.))*cur*.75;}
    float r=.2+.12*fbm(vec2(p.x*2.6+3.,1.));c=mix(c,vec3(.01,.025,.035),smoothstep(r+.003,r-.003,u.y));`],
  pool: [540, 960, `
    vec2 q=p*3.2;q+=.12*vec2(sin(q.y*3.+T),cos(q.x*3.-T*1.1));vec2 g=abs(fract(q*1.6)-.5);float gr=smoothstep(.47,.49,max(g.x,g.y));
    c=mix(vec3(.1,.62,.72),vec3(.55,.86,.88),gr*.55);float k=0.;for(int i=0;i<3;i++){float f=float(i);vec2 v=q*(1.1+f*.5)+vec2(T*.3,-T*.22)*(f+1.);k+=pow(1.-abs(2.*fbm(v)-1.),9.);}c+=vec3(.75,1.,.95)*k*.42;
    float e=p.x*.9+p.y*.5+.62;c=mix(vec3(.93,.87,.78)*(.92+.12*fbm(p*30.)),c,smoothstep(-.004,.004,e-.02));c=mix(c,vec3(.98),smoothstep(.022,.018,abs(e-.0)));c*=mix(1.,.72,smoothstep(.02,.09,e)*smoothstep(.17,.09,e));`],
  stairs: [540, 960, `
    float s=.115;float k=(u.y+p.x*.62)/s;float i=floor(k);float f=fract(k);vec3 wall=vec3(.89,.44,.3);vec3 lit=vec3(.99,.72,.52);
    c=mix(vec3(.55,.2,.17),lit,smoothstep(.36,.34,f));c=mix(c,wall,smoothstep(.36,.38,f));c*=1.-.05*mod(i,2.);
    float sw=p.x*1.1-u.y*.9+.32+.07*sin(T*.4);c*=mix(.5,1.,smoothstep(-.01,.01,sw+.02*step(.36,f)));c=mix(c,vec3(.3,.52,.68)*(1.02-.2*u.y),smoothstep(.0,.004,u.y+p.x*.62-1.02));c*=.97+.06*fbm(p*60.);`],
  field: [960, 540, `
    c=mix(vec3(.98,.83,.62),vec3(.5,.7,.82),smoothstep(.5,1.,u.y));float hill=.56+.04*sin(p.x*2.+1.);c=mix(c,vec3(.32,.46,.36),smoothstep(hill+.03,hill+.026,u.y+.02*fbm(p*20.)));
    for(int i=0;i<26;i++){float f=float(i);float d=f/26.;float y=.52-pow(d,1.6)*.62;float sc=mix(60.,7.,d);vec2 q=vec2(p.x*sc+f*3.3+sin(T*.9+f*.4+p.x*3.)*.14*d*2.,(u.y-y)*sc);
      c=mix(c,mix(vec3(.26,.4,.24),vec3(.13,.28,.14),d),smoothstep(.02,-.05,u.y-y)*.55);vec2 id=vec2(floor(q.x),f);vec2 g=vec2(fract(q.x)-.5+(h2(id)-.5)*.4,q.y-(h2(id+3.)-.5)*.7);
      float fl=smoothstep(.3,.24,length(g*vec2(1.,1.25))+.05*sin(atan(g.y,g.x)*5.));vec3 col=mix(vec3(.88,.16,.13),vec3(.99,.55,.2),h2(id+9.));col*=.65+.5*smoothstep(-.3,.3,g.y);c=mix(c,col,fl*step(.34,h2(id+5.)));}`],
  ink: [540, 960, `
    vec2 q=p*1.5+vec2(0.,-T*.12);float a=fbm(q+vec2(fbm(q*1.3+T*.1),fbm(q*1.4-T*.13))*1.8);float b=fbm(q*1.9+a*2.4);c=vec3(.95,.93,.9);
    c=mix(c,vec3(.13,.2,.52),smoothstep(.38,.72,a));c=mix(c,vec3(.93,.36,.3),smoothstep(.45,.78,b)*smoothstep(.3,.65,a));c+=.1*(b-.4);`],
  snow: [540, 960, `
    c=mix(vec3(.86,.9,.93),vec3(.45,.56,.68),u.y);
    for(int i=0;i<5;i++){float f=float(i);float n=9.-f*1.5;float x=p.x*n+f*4.7;float id=floor(x);float hh=(.3+.22*h1(id+f*9.))*(.75+f*.12);float base=.42-f*.09;float t=(u.y-base)/hh;float fx=abs(fract(x)-.5);
      float w=(1.-t)*.46*(.62+.38*fract(-t*6.5+.02));float tr=step(0.,t)*step(t,1.)*smoothstep(w+.02,w-.02,fx);vec3 g=mix(vec3(.6,.69,.75),vec3(.07,.17,.18),f/4.);g=mix(g,vec3(.95),smoothstep(.55,.9,fract(-t*6.5+.02))*.5);
      c=mix(c,g,tr);c=mix(c,mix(vec3(.88,.91,.94),vec3(.97),f/4.),smoothstep(base+.012,base,u.y+.02*sin(p.x*4.+f)));}
    for(int i=0;i<4;i++){float f=float(i)+1.;vec2 q=p*(4.+f*3.)+vec2(sin(T*.5+f)*.5,T*(.9+.2*f));vec2 id=floor(q);vec2 g=fract(q)-.5+(vec2(h2(id),h2(id+7.))-.5)*.6;c=mix(c,vec3(1.),smoothstep(.09,.03,length(g))*.85);}`],
  lamp: [540, 960, `
    float v=0.;for(int i=0;i<9;i++){float f=float(i);vec2 o=vec2(.2*sin(f*2.4+T*.3*(1.+h1(f))),mod(h1(f+3.)*1.9+T*(.05+.06*h1(f+1.)),1.9)-.95);v+=(.012+.018*h1(f+5.))/dot(p-o,p-o);}
    vec3 bg=mix(vec3(.3,.05,.22),vec3(.07,.03,.16),u.y);c=mix(bg,mix(vec3(1.,.35,.2),vec3(1.,.78,.32),1.-u.y),smoothstep(.95,1.12,v));c+=vec3(1.,.4,.2)*.12*min(v,1.);c*=.75+.35*smoothstep(1.,1.7,v);`],
  leaf: [720, 720, `
    vec2 q=mat2(.82,-.57,.57,.82)*p;float e=abs(q.y)-.36*sqrt(max(0.,1.-pow(abs(q.x)/.72,1.7)));c=mix(vec3(.9,.85,.76),vec3(.8,.73,.62),fbm(p*2.5));c*=mix(.55,1.,smoothstep(-.02,.1,e+.04*q.x+.02));
    float ve=abs(fract(q.x*7.-abs(q.y)*5.)-.5);vec3 g=mix(vec3(.05,.3,.2),vec3(.24,.55,.3),.5+.5*sin(q.x*3.+q.y*5.+T*.4));g*=.8+.3*smoothstep(0.,.3,ve);g=mix(g,vec3(.62,.8,.5),smoothstep(.055,.02,ve)*.7+smoothstep(.013,.006,abs(q.y)));
    c=mix(c,g,smoothstep(.004,-.004,e));vec2 d=(p-vec2(.08,.1))*11.;vec2 id=floor(d);vec2 f=fract(d)-.5;float dr=smoothstep(.26*h2(id),.2*h2(id),length(f))*step(.7,h2(id+2.));c=mix(c,c*1.25+.1*smoothstep(.1,-.1,f.x+f.y),dr*step(e,-.01));`],
  disc: [540, 960, `
    float r=length(p);c=mix(vec3(.12,.1,.1),vec3(.24,.14,.1),u.y);c+=vec3(.9,.45,.15)*.2*exp(-length(p-vec2(.3,.6))*2.);
    if(r<.47){float a=atan(p.y,p.x);c=vec3(.035)+.035*sin(r*520.);c+=vec3(.55,.45,.36)*pow(abs(cos(a+.6)),18.)*.5+vec3(.4)*pow(abs(cos(a-1.1)),40.)*.25;
      if(r<.17){float s=a-T*3.;c=mix(vec3(.89,.66,.24),vec3(.09,.29,.23),step(0.,sin(s*3.)));c=mix(c,vec3(.96,.94,.88),smoothstep(.075,.072,r));c=mix(c,vec3(.1),smoothstep(.012,.01,r));}}
    vec2 q=p-vec2(.36,.5);float arm=abs(q.x*.86+q.y*.32+.045);if(q.y<.0&&q.y>-.56)c=mix(c,vec3(.82,.8,.78),smoothstep(.014,.01,arm));c=mix(c,vec3(.7,.68,.66),smoothstep(.06,.056,length(q)));`]
};

const fragment = (body) => `${COMMON}void main(){vec2 u=gl_FragCoord.xy/R;vec2 p=(gl_FragCoord.xy-.5*R)/min(R.x,R.y);vec3 c=vec3(0.);${body} gl_FragColor=vec4(fin(c,u),1.);}`;

async function main() {
  const at = process.argv.findIndex((a) => a.endsWith('demo-clips.cjs'));
  const [out, seconds = '6', only = ''] = process.argv.slice(at + 1);
  const names = only ? only.split(',') : Object.keys(SCENES);
  fs.mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<canvas></canvas>');
  for (const name of names) {
    const [w, h, body] = SCENES[name];
    const problem = await win.webContents.executeJavaScript(`(() => {
      const cv = document.querySelector('canvas'); cv.width=${w}; cv.height=${h};
      const old = cv.cloneNode(); cv.replaceWith(old); const gl = old.getContext('webgl',{preserveDrawingBuffer:true});
      const mk=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x;};
      try{const pr=gl.createProgram();gl.attachShader(pr,mk(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(pr,mk(gl.FRAGMENT_SHADER,${JSON.stringify(fragment(body))}));gl.linkProgram(pr);gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(pr,0,'a');gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      gl.viewport(0,0,${w},${h});gl.uniform2f(gl.getUniformLocation(pr,'R'),${w},${h});const t=gl.getUniformLocation(pr,'T');
      window.shot=(s)=>{gl.uniform1f(t,s);gl.drawArrays(gl.TRIANGLES,0,3);return old.toDataURL('image/jpeg',.93).slice(23);};return '';}catch(e){return e.message;}
    })()`);
    if (problem) {
      console.error(name, problem);
      process.exitCode = 1;
      continue;
    }
    const file = path.join(out, `${name}.mp4`);
    const enc = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '24', '-c:v', 'mjpeg', '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '32k', '-movflags', '+faststart', '--', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok) => enc.once('close', ok));
    for (let i = 0; i < Number(seconds) * 24; i += 1) {
      const jpeg = Buffer.from(await win.webContents.executeJavaScript(`shot(${(i / 24 + 3).toFixed(4)})`), 'base64');
      if (i === 24) fs.writeFileSync(path.join(out, `${name}.jpg`), jpeg);
      if (!enc.stdin.write(jpeg)) await new Promise((ok) => enc.stdin.once('drain', ok));
    }
    enc.stdin.end();
    await done;
    console.log(name, w, h, fs.statSync(file).size);
  }
  app.quit();
}

app.whenReady().then(main).catch((e) => {
  console.error(e);
  app.exit(1);
});
