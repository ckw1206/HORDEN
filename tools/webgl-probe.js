const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent('<canvas id="c" width="320" height="240"></canvas>');
  const r = await p.evaluate(() => {
    const c = document.getElementById('c');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { webgl: false };
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    return { webgl: true, version: gl.getParameter(gl.VERSION),
             renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown' };
  });
  console.log(JSON.stringify(r, null, 2));
  await b.close();
})();
