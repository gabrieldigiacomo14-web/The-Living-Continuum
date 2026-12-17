import { C, FONT_SERIF, FONT_UI } from "./theme";

// One stylesheet for the whole card. Scoped under .lc so the Yumina
// sandbox's Tailwind preflight and the host's styles don't interfere.
export const CSS = `
.lc{position:fixed;inset:0;overflow:hidden;background:${C.bg};color:${C.ink};font-family:${FONT_UI};font-size:15px;line-height:1.35;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none;overscroll-behavior:none}
.lc{--lc-top:env(safe-area-inset-top,0px);--lc-right:env(safe-area-inset-right,0px)}
.lc *{box-sizing:border-box}
@media (pointer:coarse){.lc.hosted:not(.immersive){--lc-top:calc(env(safe-area-inset-top,0px) + 34px)}.lc.hosted.immersive .hud-top{padding-right:calc(env(safe-area-inset-right,0px) + 54px)}.lc.hosted.immersive .skipbtn,.lc.hosted.immersive .zoom{right:calc(env(safe-area-inset-right,0px) + 10px)}}
.lc canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.lc button{font:inherit;color:inherit;border:none;background:none;cursor:pointer;-webkit-appearance:none;appearance:none;padding:0}
.lc input,.lc textarea{font:inherit;color:${C.ink};-webkit-user-select:text;user-select:text}
.lc .serif{font-family:${FONT_SERIF}}
.lc .hud-top{position:absolute;left:0;right:0;top:0;padding:calc(var(--lc-top) + 8px) calc(env(safe-area-inset-right,0px) + 10px) 0 calc(env(safe-area-inset-left,0px) + 10px);display:flex;gap:8px;align-items:flex-start;pointer-events:none}
.lc .hud-top>*{pointer-events:auto}
.lc .pill{background:rgba(255,250,243,.94);border:1px solid ${C.border};border-radius:16px;box-shadow:0 2px 10px rgba(57,44,37,.10)}
.lc .clock{padding:7px 12px 7px 12px;min-width:0}
.lc .clock .t{font-family:${FONT_SERIF};font-size:20px;font-weight:600;letter-spacing:.2px;line-height:1.05}
.lc .clock .d{font-size:12px;color:${C.inkSoft};margin-top:1px;white-space:nowrap}
.lc .speeds{display:flex;padding:3px;gap:2px;align-items:center}
.lc .speeds button{min-width:38px;height:38px;border-radius:12px;font-size:12.5px;font-weight:650;color:${C.inkSoft}}
.lc .speeds button.on{background:${C.ink};color:${C.card}}
.lc .speeds button.held{box-shadow:inset 0 0 0 2px ${C.ink};color:${C.ink}}
.lc .money{padding:8px 12px;font-weight:700;font-size:15px;color:${C.assetsInk};white-space:nowrap}
.lc .money small{display:block;font-weight:500;font-size:11px;color:${C.inkSoft}}
.lc .spacer{flex:1}
.lc .needs{position:absolute;left:calc(env(safe-area-inset-left,0px) + 10px);top:calc(var(--lc-top) + 66px);display:flex;gap:6px;padding:6px 8px;pointer-events:auto}
.lc .need{width:30px;height:30px;position:relative;display:flex;align-items:center;justify-content:center;font-size:14px}
.lc .need svg{position:absolute;inset:0}
.lc .mood{padding:0 4px 0 6px;display:flex;align-items:center;font-size:12px;font-weight:650;color:${C.inkSoft};border-left:1px solid ${C.border};margin-left:2px}
.lc .chip{position:absolute;left:50%;transform:translateX(-50%);top:calc(var(--lc-top) + 114px);display:flex;align-items:center;gap:10px;padding:7px 8px 7px 14px;font-size:13.5px;max-width:calc(100vw - 120px);pointer-events:auto}
.lc .chip>span{white-space:nowrap}
.lc .chip>span:first-child{overflow:hidden;text-overflow:ellipsis;min-width:0}
.lc .chip .bar{flex:none;width:56px;height:5px;border-radius:3px;background:${C.border};overflow:hidden}
.lc .chip .bar i{display:block;height:100%;background:${C.occupation}}
.lc .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:8px 14px;border-radius:13px;font-weight:650;font-size:14px;background:${C.card};border:1px solid ${C.border};color:${C.ink}}
.lc .btn.primary{background:${C.ink};color:${C.card};border-color:${C.ink}}
.lc .btn.small{min-height:32px;padding:5px 10px;font-size:13px;border-radius:10px}
.lc .btn.ghost{background:transparent}
.lc .btn:disabled{opacity:.45}
.lc .btn.accent{background:${C.opportunity};border-color:${C.opportunity};color:#2D2118}
.lc .actions{position:absolute;right:calc(env(safe-area-inset-right,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 74px);display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:auto;max-width:62vw}
.lc .act{display:flex;align-items:center;gap:9px;padding:6px 14px 6px 6px;border-radius:24px;background:rgba(255,250,243,.96);border:1px solid ${C.border};box-shadow:0 3px 12px rgba(57,44,37,.14);font-weight:650;font-size:14.5px;min-height:46px;text-align:left}
.lc .act .ic{width:34px;height:34px;border-radius:17px;display:flex;align-items:center;justify-content:center;font-size:17px;flex:none}
.lc .act.main{padding:8px 18px 8px 8px;min-height:54px;font-size:15.5px}
.lc .act.main .ic{width:40px;height:40px;border-radius:20px;font-size:20px}
.lc .tabs{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 10px);display:flex;gap:2px;padding:4px;pointer-events:auto}
.lc .tabs button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:58px;height:46px;border-radius:12px;font-size:10.5px;font-weight:650;color:${C.inkSoft}}
.lc .tabs button .d{width:20px;height:20px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:12px;color:#fff}
.lc .tabs button.on{background:${C.bg}}
.lc .joy{position:absolute;width:116px;height:116px;margin:-58px 0 0 -58px;border-radius:58px;background:rgba(255,250,243,.35);border:2px solid rgba(255,250,243,.8);box-shadow:0 2px 12px rgba(57,44,37,.15);pointer-events:none}
.lc .joy i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:26px;background:rgba(255,250,243,.95);box-shadow:0 2px 8px rgba(57,44,37,.25)}
.lc .joyhint{position:absolute;left:calc(env(safe-area-inset-left,0px) + 24px);bottom:calc(env(safe-area-inset-bottom,0px) + 84px);width:84px;height:84px;border-radius:42px;border:2px dashed rgba(57,44,37,.18);display:flex;align-items:center;justify-content:center;font-size:11px;color:rgba(57,44,37,.45);text-align:center;pointer-events:none}
.lc .sheet-wrap{position:absolute;inset:0;background:rgba(57,44,37,.18);display:flex;align-items:flex-end;justify-content:center;pointer-events:auto;animation:lcfade .18s ease}
.lc .sheet{width:100%;max-width:560px;max-height:78%;background:${C.bg};border-radius:22px 22px 0 0;border:1px solid ${C.border};box-shadow:0 -6px 30px rgba(57,44,37,.18);display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom,0px);animation:lcup .22s cubic-bezier(.2,.8,.2,1)}
@media (min-width:760px){.lc .sheet-wrap{align-items:center}.lc .sheet{border-radius:22px;max-height:84%}}
.lc .sheet-h{display:flex;align-items:center;gap:10px;padding:14px 14px 10px 18px;border-bottom:1px solid ${C.border}}
.lc .sheet-h h2{margin:0;font-family:${FONT_SERIF};font-size:21px;font-weight:600;flex:1;line-height:1.15}
.lc .sheet-h .sub{font-size:12.5px;color:${C.inkSoft};font-family:${FONT_UI};font-weight:500;margin-top:2px}
.lc .close{width:36px;height:36px;border-radius:18px;background:${C.card};border:1px solid ${C.border};font-size:18px;color:${C.inkSoft};flex:none}
.lc .sheet-b{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 14px 18px;touch-action:pan-y}
.lc .card{background:${C.card};border:1px solid ${C.border};border-radius:16px;padding:12px 14px;margin-bottom:10px}
.lc .card h3{margin:0 0 8px;font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:${C.inkSoft};font-weight:700}
.lc .row{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid ${C.border}}
.lc .row:first-of-type{border-top:none}
.lc .row .grow{flex:1;min-width:0}
.lc .row .t1{font-weight:600}
.lc .row .t2{font-size:12.5px;color:${C.inkSoft}}
.lc .muted{color:${C.inkSoft}}
.lc .tag{display:inline-block;font-size:11px;font-weight:650;padding:2px 7px;border-radius:8px;background:${C.bg};border:1px solid ${C.border};color:${C.inkSoft};margin-right:4px}
.lc .tag.bad{color:${C.negativeInk};border-color:#E9C3BD;background:#FBEDEA}
.lc .tag.good{color:${C.assetsInk};border-color:#CFE0C9;background:#EFF6EC}
.lc .meter{height:7px;border-radius:4px;background:${C.border};overflow:hidden}
.lc .meter i{display:block;height:100%;border-radius:4px}
.lc .emoji{width:36px;height:36px;border-radius:11px;background:${C.bg};display:flex;align-items:center;justify-content:center;font-size:19px;flex:none;border:1px solid ${C.border}}
.lc .stepper{display:flex;align-items:center;gap:4px}
.lc .stepper button{width:32px;height:32px;border-radius:10px;background:${C.bg};border:1px solid ${C.border};font-size:17px;font-weight:700}
.lc .stepper span{min-width:22px;text-align:center;font-weight:700}
.lc .toasts{position:absolute;left:50%;transform:translateX(-50%);top:calc(var(--lc-top) + 156px);display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;width:min(92vw,420px)}
.lc .toast{padding:8px 14px;font-size:13.5px;border-radius:14px;background:rgba(57,44,37,.88);color:${C.card};box-shadow:0 3px 12px rgba(57,44,37,.2);animation:lcfade .2s ease;text-align:center;pointer-events:none}
.lc .toast.action{pointer-events:auto;cursor:pointer}
.lc .toast.good{background:rgba(69,105,63,.92)}
.lc .toast.bad{background:rgba(158,63,54,.92)}
.lc .modal-wrap{position:absolute;inset:0;background:rgba(57,44,37,.32);display:flex;align-items:center;justify-content:center;padding:18px;pointer-events:auto;animation:lcfade .2s ease}
.lc .modal{width:100%;max-width:400px;background:${C.card};border-radius:22px;border:1px solid ${C.border};box-shadow:0 10px 40px rgba(57,44,37,.25);padding:18px;animation:lcpop .25s cubic-bezier(.2,.8,.2,1)}
.lc .modal h2{font-family:${FONT_SERIF};font-size:22px;margin:4px 0 6px;font-weight:600}
.lc .modal p{margin:0 0 14px;color:${C.inkSoft};font-size:14.5px}
.lc .dlg{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;pointer-events:auto;background:linear-gradient(to bottom,rgba(57,44,37,0) 0%,rgba(57,44,37,.28) 45%,rgba(57,44,37,.5) 100%);animation:lcfade .2s ease}
.lc .dlg-inner{max-width:620px;width:100%;margin:0 auto;padding:0 12px calc(env(safe-area-inset-bottom,0px) + 12px)}
.lc .dlg-head{display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px}
.lc .dlg-card{background:${C.card};border:1px solid ${C.border};border-radius:20px;box-shadow:0 8px 30px rgba(57,44,37,.22);padding:12px 14px}
.lc .lines{max-height:30vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:2px 0 8px;touch-action:pan-y}
.lc .line{max-width:86%;padding:8px 12px;border-radius:15px;font-size:14.5px}
.lc .line.me{align-self:flex-end;background:${C.bg};border:1px solid ${C.border}}
.lc .line.them{align-self:flex-start;background:#F6E7DF;border:1px solid #EBD3C6}
.lc .line .who{font-size:11px;font-weight:700;color:${C.inkSoft};margin-bottom:1px}
.lc .topics{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.lc .topics button{padding:8px 12px;border-radius:14px;background:${C.bg};border:1px solid ${C.border};font-size:13.5px;font-weight:600;min-height:38px}
.lc .say{display:flex;gap:6px;margin-top:8px}
.lc .say input{flex:1;min-width:0;height:40px;border-radius:13px;border:1px solid ${C.border};background:#fff;padding:0 12px}
.lc .title{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(ellipse at 30% 20%,#FFF6E8 0%,${C.bg} 55%,#F1E4D3 100%);pointer-events:auto}
.lc .title-card{max-width:420px;width:100%;text-align:center}
.lc .title h1{font-family:${FONT_SERIF};font-weight:600;font-size:40px;line-height:1.02;margin:10px 0 8px;letter-spacing:-.3px}
.lc .title .tag-line{font-family:${FONT_SERIF};font-style:italic;color:${C.inkSoft};font-size:16px;margin-bottom:22px}
.lc .field{display:flex;flex-direction:column;gap:4px;text-align:left;margin-bottom:10px}
.lc .field label{font-size:12px;font-weight:700;color:${C.inkSoft};letter-spacing:.4px;text-transform:uppercase}
.lc .field input,.lc .field select{height:44px;border-radius:13px;border:1px solid ${C.border};background:#fff;padding:0 12px;font-size:16px}
.lc .seg{display:flex;gap:4px;background:${C.card};border:1px solid ${C.border};border-radius:13px;padding:3px}
.lc .seg button{flex:1;height:38px;border-radius:10px;font-weight:600;font-size:14px;color:${C.inkSoft}}
.lc .seg button.on{background:${C.ink};color:${C.card}}
.lc .recenter{position:absolute;right:calc(env(safe-area-inset-right,0px) + 56px);top:calc(var(--lc-top) + 112px);pointer-events:auto}
.lc .skipbtn{position:absolute;right:calc(env(safe-area-inset-right,0px) + 10px);top:calc(var(--lc-top) + 66px);width:40px;height:40px;font-size:15px;pointer-events:auto;display:flex;align-items:center;justify-content:center}
.lc .zoom{position:absolute;right:calc(env(safe-area-inset-right,0px) + 10px);top:calc(var(--lc-top) + 112px);display:flex;flex-direction:column;gap:6px;pointer-events:auto}
.lc .zoom button{width:38px;height:38px;border-radius:12px;font-size:18px;font-weight:700}
.lc .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.lc .stat{background:${C.bg};border:1px solid ${C.border};border-radius:12px;padding:8px 10px}
.lc .stat b{display:block;font-size:17px}
.lc .stat span{font-size:11.5px;color:${C.inkSoft}}
.lc .saved{position:absolute;left:calc(env(safe-area-inset-left,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 14px);font-size:11px;color:${C.inkFaint};pointer-events:none}
@media (max-width:520px){.lc .hud-top{gap:6px}.lc .tabs button{min-width:52px}.lc .speeds button{min-width:31px;height:36px;font-size:12px;border-radius:10px}.lc .clock{padding:6px 10px}.lc .clock .t{font-size:17px}.lc .clock .d{font-size:11px}.lc .money{padding:7px 10px;font-size:14px}.lc .money small{display:none}.lc .act{font-size:13.5px;min-height:42px}.lc .act.main{font-size:14.5px;min-height:48px}.lc .act .ic{width:30px;height:30px;font-size:15px}.lc .act.main .ic{width:36px;height:36px}}
@media (orientation:landscape) and (max-height:500px){.lc .needs{top:calc(var(--lc-top) + 60px)}.lc .skipbtn{top:calc(var(--lc-top) + 60px)}.lc .chip{top:calc(var(--lc-top) + 60px);left:auto;right:calc(var(--lc-right) + 60px);transform:none;max-width:calc(100vw - 420px)}.lc .toasts{top:calc(var(--lc-top) + 108px)}.lc .zoom{top:calc(var(--lc-top) + 108px)}.lc .recenter{top:calc(var(--lc-top) + 108px)}.lc .sheet{max-height:92%}.lc .actions{bottom:calc(env(safe-area-inset-bottom,0px) + 66px)}}
@keyframes lcfade{from{opacity:0}to{opacity:1}}
@keyframes lcup{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
@keyframes lcpop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}
`;
