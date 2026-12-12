// With the Vite dev server running, use node scripts/render-portraits.mjs to
// refresh the UI portraits without creating extra WebGL contexts on visitors' devices.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.route("**/portraits", route => route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("http://127.0.0.1:5173/portraits");
  const images = await page.evaluate(async () => {
    const THREE = await import("/@id/three");
    const { buildPerson } = await import("/src/people.ts");
    const { buildMascot } = await import("/src/mascot.ts");
    const { RESIDENTS } = await import("/src/residents.ts");
    const { MARKET_MISSIONS } = await import("/src/games.ts");
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight("#fff4df", 3.1);
    sun.position.set(-3, 4, 3);
    scene.add(sun, new THREE.HemisphereLight("#fcf4e5", "#b6a084", 2.5));
    const images = {};
    const capture = name => {
      images[name] = renderer.domElement.toDataURL("image/webp", .96).split(",")[1];
    };

    const mascot = new THREE.Group();
    buildMascot(mascot);
    scene.add(mascot);
    renderer.setSize(336, 384);
    const camera = new THREE.OrthographicCamera(-1.61, 1.61, 1.84, -1.84, .1, 12);
    camera.position.set(.07, 1.66, 6);
    renderer.render(scene, camera);
    capture("mascot");
    scene.remove(mascot);

    // Each resident gets a strip of expressions, with the same crop for every pose.
    renderer.setScissorTest(true);
    for (const { id, word, color } of [...RESIDENTS, ...MARKET_MISSIONS]) {
      const moods = id ? ["idle", "happy", "puzzled", "cheer"] : ["idle"];
      const w = 174, h = 198;
      renderer.setSize(w * moods.length, h);
      for (const [i, mood] of moods.entries()) {
        const group = new THREE.Group();
        buildPerson(group, id ?? word, color, mood).update(0, 1, mood === "cheer");
        const scale = group.getObjectByName("figure").scale.y;
        const half = .525 * scale;
        const portrait = new THREE.OrthographicCamera(-half * w / h, half * w / h, half, -half, .1, 12);
        portrait.position.set(0, 1.83 * scale, 6);
        scene.add(group);
        renderer.setViewport(i * w, 0, w, h);
        renderer.setScissor(i * w, 0, w, h);
        renderer.render(scene, portrait);
        scene.remove(group);
      }
      capture(id ?? word);
    }
    renderer.dispose();
    return images;
  });
  await mkdir("public/portraits", { recursive: true });
  for (const [name, image] of Object.entries(images)) {
    await writeFile(`public/portraits/${name}.webp`, Buffer.from(image, "base64"));
  }
} finally {
  await browser.close();
}
