// Draws submission/cover.png (3:2) with the project's own colours.
import { chromium } from "playwright-core";
const zone = (x, y, color) => Array.from({ length: 9 }, (_, i) => `<rect x="${x + (i % 3) * 62}" y="${y + Math.floor(i / 3) * 62}" width="62" height="62" fill="${color}" fill-opacity=".3" stroke="${color}" stroke-width="2.5"/>`).join("");
const lines = Array.from({ length: 14 }, (_, i) => `<path d="M${i * 62} 0V620M0 ${i * 62}H740" stroke="#b5a990" stroke-opacity=".55"/>`).join("");
const html = `<body style="margin:0;width:1500px;height:1000px;background:#f5f0e4;color:#1a211b;font-family:Georgia,serif;position:relative;overflow:hidden">
<div style="position:absolute;left:84px;top:96px;width:1330px"><div style="font-weight:700;font-size:118px;line-height:1;color:#1f4531">Before You Spray</div>
<div style="font-weight:600;font-size:47px;margin-top:26px;color:#9a6212">Ask the beekeepers. Without asking where the bees are.</div></div>
<svg viewBox="0 0 744 560" style="position:absolute;left:84px;top:366px;width:744px;height:560px;background:#fffdf7;border:2px solid #c5baa4">${lines}
${zone(124, 124, "#264e3d")}${zone(186, 62, "#8a5210")}${zone(496, 186, "#7a3b24")}
<rect x="186" y="124" width="62" height="62" fill="#1f4531" fill-opacity=".75" stroke="#1f4531" stroke-width="5"/>
<g font-family="system-ui,sans-serif" font-weight="700" font-size="29" stroke="#fffdf7" stroke-width="7" paint-order="stroke"><text x="386" y="100" fill="#8a5210">Ada</text><text x="160" y="348" fill="#264e3d">Tomas</text><text x="558" y="410" fill="#7a3b24">June</text><text x="24" y="108" fill="#1f4531" font-size="26">Your field</text></g></svg>
<div style="position:absolute;left:884px;top:366px;width:530px;font-family:system-ui,sans-serif">
<div style="background:#f8e5e2;border:3px solid #7f291d;padding:20px 26px;font-size:31px;line-height:1.35"><b>14:00</b> No common time.</div>
<div style="font-size:31px;padding:26px 28px;line-height:1.4">“Ada, can you make an exception?”</div>
<div style="background:#e3eee5;border:3px solid #1f4531;padding:22px 26px"><div style="font-size:62px;font-weight:700;line-height:1.05">04:00–05:43</div><div style="font-size:29px;line-height:1.35;margin-top:10px">Before sunrise, while the bees are still inside.</div></div>
<div style="font-size:27px;line-height:1.45;margin-top:30px;color:#4e564a">Four websites, four owners.<br>The exact spot of a hive is on none of them.</div></div></body>`;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/run/current-system/sw/bin/google-chrome-stable" });
const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
await p.setContent(html);
await p.screenshot({ path: "submission/cover.png" });
await b.close();
