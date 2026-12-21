import{j as y}from"./globals-DJ4G6q2t.js";function f(t,o,r,i=.5){const l=[[0,-1],[.9511,-.309],[.5878,.809],[-.5878,.809],[-.9511,-.309]],e=[[.5878,-.809],[.9511,.309],[0,1],[-.9511,.309],[-.5878,-.809]],s=[];for(let c=0;c<5;c++)s.push(`${(t+l[c][0]*r).toFixed(2)},${(o+l[c][1]*r).toFixed(2)}`),s.push(`${(t+e[c][0]*r*i).toFixed(2)},${(o+e[c][1]*r*i).toFixed(2)}`);return s.join(" ")}function n(t,o,r){const i=(e,s)=>parseInt(e.slice(1+s*2,3+s*2),16),l=e=>Math.round(i(t,e)+(i(o,e)-i(t,e))*r).toString(16).padStart(2,"0");return`#${l(0)}${l(1)}${l(2)}`}function u(t="#3d8bff",o=64){const r=`ys${t.replace("#","")}`,i=n(t,"#ffffff",.78),l=n(t,"#000000",.62),e=f(32,33,27),s=f(32,33,14,.62);return`<svg xmlns="http://www.w3.org/2000/svg" width="${o}" height="${o}" viewBox="0 0 64 64" aria-hidden="true">
<defs>
<linearGradient id="${r}a" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${i}"/><stop offset=".28" stop-color="${t}"/><stop offset="1" stop-color="${l}"/></linearGradient>
<linearGradient id="${r}b" x1="20" y1="14" x2="44" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff" stop-opacity=".85"/><stop offset=".5" stop-color="${t}" stop-opacity=".25"/><stop offset="1" stop-color="${l}" stop-opacity=".1"/></linearGradient>
</defs>
<polygon points="${e}" fill="url(#${r}a)" stroke="url(#${r}a)" stroke-width="5" stroke-linejoin="round"/>
<polygon points="${s}" fill="url(#${r}b)"/>
<path d="M32 8 L32 33 M57 25 L32 33 M48 52 L32 33 M16 52 L32 33 M7 25 L32 33" stroke="#ffffff" stroke-opacity=".28" stroke-width="1.4" stroke-linecap="round"/>
<path d="M54 9 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6z" fill="${i}" opacity=".95"/>
<path d="M9 50 l1.1 3 3 1.1 -3 1.1 -1.1 3 -1.1 -3 -3 -1.1 3 -1.1z" fill="${i}" opacity=".8"/>
</svg>`}const x={bronze:{hi:"#f0b27a",mid:"#cd7f32",lo:"#7a4318",rim:"#a8641f",ribbon:"#d63a4b"},silver:{hi:"#ffffff",mid:"#c4ccd8",lo:"#7d8999",rim:"#9aa5b4",ribbon:"#3d8bff"},gold:{hi:"#fff3b0",mid:"#ffd24a",lo:"#b97a00",rim:"#e0a100",ribbon:"#d63a4b"}};function w(t,o=48){const r=x[t],i=`ym${t}`;return`<svg xmlns="http://www.w3.org/2000/svg" width="${o}" height="${o}" viewBox="0 0 48 48" aria-hidden="true">
<defs><radialGradient id="${i}" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="${r.hi}"/><stop offset=".55" stop-color="${r.mid}"/><stop offset="1" stop-color="${r.lo}"/></radialGradient></defs>
<path d="M13 1 L24 22 L19 24 L8 3 Z" fill="${r.ribbon}"/><path d="M35 1 L24 22 L29 24 L40 3 Z" fill="${r.ribbon}"/>
<path d="M13 1 L18 1 L26 20 L24 22 Z" fill="#ffffff" opacity=".35"/>
<circle cx="24" cy="31" r="15.5" fill="url(#${i})" stroke="${r.rim}" stroke-width="1.6"/>
<circle cx="24" cy="31" r="11" fill="none" stroke="${r.hi}" stroke-opacity=".7" stroke-width="1.4"/>
<polygon points="${f(24,31.6,8,.45)}" fill="${r.lo}" fill-opacity=".72" stroke="${r.lo}" stroke-opacity=".72" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M14 24 Q18 17 26 16" stroke="#ffffff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round" fill="none"/>
</svg>`}function M(t=52){return`<svg xmlns="http://www.w3.org/2000/svg" width="${t}" height="${Math.round(t*56/52)}" viewBox="0 0 52 56" aria-hidden="true">
<defs><linearGradient id="ycup" x1="8" y1="4" x2="44" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffd24a"/><stop offset="1" stop-color="#b97a00"/></linearGradient></defs>
<path d="M12 11 Q2 11 4 21 Q6 30 15 30" fill="none" stroke="#e0a100" stroke-width="3.2" stroke-linecap="round"/>
<path d="M40 11 Q50 11 48 21 Q46 30 37 30" fill="none" stroke="#e0a100" stroke-width="3.2" stroke-linecap="round"/>
<path d="M11 5 H41 V21 Q41 36 26 38 Q11 36 11 21 Z" fill="url(#ycup)" stroke="#e0a100" stroke-width="1.6" stroke-linejoin="round"/>
<rect x="22.5" y="37" width="7" height="8" fill="#e0a100"/>
<rect x="14" y="44" width="24" height="5.5" rx="2" fill="url(#ycup)" stroke="#e0a100" stroke-width="1.4"/>
<rect x="10" y="49" width="32" height="5" rx="2" fill="#b97a00"/>
<polygon points="${f(26,21.5,7.5,.45)}" fill="#b97a00" fill-opacity=".7" stroke="#b97a00" stroke-opacity=".7" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M16 9 Q15.5 22 22 31" stroke="#ffffff" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round" fill="none"/>
</svg>`}function a(t="idle",o={}){const r=o.star??"#3d8bff",i=t==="happy"||t==="cheer",l=t==="hurt",e=l?"#e8a090":"#e3a982",s=i?'<path d="M48 35 Q52 30 56 35" fill="none" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/><path d="M64 35 Q68 30 72 35" fill="none" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/>':l?'<path d="M48 31 l8 7 M56 31 l-8 7" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/><path d="M64 31 l8 7 M72 31 l-8 7" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/>':'<ellipse cx="52" cy="34" rx="3.2" ry="2.8" fill="#fff"/><ellipse cx="68" cy="34" rx="3.2" ry="2.8" fill="#fff"/><circle cx="52.6" cy="34.4" r="1.8" fill="#2b1d15"/><circle cx="68.6" cy="34.4" r="1.8" fill="#2b1d15"/>',c=l?'<path d="M46 26 L57 29 M74 26 L63 29" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>':'<path d="M46 28 Q52 24.5 57 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/><path d="M63 28 Q68 24.5 74 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>',p=i?'<path d="M52 52 Q60 62 68 52 Q60 55 52 52 Z" fill="#7a2a22" stroke="#7a3b2a" stroke-width="1.2" stroke-linejoin="round"/><path d="M54 53.4 Q60 56 66 53.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>':l?'<ellipse cx="60" cy="54" rx="5" ry="4.4" fill="#7a2a22"/>':'<path d="M52.5 52 Q60 57.5 67.5 51.5" fill="none" stroke="#7a3b2a" stroke-width="2.2" stroke-linecap="round"/>',h=`
<path d="M33 72 Q20 88 22 112 L33 113 Q33 94 43 80 Z" fill="#15171f"/><path d="M87 72 Q100 88 98 112 L87 113 Q87 94 77 80 Z" fill="#15171f"/>
<circle cx="27.5" cy="116" r="6.5" fill="${e}"/><circle cx="92.5" cy="116" r="6.5" fill="${e}"/>`,k=`
<path d="M33 72 Q16 66 12 40 L23 37 Q26 58 43 70 Z" fill="#15171f"/><path d="M87 72 Q104 66 108 40 L97 37 Q94 58 77 70 Z" fill="#15171f"/>
<circle cx="17.5" cy="33" r="6.5" fill="${e}"/><circle cx="102.5" cy="33" r="6.5" fill="${e}"/>`;return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 170" aria-hidden="true">
<ellipse cx="60" cy="165" rx="34" ry="4.6" fill="#000" opacity=".35"/>
<path d="M40 118 L38 156 L55 156 L58 118 Z" fill="#0f1118"/><path d="M62 118 L65 156 L82 156 L80 118 Z" fill="#0f1118"/>
<path d="M33 156 Q34 150 40 150 L56 150 L57 160 L33 161 Z" fill="#050507"/><path d="M63 160 L64 150 L80 150 Q86 150 87 156 L87 161 Z" fill="#050507"/>
${t==="cheer"?k:h}
<path d="M32 74 Q31 63 45 61 L75 61 Q89 63 88 74 L84 122 L36 122 Z" fill="#15171f"/>
<path d="M46 61 L60 96 L74 61 Z" fill="#f4f4f7"/>
<path d="M46 61 L56 98 L40 80 Z" fill="#242836"/><path d="M74 61 L64 98 L80 80 Z" fill="#242836"/>
<path d="M57 63 L63 63 L65 95 L60 102 L55 95 Z" fill="#8c1d2c"/><path d="M56.5 63 h7 l-1 5 h-5z" fill="#6e1420"/>
<path d="M60 122 V104" stroke="#2c3040" stroke-width="1.4"/><circle cx="60" cy="110" r="1.4" fill="#4a5068"/><circle cx="60" cy="117" r="1.4" fill="#4a5068"/>
<g transform="translate(30 71)">${d(r,26)}</g>
<g transform="translate(72 79)">
<path d="M3 0 L6 13 M13 0 L10 13" stroke="#d63a4b" stroke-width="2" stroke-linecap="round"/>
<circle cx="8" cy="16" r="5" fill="#ffd24a" stroke="#e0a100" stroke-width="1"/>
<path d="M14 3 L16 14" stroke="#3d8bff" stroke-width="1.8" stroke-linecap="round"/><circle cx="17" cy="17" r="4" fill="#c4ccd8" stroke="#9aa5b4" stroke-width="1"/>
<path d="M-4 5 L-3 16" stroke="#d63a4b" stroke-width="1.8" stroke-linecap="round"/><circle cx="-3" cy="19" r="3.6" fill="#cd7f32" stroke="#a8641f" stroke-width="1"/>
</g>
<rect x="52" y="52" width="16" height="12" rx="4" fill="${l?"#d89080":"#cf9670"}"/>
<ellipse cx="38.5" cy="38" rx="4.4" ry="5.4" fill="${e}"/><ellipse cx="81.5" cy="38" rx="4.4" ry="5.4" fill="${e}"/>
<circle cx="60" cy="36" r="22.5" fill="${e}"/>
<path d="M37.5 33 Q35 12 60 10.5 Q85 12 82.5 33 Q80 24 72 21.5 Q60 18.5 48 21.5 Q40 24 37.5 33 Z" fill="#2b1d15"/>
<path d="M40 22 Q44 17 49 16.5" stroke="#4b3426" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>
<path d="M60 38 Q56.5 45 60 46.5 Q63.5 45 60 38" fill="#c98f66"/>
${s}${c}
<path d="M38.5 40 Q39 60 60 62 Q81 60 81.5 40 Q77 50 70 49.6 Q60 53.4 50 49.6 Q43 50 38.5 40 Z" fill="#3a2a22"/>
<path d="M49 47 Q60 41.5 71 47 Q65 51 60 50 Q55 51 49 47 Z" fill="#33241c"/>
<g fill="#4b382d" opacity=".75"><circle cx="45" cy="45" r=".9"/><circle cx="48" cy="48.5" r=".9"/><circle cx="44" cy="50" r=".9"/><circle cx="75" cy="45" r=".9"/><circle cx="72" cy="48.5" r=".9"/><circle cx="76" cy="50" r=".9"/><circle cx="50" cy="56" r=".9"/><circle cx="70" cy="56" r=".9"/><circle cx="60" cy="59" r=".9"/></g>
${p}
${l?'<g fill="#ffd24a"><path d="M24 16 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/><path d="M96 10 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6z"/></g>':""}
</svg>`}function d(t,o){const r=u(t,o).replace(/^<svg[^>]*>/,"").replace(/<\/svg>$/,"");return`<g transform="scale(${(o/64).toFixed(4)})">${r}</g>`}function g(t=34){return`<svg xmlns="http://www.w3.org/2000/svg" width="${t}" height="${t}" viewBox="28 4 70 70" aria-hidden="true">
<circle cx="60" cy="36" r="22.5" fill="#e3a982"/>
<ellipse cx="38.5" cy="38" rx="4.4" ry="5.4" fill="#e3a982"/><ellipse cx="81.5" cy="38" rx="4.4" ry="5.4" fill="#e3a982"/>
<path d="M37.5 33 Q35 12 60 10.5 Q85 12 82.5 33 Q80 24 72 21.5 Q60 18.5 48 21.5 Q40 24 37.5 33 Z" fill="#2b1d15"/>
<path d="M60 38 Q56.5 45 60 46.5 Q63.5 45 60 38" fill="#c98f66"/>
<ellipse cx="52" cy="34" rx="3.2" ry="2.8" fill="#fff"/><ellipse cx="68" cy="34" rx="3.2" ry="2.8" fill="#fff"/><circle cx="52.6" cy="34.4" r="1.8" fill="#2b1d15"/><circle cx="68.6" cy="34.4" r="1.8" fill="#2b1d15"/>
<path d="M46 28 Q52 24.5 57 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/><path d="M63 28 Q68 24.5 74 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>
<path d="M38.5 40 Q39 60 60 62 Q81 60 81.5 40 Q77 50 70 49.6 Q60 53.4 50 49.6 Q43 50 38.5 40 Z" fill="#3a2a22"/>
<path d="M49 47 Q60 41.5 71 47 Q65 51 60 50 Q55 51 49 47 Z" fill="#33241c"/>
<path d="M52.5 52 Q60 57.5 67.5 51.5" fill="none" stroke="#7a3b2a" stroke-width="2.2" stroke-linecap="round"/>
<g transform="translate(66 44)">${d("#3d8bff",34)}</g>
</svg>`}function $(t){switch(t){case"figure":return a("idle");case"happy":return a("happy");case"hurt":return a("hurt");case"cup":return M(52);default:return w(t,48)}}function b({size:t=34}){return y.jsx("span",{role:"img","aria-label":"ყაველა",style:{display:"inline-flex",lineHeight:0,flexShrink:0},dangerouslySetInnerHTML:{__html:g(t)}})}export{b as Y,u as a,M as c,a as f,w as m,$ as s};
