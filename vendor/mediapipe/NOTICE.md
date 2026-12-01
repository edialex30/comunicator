# MediaPipe (inclus local)

- Biblioteca: `@mediapipe/tasks-vision` versiunea 1.2.3 (npm), licență Apache 2.0 —
  https://github.com/google-ai-edge/mediapipe
- Fișiere copiate nemodificate: `vision_bundle.mjs`, `wasm/vision_wasm_internal.js`,
  `wasm/vision_wasm_internal.wasm`.
- Modelul: `models/face_landmarker.task` (float16, versiunea 1), licență Apache 2.0.

Biblioteca conține o funcție care trimite la Google statistici de performanță
(`odml.pa.googleapis.com`). În această aplicație trimiterea e blocată de două ori:
de `js/netguard.js` și de regula Content-Security-Policy din `index.html`.
Nicio imagine și nicio dată despre utilizator nu părăsește dispozitivul.
