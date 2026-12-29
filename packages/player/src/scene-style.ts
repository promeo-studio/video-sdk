export const sceneStyle = `
.pr-player {
  --accent:#83f3be; --dim:#a6afb5; --line:#ffffff1c; --panel:#1b2024; --promeo-directory-accent:#244338;
  color:#f4f7f8; background:#111416; color-scheme:dark; font:14px/1.5 system-ui,sans-serif;
  container:scene / inline-size; border-radius:14px; overflow:hidden;
}
.pr-player * {box-sizing:border-box}
.pr-player:fullscreen {width:100%;height:100%;border-radius:0}
.pr-level,.pr-body {display:flex; flex-direction:column; min-height:0; flex:1}
.pr-level {height:clamp(420px,calc(100dvh - 98px),940px);padding:0 14px}
.vs-modal-body .pr-player .pr-level {height:max(380px,calc(90dvh - 156px))}
.vs-studio .pr-player input.promeo-seek {border:0; padding:0;background:linear-gradient(to right,var(--accent) var(--played),#ffffff38 var(--played)) center / 100% 3px no-repeat}
.pr-player:fullscreen .pr-level {height:100dvh}
.promeo-shell:has(.pr-player) {max-width:1540px}
.promeo-shell:has(.pr-player)>.promeo-header>span {visibility:hidden}
.pr-player .pr-footer .promeo-caption-panel {z-index:2;right:0}
.pr-bar,.pr-toolbar,.pr-progress,.pr-login>div {
  display:flex; align-items:center; gap:8px; min-width:0;
}
.pr-bar {height:48px; border-bottom:1px solid var(--line)}
.pr-path,.pr-toolbar strong {flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--dim)}
.pr-path span {margin:0 4px; color:#69757c}
.pr-path strong {color:#f6f8fa}
.pr-toolbar {padding:9px 0;min-height:46px}
.pr-toolbar strong {font-weight:550;color:#ecf1f3}
.pr-toolbar svg {flex:none}
.pr-player :is(.pr-bar,.pr-toolbar,.pr-login) button,.pr-child {
  background:#ffffff0c; color:inherit; display:inline-flex; align-items:center; justify-content:center; gap:6px;
  cursor:pointer; font:500 13px/1.4 system-ui,sans-serif; padding:8px 12px; border-radius:8px; border:0;
}
.pr-player :is(.pr-bar,.pr-toolbar,.pr-login) button:hover:enabled {background:#ffffff21}
.pr-player :is(.pr-footer,.pr-login) button.pr-primary {background:var(--accent); color:#0e3025; font-weight:650}
.pr-player :is(.pr-footer,.pr-login) button.pr-primary:hover:enabled {background:#acffdc}
.pr-player button:is(:disabled,[aria-disabled=true]) {opacity:.48}
.pr-player button:disabled {cursor:default}
.pr-player :focus-visible {outline:2px solid #43ba92; outline-offset:-2px}
.pr-path {display:flex; align-items:center; gap:3px}
.pr-player .pr-bar .pr-path button,.pr-path strong {
  min-width:0; overflow:hidden; text-overflow:ellipsis; display:block; padding:4px 2px;
}
.pr-player .pr-bar .pr-path button {background:none}
.pr-player .pr-bar .pr-path button:hover {color:var(--accent);text-decoration:underline}
.pr-player .pr-bar .pr-toggle[aria-expanded=true] {color:var(--accent);background:#244338}
.pr-workspace {--directory-gap:12px;display:flex; gap:var(--directory-gap); flex:1; min-height:0}
.pr-directory {
  position:relative; width:var(--directory-width,clamp(216px,23cqi,310px)); flex:none; display:flex; flex-direction:column; min-height:0;
  border-radius:10px; color:#dbe2e5; background:var(--panel); font-size:13px; font-variant-numeric:tabular-nums;
}
.pr-directory header {display:flex;justify-content:space-between;align-items:center;padding:10px 12px 8px 16px;border-bottom:1px solid var(--line)}
.pr-directory button {border:0; color:inherit; cursor:pointer; border-radius:7px; background:transparent; padding:6px; font:inherit}
.pr-directory header button {display:grid}
.pr-directory>div {overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:8px}
.pr-directory ol {list-style:none;display:grid;gap:5px;margin:0;padding:0}
.pr-directory h3 {margin:6px 10px 10px;font-size:13px;overflow-wrap:anywhere}
.pr-directory>div button {
  display:grid; grid-template-columns:18px minmax(0,1fr) auto; align-items:center; gap:7px;
  width:100%; text-align:start; padding:12px 9px; overflow-wrap:anywhere;
}
.pr-directory button:hover:enabled {background:#ffffff0c}
.pr-directory button[aria-current=page] {background:#244338;color:var(--accent)}
.pr-directory .pr-ancestor {color:var(--dim);padding-block:7px}
.pr-directory small,.pr-directory button span:first-child {font-size:12px;display:flex;opacity:.88}
.pr-directory button>i {grid-column:2/-1; height:3px; background:#ffffff17; border-radius:4px;overflow:hidden}
.pr-directory i i {display:block;height:100%;background:var(--accent)}
.pr-player .pr-directory button[data-locked=true] {opacity:1; background:#101315;color:#929aa0}
.pr-player .pr-directory button[data-locked=true]:is(:hover,[aria-expanded=true]) {
  background:#29251e; color:#ffda96; box-shadow:inset 0 0 0 1px #e6ae594d;
}
.pr-player .pr-directory .pr-lock-notice {
  color:#f5deba; background:#2b251d; border-radius:7px; margin-top:4px; padding:10px 12px;
  font-size:13px; line-height:1.6; overflow-wrap:anywhere;
}
.pr-lock-notice strong {color:#ffd38d}
.pr-lock-notice ul {list-style:disc; margin:4px 0 0; padding-inline-start:17px}
.pr-lock-notice li+li {margin-top:4px}
.pr-panels {
  flex:1; min-height:0; min-width:0; display:grid; grid-template: minmax(0,1fr) / minmax(0,1fr);
  position:relative;isolation:isolate;--panel-gap:12px;
  border-radius:10px; overflow:hidden; background:#080a0b;
  --first:var(--video-size);--second:var(--sheet-size);
}
.pr-panels[data-video-first=false] {--first:var(--sheet-size);--second:var(--video-size)}
.pr-panels[data-video-first=false] .pr-sheet {order:-1}
.pr-panels[data-video-first=false] .pr-video {order:1}
.pr-panels[data-split=true][data-vertical=false] {grid-template-columns:minmax(0,var(--first)) var(--panel-gap) minmax(0,var(--second))}
.pr-panels[data-split=true][data-vertical=true] {grid-template-rows:minmax(0,var(--first)) var(--panel-gap) minmax(0,var(--second))}
.pr-panels[data-split=true] article.pr-sheet>div>:first-child {padding-inline-end:30px}
.pr-dock {position:absolute;inset:0;z-index:1;display:grid;grid-template:inherit;pointer-events:none;user-select:none}
.pr-dock button {pointer-events:auto;display:grid;place-items:center;cursor:pointer;font:inherit}
.pr-dock .pr-grip {
  grid-area:1/1;place-self:start end;margin:8px 10px 0 0;touch-action:none;cursor:grab;
  width:34px;height:34px;padding:0;border:0;border-radius:9px;
  box-shadow:none;background:transparent;color:rgb(28 54 44 / 15%);
}
.pr-panels[data-video-first=true] .pr-grip {grid-area:-2/-2/-1/-1}
.pr-dock .pr-grip:is(:hover,:focus-visible,:active,[aria-expanded=true]) {color:#106343;background:#e5f9f0}
.pr-dock .pr-grip:active {cursor:grabbing}
@media (prefers-reduced-motion:no-preference) {
  .pr-dock .pr-grip {transition:color .14s,background-color .14s}
}
.pr-preview {
  position:absolute;inset:0;background:#07181245;
  --extent:calc((100% - var(--panel-gap)) * var(--sheet-share));
}
.pr-preview>div {
  position:absolute;inset:0;display:grid;place-items:center;
  background:#28c88835;border-radius:10px;outline:3px dashed #95ffcf;outline-offset:-6px;
  box-shadow:inset 0 0 0 6px #0a523eb5;
}
.pr-preview[data-side=left]>div {width:var(--extent)}
.pr-preview[data-side=right]>div {width:var(--extent);left:auto}
.pr-preview[data-side=top]>div {height:var(--extent)}
.pr-preview[data-side=bottom]>div {height:var(--extent);top:auto}
.pr-preview span {color:#ecfff7;background:#0c4939;padding:8px 14px;border-radius:9px;font-weight:600;text-align:center}
.pr-positions {
  position:absolute;inset:0;margin:auto;width:max-content;height:max-content;pointer-events:auto;
  display:flex;gap:4px;padding:6px;border-radius:13px;border:1px solid #ffffff26;
  background:#161d20;box-shadow:0 6px 28px #0005;
}
.pr-positions button {
  gap:6px;padding:9px 0;width:clamp(50px,13cqi,68px);border:0;border-radius:8px;
  color:#dae3df;font-size:13px;background:transparent;
}
.pr-positions button:hover {background:#ffffff14}
.pr-positions button[aria-pressed=true] {color:var(--accent);background:#244338}
.pr-positions i {position:relative;display:block;width:29px;height:21px;border:1.5px solid currentColor;border-radius:4px}
.pr-positions i:after {content:"";position:absolute;inset:2px;background:currentColor;border-radius:1px}
.pr-positions i[data-side=left]:after {right:50%}
.pr-positions i[data-side=right]:after {left:50%}
.pr-positions i[data-side=top]:after {bottom:50%}
.pr-positions i[data-side=bottom]:after {top:50%}
.pr-video {display:flex; flex-direction:column; min-height:0; min-width:0}
.pr-video-locked {align-items:center;justify-content:center;gap:12px;text-align:center;color:var(--dim);padding:12px;overflow:auto}
.pr-video-locked svg {flex:none}
.pr-screen {flex:1; min-height:0; overflow:hidden}
.pr-divider {cursor:col-resize; touch-action:none; background:#191d20; display:grid; place-items:center}
.pr-divider:after {content:"";width:3px;height:38px;border-radius:4px;background:#667279}
.pr-divider:is(:hover,:focus-visible,:active):after {background:var(--accent)}
.pr-directory-divider {position:absolute; inset-block:0; right:100%; width:var(--directory-gap); user-select:none}
.pr-panels[data-vertical=true] .pr-divider {cursor:row-resize}
.pr-panels[data-vertical=true] .pr-divider:after {width:38px;height:3px}
.pr-sheet {
  min-height:0; min-width:0; overflow:auto; overscroll-behavior:contain; color-scheme:light; background:#fafbf9;
  color:#222d31; overflow-wrap:anywhere; font-size:16px; line-height:1.75; container:sheet / inline-size;
}
.pr-sheet>div {margin:auto; max-width:780px; padding:clamp(16px,6cqi,52px); display:grid; gap:22px}
.pr-sheet section {min-width:0;scroll-margin:20px}
.pr-sheet h2,.pr-sheet h3,.pr-sheet p,.pr-sheet figure,.pr-login :is(h2,p) {margin:0}
.pr-sheet h2 {font-size:clamp(23px,5cqi,34px);line-height:1.3;letter-spacing:-.6px}
.pr-sheet h3 {font-size:1.15em;margin-bottom:6px}
.pr-sheet p {white-space:pre-wrap}
.pr-sheet p+p {margin-top:.65em}
.pr-sheet .pr-quote,.pr-sheet .pr-callout {background:#eaf5ef; border-inline-start:3px solid #309c72; padding:14px 18px}
.pr-player .pr-summary {overflow:auto;justify-content:safe center;padding:18px}
.pr-player .pr-feedback {display:grid;gap:5px;background:#edf8f4;color:#153d34;text-align:left;border-radius:10px;padding:14px;margin-top:8px;width:min(100%,620px);overflow-wrap:anywhere;box-sizing:border-box}
.pr-player .pr-capture-note {display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;padding:5px;font-size:13px;color:var(--accent)}
.pr-player .pr-capture-note button,.pr-player .pr-repeat {background:#1b664e;color:white;border-radius:6px;padding:6px 10px;border:none;cursor:pointer}
.pr-player .pr-repeat {margin-top:8px}
.pr-sheet select {font:inherit;color:#162e28;background:white;padding:9px 12px;max-width:100%;border:1px solid #a4b4b0;border-radius:8px}
.pr-sheet fieldset {padding:0;border:0;margin:0}
.pr-mastery-feedback {border-left:4px solid #b8734d;border-radius:7px;margin:12px 0 4px;padding:10px 14px;background:#2f211c;color:#ffe2cf}
.pr-mastery-feedback.correct {border-color:#83f3be;background:#163b2f;color:#d1fae5}
.pr-mastery-feedback.reflection {border-color:#8ca9bb;background:#243543;color:#e9f3fa}
.pr-mastery-feedback p {margin:4px 0 0}

.pr-sheet legend {padding:0;font-weight:650}
.pr-sheet fieldset label {display:flex;gap:9px;cursor:pointer}
.pr-sheet [role=alert]{color:#942d21}
.pr-sheet :is(img,audio) {max-width:100%; border-radius:8px}
.pr-sheet .pr-field {display:grid; gap:6px}
.pr-sheet .pr-field :is(input,textarea) {font:inherit;padding:8px 12px;min-width:0;width:100%;background:white;color:#172625;border-radius:8px;border:1px solid #bbc8c2;resize:vertical}
.pr-sheet .pr-child {width:100%;text-align:start;padding:16px;background:white;border:1px solid #ccd9d2;gap:14px;color:#196449}
.pr-child:hover {background:#edfaf2}
.pr-child span {flex:1; font-size:16px;font-weight:650}
.pr-child small {display:block;margin-top:4px;font-weight:400;color:#536c63}
.pr-player .pr-footer {flex:none; min-width:0}
.pr-footer>nav button[data-next-page] {margin-left:4px;padding:0 9px 0 13px;gap:4px;font-weight:650}
.pr-footer>nav button[data-next-page]:enabled {background:var(--accent);color:#0e3025}
.pr-footer>nav button[data-next-page]:enabled:hover {background:#acffdc}
.pr-footer>nav button[data-next-page]:focus-visible {outline-color:#fff;outline-offset:2px}
.pr-ready {display:inline-flex;align-items:center;gap:5px;color:var(--accent);font-weight:600;white-space:nowrap}
.pr-sheet.pr-loading {display:grid;place-items:center;color:#53645e;font-size:14px}
@media (prefers-reduced-motion:no-preference) {
  .pr-footer>nav button[data-next-page]:enabled {animation:pr-unlock .85s ease-out}
  @keyframes pr-unlock {from {box-shadow:0 0 0 0 #83f3be88} to {box-shadow:0 0 0 8px #83f3be00}}
}
@container promeo (max-width:385px) {
  .pr-footer [data-nav-indicator=step] {text-align:center;line-height:1.15}
  .pr-footer [data-nav-indicator=step] span {display:block;font-size:11px;margin:0}
  .pr-footer>nav button[data-next-page] {padding-inline:6px;gap:1px;margin-left:0}
}
@container promeo (max-width:295px) {
  .pr-footer[data-video=true] button[data-next-page] span {display:none}
}
.pr-footer[data-video=false]>nav {padding-top:12px;grid-template-columns:1fr auto 1fr}
@container promeo (min-width:671px) {
  .pr-footer[data-video=true]>nav {grid-template-columns:1fr auto 1fr}
}
.pr-footer[data-video=false] [data-promeo-presentation-navigation] {grid-column:2; grid-row:1; margin:0}
.pr-footer .promeo-dwell-panel {z-index:2}
.pr-footer>nav .pr-primary {padding:0 12px; margin-right:6px}
.pr-progress {color:var(--dim); font-size:13px}
.pr-progress:empty {display:none}
.pr-progress small {font-size:12px}
.pr-player .pr-progress button {color:var(--dim);font-size:12px}
@container promeo (max-width:520px) {
  .pr-footer .promeo-tools:has(.pr-primary) .pr-primary {padding-inline:7px;margin:0}
  .pr-footer .pr-primary svg {display:none}
  .pr-footer[data-video=false]>nav:has(.pr-primary) {grid-template-columns:0 auto 1fr}
  .pr-footer[data-video=true]>nav:has(.pr-primary) .promeo-clock {display:none}
}
.pr-login {flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center}
.pr-login>svg {color:var(--accent)}
.pr-login p {max-width:34em;color:var(--dim)}
.pr-sheet.pr-auth {display:flex;container:auth / size;background:#f4f7f6;padding:clamp(8px,2cqi,20px)}
.pr-auth>.pr-login {
  flex:0 1 360px;display:flex;min-width:0;gap:12px;margin:auto;padding:clamp(16px,7cqi,36px);
  border:1px solid #dce6e1;border-radius:14px;background:white;box-shadow:0 4px 16px #123c2b06;
}
.pr-auth .pr-login>svg {color:#186749;background:#e4f7ee;border-radius:50%;padding:12px;width:52px;height:52px}
.pr-auth .pr-login h2 {font-size:21px}
.pr-auth .pr-login p {color:#53645e;font-size:14px;line-height:1.6}
.pr-auth .pr-login>div {justify-content:center;flex-wrap:wrap;margin-top:6px}
.pr-player .pr-auth .pr-login button {background:#edf3f0;color:#234f3d;min-height:38px;padding-inline:16px}
.pr-player .pr-auth .pr-login button:hover:enabled {background:#deeae4}
.pr-player .pr-auth .pr-login button.pr-primary {background:#166749;color:white;min-width:min(132px,100%)}
.pr-player .pr-auth .pr-login button.pr-primary:hover:enabled {background:#10543c}
@container auth (max-height:280px) {
  .pr-auth>.pr-login {gap:8px;padding:16px}
  .pr-auth .pr-login>svg {width:36px;height:36px;padding:7px}
  .pr-auth .pr-login h2 {font-size:18px}
}
@container auth (max-height:188px) {
  .pr-auth>.pr-login {display:grid;grid-template-columns:auto auto;justify-content:center;gap:6px 8px;padding:8px}
  .pr-auth .pr-login>svg {width:26px;height:26px;padding:4px;justify-self:end}
  .pr-auth .pr-login h2 {justify-self:start;font-size:16px}
  .pr-auth .pr-login p,.pr-auth .pr-login>div {grid-column:1/-1;font-size:13px;margin:0}
  .pr-auth .pr-login>div {grid-row:2}
  .pr-player .pr-auth .pr-login button.pr-primary {min-width:80px}
}
@container auth (max-height:96px) {
  .pr-auth>.pr-login {display:flex;background:none;box-shadow:none;border:0;padding:0}
  .pr-auth .pr-login>svg,.pr-auth .pr-login h2 {display:none}
  .pr-auth .pr-login>div {order:-1}
}
.pr-body>[role=alert] {padding:6px;color:#ffbcac}
@container scene (max-width:740px) {
  .pr-workspace {flex-direction:column; gap:6px}
  .pr-directory {order:-1; width:100%;height:32%;min-height:95px;max-height:202px}
  .pr-directory-divider {display:none}
  .pr-directory header {padding:3px 8px 3px 14px}
  .pr-directory>div button {padding:7px;gap:5px}
  .pr-directory>div {padding:5px}
  .pr-player .pr-toggle span {display:none}
  .pr-player .pr-bar button {padding:7px}
  .pr-path {gap:0}
  .pr-path span {margin:0 1px}
}
@container scene (max-width:650px) {
  .pr-level {padding:0 6px}
  .pr-toolbar {gap:4px}
  .pr-player .pr-toolbar button {padding-inline:7px;white-space:nowrap}
  .pr-progress small {display:none}
  .pr-progress:has(.pr-ready) button {display:none}
  .pr-ready {font-size:12px;gap:2px}
}
`;
