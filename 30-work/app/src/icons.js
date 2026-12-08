// 国风矢量图标与卡面插画（v0.5 定稿视觉规范）。
// 所有图标与插画为纯 SVG 字符串函数，不依赖外部图片或 DOM，自测可直接校验。

export const CAT_STYLE = {
  WATER:  { name: '山水', color: '#4ea8d8', tint: '#d6ebf5', sub: '溪流·远山' },
  WOOD:   { name: '草木', color: '#4aa876', tint: '#d8eee1', sub: '竹影·花枝' },
  LIGHT:  { name: '光影', color: '#d6982a', tint: '#f7ebd0', sub: '斜照·月光' },
  SOUND:  { name: '声音', color: '#8e6cc9', tint: '#e6ddf5', sub: '琴声·鸟鸣' },
  TRAVEL: { name: '行旅', color: '#c97942', tint: '#f3e1d3', sub: '舟行·山径' },
  HUMAN:  { name: '人情', color: '#ce5949', tint: '#f5dcd8', sub: '书信·旧友' },
};

export const TECH_SHORT = {
  fanzhou: '取1摸1·水',
  denggao: '看3选2·登',
  fuqin: '取1静1·声',
  fangyou: '取1可应邀',
  yeyou: '取1静1·月',
  caixie: '取1换1·花',
  linguang: '静意 +1',
  yibu: '刷新所见',
  jiejing: '成景转意象',
  kuizeng: '取所见 1',
  liuzhu: '保留踪迹',
  suiyu: '改换天气',
};

export function catIconSvg(cat, stroke = '#fff') {
  switch (cat) {
    case 'WATER':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10.5l3.5-5 3 4 2-2.5 3.5 3.5"/><path d="M2 13c2-1.2 4 1.2 6 0s4 1.2 6 0"/></svg>`;
    case 'WOOD':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round"><path d="M8 13.5V3.5"/><path d="M8 8.5c2.5-.5 4.2-2.2 4.5-4.2-2.2.2-3.8 1.7-4.5 4.2z" fill="${stroke}" fill-opacity="0.25"/><path d="M8 10.5c-2.3-.5-3.8-1.9-4.2-3.8 2 .2 3.5 1.5 4.2 3.8z" fill="${stroke}" fill-opacity="0.25"/></svg>`;
    case 'LIGHT':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="3" fill="${stroke}" fill-opacity="0.28"/><path d="M8 2v1.8M8 12.2V14M2 8h1.8M12.2 8H14M3.8 3.8l1.2 1.2M11 11l1.2 1.2M12.2 3.8L11 5M5 11l-1.2 1.2"/></svg>`;
    case 'SOUND':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round"><path d="M3 10.5c1.5-4.5 3-4.5 4.5 0s3 4.5 4.5 0 1.2-2 1.5-2.5"/><path d="M4 5.5c2-1.8 6-1.8 8 0" stroke-opacity="0.7"/></svg>`;
    case 'TRAVEL':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 10.5h11l-1.8 2.5H4.3l-1.8-2.5z" fill="${stroke}" fill-opacity="0.22"/><path d="M8 10.5V4l4 4.5H8"/></svg>`;
    case 'HUMAN':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="11" height="8" rx="1.4" fill="${stroke}" fill-opacity="0.2"/><path d="M3 5l5 3.8L13 5"/></svg>`;
    default:
      return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.5"><circle cx="8" cy="8" r="4"/></svg>`;
  }
}

export function weatherIconSvg(w) {
  switch (w) {
    case 'W01': // 晴光
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#ffd873" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="3" fill="rgba(255,216,115,0.3)"/><path d="M8 2v1.8M8 12.2V14M2 8h1.8M12.2 8H14M3.8 3.8l1.2 1.2M11 11l1.2 1.2M12.2 3.8L11 5M5 11l-1.2 1.2"/></svg>`;
    case 'W02': // 微雨
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#8fd3f4" stroke-width="1.5" stroke-linecap="round"><path d="M4 8.5a2.6 2.6 0 0 1 .4-5 3.4 3.4 0 0 1 6.4.9 2.1 2.1 0 0 1 .2 4.1H4z"/><path d="M5.5 11l-.7 2.2M8.5 11l-.7 2.2M11.5 11l-.7 2.2"/></svg>`;
    case 'W03': // 流云
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#cfe6f7" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 11a2.7 2.7 0 0 1 .5-5.3 3.6 3.6 0 0 1 6.8 1 2.2 2.2 0 0 1 .3 4.3H3.5z" fill="rgba(207,230,247,0.22)"/><path d="M5 13.3h6" stroke="#9ecae8"/></svg>`;
    case 'W04': // 山风
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#9be3b7" stroke-width="1.5" stroke-linecap="round"><path d="M2 6h8.5a1.8 1.8 0 1 0-1.5-2.6"/><path d="M2 9.2h10.5a1.7 1.7 0 1 1-1.4 2.5"/><path d="M3 12.2h4.5"/></svg>`;
    default:
      return weatherIconSvg('W01');
  }
}

export function traceIconSvg(t) {
  switch (t) {
    case 'WATERSIDE':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#7dd1f5" stroke-width="1.6" stroke-linecap="round"><path d="M2 6.5c2-1.5 4 1.5 6 0s4 1.5 6 0M2 10.5c2-1.5 4 1.5 6 0s4 1.5 6 0"/></svg>`;
    case 'SUMMIT':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#9be3b7" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12.5L7 4.5l3 4.5 2-2.5 2 6H2z" fill="rgba(155,227,183,0.2)"/></svg>`;
    case 'SOUNDTRACE':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#d7c3ff" stroke-width="1.6" stroke-linecap="round"><path d="M2 8.5c1.5-3.5 3-3.5 4.5 0s3 3.5 4.5 0 1.5-2 2.5 0"/></svg>`;
    case 'COMPANY':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#ffa294" stroke-width="1.5" stroke-linecap="round"><circle cx="5.8" cy="5.5" r="2"/><circle cx="10.8" cy="6" r="1.7"/><path d="M2.5 12.5c.6-2 2-3 3.3-3s2.7 1 3.3 3M9.5 12.5c.4-1.4 1.3-2.2 2.4-2.2s1.6.8 2 2.2"/></svg>`;
    case 'MOONLIGHT':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#ffe49e" stroke-width="1.5" stroke-linecap="round"><path d="M11 10.5A4.8 4.8 0 0 1 5.5 4a4.8 4.8 0 1 0 5.5 6.5z" fill="rgba(255,228,158,0.28)"/></svg>`;
    case 'BLOSSOM':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#f7a8b8" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="1.6" fill="#ffe29e" stroke="none"/><circle cx="8" cy="4.4" r="1.8" fill="rgba(247,168,184,0.25)"/><circle cx="11.3" cy="6.8" r="1.8" fill="rgba(247,168,184,0.25)"/><circle cx="10" cy="10.7" r="1.8" fill="rgba(247,168,184,0.25)"/><circle cx="6" cy="10.7" r="1.8" fill="rgba(247,168,184,0.25)"/><circle cx="4.7" cy="6.8" r="1.8" fill="rgba(247,168,184,0.25)"/></svg>`;
    case 'QUIET':
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#7de6af" stroke-width="1.5"><path d="M8 2.5C6.5 5.2 4.3 6.8 4.3 9.3a3.7 3.7 0 0 0 7.4 0C11.7 6.8 9.5 5.2 8 2.5z" fill="rgba(125,230,175,0.28)"/></svg>`;
    default:
      return `<svg viewBox="0 0 16 16" fill="none" stroke="#e6c67c" stroke-width="1.5"><circle cx="8" cy="8" r="3.5"/></svg>`;
  }
}

export function statIconSvg(kind, active = true) {
  if (kind === 'score') {
    return `<svg viewBox="0 0 16 16" fill="none"><path d="M8 1.6l1.95 4.02 4.43.62-3.22 3.1.78 4.4L8 11.62l-3.94 2.12.78-4.4-3.22-3.1 4.43-.62L8 1.6z" fill="#f0bc52" stroke="#fff3cf" stroke-width="0.9" stroke-linejoin="round"/></svg>`;
  }
  if (kind === 'ap') {
    const stroke = active ? '#ffd873' : '#ff8c7a';
    return `<svg viewBox="0 0 16 16" fill="none" stroke="${stroke}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2h8M4 14h8"/><path d="M5 2v2.4c0 1.4 1.4 2.5 3 3.6 1.6-1.1 3-2.2 3-3.6V2"/><path d="M5 14v-2.4c0-1.4 1.4-2.5 3-3.6 1.6 1.1 3 2.2 3 3.6V14"/>${active ? `<path d="M6.3 12.2h3.4L8 10.2z" fill="${stroke}" stroke="none"/>` : ''}</svg>`;
  }
  return `<svg viewBox="0 0 16 16" fill="none" stroke="#7de6af" stroke-width="1.4" stroke-linejoin="round"><path d="M8 2.5C6.4 5.2 4.4 7 4.4 9.5a3.6 3.6 0 0 0 7.2 0C11.6 7 9.6 5.2 8 2.5z" fill="rgba(125,230,175,0.28)"/><path d="M3 10.5c1.5.8 3.2 1.8 5 1.8s3.5-1 5-1.8" stroke-linecap="round"/></svg>`;
}

export function equipIconSvg(effectId) {
  switch (effectId) {
    case 'guqin':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#e6c67c" stroke-width="1.6" stroke-linecap="round"><path d="M4 18L18 4c1.2 1.2 1.8 2.8 1.2 4.2l-11 11C6.8 19.8 5.2 19.2 4 18z" fill="rgba(230,198,124,0.16)"/><path d="M7.5 16.5l9-9M9.5 18.5l8-8"/></svg>`;
    case 'huajuan':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#e6c67c" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="6" width="16" height="12" rx="2" fill="rgba(230,198,124,0.14)"/><path d="M7 15l3.5-4.5 2.5 3 2-2.5 2.5 4"/></svg>`;
    case 'shuxia':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#e6c67c" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="6" width="16" height="13" rx="2" fill="rgba(230,198,124,0.14)"/><path d="M4 11h16M10 11v3h4v-3"/></svg>`;
    case 'qingzhou':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#8fd3f4" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h16l-2.5 3.2H6.5L4 16z" fill="rgba(143,211,244,0.18)"/><path d="M12 16V6l6 7h-6"/></svg>`;
    case 'zhuzhang':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#7de6af" stroke-width="1.7" stroke-linecap="round"><path d="M16 4L8 20"/><path d="M14.5 7l2.5 1.2M12.5 11l2.5 1.2M10.5 15l2.5 1.2"/></svg>`;
    case 'fengdeng':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#ffd873" stroke-width="1.6" stroke-linecap="round"><path d="M9 4h6M12 4v2.5"/><rect x="7.5" y="6.5" width="9" height="11" rx="3" fill="rgba(255,216,115,0.22)"/><path d="M9.5 17.5l2.5 2.5 2.5-2.5"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#f0bc52" stroke-width="1.6" stroke-dasharray="2.5 2.5"><circle cx="12" cy="12" r="7"/><path d="M12 8.8v6.4M8.8 12h6.4" stroke-dasharray="none"/></svg>`;
  }
}

export function actionIconSvg(key) {
  switch (key) {
    case 'caifeng':
      return `<svg class="act-svg" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 25c4-9 12-15 20-16-2 9-8 16-17 18-1.5.3-2.5-.7-3-2z" fill="rgba(255,255,255,0.16)"/><path d="M8 25c4-4 9-8 15-11"/><path d="M21 7l4 1-1 4"/></svg>`;
    case 'jingguan':
      return `<svg class="act-svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 5c-3 5-7 8-7 12a7 7 0 0 0 14 0c0-4-4-7-7-12z" fill="rgba(255,255,255,0.14)"/><circle cx="14" cy="17" r="2.2" fill="#8be6b4" stroke="none"/></svg>`;
    case 'yingyao':
      return `<svg class="act-svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="20" height="14" rx="2.5" fill="rgba(255,255,255,0.1)"/><path d="M5 8.5l9 6.5 9-6.5"/></svg>`;
    case 'kongming':
      return `<svg class="act-svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="14" cy="14" r="7.5" fill="rgba(255,255,255,0.12)"/><path d="M14 4v2.5M14 21.5V24M4 14h2.5M21.5 14H24"/><circle cx="14" cy="14" r="2.2" fill="#d7c3ff" stroke="none"/></svg>`;
    case 'endDay':
      return `<svg class="act-svg" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M23.5 22.8A9.5 9.5 0 0 1 13.2 9.5a9.5 9.5 0 1 0 13.3 13.3z" fill="rgba(255,235,180,0.28)"/><path d="M24 9l1.2 2.4L27.6 12l-2.4 1.2L24 15.6l-1.2-2.4L20.4 12l2.4-1.2L24 9z" fill="#ffe29e" stroke="none"/></svg>`;
    default:
      return '';
  }
}

export function cardArtSvg(key) {
  switch (key) {
    case 'WATER':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#cfe4ee"/><path d="M0 36 L14 18 L27 30 L42 12 L56 26 L64 20 L64 52 L0 52 Z" fill="#4f8da8" opacity="0.58"/><path d="M8 38 L22 22 L37 35 L49 23 L64 38 L64 52 L0 52 Z" fill="#2f6680" opacity="0.74"/><path d="M4 42 Q18 39 32 42 T60 42" stroke="#f5f9fa" stroke-width="1.6" stroke-linecap="round" opacity="0.88"/><path d="M10 47 Q24 45 38 47 T58 47" stroke="#f5f9fa" stroke-width="1.2" stroke-linecap="round" opacity="0.68"/></svg>`;
    case 'WOOD':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#d7ecdc"/><path d="M18 52 L22 4 M42 52 L39 8" stroke="#2f6b4b" stroke-width="2.6" stroke-linecap="round"/><path d="M18 35 H22 M19 21 H23 M39 32 H43 M38 18 H42" stroke="#eef5e8" stroke-width="1.2"/><path d="M21 22 C30 18 35 12 37 8 C30 11 25 16 21 22 Z" fill="#3a865c"/><path d="M20 30 C11 27 7 22 5 18 C12 20 17 24 20 30 Z" fill="#499d6e"/><path d="M40 24 C49 20 55 15 58 11 C50 13 44 18 40 24 Z" fill="#2d6e4c"/><path d="M40 36 C48 34 54 30 57 26 C49 28 44 31 40 36 Z" fill="#4ba373"/></svg>`;
    case 'LIGHT':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#f6e4b8"/><circle cx="42" cy="18" r="10" fill="#f7cf6a" opacity="0.45"/><circle cx="42" cy="18" r="6.5" fill="#fff7da" stroke="#d89228" stroke-width="1.3"/><path d="M0 37 Q16 30 32 36 T64 33 L64 52 L0 52 Z" fill="#8b6935" opacity="0.45"/><path d="M35 41 H49 M32 45 H52 M37 49 H47" stroke="#fff6d6" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    case 'SOUND':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#e4d9f5"/><path d="M8 38 L52 18 C55 20 56 23 54 25 L14 44 C10 44 8 41 8 38 Z" fill="#5b3f82" stroke="#3c265c" stroke-width="1.3"/><path d="M14 37 L50 21 M16 40 L52 24" stroke="#f7e2a8" stroke-width="1"/><path d="M18 16 Q26 10 34 16 T50 14" stroke="#7d58b5" stroke-width="1.6" stroke-linecap="round" opacity="0.75"/><path d="M14 23 Q21 18 28 23" stroke="#7d58b5" stroke-width="1.3" stroke-linecap="round" opacity="0.55"/></svg>`;
    case 'TRAVEL':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#f0d9c2"/><path d="M0 34 Q18 22 36 31 T64 26 L64 52 L0 52 Z" fill="#b97b4c" opacity="0.32"/><path d="M16 36 H48 L43 42 H21 L16 36 Z" fill="#6b3e22"/><path d="M32 36 V14 L44 31 H32 Z" fill="#fbf3e2" stroke="#854e2b" stroke-width="1.3"/><path d="M8 45 Q24 43 40 45 T58 45" stroke="#fff7eb" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    case 'HUMAN':
      return `<svg viewBox="0 0 64 52" preserveAspectRatio="xMidYMid slice" fill="none"><rect width="64" height="52" fill="#f4d5ce"/><rect x="12" y="13" width="40" height="27" rx="3" fill="#fff8ee" stroke="#b64839" stroke-width="1.5"/><path d="M13 15 L32 28 L51 15" stroke="#b64839" stroke-width="1.4" fill="none"/><circle cx="32" cy="28" r="4.5" fill="#c94938"/><circle cx="32" cy="28" r="2.2" fill="#fde7d8"/></svg>`;
    /* 行动牌（A01–A06）专属矢量小画 */
    case 'fanzhou':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M12 29h40l-6 6H18l-6-6z" fill="#8fd3f4" opacity="0.82"/><path d="M32 29V9l12 15H32z" fill="#f7eed7" opacity="0.9"/><path d="M6 38q14-2 26 0t26 0" stroke="#8fd3f4" stroke-width="1.4" opacity="0.7"/></svg>`;
    case 'denggao':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M4 38L24 12l12 16 10-12 14 22H4z" fill="#7de6af" opacity="0.45" stroke="#b9f2d0" stroke-width="1.3"/><circle cx="48" cy="10" r="4" fill="#ffe29e" opacity="0.85"/></svg>`;
    case 'fuqin':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M6 34 L54 12 C57 14 57 18 54 20 L12 39 C8 39 6 37 6 34 Z" fill="#d9b25f" opacity="0.92"/><path d="M12 33 L51 15 M14 36 L52 18" stroke="#1b2a2a" stroke-width="1.2"/><circle cx="19" cy="14" r="5" fill="#ffe29e" opacity="0.3"/><circle cx="19" cy="14" r="3" fill="#fff2c8"/></svg>`;
    case 'fangyou':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><circle cx="24" cy="18" r="6" fill="#ffd8b5" opacity="0.85"/><circle cx="41" cy="19" r="5.5" fill="#f0bc52" opacity="0.75"/><path d="M14 36c2-7 6-10 10-10s8 3 10 10M32 36c1.5-6 5-9 9-9s7.5 3 9 9" stroke="#ffe7c2" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    case 'yeyou':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M38 28A12 12 0 0 1 26 10a12 12 0 1 0 12 18z" fill="#ffe49e"/><circle cx="46" cy="13" r="2" fill="#fff5d6"/><path d="M10 36q18-3 44 0" stroke="#9ecae8" stroke-width="1.4" opacity="0.65"/></svg>`;
    case 'caixie':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M14 38C22 28 34 18 50 12" stroke="#9be3b7" stroke-width="2" stroke-linecap="round"/><circle cx="30" cy="22" r="5" fill="#f7a8b8" opacity="0.85"/><circle cx="42" cy="16" r="4" fill="#ffd0da" opacity="0.9"/><circle cx="22" cy="29" r="3.5" fill="#f7a8b8" opacity="0.75"/></svg>`;
    /* 锦囊牌（T01–T06）专属矢量小画 */
    case 'linguang':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><circle cx="32" cy="22" r="11" fill="#ffe29e" opacity="0.22"/><path d="M32 7l3.5 11.5L47 22l-11.5 3.5L32 37l-3.5-11.5L17 22l11.5-3.5L32 7z" fill="#ffe4a1"/></svg>`;
    case 'yibu':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M16 17h26l-5-5M48 27H22l5 5" stroke="#ffcab8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'jiejing':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><rect x="10" y="7" width="44" height="30" rx="4" stroke="#f5b8a4" stroke-width="1.5" fill="rgba(255,214,200,0.12)"/><path d="M14 30 L26 17 L35 26 L43 18 L51 30 Z" fill="#f0a894" opacity="0.65"/><circle cx="44" cy="14" r="3.5" fill="#ffe29e"/></svg>`;
    case 'kuizeng':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><rect x="15" y="12" width="34" height="22" rx="3" stroke="#ffcab8" stroke-width="1.6" fill="rgba(255,214,200,0.12)"/><path d="M16 14l16 11 16-11" stroke="#ffcab8" stroke-width="1.5"/><circle cx="32" cy="24" r="3.5" fill="#ffe29e"/></svg>`;
    case 'liuzhu':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><circle cx="32" cy="22" r="12" stroke="#ffd8b5" stroke-width="1.8" fill="rgba(255,216,181,0.12)"/><path d="M32 14v8l6 4" stroke="#ffe4a1" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'suiyu':
      return `<svg viewBox="0 0 64 44" preserveAspectRatio="xMidYMid slice" fill="none"><circle cx="24" cy="18" r="6" fill="#ffe29e" opacity="0.85"/><path d="M24 29a5 5 0 0 1 1-9.8 6.5 6.5 0 0 1 12.2 1.8 4 4 0 0 1 .5 8H24z" fill="#cfe6f7" opacity="0.78"/></svg>`;
    default:
      return cardArtSvg('jiejing');
  }
}

// 将规则库中任意诗景的 verify AST 转成紧凑的纯图标条件槽序列（数据驱动，12 首诗全覆盖）。
// 每个原子段返回 {kind:'weather'|'trace'|'quiet', iconKey, met, title}；组间返回 {op:'/'|'+'}。
export function verifyTokens(E, verifyNode, s) {
  const N = {
    wn: (w) => (E.cards.weather_names && E.cards.weather_names[w]) || w,
    tr: (t) => (E.cards.traces && E.cards.traces[t]) || t,
  };
  const env = {weather: s.effWeather, traces: s.traces || [], quiet: s.quiet || 0};

  function summarize(node) {
    if (!node) return [];
    if (node.op === 'weather_in') {
      const ws = node.args || [];
      const met = ws.includes(env.weather);
      const activeW = met ? env.weather : ws[0];
      const title = ws.map(N.wn).join('/');
      return [{kind: 'weather', iconKey: activeW, met, title}];
    }
    if (node.op === 'trace') {
      const t = node.args[0];
      return [{kind: 'trace', iconKey: t, met: env.traces.includes(t), title: N.tr(t)}];
    }
    if (node.op === 'quiet_at_least') {
      const q = node.args[0];
      return [{kind: 'quiet', iconKey: 'QUIET', met: env.quiet >= q, title: `静意≥${q}`}];
    }
    if (node.op === 'any') {
      const subs = (node.args || []).map((a) => ({node: a, items: summarize(a), met: E.evalCond(a, env)}));
      // 紧排：若全部为原子，用 '/' 连接；若作为大景 all 的子项且超过 2 个，浓缩显示优先命中项
      const out = [];
      subs.forEach((sub, idx) => {
        if (idx > 0) out.push({op: '/'});
        out.push(...sub.items);
      });
      return out;
    }
    if (node.op === 'all') {
      const out = [];
      (node.args || []).forEach((a, idx) => {
        if (idx > 0) out.push({op: '+'});
        // 子项若为 any（如「临水或会友」），为防止三材目标卡太挤，浓缩为 1 枚代表图标（命中哪个显哪个，悬停看全名）
        if (a.op === 'any') {
          const hit = a.args.find((sub) => E.evalCond(sub, env)) || a.args[0];
          const one = summarize(hit)[0];
          const allTitles = a.args.flatMap((sub) => summarize(sub).filter((x) => x.title).map((x) => x.title));
          if (one) out.push({...one, met: E.evalCond(a, env), title: allTitles.join('/')});
        } else {
          out.push(...summarize(a));
        }
      });
      return out;
    }
    return [];
  }

  return summarize(verifyNode);
}
