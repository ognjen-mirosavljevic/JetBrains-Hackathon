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

const airPalette = /* glsl */ `
  vec3 airColor(float temperature) {
    vec3 magenta = vec3(0.82, 0.012, 0.19);
    vec3 orange = vec3(1.0, 0.16, 0.012);
    vec3 gold = vec3(1.0, 0.68, 0.065);
    vec3 ember = mix(magenta, orange, smoothstep(0.23, 0.60, temperature));
    return mix(ember, gold, smoothstep(0.61, 0.96, temperature));
  }
`

const airParticles = /* glsl */ `
  float airSpeck(vec2 p, float radius) {
    float seed = hash(floor(p));
    vec2 offset = fract(seed * vec2(12.71, 93.17)) - 0.5;
    float distanceToCore = length(fract(p) - 0.5 - offset * 0.23);
    float size = radius * mix(0.56, 1.2, seed);
    vec2 footprint = fwidth(p);
    float pixel = max(footprint.x, footprint.y);
    float feather = max(0.025, pixel * 0.56);
    float core = 1.0 - smoothstep(max(0.0, size - feather), size + feather, distanceToCore);
    // Fade under-resolved particles before they turn into flashing specks in distant views.
    return core * mix(0.42, 1.0, seed) * (1.0 - smoothstep(0.30, 0.72, pixel));
  }
`

export function createRockMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.95, flatShading: true, side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRock;\n${noise}\n${airPalette}\n${airParticles}`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        float erosion = noise2d(vRock.xz * 0.12);
        float layer = vRock.y + erosion * 3.0 + sin(vRock.z * 0.047 + vRock.x * 0.13) * 2.1;
        float strata = sin(layer * 0.47);
        float deposit = noise2d(vec2(vRock.z * 0.057 + vRock.x * 0.06, layer * 0.19));
        float vein = smoothstep(0.16, 0.87, strata + deposit * 0.47);
        float shore = smoothstep(-3.8, 1.3, vRock.y);
        vec3 mineral = airColor(0.22 + deposit * 0.66 + strata * 0.10);
        vec3 basalt = mix(vec3(0.024, 0.006, 0.021), vec3(0.083, 0.018, 0.039), erosion);
        diffuseColor.rgb = basalt + mineral * (0.042 + 0.084 * vein);

        // Project across the walls and upper shelves using world coordinates shared by all chunks.
        vec2 grain = vec2(vRock.z + vRock.x * 0.29, vRock.y + vRock.x * 0.50);
        float flecks = airSpeck(grain * 1.34, 0.30) + airSpeck(grain * 2.48 + 13.7, 0.19) * 0.32;
        vec3 mineralGlow = mineral * (vein * 0.039 + flecks * mix(0.08, 0.84, vein)) * mix(0.30, 1.0, shore);
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += mineralGlow;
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
      .replace('#include <common>', `#include <common>\n${varyings}\nuniform float uTime;\n${noise}\n${airPalette}`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec2 p = vRiver.xz;
        float edge = min(vShore.x, vShore.y);
        float current = noise2d(vec2(p.x * 0.56, p.y * 0.18 - uTime * 0.55));
        float flow = noise2d(vec2(p.x * 0.11, p.y * 0.04 - uTime * 0.12));
        float ripples = sin(p.y * 1.68 + p.x * 0.45 + current * 4.2 - uTime * 2.1);
        float shallows = 1.0 - smoothstep(0.0, 10.0, edge + current * 1.4);
        vec3 deep = vec3(0.021, 0.011, 0.044);
        vec3 shallow = vec3(0.135, 0.027, 0.083);
        vec3 water = mix(deep, shallow, shallows * 0.68 + current * 0.10 + flow * 0.16);
        float reflection = pow(1.0 - abs(normalize(cameraPosition - vRiver).y), 5.0);
        water += vec3(0.056, 0.016, 0.060) * reflection;
        float sparkle = smoothstep(0.79, 1.0, ripples) * smoothstep(0.40, 0.86, current);
        float foam = 1.0 - smoothstep(0.17, 0.50, abs(edge - 1.8 + sin(p.y * 0.68 - uTime) * 0.31));
        vec3 foamTint = airColor(0.24 + flow * 0.68);
        water += foamTint * (sparkle * 0.17 + foam * (0.06 + current * 0.13)) * (0.45 + shallows * 0.55);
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
      ${airPalette}
      ${airParticles}
      void main() {
        vec3 d = normalize(vSky);
        float horizonGlow = exp(-abs(d.y + 0.043) * 6.8);
        vec3 sky = vec3(0.006, 0.003, 0.014) + vec3(0.077, 0.019, 0.042) * horizonGlow;
        vec2 plane = vec2(d.x * 3.0 + d.z * 0.6, d.y * 2.6 + d.z * 0.36);
        float turbulence = noise2d(plane * 2.7);
        float swirl = d.y + sin(d.x * 5.4 - d.z * 1.3) * 0.17 + (turbulence - 0.5) * 0.28;
        float trail = 1.0 - smoothstep(0.025, 0.17, abs(swirl - 0.31));
        float filament = 1.0 - smoothstep(0.013, 0.076, abs(swirl - 0.47 + turbulence * 0.10));
        float density = smoothstep(0.23, 0.78, turbulence)
          * smoothstep(0.025, 0.22, d.y + abs(d.x) * 0.20);
        float cloud = (trail + filament * 0.65) * density;
        vec3 cloudColor = airColor(0.14 + turbulence * 0.36 + trail * 0.37 + sin(d.x * 9.0 + d.y * 6.4) * 0.11);
        vec2 drift = plane + vec2(sin(plane.y * 12.0), sin(plane.x * 15.0)) * 0.027;
        float dust = airSpeck(drift * 30.0, 0.29) + airSpeck(drift * 53.0 + 7.4, 0.21) * 0.36;
        sky += cloudColor * (cloud * 0.12 + dust * (0.004 + cloud * 1.05));
        sky += vec3(0.040, 0.007, 0.020) * horizonGlow * (0.5 + d.x * 0.5);
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
}
