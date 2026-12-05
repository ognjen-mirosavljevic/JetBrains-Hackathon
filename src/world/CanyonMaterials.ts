import { BackSide, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial } from 'three'

const noise = /* glsl */ `
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

export function createRockMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.95, flatShading: true, side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRock;\n${noise}`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        float erosion = noise2d(vRock.xz * 0.12);
        float height = vRock.y + erosion * 1.15 + sin(vRock.z * 0.049 + vRock.x * 0.11) * 0.66;
        float bands = smoothstep(-0.55, 0.8, sin(height * 0.72) + sin(height * 1.9) * 0.4);
        float seams = smoothstep(0.72, 1.0, sin(height * 4.1));
        float grain = noise2d(vec2(vRock.x * 1.61 + vRock.y * 2.0, vRock.z * 1.83));
        vec3 clay = vec3(0.36, 0.106, 0.063);
        vec3 sandstone = vec3(0.69, 0.354, 0.182);
        vec3 stone = mix(clay, sandstone, bands * 0.67 + smoothstep(11.0, 36.0, height) * 0.26);
        vec3 gravel = vec3(0.35, 0.213, 0.115);
        stone = mix(gravel, stone, smoothstep(-4.5, -0.6, vRock.y));
        diffuseColor.rgb = stone * (0.78 + 0.17 * erosion + 0.17 * grain - 0.13 * seams);
      `)
  }
  return material
}

export function createRiverMaterial(time: { value: number }): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    const varyings = 'varying vec3 vRiver;\nvarying vec2 vShore;'
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRiver = position;\nvShore = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}\nuniform float uTime;\n${noise}`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec2 p = vRiver.xz;
        float edge = min(vShore.x, vShore.y);
        float current = noise2d(vec2(p.x * 0.56, p.y * 0.18 - uTime * 0.55));
        float flow = noise2d(vec2(p.x * 0.11, p.y * 0.04 - uTime * 0.12));
        float ripples = sin(p.y * 1.68 + p.x * 0.45 + current * 4.2 - uTime * 2.1);
        float shallows = 1.0 - smoothstep(0.0, 10.0, edge + current * 1.4);
        vec3 deep = vec3(0.016, 0.225, 0.262);
        vec3 shallow = vec3(0.08, 0.49, 0.37);
        vec3 water = mix(deep, shallow, shallows * 0.78 + current * 0.10 + flow * 0.10);
        float reflection = pow(1.0 - abs(normalize(cameraPosition - vRiver).y), 5.0);
        water = mix(water, vec3(0.32, 0.56, 0.61), reflection * 0.39);
        float sparkle = smoothstep(0.79, 1.0, ripples) * smoothstep(0.40, 0.86, current);
        float foam = 1.0 - smoothstep(0.17, 0.50, abs(edge - 1.8 + sin(p.y * 0.68 - uTime) * 0.31));
        water += vec3(0.38, 0.53, 0.48) * (sparkle * 0.29 + foam * (0.19 + current * 0.47));
        water *= mix(0.76, 1.0, smoothstep(0.8, 13.0, vShore.x));
        diffuseColor.rgb = water;
      `)
  }
  return material
}

export function createSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vSky;
      void main() {
        vSky = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSky;
      ${noise}
      void main() {
        vec3 d = normalize(vSky);
        float altitude = max(0.0, d.y);
        vec3 horizon = vec3(0.65, 0.77, 0.80);
        vec3 zenith = vec3(0.074, 0.36, 0.52);
        vec3 sky = mix(horizon, zenith, smoothstep(-0.07, 0.72, pow(altitude, 0.65)));
        vec3 sun = normalize(vec3(-0.43, 0.27, -0.89));
        float light = max(dot(d, sun), 0.0);
        sky = mix(sky, vec3(1.0, 0.78, 0.49), pow(light, 12.0) * 0.53);
        sky += vec3(0.26, 0.22, 0.13) * pow(light, 88.0);
        vec2 cloudPlane = d.xz / (altitude + 0.13);
        float vapour = noise2d(cloudPlane * vec2(2.9, 4.0)) * 0.76 + noise2d(cloudPlane * 8.1) * 0.24;
        float cloud = smoothstep(0.54, 0.79, vapour) * smoothstep(0.02, 0.21, altitude);
        sky = mix(sky, vec3(0.96, 0.93, 0.85), cloud * 0.74);
        sky = mix(sky, vec3(1.0, 0.98, 0.88), smoothstep(0.9991, 0.99974, light));
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
}
