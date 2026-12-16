export function ensureLoginStyles() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  if (document.getElementById?.('uo-login-styles')) return;
  const style = document.createElement('style');
  style.id = 'uo-login-styles';
  style.textContent = `
    .uo-login-ambient {
      position:fixed; inset:0; z-index:0; pointer-events:none; overflow:hidden;
      background: #111e25 radial-gradient(ellipse at 30% 42%,#355258,#111e25) 30% center/cover no-repeat;
    }
    .uo-login-ambient.with-town { background-image:url('/custom/npc-dialog/town-blue-hour-v1.webp') }
    .uo-login-ambient.with-valley-at-dawn { background-image:url('/custom/ui/valley-at-dawn.webp') }
    .uo-login-mist { position:absolute; inset:0; background:linear-gradient(90deg,transparent 37%,#030f17a3 100%);
      box-shadow:inset 0 0 110px #06141b75; transition:background-color .35s }
    .uo-login-ambient:not([data-step="Main"]) .uo-login-mist { background-color:#06131b76; backdrop-filter:blur(4px) }
    .uo-panel.uo-login-surface {
      --uo-gold:#d1ad71; --uo-gold-bright:#f6dfa6; --uo-line:#b5996455;
      --uo-muted:#aab8b7; --uo-text:#f1e7d2; --uo-mint:#8de3c7; --uo-title:Georgia,"Times New Roman",serif;
      box-sizing:border-box; top:50%; left:50%; transform:translate(-50%,-50%);
      width:min(940px,calc(100vw - 42px)); max-height:calc(100dvh - 38px);
      padding:0; border:1px solid #ba9c67; border-radius:5px; overflow:hidden; color:var(--uo-text);
      font:14px/1.45 "Segoe UI",system-ui,sans-serif; color-scheme:dark;
      background:radial-gradient(ellipse at 60% -30%,#2b4747b8,transparent 60%),
          repeating-linear-gradient(45deg,#d2b77602 0 1px,transparent 1px 5px),
          linear-gradient(160deg,#142329fa,#0b171cfc 62%,#111d20fa);
      box-shadow:0 0 0 3px #10191a,0 0 0 4px #a4814e,0 32px 95px 5px #01070bc9,inset 0 0 40px #01060e80;
      animation:uo-arrive .22s ease-out;
      scrollbar-width:thin; scrollbar-color:#8e7950 #10191d;
    }
    @keyframes uo-arrive { from {opacity:.25} }
    .uo-login-surface *, .uo-login-surface *::before, .uo-login-surface *::after {
      box-sizing:border-box; min-width:0; scrollbar-color:#8e7950 #10191d; scrollbar-width:thin;
    }
    .uo-login-surface [hidden]{display:none!important}
    .uo-login-surface :focus-visible { outline:2px solid #94d8c6; outline-offset:2px }
    .uo-login-surface::after { content:""; position:absolute; inset:5px; z-index:5; border:1px solid #bd9a6057;
      pointer-events:none; background:
        linear-gradient(135deg,#d2b57b 7px, transparent 7px 10px,#9b8150 10px 11px,transparent 11px),
        linear-gradient(225deg,#d2b57b 7px, transparent 7px 10px,#9b8150 10px 11px,transparent 11px),
        linear-gradient(315deg,#d2b57b 7px, transparent 7px 10px,#9b8150 10px 11px,transparent 11px),
        linear-gradient(45deg,#d2b57b 7px, transparent 7px 10px,#9b8150 10px 11px,transparent 11px);
    }
    .uo-compass { display:grid;place-items:center; width:84px;aspect-ratio:1.5;flex:none;color:var(--uo-gold-bright);
      background:radial-gradient(circle,#178c7752,transparent 65%);filter:drop-shadow(0 3px 4px #040b0d) }
    .uo-compass svg { width:68%;height:100%;stroke-width:.8px }
    .with-astrolabe .uo-compass {background:url('/custom/ui/astrolabe.webp') center/contain no-repeat}
    .with-astrolabe .uo-compass svg { visibility:hidden }
    .uo-login-surface :is(h1,h2,h3,p) {margin:0;font-weight:400}
    .uo-eyebrow,.uo-flourish { text-transform:uppercase; font:600 10px/1.5 "Segoe UI",sans-serif; letter-spacing:2.5px; color:var(--uo-gold) }
    .uo-flourish { white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:14px;letter-spacing:4.5px;font:12px var(--uo-title);color:#eaca8d }
    .uo-flourish::before,.uo-flourish::after{content:"";width:20%;height:1px;background:linear-gradient(90deg,transparent,#c69d59)}
    .uo-flourish::after {transform:rotate(180deg)}
    .uo-login-surface .uo-field label,.uo-segmented legend {
      display:block; margin:0 0 6px; color:#decca9; font-size:12px; font-weight:600; letter-spacing:.3px
    }
    .uo-login-surface :is(input,select) {
      width:100%; height:43px; padding:0 12px; margin:0; background:#0a1318c9; color:#f5efdf;
      border:1px solid #756342; border-radius:3px; font:14px "Segoe UI",system-ui,sans-serif;
      box-shadow:inset 0 2px 6px #0005;transition:border-color .15s,box-shadow .15s;
    }
    .uo-login-surface select {cursor:pointer;background-color:#0b171c}
    .uo-login-surface input::placeholder {color:#889795}
    .uo-login-surface :is(input,select):hover {border-color:#b99d65}
    .uo-login-surface :is(input,select):focus {outline:0;border-color:#94d0b4;box-shadow:0 0 0 2px #81ddbe26}
    .uo-login-surface button {margin:0;color:var(--uo-text);font-family:inherit}
    .uo-login-surface button.uo-button {
      display:inline-flex;align-items:center;justify-content:center;gap:12px;min-height:43px;
      padding:8px 18px;font:16px var(--uo-title);color:#f3dec2;border:1px solid #987a50;border-radius:3px;
      background:linear-gradient(#2c3638,#1b2529);box-shadow:inset 0 0 0 2px #050e1544,inset 0 1px #fff3,0 2px 4px #0006;
    }
    .uo-login-surface button.primary {
      color:#fff0d4;border-color:#dbb571;
      background:linear-gradient(100deg,#03191733,transparent 50%,#03191733),linear-gradient(#2f806e,#185348 52%,#143f37);
      text-shadow:0 2px 3px #000b; box-shadow:inset 0 0 0 2px #0e2926,inset 0 0 0 3px #b4e8bc40,0 3px 8px #0005;
    }
    .uo-login-surface button.uo-button:hover:not(:disabled) {filter:brightness(1.24);border-color:#efd496}
    .uo-login-surface button.uo-button:active:not(:disabled){transform:translateY(1px)}
    .uo-login-surface button.uo-button--quiet {margin-right:auto; color:#cfcdc1; background:transparent;border-color:#a98c5b61;box-shadow:none}
    .uo-login-surface button.uo-button--danger {color:#e2a99e;background:#381d1c55;border-color:#a45e5277}
    .uo-login-surface button:disabled {opacity:.45}
    .uo-status-line:not(:empty) {margin-top:10px;color:#ffb29c;font-size:13px;line-height:1.4}
    .uo-actions {display:flex;align-items:center;gap:12px;justify-content:flex-end;margin-top:auto;padding-top:20px}
    .uo-panel.uo-login-frame--auth {
      left:auto;right:clamp(34px,6.5vw,160px);transform:translateY(-50%);width:clamp(406px,32vw,474px);
      max-height:calc(100dvh - 42px);display:flex; flex-direction:column;
    }
    .uo-login-content {display:flex;flex-direction:column;padding:36px 38px;min-height:0}
    .uo-login-frame--auth .uo-login-content {overflow-y:auto;padding:clamp(20px,3.8vh,42px) clamp(30px,3vw,48px) clamp(26px,4.5vh,50px)}
    .uo-title {text-align:center;flex:none}
    .uo-title .uo-compass {width:clamp(98px,15vh,143px);margin:0 auto}
    .uo-title h1 {display:inline-block;font:normal clamp(48px,6.5vh,66px)/1 var(--uo-title);letter-spacing:2px;text-transform:uppercase;
      color:#f7d796;filter:drop-shadow(0 2px 1px #050807);background:linear-gradient(#fff4d6 23%,#ebcd95 52%,#b58a54 73%,#ffe4b2);
      background-clip:text;-webkit-text-fill-color:transparent;margin:3px 0 8px}
    .uo-title h1 span {font-size:.78em}
    .uo-auth-tabs {flex:none;display:flex;margin:clamp(18px,3vh,32px) 0 20px; border-bottom:1px solid var(--uo-line)}
    .uo-auth-tabs button {position:relative;flex:1;background:none;color:#aab6b5;padding:11px 0 12px;
      font:17px/1.24 var(--uo-title);border:0;border-bottom:2px solid transparent;margin-bottom:-1px}
    .uo-auth-tabs button:hover {color:#f3dfb2;background:#f4d29409}
    .uo-auth-tabs [aria-pressed=true] {border-color:#d6b378;color:var(--uo-gold-bright);background:linear-gradient(transparent,#f5ce8110)}
    .uo-auth-tabs [aria-pressed=true]::after {content:"";position:absolute;bottom:-4px;left:calc(50% - 3px);
      width:6px;height:6px;transform:rotate(45deg);background:#f9dd9a;box-shadow:0 0 7px #c3913d}
    .uo-form-grid,.uo-settings-grid { display:grid;grid-template-columns:minmax(0,1fr) 85px;gap:14px 12px;flex:none }
    .uo-field--wide {grid-column:1/-1}
    .uo-input-icon {position:relative;display:flex;align-items:center}
    .uo-input-icon input {padding:0 41px}
    .uo-input-icon>svg {position:absolute;left:13px;width:17px;color:#c0a475;pointer-events:none}
    #m-reveal {position:absolute;right:3px;top:3px;height:37px;width:37px;display:grid;place-items:center;
      padding:0;background:none;color:#afa995;border:0}
    #m-reveal:hover {color:var(--uo-gold-bright)}
    #m-reveal[aria-pressed=false] .uo-hide-line {display:none}
    #m-confirm-row p {margin-top:9px;color:#bcc9c3;font-size:12px;line-height:1.5}
    .uo-connection-settings summary {display:flex;align-items:center;gap:8px;padding:8px 0;color:#d4be96;cursor:pointer;list-style:none;font-size:13px}
    .uo-connection-settings summary::-webkit-details-marker{display:none}
    .uo-connection-settings summary svg {width:17px;height:17px;flex:none}
    .uo-connection-settings summary small {color:#b4c0bf;font-size:12px;margin-left:auto;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .uo-connection-settings summary::after {content:"";width:7px;height:7px;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg);margin:0 4px 3px 2px}
    .uo-connection-settings[open] summary::after {transform:rotate(225deg);margin-top:5px}
    .uo-settings-grid {padding:12px 0;border-top:1px solid var(--uo-line)}
    .uo-login-frame--auth .uo-actions {padding-top:14px}
    #m-login {width:100%;font-size:20px;min-height:51px;letter-spacing:.3px}
    #m-login svg {width:24px;color:var(--uo-gold-bright)}

    .uo-login-frame--selection,.uo-login-frame--roster {
      display:grid;grid-template-columns:30% minmax(0,1fr); height:min(675px,calc(100dvh - 45px))
    }
    .uo-login-aside {position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;
      padding:40px 30px;border-right:1px solid var(--uo-line);background:
      linear-gradient(0deg,#081419 5%,#0b171bcc 38%, transparent 85%), url('/custom/npc-dialog/town-blue-hour-v1.webp') 44% center /cover}
    .with-valley-at-dawn .uo-login-aside {background-image:linear-gradient(0deg,#081419 3%,#0b171be0 33%,transparent 80%), url('/custom/ui/valley-at-dawn.webp');background-position:26% center}
    .uo-login-aside .uo-compass {width:106px;position:absolute;top:20px;left:25px}
    .uo-login-aside h1 {margin:14px 0;font:37px/1.05 var(--uo-title);letter-spacing:0;text-shadow:0 2px 6px #000b}
    .uo-login-aside h1 em {color:var(--uo-gold-bright)}
    .uo-login-aside p {color:#ced2cb}
    .uo-roster-count {display:flex;align-items:baseline;gap:9px;color:#c4c6be;margin-top:12px}
    .uo-roster-count strong {font:30px var(--uo-title);color:var(--uo-gold-bright)}
    .uo-screen-heading {margin-bottom:20px}
    .uo-screen-heading h2,.uo-loading-card h2,.uo-dialog-card h2 {margin:7px 0 6px;font:32px/1.1 var(--uo-title)}
    .uo-screen-heading p,.uo-loading-card p {color:var(--uo-muted);font-size:13px}
    .uo-choice-list {overflow:auto;min-height:0;padding:3px;display:grid;gap:7px}
    .uo-server-row,.uo-char-slot,.uo-prof-row,.uo-city-row {
      display:flex;align-items:center;gap:15px;position:relative;cursor:pointer;
      padding:10px 15px;border-radius:4px;border:1px solid #aa95623d;background:#020c103f;
      transition:background-color .15s, border-color .15s;
    }
    .uo-login-surface [role=option]:hover {border-color:var(--uo-gold);background-color:#b6934917}
    .uo-login-surface [role=option].selected {border-color:#e2c07f;box-shadow:0 0 0 1px #e1ba695c,inset 0 0 20px #619a8d1c;background-color:#144c468c}
    .uo-slot-copy,.uo-server-copy {flex:1}
    .uo-choice-list strong {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:18px var(--uo-title)}
    .uo-choice-list small {display:block;color:var(--uo-muted);font-size:12px;margin-top:2px}
    .uo-slot-num {font-size:12px;color:#aa966f;letter-spacing:1px}
    .uo-slot-avatar,.uo-server-icon {width:35px;height:35px;display:grid;place-items:center;flex:none;
      color:#d5bb86;font:22px var(--uo-title);border:1px solid var(--uo-line);border-radius:50%;background:#0003}
    .uo-slot-chevron {font:22px var(--uo-title);color:var(--uo-gold)}
    .uo-char-list {gap:5px}
    .uo-char-slot {padding-block:7px}
    .uo-char-slot.empty strong {font-size:15px;color:#bfcbc7}
    .uo-char-slot.empty:not(.selected){border-style:dashed}
    .uo-server-row {padding:15px}
    .uo-server-load,.uo-server-ping {min-width:60px;text-align:right}
    .uo-server-load b,.uo-server-ping b {color:#a6d8bc}
    .uo-login-surface .uo-actions--roster .uo-button {font-size:15px;padding-inline:12px}

    .uo-panel.uo-login-frame--creation {display:flex;flex-direction:column;width:min(1020px,calc(100vw - 45px));height:min(735px,calc(100dvh - 48px))}
    .uo-creation-header {display:flex;align-items:center;gap:18px;padding:24px 32px 21px;border-bottom:1px solid var(--uo-line)}
    .uo-creation-brand {display:flex;align-items:center;gap:17px}
    .uo-creation-brand h2 {margin:3px 0;font:26px/1.15 var(--uo-title)}
    .uo-creation-brand p {font-size:12px;color:var(--uo-muted)}
    .uo-creation-progress {display:flex;align-items:flex-start;justify-content:flex-end;flex:1;list-style:none;padding:0;margin:0}
    .uo-creation-progress li {flex:1;max-width:126px;text-align:center;position:relative;color:#a6b0ad}
    .uo-creation-progress span {display:grid;place-items:center;width:27px;height:27px;margin:0 auto 6px;
      border-radius:50%;border:1px solid #746a51;background:#0b141a;font:14px var(--uo-title)}
    .uo-creation-progress li:not(:last-child)::after {content:"";position:absolute;top:13px;left:calc(50% + 17px);right:calc(-50% + 17px);height:1px;background:#645e49}
    .uo-creation-progress .active {color:var(--uo-gold-bright)}
    .uo-creation-progress .active span {border-color:#e7ca81;background:#75512a;box-shadow:0 0 0 3px #d2a7652e}
    .uo-creation-progress .done span {color:var(--uo-mint);background:#173e35}
    .uo-creation-content {min-height:0;flex:1;padding:24px 32px;overflow:auto}
    .uo-creation-actions {flex:none;margin:0;padding:18px 32px 22px;border-top:1px solid var(--uo-line);background:#050a0d40}
    .uo-review {color:var(--uo-gold-bright);margin-right:auto;white-space:pre-wrap;letter-spacing:.7px;font:15px var(--uo-title)}
    .uo-appearance-layout {display:grid;grid-template-columns:minmax(0,1fr) 34%;gap:35px}
    .uo-appearance-form {align-self:center;min-width:0}
    .uo-segment-row,.uo-appearance-grid {display:grid;grid-template-columns:1fr 1fr;gap:16px}
    .uo-segment-row {margin:16px 0}
    .uo-segmented {margin:0;padding:0;border:none;display:grid;grid-template-columns:1fr 1fr;position:relative}
    .uo-segmented legend {padding:0}
    .uo-segmented label {margin:0;position:relative}
    .uo-segmented input {position:absolute;inset:0;opacity:0;cursor:pointer}
    .uo-segmented span {display:grid;place-items:center;height:43px;background:#0c171c;border:1px solid #756342;color:#b1bfbd;font:16px var(--uo-title)}
    .uo-segmented label:first-of-type span {border-radius:3px 0 0 3px}
    .uo-segmented label:last-of-type span {border-radius:0 3px 3px 0}
    .uo-segmented input:checked+span {background:linear-gradient(#25584f,#143f37);border-color:#cfb475;color:#f6e8cd}
    .uo-segmented input:focus-visible+span {outline:2px solid #94d8c6;outline-offset:1px}
    .uo-swatch {position:relative}
    .uo-swatch select {padding-left:42px}
    .uo-swatch::after {position:absolute;left:12px;bottom:12px;content:"";width:20px;height:20px;background:var(--sample);
      border:1px solid #edd5ab99;box-shadow:inset 0 2px 4px #0004,0 0 0 2px #05090b;pointer-events:none;border-radius:50%}
    .uo-login-surface button.uo-randomize {display:flex;align-items:center;gap:9px;color:#d9c18c;min-height:36px;margin-top:14px;
      padding:4px 0;background:none;border:0;font:15px var(--uo-title)}
    .uo-login-surface button.uo-randomize:hover {color:#fff3dc;background:none}
    .uo-character-preview {position:relative;display:flex;flex-direction:column;min-height:380px;overflow:hidden;
      border-radius:48% 48% 5px 5px / 22% 22% 5px 5px;border:1px solid #c7a364;
      background:linear-gradient(#19323755,#0a161de0),url('/custom/npc-dialog/town-blue-hour-v1.webp') 52% center/cover;
      box-shadow:0 0 0 3px #0e1719,0 0 0 4px #b19d6666,inset 0 0 42px #05080b}
    .with-gallery-at-dusk .uo-character-preview {background-image:linear-gradient(transparent 65%,#060d10a6),url('/custom/ui/gallery-at-dusk.webp')}
    .uo-preview-frame {position:relative;flex:1;min-height:0}
    .uo-preview-halo {position:absolute;inset:0 -4% -13%;background:radial-gradient(ellipse 43% 57% at 50% 52%,#010204 28%,#020406f7 55%,#040709b3 75%,transparent 100%)}
    .uo-preview-canvas {position:absolute;bottom:2%;left:10%;width:80%;height:85%;object-fit:contain;object-position:center bottom;image-rendering:auto}
    .uo-preview-ground {position:absolute;inset:auto 10% -1%;height:9%;background:radial-gradient(ellipse,#000 5%,transparent 67%)}
    .uo-preview-caption {position:relative;text-align:center;padding:11px 8px;flex:none;background:linear-gradient(transparent,#070f14 82%)}
    .uo-preview-caption strong {display:block;font:24px var(--uo-title);text-shadow:0 3px 4px #000;overflow-wrap:anywhere}
    .uo-preview-caption small {display:block;margin-top:3px;font-size:10px;letter-spacing:3px;color:var(--uo-gold);text-transform:uppercase}
    .uo-portrait-bar,.uo-portrait-nav {display:flex;align-items:center;justify-content:center;gap:3px}
    .uo-portrait-nav[hidden] {display:none}
    .uo-portrait-bar {position:absolute;z-index:1;top:15px;left:50%;transform:translateX(-50%);background:#071418eb;
      border:1px solid #bc9c60a1;border-radius:20px;padding:2px;box-shadow:0 3px 14px #000b}
    .uo-login-surface button[data-portrait] {border-radius:16px;border:1px solid transparent;letter-spacing:.03em;
      font:600 12px/1 "Segoe UI",sans-serif;background:transparent;color:#ebd39b;min-height:25px;padding:3px 10px}
    .uo-login-surface button[data-portrait]:hover,.uo-login-surface button[data-portrait][aria-pressed=true]
      {background:linear-gradient(#25504e,#122d2d);border-color:#9cbe91a1;color:#ffefc9}
    .uo-login-surface button[data-portrait]:focus-visible {outline:2px solid #f5d490;outline-offset:2px}
    .uo-character-preview.has-model {background-color:#0a1e22}
    .uo-character-preview.has-model .uo-preview-frame {background:radial-gradient(ellipse at 50% 48%,#44665d8a,#0c2123bb 60%,transparent 80%)}
    .uo-character-preview.has-model .uo-preview-halo {display:none}
    .uo-character-preview.has-model .uo-preview-canvas {touch-action:none;cursor:grab;height:calc(100% - 38px);
      width:94%;left:3%;bottom:-1%;filter:drop-shadow(0 5px 7px #040707bb)}
    .uo-character-preview.has-model .uo-preview-canvas:active {cursor:grabbing}
    .uo-character-preview.has-model .uo-preview-caption {padding-block:3px;background:linear-gradient(transparent,#070f14 68%)}
    .uo-character-preview.has-crop .uo-preview-canvas {mask-image:linear-gradient(black 80%,transparent)}
    .uo-portrait-nav {padding:2px 6px 6px;background:#070f14}
    .uo-login-surface .uo-portrait-nav button {width:39px;background:#132427;border-color:#ad905c80;font:16px/1 Georgia,serif}
    .uo-login-surface .uo-portrait-nav button[data-portrait=zoom] {width:86px;font:12px "Segoe UI",sans-serif}
    .uo-portrait-note:not(:empty) {position:absolute;top:47%;left:6%;right:6%;text-align:center;background:#081114e6;
      color:#ffda8d;font-size:12px;padding:8px;pointer-events:none}
    #cs-portrait {float:right;margin:9px 0 0 8px;min-height:32px;font-size:15px;padding:5px 15px}
    #cs-inspect {margin:auto;padding:16px;border:1px solid #ad8e5e;color:#ffe8bc;background:#0a1519;
      box-shadow:inset 0 0 0 4px #172324,0 14px 40px #000d;width:min(350px,92vw);text-align:center}
    #cs-inspect::backdrop {background:#020b0edb}
    #cs-inspect .uo-character-preview {height:min(505px,calc(100dvh - 124px));min-height:250px}
    #cs-inspect > button {margin:14px auto 0}
    @media (max-width:820px) {
      .uo-portrait-bar {top:8px}
      .uo-character-preview.has-model .uo-preview-caption strong {font-size:19px}
    }

    .uo-choice-grid,.uo-city-grid {display:grid;grid-template-columns:repeat(4,1fr);gap:14px;height:100%;grid-auto-rows:minmax(208px,1fr)}
    .uo-prof-row,.uo-city-row {display:flex;flex-direction:column;align-items:stretch;gap:0;overflow:hidden;padding:0;text-align:center;border-color:#9982528f}
    .uo-prof-mark,.uo-city-pin {display:grid;place-items:center;position:relative;flex:1;overflow:hidden;color:var(--uo-gold);
      background:radial-gradient(ellipse,#285151,#102530 70%);border-bottom:1px solid #b191565c}
    .uo-prof-mark svg,.uo-city-pin svg {width:50px;height:50px;stroke-width:.8px}
    .with-profession-portraits .uo-prof-mark.painted::before,.with-starting-cities .uo-city-pin.painted::before {
      content:"";position:absolute;width:101%;aspect-ratio:1;left:-.5%;top:0;min-height:100%;
      background:url('/custom/ui/profession-portraits.webp') var(--px) var(--py) /400% 200%;
      transition:scale .3s
    }
    .with-profession-portraits .uo-prof-row:hover .painted::before,.with-starting-cities .uo-city-row:hover .painted::before {scale:1.04}
    .uo-prof-copy,.uo-city-copy {padding:9px 10px 12px}
    .uo-prof-copy {min-height:80px}
    .uo-prof-name,.uo-city-name {font:19px/1.25 var(--uo-title);color:#f3e1be}
    .uo-prof-desc,.uo-city-lore {font-size:12px;color:#afbfbb;margin-top:4px;line-height:1.4}
    .uo-choice-check {position:absolute;top:10px;right:10px;width:24px;height:24px;border-radius:50%;
      color:transparent;background:#071720b3;display:grid;place-items:center;border:1px solid #d5bd8570}
    .selected>.uo-choice-check {background:#15584c;color:#fff4cd;border-color:#ffd881;box-shadow:0 1px 5px #000b}
    .uo-city-grid {grid-template-columns:repeat(3,1fr);grid-auto-rows:minmax(144px,1fr);gap:12px}
    .uo-city-row {text-align:left}
    .uo-city-pin {position:absolute;inset:0;border:0}
    .with-starting-cities .uo-city-pin.painted::before {aspect-ratio:1.5;background-image:url('/custom/ui/starting-cities.webp');background-size:300% 300%}
    .uo-city-copy {position:absolute;bottom:0;left:0;right:0;max-height:100%;padding:24px 13px 10px;
      background:linear-gradient(transparent,#060e14e8 40%,#070d10);text-shadow:0 1px 3px #000}
    .uo-city-area {color:#e4c992;font-size:11px}
    .uo-city-lore {display:none;color:#d5ded8;font-size:11px;max-height:46px;overflow:auto}
    .uo-city-row.selected .uo-city-lore {display:block}
    .uo-city-row.selected .uo-city-area {display:none}
    .uo-city-row.selected .uo-city-name {color:#ffe7ab}
    .uo-panel.uo-loading-card,.uo-panel.uo-dialog-card {
      width:min(440px,calc(100vw - 32px));max-height:calc(100dvh - 26px);overflow-y:auto;
      padding:clamp(24px,5vh,40px) clamp(22px,6vw,40px);text-align:center
    }
    .uo-loading-card .uo-compass {margin:0 auto 15px;width:106px}
    .uo-loading-card h2,.uo-dialog-card h2 {font-size:clamp(24px,6vw,30px)}
    .uo-loading-status {display:flex;align-items:center;justify-content:space-between;gap:14px;
      margin-top:26px;color:#c1ceca;font-size:13px}
    .uo-loading-status span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
    .uo-loading-status b {color:#ebc684;font:600 13px ui-monospace,monospace}
    .uo-loading-track {position:relative;height:7px;margin-top:9px;overflow:hidden;border:1px solid var(--uo-line);
      border-radius:3px;background:#071317;box-shadow:inset 0 1px 3px #000b}
    .uo-loading-track span {display:block;height:100%}
    #uo-loading-progress {position:relative;width:100%;overflow:hidden;transform:scaleX(var(--uo-loading-progress,0));
      transform-origin:left center;background:linear-gradient(90deg,#297868,#78c6aa 70%,#f3d9a1);
      transition:transform .24s cubic-bezier(.2,.8,.2,1)}
    #uo-loading-progress::after {content:"";position:absolute;inset:0;width:42%;
      background:linear-gradient(90deg,transparent,#fff9e0ac,transparent);animation:uo-progress-shine 1.65s ease-in-out infinite}
    .uo-loading-heartbeat {display:flex;align-items:center;justify-content:center;gap:9px;margin-top:16px;
      color:#a0b7b2;font:12px "Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
    .uo-spinner::before {content:"";display:block;width:11px;height:11px;border:2px solid #3b655d;
      border-top-color:#a6e2c6;border-radius:50%;animation:uo-spin 1.1s linear infinite}
    @keyframes uo-spin {to{transform:rotate(360deg)}}
    @keyframes uo-progress-shine {from{transform:translateX(-130%)}to{transform:translateX(340%)}}
    .uo-reconnect-track span {width:0;background:linear-gradient(90deg,#297868,#91d4b8);transition:width .1s linear}
    #uo-reconnect-cancel {margin-top:20px}
    .uo-dialog-icon {width:46px;height:46px;display:grid;place-items:center;margin:0 auto 16px;
      border:1px solid var(--uo-line);border-radius:50%;color:var(--uo-gold);font:24px var(--uo-title)}
    .uo-dialog-message {margin:16px 0 8px;white-space:pre-line;overflow-wrap:anywhere;color:#c9d2cd;font-size:14px;line-height:1.55}
    .uo-dialog-card .uo-actions {justify-content:center}
    .uo-dialog-card .uo-button--quiet {margin-right:0}
    .uo-trade-layout {display:grid;align-content:center;grid-template-columns:1fr 1.15fr;gap:15px}
    .uo-build-card {padding:24px;border:1px solid var(--uo-line);border-radius:4px;background:#0915199f;min-width:0}
    .uo-section-heading {display:flex;gap:12px;align-items:flex-start;margin-bottom:16px}
    .uo-section-heading>span {width:25px;height:25px;flex:none;display:grid;place-items:center;
      border-radius:50%;background:#d8af621a;color:var(--uo-gold);font-size:12px}
    .uo-section-heading h3 {margin:1px 0 4px;color:#e3ddd0;font:20px var(--uo-title)}
    .uo-section-heading p,.uo-skill-percent,.uo-skill-index,.uo-stat small {font-size:12px;color:#abb8b6}
    .uo-stat-grid {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
    .uo-stat {padding:15px 7px;border:1px solid #d8af6224;border-radius:3px;text-align:center}
    .uo-stat span {display:block;color:var(--uo-gold);font-size:12px;font-weight:600;letter-spacing:1px}
    .uo-stat small {display:block;margin:3px 0 10px}
    .uo-stat input {padding:0 4px;text-align:center;font-weight:700}
    .uo-stat input[type=range] {display:block;margin-top:12px;height:22px;padding:0;accent-color:#66c7ae;cursor:pointer;box-shadow:none}
    .uo-skill-list {display:flex;flex-direction:column;gap:7px}
    .uo-skill-row {display:grid;grid-template-columns:20px minmax(0,1fr) 64px 13px;align-items:center;gap:7px}
    .uo-skill-row input {padding:0;text-align:center}
    .uo-trade-layout input:invalid {border-color:#e48c70}
    .uo-total-meter {grid-column:1/-1;display:flex;gap:10px}
    .uo-total-meter span {flex:1;padding:13px;border:1px solid #d8af6238;border-radius:3px;color:#d7b897;font-size:14px}
    .uo-total-meter span b {color:#ebae86}
    .uo-total-meter span.ok {border-color:#67ad804d;color:#aacaba}
    .uo-total-meter span.ok b {color:#9edcb4}
    .uo-trade-layout .uo-status-line {grid-column:1/-1;margin:0}
    .uo-trade-layout .uo-status-line:empty {display:none}
    .uo-creation-header .uo-compass {width:75px}
    @media (max-width:980px) {
      .uo-creation-header .uo-compass {display:none}
      .uo-login-frame--selection,.uo-login-frame--roster {grid-template-columns:27% minmax(0,1fr)}
      .uo-actions--roster {flex-wrap:wrap}
      .uo-login-aside {padding:22px}
      .uo-login-aside h1 {font-size:30px}
      .uo-appearance-layout {grid-template-columns:minmax(0,1fr) 32%;gap:24px}
      .uo-appearance-form {align-self:start}
      .uo-city-grid {grid-template-columns:repeat(2,1fr);grid-auto-rows:166px}
      .uo-trade-layout {align-content:start}
      .uo-trade-layout .uo-build-card {padding:12px}
    }
    @media (max-height:690px) {
      .uo-creation-content {padding-block:14px}
      .uo-creation-header,.uo-creation-actions {padding-block:15px}
      .uo-appearance-form,.uo-character-preview {align-self:start}
      .uo-trade-layout {align-content:start}
    }
    @media (max-width:820px) {
      .uo-login-frame--selection,.uo-login-frame--roster {grid-template-columns:100%;height:auto;max-height:calc(100dvh - 30px)}
      .uo-login-aside {display:none}
      .uo-creation-header {display:block;padding:18px}
      .uo-creation-brand h2 {font-size:22px}
      .uo-creation-brand p {display:none}
      .uo-creation-progress {margin-top:14px;justify-content:center}
      .uo-creation-progress li small {font-size:10px}
      .uo-creation-content {padding:15px 20px}
      .uo-appearance-layout {grid-template-columns:1fr;align-content:start}
      .uo-character-preview {grid-row:1;width:min(255px,100%);height:300px;min-height:0;justify-self:center}
      .uo-choice-grid {grid-template-columns:repeat(2,1fr);grid-auto-rows:224px}
      .uo-trade-layout {grid-template-columns:1fr}
      .uo-creation-actions {padding:14px 18px;flex-wrap:nowrap}
      .uo-review {display:none}
      .uo-creation-actions .uo-button {min-width:0}
      .uo-creation-actions button.uo-button {font-size:14px;padding-inline:8px;gap:3px}
      .uo-panel.uo-login-frame--creation {width:calc(100vw - 24px);height:calc(100dvh - 24px)}
      .uo-prof-desc {white-space:normal;font-size:12px}
      .uo-segment-row,.uo-appearance-grid {gap:12px}
    }
    @media (max-width:550px) {
      .uo-city-grid {grid-template-columns:1fr;grid-auto-rows:148px}
      .uo-choice-grid {gap:10px;grid-auto-rows:206px}
      .uo-prof-copy {padding:8px 4px;min-height:72px}
      .uo-stat small {font-size:11px}
      .uo-stat {padding-inline:1px}
      .uo-stat-grid {gap:4px}
      .uo-skill-row {gap:4px;grid-template-columns:12px minmax(0,1fr) 50px 12px}
      .uo-prof-name {font-size:16px}
      .uo-prof-desc {font-size:11px}
      .uo-login-surface .uo-actions--roster button.uo-button {flex:1 1 43%;margin:0}
      .uo-login-surface .uo-char-slot {gap:9px;padding:9px}
      .uo-slot-num,.uo-server-icon {display:none}
      .uo-server-row {gap:6px;padding:8px}
      .uo-server-row .uo-server-load,.uo-server-row .uo-server-ping {min-width:48px}
      .uo-screen-heading h2 {font-size:25px}
      .uo-creation-brand .uo-eyebrow {display:none}
      .uo-trade-layout .uo-total-meter {display:grid;grid-template-columns:1fr}
      .uo-login-surface .uo-appearance-form select {font-size:13px;padding-right:2px}
      .uo-login-surface .uo-segmented span {font-size:13px}
    }
    @media (max-width:820px) {
      .uo-panel.uo-login-surface {max-width:calc(100vw - 26px); max-height:calc(100dvh - 26px)}
      .uo-panel.uo-login-frame--auth {right:auto;left:50%;transform:translate(-50%,-50%);width:min(420px,calc(100vw - 32px))}
      .uo-login-ambient { background-position:26% center }
      .uo-login-frame--auth .uo-login-content {padding:24px}
      .uo-title .uo-compass {width:105px}
      .uo-auth-tabs {margin:14px 0 18px}
      .uo-actions {gap:8px;flex-wrap:wrap}
      .uo-login-surface button.uo-button {font-size:15px;padding-inline:12px}
      .uo-login-content {padding:25px}
    }
    @media (max-height:850px) {
      .uo-login-frame--auth:has(#m-register[aria-pressed=true]) .uo-title .uo-compass {width:88px}
      .uo-login-frame--auth:has(#m-register[aria-pressed=true]) .uo-title h1 {font-size:42px}
      .uo-login-frame--auth:has(#m-register[aria-pressed=true]) .uo-auth-tabs {margin:12px 0 14px}
      .uo-login-frame--auth:has(#m-register[aria-pressed=true]) .uo-form-grid {gap:10px}
    }
    @media (max-height:705px) {
      .uo-title .uo-compass {width:78px}
      .uo-title h1 {font-size:40px}
      .uo-auth-tabs {margin:12px 0 15px}
      .uo-form-grid {gap:10px}
      .uo-login-frame--auth .uo-login-content {padding-block:20px}
      .uo-login-frame--auth .uo-actions {padding-top:10px}
    }
    @media (max-height:520px) {
      .uo-title .uo-compass,.uo-flourish {display:none}
      .uo-title h1 {font-size:30px}
      .uo-auth-tabs {margin-top:0}
    }
    @media (max-width:360px) {
      .uo-login-frame--auth .uo-login-content {padding-inline:19px}
      .uo-auth-tabs button {font-size:15px}
      #m-address {max-width:35%}
    }
    @media (prefers-reduced-motion:reduce) {
      .uo-login-surface,.uo-login-surface *,.uo-login-surface *::after,.uo-login-surface *::before {animation:none!important; transition:none!important}
    }
  `;
  document.head?.appendChild?.(style);
}
