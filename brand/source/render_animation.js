// Capture animation.html frame by frame and encode MP4s with ffmpeg.
//   node render_animation.js ../animation [fps] [light|navy|satellite]
// Writes square (1080x1080) and vertical (1080x1920) MP4s and a square GIF preview.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

(async () => {
  const out = path.resolve(process.argv[2] || '../animation');
  const fps = parseInt(process.argv[3] || '30', 10);
  const theme = process.argv[4] || 'light';
  const html = theme === 'light' ? 'animation.html' : `animation-${theme}.html`;
  const suffix = theme === 'light' ? '' : `-${theme}`;
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [fmt, w, h] of [['square', 1080, 1080], ['vertical', 1080, 1920]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto('file://' + path.resolve(__dirname, html) + '#' + fmt);
    await page.evaluate(() => document.fonts.ready);
    const dur = await page.evaluate(() => window.DURATION);
    const frames = fs.mkdtempSync(path.join(os.tmpdir(), `hrt-${fmt}-`));
    const n = Math.round(dur * fps);
    for (let i = 0; i < n; i++) {
      await page.evaluate(t => window.render(t), i / fps);
      await page.screenshot({ path: path.join(frames, `f${String(i).padStart(4, '0')}.png`) });
    }
    const mp4 = path.join(out, `hengtai-raytech-logo-animation-${fmt}${suffix}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(frames, 'f%04d.png'),
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'slow', '-movflags', '+faststart', mp4]);
    if (fmt === 'square') {
      const gif = path.join(out, `hengtai-raytech-logo-animation-square${suffix}-preview.gif`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(frames, 'f%04d.png'),
        '-vf', 'fps=20,scale=540:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', '-loop', '0', gif]);
      // keyframe stills for review
      for (const t of [0.5, 1.0, 1.8, 2.6, 3.3, 4.8]) {
        await page.evaluate(t => window.render(t), t);
        await page.screenshot({ path: path.join(frames, `still-${t}.png`) });
      }
      console.log('stills', frames);
    }
    fs.readdirSync(frames).filter(f => f.startsWith('f')).forEach(f => fs.unlinkSync(path.join(frames, f)));
    console.log('wrote', mp4);
    await page.close();
  }
  await browser.close();
})();
