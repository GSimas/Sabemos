/**
 * O desenho do papel de parede do Cristal, em texto: o app (`PapelDeParede.tsx`) e o painel /admin, montado no
 * Worker sem React, põem o mesmo SVG dentro de `.cristal-papel`. Texto fixo, sem dado de ninguém. Em `.wall-drift`,
 * `--x` e `--y` são a amplitude da deriva; `--sway` e `--bob`, os períodos; `--turn`, o giro.
 */
export const PAPEL_DE_PAREDE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <filter id="glass-ripple" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="11" result="noise" />
    <feGaussianBlur in="noise" stdDeviation="3" result="soft" />
    <feDisplacementMap in="SourceGraphic" in2="soft" scale="70" xChannelSelector="R" yChannelSelector="G" />
  </filter>
</svg>
<svg class="wallpaper" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="glass-wall-sky" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" style="stop-color:var(--glass-wall-0)" /><stop offset="1" style="stop-color:var(--glass-wall-1)" />
    </linearGradient>
    <linearGradient id="glass-wall-sail" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" style="stop-color:var(--glass-wall-1)" /><stop offset="0.5" style="stop-color:var(--glass-wall-hi)" />
      <stop offset="1" style="stop-color:var(--glass-wall-1)" />
    </linearGradient>
    <linearGradient id="glass-wall-fold" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" style="stop-color:var(--glass-wall-2)" /><stop offset="1" style="stop-color:var(--glass-wall-3)" />
    </linearGradient>
    <radialGradient id="glass-wall-ball" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="white" /><stop offset="0.35" style="stop-color:var(--glass-wall-hi)" />
      <stop offset="1" style="stop-color:var(--glass-wall-2)" />
    </radialGradient>
    <filter id="glass-wall-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="46" /></filter>
  </defs>
  <rect width="1600" height="900" fill="url(#glass-wall-sky)" />
  <ellipse cx="300" cy="150" rx="420" ry="170" class="wall-glow" filter="url(#glass-wall-soft)" />
  <g class="wall-drift" style="--x:44px;--y:18px;--sway:29s;--bob:19s;--turn:0deg">
    <path d="M-60,430 C240,330 520,560 830,420 C1110,300 1330,190 1660,90 L1660,960 L-60,960 Z" class="wall-back" />
  </g>
  <g class="wall-drift" style="--x:24px;--y:14px;--sway:31s;--bob:23s;--turn:1deg">
    <path d="M420,960 C760,800 1100,520 1660,250 L1660,520 C1250,680 1000,850 800,960 Z" fill="url(#glass-wall-sail)" />
    <path d="M420,960 C760,800 1100,520 1660,250" class="wall-edge" />
  </g>
  <g class="wall-drift" style="--x:-46px;--y:16px;--sway:25s;--bob:17s;--turn:0deg">
    <path d="M-60,640 C300,540 620,850 1000,720 C1300,620 1480,660 1660,580 L1660,960 L-60,960 Z" fill="url(#glass-wall-fold)" />
    <path d="M-60,640 C300,540 620,850 1000,720 C1300,620 1480,660 1660,580" class="wall-ridge" />
  </g>
  <circle cx="300" cy="290" r="110" fill="url(#glass-wall-ball)" class="wall-drift" style="--x:26px;--y:36px;--sway:17s;--bob:11s;--turn:0deg" />
  <circle cx="1345" cy="330" r="92" fill="url(#glass-wall-ball)" class="wall-drift" style="--x:-22px;--y:32px;--sway:19s;--bob:13s;--turn:0deg" />
  <circle cx="1090" cy="805" r="66" fill="url(#glass-wall-ball)" class="wall-drift" style="--x:28px;--y:-26px;--sway:13s;--bob:9s;--turn:0deg" />
  <circle cx="170" cy="610" r="38" fill="url(#glass-wall-ball)" class="wall-drift" style="--x:-30px;--y:24px;--sway:15s;--bob:10s;--turn:0deg" />
  <g class="wall-drift" style="--x:20px;--y:-20px;--sway:23s;--bob:29s;--turn:8deg">
    <circle cx="1230" cy="650" r="150" class="wall-ring" />
  </g>
</svg>`;
