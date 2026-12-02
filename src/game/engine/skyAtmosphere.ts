/**
 * Módulo de cielo atmosférico procedural e iluminación basada en imagen (IBL) del cielo.
 *
 * Lógica y propósito:
 * - Renderiza un domo celeste procedural con gradiente cenital/horizonte, disco solar, halo de dispersión
 *   y nubes suaves en movimiento sin dependencias de texturas externas.
 * - Genera un `scene.environment` cúbico (PMREM) directamente desde esa cúpula celeste y un rebote
 *   cálido de suelo para que el acero de la Glock 18, el AK-47, los vehículos y los contenedores
 *   reflejen y reaccionen dinámicamente a la luz azul del cielo y al brillo cálido del sol.
 */

import * as THREE from 'three';

export interface SkyAtmosphereHandle {
  skyMesh: THREE.Mesh;
  update: (dt: number) => void;
  dispose: () => void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    v += 0.50 * noise2d(p);
    v += 0.26 * noise2d(p * 2.13 + vec2(4.1, 1.7));
    v += 0.15 * noise2d(p * 4.31 + vec2(8.3, 5.2));
    v += 0.09 * noise2d(p * 8.47 + vec2(2.7, 9.1));
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    // Paleta atmosférica de tarde despejada con bruma cálida urbana en el horizonte
    vec3 zenithColor = vec3(0.11, 0.30, 0.58);
    vec3 midSkyColor = vec3(0.32, 0.55, 0.80);
    vec3 horizonColor = vec3(0.84, 0.74, 0.62);
    vec3 groundColor = vec3(0.24, 0.20, 0.17);

    float upperT = clamp(pow(max(y, 0.0), 0.55), 0.0, 1.0);
    vec3 sky = mix(horizonColor, midSkyColor, smoothstep(0.0, 0.35, upperT));
    sky = mix(sky, zenithColor, smoothstep(0.28, 1.0, upperT));

    // Transición suave bajo la línea del horizonte para reflejos IBL en acero y carrocerías
    float belowT = smoothstep(0.0, -0.25, y);
    sky = mix(sky, groundColor, belowT);

    // Dispersión cálida solar y disco solar nítido
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunHalo = pow(sunDot, 7.0) * 0.42 + pow(sunDot, 48.0) * 0.55;
    float sunDisc = smoothstep(0.9985, 0.9996, sunDot);
    sky += vec3(1.0, 0.82, 0.56) * sunHalo;
    sky += vec3(1.4, 1.25, 0.98) * sunDisc;

    // Nubes estratificadas nítidas sobre el horizonte
    if (y > 0.03) {
      vec2 cloudUv = dir.xz / (y + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.003);
      float n = fbmClouds(cloudUv);
      float cloudMask = smoothstep(0.49, 0.77, n) * smoothstep(0.03, 0.22, y);
      vec3 cloudBase = mix(vec3(0.72, 0.77, 0.84), vec3(0.99, 0.93, 0.85), 0.52 + 0.48 * pow(sunDot, 3.0));
      sky = mix(sky, cloudBase, cloudMask * 0.68);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

function createSkyShaderMaterial(sunDirection: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uTime: { value: 0 },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Crea el domo de cielo visible y genera el mapa de entorno PBR (PMREM) desde ese mismo cielo
 * para que armas, vehículos y metales reflejen la luz celeste y solar real de la escena.
 */
export function createSkyAtmosphere(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  sunPosition: THREE.Vector3
): SkyAtmosphereHandle {
  const sunDir = sunPosition.clone().normalize();
  const skyGeo = new THREE.SphereGeometry(185, 24, 16);
  const skyMat = createSkyShaderMaterial(sunDir);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'SkyAtmosphereDome';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // Escena offscreen para hornear el cubemap PBR directamente desde nuestro cielo + suelo
  const envScene = new THREE.Scene();
  const envSkyGeo = new THREE.SphereGeometry(40, 20, 14);
  const envSkyMat = createSkyShaderMaterial(sunDir);
  const envSkyMesh = new THREE.Mesh(envSkyGeo, envSkyMat);
  envScene.add(envSkyMesh);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromScene(envScene, 0.025);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.92;

  envSkyGeo.dispose();
  envSkyMat.dispose();
  pmrem.dispose();

  return {
    skyMesh,
    update: (dt: number) => {
      skyMat.uniforms.uTime.value += dt;
    },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      envRT.dispose();
    },
  };
}
