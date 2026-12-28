// Inline styles keep the standalone HTML player usable without an external stylesheet.
export const controlsStyle = `
.promeo-deck {
  --accent:#83f3be; --panel:#1b1e21; --line:#ffffff19; --dim:#9da5ab;
  --promeo-directory-accent:#244338; --promeo-directory-border:var(--line);
  --promeo-directory-bg:#191d20;
  font:14px/1.4 system-ui,sans-serif; color:#f1f4f3; color-scheme:dark;
  container:promeo / inline-size;
}
.promeo-deck>[data-promeo-presentation-surface] {width:100%; aspect-ratio:var(--ratio); background:#08090a}
.promeo-deck:fullscreen {
  display:flex; flex-direction:column; align-items:center; justify-content:center;
  background:#08090a; overflow:auto;
}
.promeo-deck:fullscreen>[data-promeo-presentation-surface] {width:min(100%,(100dvh - 76px) * var(--ratio))}
.promeo-deck:fullscreen>nav {width:min(96%,1440px)}
.promeo-deck [data-promeo-page-directory] {padding:0 10px 10px; scrollbar-width:thin; font-size:13px}
.promeo-deck [data-promeo-page-directory] header {position:sticky; top:0; padding:12px 4px; background:#191d20; margin-bottom:3px}
.promeo-deck [data-promeo-page-directory] header button {display:flex; padding:6px}
.promeo-deck [data-promeo-page-directory] li button {display:flex; gap:7px; border:0; padding:10px; scroll-margin-top:58px; line-height:1.5; overflow-wrap:anywhere}
.promeo-deck [data-promeo-page-directory] li span:first-child {color:var(--dim); font-size:12px; line-height:1.75; flex:none; white-space:nowrap}
.promeo-deck [data-promeo-page-directory] li small {font-size:12px}
.promeo-deck [data-promeo-page-directory] [aria-current=page],
.promeo-deck [data-promeo-page-directory] [aria-current=page] span {color:var(--accent)}
.promeo-deck button:focus-visible,.promeo-deck input:focus-visible,.promeo-deck select:focus-visible {outline:2px solid var(--accent); outline-offset:1px}
.promeo-deck>nav {
  position:relative; display:grid; grid-template-columns:1fr auto 1fr; gap:0 8px;
  align-items:center; padding-bottom:12px; color:#e6ebec; font-size:13px; font-variant-numeric:tabular-nums;
}
.promeo-deck>nav button {
  display:inline-flex; align-items:center; justify-content:center; flex:none; gap:6px; height:34px; min-width:34px;
  border:0; border-radius:8px; padding:0 7px; background:none; color:inherit;
  font:500 13px/1.3 system-ui,sans-serif; font-variant-numeric:tabular-nums; cursor:pointer;
}
.promeo-deck>nav button:hover:enabled {background:#ffffff13; color:#fff}
.promeo-deck>nav button:disabled {opacity:.32; cursor:default}
.promeo-deck>nav button[aria-expanded=true],.promeo-deck>nav button[data-active=true] {color:var(--accent)}
.promeo-deck .promeo-transport,.promeo-tools,.promeo-deck [data-promeo-presentation-navigation],.promeo-deck [data-nav-kind] {
  display:flex; align-items:center; gap:3px; white-space:nowrap;
}
.promeo-deck [data-promeo-presentation-navigation] {justify-content:center; gap:10px}
.promeo-deck [data-nav-kind] {gap:0; padding:1px; background:#ffffff0a; border-radius:10px}
.promeo-deck [data-nav-indicator=step] {padding:0 5px; font-weight:500}
.promeo-deck [data-nav-indicator=step] span {color:var(--dim); margin-right:2px}
.promeo-deck .promeo-tools {grid-column:3; justify-self:end}
.promeo-deck .promeo-alert {padding:0 8px 8px;color:#ffbcac}
.promeo-dwell {position:relative; margin-right:4px}
.promeo-deck>nav .promeo-dwell>button {background:#ffffff0a; padding:0 9px; gap:5px; overflow:hidden; position:relative}
.promeo-dwell>button span {min-width:27px}
.promeo-deck[data-dwell=Infinity] .promeo-dwell>button span,.promeo-dwell-panel button:first-of-type span {font-size:18px; line-height:1}
.promeo-dwell>button svg:last-of-type {color:var(--dim)}
.promeo-dwell>button i {position:absolute; background:var(--accent); inset:auto 4px 0; height:2px; transform-origin:left; animation:promeo-hold linear forwards}
@keyframes promeo-hold {from {transform:scaleX(0)} to {transform:scaleX(1)}}
@media(prefers-reduced-motion:reduce) {.promeo-dwell>button i {animation:none}}
.promeo-dwell-panel {
  position:absolute; bottom:calc(100% + 10px); right:-36px; width:206px; max-height:min(300px,70dvh);
  padding:8px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; overflow:auto;
  border:1px solid var(--line); border-radius:14px; background:var(--panel); box-shadow:0 10px 32px #0006;
}
.promeo-dwell-panel strong {grid-column:1/-1; padding:6px 9px; color:var(--dim); font-size:12px; font-weight:550}
.promeo-deck>nav .promeo-dwell-panel button {background:#ffffff09}
.promeo-deck>nav .promeo-dwell-panel button:nth-of-type(-n+2) {grid-column:1/-1; background:none; justify-content:start}
.promeo-deck>nav .promeo-dwell-panel button:nth-of-type(-n+2) span {width:34px; text-align:center}
.promeo-dwell-panel button svg {margin-inline-start:auto}
.promeo-deck>nav .promeo-dwell-panel button:hover:enabled {background:#ffffff13}
.promeo-deck>nav .promeo-dwell-panel button[aria-pressed=true] {color:var(--accent); background:var(--promeo-directory-accent)}
.promeo-deck>nav .promeo-play {background:var(--accent); color:#0a1f17; border-radius:50%; margin-right:6px}
.promeo-deck>nav .promeo-play:hover:enabled {background:#abffda; color:#0a1f17}
.promeo-clock {font-size:12px; margin-inline-start:3px}
.promeo-clock span {color:var(--dim)}
.promeo-seek {
  grid-column:1/-1; width:100%; height:24px; margin:0 0 2px; padding:0;
  appearance:none; cursor:pointer; border:0; border-radius:0; accent-color:var(--accent);
  background:linear-gradient(to right,var(--accent) var(--played),#ffffff38 var(--played)) center / 100% 3px no-repeat;
}
.promeo-seek::-webkit-slider-thumb {appearance:none; width:10px; height:10px; border-radius:50%; background:var(--accent); transform:scale(.7)}
.promeo-seek:is(:hover,:focus-visible)::-webkit-slider-thumb {transform:scale(1.15)}
.promeo-seek::-moz-range-thumb {width:10px; height:10px; border:0; border-radius:50%; background:var(--accent)}
.promeo-volume {position:relative}
.promeo-volume>div {position:absolute; display:none; bottom:100%; left:50%; transform:translateX(-50%); padding-bottom:4px}
.promeo-volume:is(:hover,:focus-within)>div {display:flex}
.promeo-volume input {writing-mode:vertical-lr; direction:rtl; height:92px; width:20px; margin:0; padding:14px 8px; border-radius:16px; background:var(--panel); accent-color:var(--accent); box-shadow:0 2px 16px #0006; cursor:pointer}
.promeo-caption-panel {
  position:absolute; right:0; bottom:calc(100% - 6px); box-sizing:border-box; width:min(288px,100%); max-height:min(320px,70dvh);
  padding:14px; overflow:auto; background:#1b1f22fb; border:1px solid var(--line); border-radius:14px;
  box-shadow:0 10px 32px #0006; white-space:normal;
}
.promeo-caption-panel>header {display:flex; align-items:center; justify-content:space-between; margin-bottom:6px}
.promeo-caption-panel .promeo-subtitles {display:grid; gap:10px}
.promeo-caption-panel select,.promeo-deck>nav .promeo-subtitles button {
  width:100%; min-width:0; padding:8px; border-radius:7px; border:1px solid var(--line); background:#ffffff09; color:inherit; font:inherit; cursor:pointer;
}
.promeo-caption-panel .promeo-subtitles button:last-of-type {color:var(--accent)}
.promeo-deck [role=alert] {white-space:normal; color:#ffb8aa; overflow-wrap:anywhere}
.promeo-marks {display:flex; align-items:center; gap:2px}
.promeo-pins {position:absolute; top:0; left:0; right:0; height:22px; pointer-events:none}
.promeo-deck>nav .promeo-pin {
  pointer-events:auto; position:absolute; top:-4px; transform:translateX(-50%);
  min-width:14px; width:14px; height:16px; padding:0; border-radius:3px;
}
.promeo-pin::after {
  content:""; width:10px; height:13px; background:#f7c163;
  clip-path:polygon(0 0,100% 0,100% 67%,50% 100%,0 67%); border-radius:2px;
}
.promeo-pin:is(:hover,[aria-pressed=true])::after {background:var(--accent)}
.promeo-deck>nav .promeo-versions {background:#83f3be13; color:var(--accent); font-weight:600; gap:1px}
.promeo-mark-panel {
  position:absolute; z-index:5; bottom:calc(100% - 6px); right:0; width:min(320px,100%); max-height:min(360px,64dvh);
  overflow:auto; padding:10px 14px 14px; box-sizing:border-box; color:#f2f6f5; background:#1b1f22;
  border:1px solid var(--line); border-radius:14px; box-shadow:0 14px 42px #0008; white-space:normal;
}
.promeo-mark-panel header,.promeo-mark-panel footer {display:flex; align-items:center; justify-content:space-between}
.promeo-mark-panel header {margin-bottom:6px}
.promeo-mark-panel select,.promeo-mark-panel textarea {
  box-sizing:border-box; width:100%; font:inherit; line-height:1.5; padding:8px 10px; border-radius:8px;
  color:inherit; background:#101315; border:1px solid #ffffff22; display:block; margin-bottom:10px; resize:vertical;
}
.promeo-mark-panel textarea:focus,.promeo-mark-panel select:focus {outline:1px solid var(--accent)}
.promeo-deck>nav .promeo-mark-panel button[type=submit] {background:var(--accent); padding-inline:12px; color:#0c251b}
.promeo-deck>nav .promeo-mark-panel button[type=submit]:hover:enabled {background:#abffda}
.promeo-mark-panel [role=status] {margin-top:10px; color:var(--accent)}
.promeo-deck>nav .promeo-remove {color:#b2bcb9}
.promeo-deck>nav .promeo-version {width:100%; justify-content:start; gap:12px; text-align:left}
.promeo-version span {flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.promeo-version[aria-pressed=true] {background:#83f3be15; color:var(--accent)}
@container promeo (max-width:760px) {
  .promeo-deck>nav {grid-template-columns:auto 1fr auto}
  .promeo-clock span {display:none}
  .promeo-dwell {margin:0}
  .promeo-deck>nav .promeo-dwell>button {padding-inline:6px; gap:3px}
  .promeo-dwell>button>svg:first-child {display:none}
  .promeo-deck [data-promeo-presentation-navigation] {gap:5px}
}
@container promeo (max-width:670px) {
  .promeo-deck>nav {gap:0 2px}
  .promeo-deck [data-promeo-presentation-navigation] {grid-row:3; grid-column:1/-1; margin-top:8px}
  .promeo-deck:fullscreen>[data-promeo-presentation-surface] {width:min(100%,(100dvh - 120px) * var(--ratio))}
  .promeo-deck [data-promeo-page-directory] {font-size:12px; padding:0 5px 5px}
  .promeo-deck [data-promeo-page-directory] header {padding:4px}
  .promeo-deck [data-promeo-page-directory] li button {padding:6px; gap:2px; scroll-margin-top:40px}
  .promeo-dwell-panel {right:-64px}
}
@container promeo (max-width:340px) {
  .promeo-clock,.promeo-versions svg {display:none}
  .promeo-deck [data-nav-indicator=step] span {display:none}
  .promeo-deck>nav button {min-width:30px; padding-inline:5px}
}
`;
