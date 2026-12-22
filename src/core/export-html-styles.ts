/** Style sheet of the HTML download: a quiet reading page, light and dark. */
export const HTML_FILE_STYLES = `
:root{color-scheme:light;--bg:#fff;--text:#1f2328;--muted:#626a73;--faint:#8b929a;--line:#e4e7eb;--soft:#f5f6f8;--bubble:#f1f3f5;--blue:#1f6feb;--green:#1a7f4b;--amber:#a15c07;--red:#c93434;--violet:#7a4fd0;--shadow:0 1px 2px rgba(20,25,30,.05),0 8px 24px rgba(20,25,30,.05)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;--bg:#17191c;--text:#e6e8ea;--muted:#a1a8b0;--faint:#7c848d;--line:#30353b;--soft:#1f2226;--bubble:#262a2f;--blue:#79adff;--green:#5fc48d;--amber:#e3b057;--red:#f58a8a;--violet:#b79bf5;--shadow:none}}
:root[data-theme=dark]{color-scheme:dark;--bg:#17191c;--text:#e6e8ea;--muted:#a1a8b0;--faint:#7c848d;--line:#30353b;--soft:#1f2226;--bubble:#262a2f;--blue:#79adff;--green:#5fc48d;--amber:#e3b057;--red:#f58a8a;--violet:#b79bf5;--shadow:none}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:24px;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Apple SD Gothic Neo","Malgun Gothic",sans-serif;overflow-wrap:anywhere}
main{max-width:760px;margin:0 auto;padding:64px 24px 72px}
a{color:var(--blue);text-decoration:none}
a:hover{text-decoration:underline}
button{font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
header{margin-bottom:40px}
h1{font-size:30px;line-height:1.25;font-weight:680;margin:0 0 10px;letter-spacing:0}
.details-line{margin:0;color:var(--muted);font-size:14px}
.notice{margin:0 0 24px;padding:12px 16px;border-radius:10px;background:var(--soft);color:var(--muted);font-size:14px}
.technical{margin-top:14px;color:var(--muted);font-size:13px}
.technical p{margin:4px 0}
.message{margin:0 0 36px}
.message.continued{margin-top:-20px}
.message-meta{display:flex;align-items:baseline;gap:8px;margin:0 0 6px;font-size:13px;color:var(--faint)}
.message-meta .role{font-weight:600;color:var(--muted)}
.user{display:flex;flex-direction:column;align-items:flex-end}
.user .message-meta .role{display:none}
.user .message-meta .meta-separator{display:none}
.user>.content{max-width:86%;background:var(--bubble);border-radius:18px;padding:10px 18px}
.user>.attachments,.user>figure,.user>.code{max-width:86%}
.user>figure{margin:10px 0 0}
.user>figure img{display:block;max-height:340px;width:auto;border-radius:14px}
.references+figure,.attachments+figure{margin-top:18px}
.content>:first-child,.ui>:first-child{margin-top:0}
.content>:last-child,.ui>:last-child{margin-bottom:0}
p,ul,ol,blockquote,table,figure,.p{margin:0 0 14px}
ul,ol{padding-left:26px}
li{margin:4px 0}
li>ul,li>ol{margin:4px 0}
li::marker{color:var(--faint)}
h2,h3,h4,h5,h6{line-height:1.35;font-weight:660;margin:28px 0 10px}
h2{font-size:23px}h3{font-size:19px}h4{font-size:17px}h5,h6{font-size:16px}
.content h1{font-size:25px;margin:30px 0 12px}
hr{border:0;border-top:1px solid var(--line);margin:28px 0}
blockquote{padding:2px 0 2px 16px;border-left:3px solid var(--line);color:var(--muted)}
code{font:.88em/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;background:var(--soft);border-radius:5px;padding:.15em .4em}
pre{margin:0 0 14px;padding:14px 16px;overflow-x:auto;background:var(--soft);border-radius:10px;line-height:1.55}
pre code{background:none;padding:0;border-radius:0;font-size:13.5px;overflow-wrap:normal;white-space:pre}
.code{margin:0 0 14px;border-radius:12px;background:var(--soft);overflow:hidden}
.code pre{margin:0;background:none;padding-top:4px;max-height:640px;overflow:auto}
.code-bar{display:flex;justify-content:space-between;align-items:center;padding:7px 8px 3px 16px;min-height:34px;font-size:12px;color:var(--faint)}
.copy,.enlarge,.tools button,.viewer-close{border:0;background:none;color:var(--muted);font-size:12.5px;border-radius:7px;padding:3px 9px}
.copy:hover,.enlarge:hover,.tools button:hover{background:var(--line);color:var(--text)}
html:not(.js) .copy,html:not(.js) .enlarge,html:not(.js) .tools{display:none}
table{display:block;max-width:100%;width:fit-content;overflow-x:auto;border-collapse:collapse;font-size:15px;overflow-wrap:normal}
th,td{padding:8px 14px 8px 0;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);min-width:64px}
th{font-weight:620;color:var(--muted);font-size:14px}
img{max-width:100%;height:auto}
figure,.image{text-align:center}
figure img{border-radius:12px;cursor:zoom-in}
.diagram img{background:#fff;padding:8px}
.latex-display{overflow-x:auto;overflow-y:hidden;margin:0 0 14px;padding:4px 0}
.latex-source{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}
.katex-mathml{position:static}
math{font-size:1.06em}
annotation{display:none}
sup.cite{font-size:11px;line-height:1;margin-left:3px;vertical-align:4px;white-space:nowrap}
sup.cite-gap{display:none}
sup.cite,sup.cite a{color:var(--muted)}
sup.cite a,sup.cite span{display:inline-block;min-width:16px;padding:2px 4px;border-radius:6px;background:var(--soft);text-align:center}
sup.cite a:hover{background:var(--blue);color:var(--bg);text-decoration:none}
details>summary{cursor:pointer;list-style:none;color:var(--muted);font-size:14px;user-select:none}
details>summary::-webkit-details-marker{display:none}
details>summary::after{content:"";display:inline-block;width:6px;height:6px;margin-left:8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);vertical-align:2px;transition:transform .15s}
details[open]>summary::after{transform:rotate(45deg);vertical-align:3px}
details>summary:hover{color:var(--text)}
.activity{margin:0 0 16px;font-size:14.5px;color:var(--muted)}
.activity-body{margin-top:10px;padding-left:16px;border-left:2px solid var(--line)}
.step{margin:0 0 14px}
.step p{margin:0 0 8px}
.step-head{color:var(--text)}
.step-label{font-weight:600;margin-right:6px}
.step ul{padding-left:18px;margin:4px 0}
.step pre{font-size:12.5px;max-height:320px}
.step-host{margin-left:8px;color:var(--faint);font-size:12.5px}
.references{margin:14px 0 0;font-size:14px}
.references ol,.references ul{margin:8px 0 0;padding-left:24px;color:var(--muted)}
.references li{margin:3px 0}
.count{color:var(--faint)}
.attachments{font-size:14px;color:var(--muted);margin:10px 0 0}
.attachments strong{font-weight:600}
.attachments ul{margin:4px 0 0}
.artifacts{margin-top:48px;padding-top:28px;border-top:1px solid var(--line)}
.artifacts>h2{margin-top:0}
.artifact{margin:18px 0;border:1px solid var(--line);border-radius:14px;overflow:hidden;box-shadow:var(--shadow)}
.artifact-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 10px 9px 18px;font-size:14px;border-bottom:1px solid var(--line)}
.artifact-bar span{font-weight:620;min-width:0}
.artifact-bar button,.artifact-bar a{flex:none;padding:3px 9px;font-size:12.5px}
.artifact iframe{display:block;width:100%;height:480px;border:0;background:#fff}
.artifact .source{padding:9px 18px}
.artifact .source[open]{padding-bottom:16px}
.artifact .source>.code{margin:10px 0 0}
.artifact iframe+.source{border-top:1px solid var(--line)}
.artifact figure{margin:0;padding:18px;border-bottom:1px solid var(--line)}
.document>.content{padding:20px 26px 22px}
footer{margin-top:56px;padding-top:18px;border-top:1px solid var(--line);color:var(--faint);font-size:13px}
.ui{--gap:12px}
.ui-card{display:flow-root;margin:0 0 18px;padding:18px;border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow)}
.ui-box{display:flow-root;margin:0 0 12px;min-width:0}
.ui-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--gap);margin:0 0 12px}
.ui-row>*,.ui-grid>*{margin:0;min-width:0}
.ui-row>.ui-text,.ui-row>.ui-box{flex-shrink:1}
.ui-grid{display:grid;grid-template-columns:repeat(var(--columns,1),minmax(0,1fr));gap:var(--gap);margin:0 0 14px}
.ui-card>:last-child,.ui-box>:last-child,.ui-text>:last-child,.ui-text>p:last-child{margin-bottom:0}
.ui-title{font-size:18px;font-weight:660;line-height:1.4;margin:0 0 6px}
.ui-caption{font-size:13px;line-height:1.5;color:var(--muted);margin:0 0 6px}
.ui-text{margin:0 0 8px}
.ui-box[style*="background:"]:not(.placed){padding:12px}
.ui-box.placed{display:flex;flex-direction:column}
.ui-box.stack{display:flex;flex-direction:column}
.ui-box.stack>*{margin:0}
.ui-box p{margin-bottom:6px}
.ui-box.placed>*{margin:0;line-height:1}
.ui-box[style*="color:#1f2328"] *{--muted:#59616a;--faint:#767e87;--line:#d5d9de}
.ui-badge{display:inline-block;padding:1px 9px;border-radius:99px;background:var(--soft);color:var(--muted);font-size:12.5px;font-weight:560;line-height:1.65;white-space:nowrap}
.tone-blue{color:var(--blue);background:color-mix(in srgb,var(--blue) 12%,transparent)}
.tone-green{color:var(--green);background:color-mix(in srgb,var(--green) 13%,transparent)}
.tone-amber{color:var(--amber);background:color-mix(in srgb,var(--amber) 14%,transparent)}
.tone-red{color:var(--red);background:color-mix(in srgb,var(--red) 12%,transparent)}
.tone-violet{color:var(--violet);background:color-mix(in srgb,var(--violet) 13%,transparent)}
.ui-icon-box{display:inline-flex;font-size:18px}
.ui-icon{width:1.15em;height:1.15em;vertical-align:-.2em}
.ui-swatch{display:inline-block;flex:none}
.ui-spacer{flex:1}
.ui-divider{margin:14px 0}
.ui-image{display:block;border-radius:12px;margin:0 0 12px;cursor:zoom-in}
.ui-svg{margin:0 0 12px}
.ui-svg svg{display:block;width:100%;height:auto;max-width:100%}
.ui-table{margin:0}
.table-scroll{margin:0 0 14px}
.ui-button{display:inline-block;padding:6px 15px;border:1px solid var(--line);border-radius:99px;background:var(--bg);color:var(--text);font-size:14px;line-height:1.5}
.ui-button:hover{background:var(--soft);text-decoration:none}
.ui-button.solid{background:var(--text);border-color:var(--text);color:var(--bg)}
.ui-button.block{display:block;width:100%;text-align:center}
.ui-field{display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:14px;margin:0 0 12px}
.ui-field .ui-slider{grid-column:1/-1}
.ui-slider{display:block;width:100%;margin:8px 0 12px;accent-color:var(--blue)}
.ui-row>.ui-slider{flex:1 1 180px;width:auto}
.ui-segments{display:flex;flex-wrap:wrap;gap:3px;padding:3px;margin:0 0 12px;border-radius:12px;background:var(--soft);width:fit-content;max-width:100%}
.ui-segments button{border:0;background:none;border-radius:9px;padding:5px 14px;font-size:14px;color:var(--muted)}
.ui-segments button[aria-pressed=true]{background:var(--bg);color:var(--text);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.14)}
.ui-toggle{display:flex;align-items:center;gap:9px;margin:5px 0;font-size:14.5px}
.ui-row>.ui-toggle{margin:0}
.ui-toggle+p{margin-top:14px}
.ui-row>.ui-text,.ui-row>.ui-text>p,.ui-row>.ui-text>.p{margin:0}
.ui-list{margin:6px 0 14px}
.ui-list>li>p:first-child{margin-top:0}
.ui-toggle input{accent-color:var(--blue);width:16px;height:16px}
.ui-input{font:inherit;font-size:14.5px;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:6px 11px;max-width:100%}
.tools{position:fixed;top:14px;right:16px;display:flex;gap:2px;z-index:3;background:var(--bg);border-radius:9px}
.tools button{display:flex;align-items:center;min-height:30px}
.toc{display:none}
@media (min-width:1240px){.toc{display:block;position:fixed;top:64px;left:max(20px,calc(50% - 640px));width:220px;max-height:calc(100vh - 128px);overflow:auto;font-size:13px;line-height:1.5}
.toc p{margin:0 0 6px;color:var(--faint);font-weight:600}
.toc ol{list-style:none;margin:0;padding:0}
.toc li{margin:0}
.toc a{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:4px 0 4px 12px;border-left:2px solid var(--line);color:var(--muted)}
.toc a:hover{color:var(--text);text-decoration:none}
.toc a[aria-current]{border-color:var(--text);color:var(--text)}}
.viewer{border:0;padding:0;background:none;max-width:96vw;max-height:94vh;outline:none}
.viewer::backdrop{background:rgba(10,12,14,.78)}
.viewer img{display:block;max-width:96vw;max-height:94vh;border-radius:10px;background:#fff;cursor:zoom-out}
.viewer.frame{width:96vw;height:94vh;border-radius:12px;background:#fff;overflow:hidden}
.viewer iframe{width:100%;height:100%;border:0}
.viewer-close{position:fixed;top:14px;right:16px;background:#fff;color:#1f2328;padding:5px 13px;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.toast{position:fixed;left:50%;bottom:26px;transform:translate(-50%,12px);max-width:90vw;padding:9px 18px;border-radius:99px;background:var(--text);color:var(--bg);font-size:14px;opacity:0;pointer-events:none;transition:.2s;z-index:4}
.toast.shown{opacity:1;transform:translate(-50%,0)}
@media (max-width:620px){main{padding:56px 18px 56px}h1{font-size:25px}.user>.content{max-width:94%}.ui-grid{grid-template-columns:repeat(min(var(--columns,1),2),minmax(0,1fr))}.document>.content{padding:16px 18px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
@media print{:root,:root:not([data-theme=light]),:root[data-theme=dark]{color-scheme:light;--bg:#fff;--text:#1f2328;--muted:#59616a;--faint:#767e87;--line:#dfe3e7;--soft:#f5f6f8;--bubble:#f1f3f5;--shadow:none}
@page{margin:14mm}
body{font-size:11pt}main{max-width:none;padding:0}.tools,.toc,.copy,.enlarge,.toast,.artifact .source:not([open]){display:none!important}
.code pre{max-height:none;white-space:pre-wrap}pre code{white-space:pre-wrap;overflow-wrap:anywhere}
.ui-card,figure,.artifact iframe{break-inside:avoid}h2,h3,h4{break-after:avoid}}
`
