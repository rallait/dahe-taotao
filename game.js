'use strict';


/* =========================================================
   《大河滔滔》 1948 豫东—淮海 兵棋推演
   数字化实现：六角格 · 算子 · CRT · 补给 · 事件 · AI
   ========================================================= */

const APP_VERSION = 'v1.4.0';
const APP_BUILD = '2026-12-01 21:37';
function stampBuild() {
  const el = document.getElementById('buildTag');
  if (el) el.textContent = APP_VERSION + ' · ' + APP_BUILD + ' · 脚本已加载';
  console.log('[大河滔滔] ' + APP_VERSION + ' / ' + APP_BUILD);
}

/* ---------------- 基础几何 ---------------- */
const MAPW = 1120, MAPH = 700;
// 原数据基准 15×11；本版棋盘加密一倍至 21×15（165 → 315 格）
const OCOLS = 15, OROWS = 11;
const NCOLS = 21, NROWS = 15, HEXS = 30;
const HEXW = Math.sqrt(3) * HEXS;
const hx = (c, r) => HEXW * (c + 0.5 * (r & 1)) + HEXW / 2 + 8;
const hy = (r) => HEXS * (1.5 * r + 1) + 8;
const key = (c, r) => c + ',' + r;
const sx = c => Math.round(c * (NCOLS - 1) / (OCOLS - 1));
const sy = r => Math.round(r * (NROWS - 1) / (OROWS - 1));

/* 六角格直线：把任意两点展开成相邻格序列，供铁路/公路加密 */
function oddrToCube(c, r) { const x = c - (r - (r & 1)) / 2; return [x, -x - r, r]; }
function cubeDist(a, b) {
  const A = oddrToCube(a[0], a[1]), B = oddrToCube(b[0], b[1]);
  return (Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2])) / 2;
}
/* 贪心逐格走位：保证展开后的相邻格序列真正连通 */
function expandPath(points) {
  const out = [[points[0][0], points[0][1]]];
  for (let i = 1; i < points.length; i++) {
    const target = points[i];
    let guard = 0;
    while ((out[out.length - 1][0] !== target[0] || out[out.length - 1][1] !== target[1]) && guard++ < 400) {
      const cur = out[out.length - 1];
      let best = null, bd = 1e9;
      for (const nb of neighbors(cur[0], cur[1])) {
        const d = cubeDist(nb, target);
        if (d < bd) { bd = d; best = nb; }
      }
      if (!best) break;
      out.push(best);
    }
  }
  return out;
}

function hexPoints(cx, cy) {
  const r = HEXS * 1.02;
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 180 * (60 * i - 30);
    pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(' ');
}

const NB_EVEN = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const NB_ODD  = [[1,0],[1,1],[0,1],[-1,0],[-1,-1],[0,-1]];
function neighbors(c, r) {
  const off = (r & 1) ? NB_ODD : NB_EVEN;
  const out = [];
  for (const [dc, dr] of off) {
    const nc = c + dc, nr = r + dr;
    if (nc >= 0 && nc < NCOLS && nr >= 0 && nr < NROWS) out.push([nc, nr]);
  }
  return out;
}
function isAdj(c1, r1, c2, r2) { return neighbors(c1, r1).some(([c, r]) => c === c2 && r === r2); }

/* ---------------- 地形 ---------------- */
/* 原 15×11 地形，按最近邻加密采样到 21×15，保留山川走向 */
const LEGACY_TERRAIN = [
  '..RRRRRRRR.....', // 0 黄河
  '...............', // 1
  '...............', // 2
  '....H.....H....', // 3 丘陵
  '.....R.........', // 4 贾鲁河
  '......R........', // 5 涡河
  '.......R.......', // 6
  '........R......', // 7
  '...............', // 8
  '...............', // 9
  '...............'  // 10
];
const TERRAIN_ROWS = [];
for (let r = 0; r < NROWS; r++) {
  const or = Math.round(r * (OROWS - 1) / (NROWS - 1));
  let row = '';
  for (let c = 0; c < NCOLS; c++) {
    const oc = Math.round(c * (OCOLS - 1) / (NCOLS - 1));
    row += (LEGACY_TERRAIN[or] || '')[oc] || '.';
  }
  TERRAIN_ROWS.push(row);
}

const LEGACY_LOCATIONS = [
  { id:'kaifeng',  name:'开封',   col:2,  row:4, type:'city', vp:3 },
  { id:'lankao',   name:'兰封',   col:3,  row:3, type:'town', vp:1 },
  { id:'minquan',  name:'民权',   col:4,  row:2, type:'town', vp:1 },
  { id:'ningling', name:'宁陵',   col:5,  row:2, type:'town', vp:1 },
  { id:'shangqiu', name:'商丘',   col:6,  row:2, type:'city', vp:2 },
  { id:'dangshan', name:'砀山',   col:8,  row:2, type:'town', vp:1 },
  { id:'huangkou', name:'黄口',   col:9,  row:2, type:'town', vp:1 },
  { id:'xuzhou',   name:'徐州',   col:11, row:2, type:'city', vp:6 },
  { id:'jiawang',  name:'贾汪',   col:12, row:1, type:'town', vp:1 },
  { id:'taierzhuang', name:'台儿庄', col:13, row:1, type:'town', vp:1 },
  { id:'xinan',    name:'新安镇', col:13, row:2, type:'town', vp:1 },
  { id:'nianzhuang', name:'碾庄', col:13, row:3, type:'town', vp:2 },
  { id:'qixian',   name:'杞县',   col:3,  row:5, type:'town', vp:1 },
  { id:'suixian',  name:'睢县',   col:4,  row:4, type:'town', vp:1 },
  { id:'taikang',  name:'太康',   col:4,  row:6, type:'town', vp:1 },
  { id:'jiagou',   name:'夹沟',   col:10, row:4, type:'town', vp:1 },
  { id:'suxian',   name:'宿县',   col:10, row:5, type:'city', vp:3 },
  { id:'guzhen',   name:'固镇',   col:11, row:6, type:'town', vp:1 },
  { id:'bengbu',   name:'蚌埠',   col:11, row:8, type:'city', vp:4 },
  { id:'yongcheng', name:'永城',  col:8,  row:5, type:'town', vp:1 },
  { id:'chenguanzhuang', name:'陈官庄', col:9, row:5, type:'town', vp:2 },
  { id:'bozhou',   name:'亳州',   col:6,  row:6, type:'town', vp:1 },
  { id:'guoyang',  name:'涡阳',   col:7,  row:6, type:'town', vp:1 },
  { id:'mengcheng', name:'蒙城',  col:8,  row:7, type:'town', vp:1 },
  { id:'shuangduiji', name:'双堆集', col:9, row:6, type:'town', vp:2 },
  { id:'linhuan',  name:'临涣',   col:9,  row:8, type:'town', vp:1 },
  { id:'dianji',   name:'帝丘店', col:6,  row:5, type:'town', vp:1 }
];

/* 加密后补充的城镇/地名（新 21×15 坐标） */
const EXTRA_LOCATIONS = [
  { id:'chenliu',  name:'陈留',   col:2,  row:7,  type:'town', vp:1 },
  { id:'luowang',  name:'罗王',   col:3,  row:4,  type:'town', vp:1 },
  { id:'kaocheng', name:'考城',   col:5,  row:2,  type:'town', vp:1 },
  { id:'renheji',  name:'人和集', col:5,  row:5,  type:'town', vp:1 },
  { id:'liuhe',    name:'柳河',   col:7,  row:5,  type:'town', vp:1 },
  { id:'longtang', name:'龙塘岗', col:8,  row:5,  type:'town', vp:1 },
  { id:'chenxiaolou', name:'陈小楼', col:6, row:7, type:'town', vp:1 },
  { id:'tiefosi',  name:'铁佛寺', col:7,  row:7,  type:'town', vp:1 },
  { id:'longwangdian', name:'龙王店', col:8, row:7, type:'town', vp:2 },
  { id:'changgang', name:'长岗',  col:5,  row:8,  type:'town', vp:1 },
  { id:'chaozhuang', name:'潮庄', col:5,  row:9,  type:'town', vp:1 },
  { id:'xiayi',    name:'夏邑',   col:10, row:5,  type:'town', vp:1 },
  { id:'liudiq',   name:'刘堤圈', col:12, row:6,  type:'town', vp:1 },
  { id:'daxujia',  name:'大许家', col:15, row:5,  type:'town', vp:1 },
  { id:'pantang',  name:'潘塘',   col:15, row:4,  type:'town', vp:1 },
  { id:'caobaji',  name:'曹八集', col:17, row:4,  type:'town', vp:1 },
  { id:'yunhezhan', name:'运河站', col:18, row:5, type:'town', vp:1 },
  { id:'shuanggou', name:'双沟',  col:16, row:5,  type:'town', vp:1 },
  { id:'lingbi',   name:'灵璧',   col:18, row:6,  type:'town', vp:1 },
  { id:'sixian',   name:'泗县',   col:19, row:6,  type:'town', vp:1 },
  { id:'wuhe',     name:'五河',   col:18, row:8,  type:'town', vp:1 },
  { id:'nanpingji', name:'南坪集', col:12, row:9, type:'town', vp:1 },
  { id:'banqiao',  name:'板桥',   col:14, row:9,  type:'town', vp:1 },
  { id:'xinmaqiao', name:'新马桥', col:15, row:10, type:'town', vp:1 },
  { id:'caolaoji', name:'曹老集', col:16, row:12, type:'town', vp:1 },
  { id:'fengyang', name:'凤阳',   col:17, row:12, type:'town', vp:1 },
  { id:'linhuai',  name:'临淮关', col:18, row:12, type:'town', vp:1 }
];

const LOCATIONS = LEGACY_LOCATIONS
  .map(l => Object.assign({}, l, { col: sx(l.col), row: sy(l.row) }))
  .concat(EXTRA_LOCATIONS);

const LOC_BY_HEX = {};
LOCATIONS.forEach(l => { LOC_BY_HEX[key(l.col, l.row)] = l; });

/* 铁路：1948 年豫东实际线路——陇海干线、津浦干线、徐贾煤运支线 */
const LEGACY_RAIL = [
  [[2,4],[3,3],[4,2],[5,2],[6,2],[8,2],[9,2],[11,2]], // 陇海线 开封—兰封—民权—商丘—砀山—黄口—徐州
  [[11,2],[10,4],[10,5],[11,6],[11,8]],                // 津浦线 徐州—夹沟—宿县—固镇—蚌埠
  [[11,2],[12,1]]                                      // 徐贾支线（贾汪煤运）
];
const RAIL_PATHS = LEGACY_RAIL.map(p => expandPath(p.map(([c, r]) => [sx(c), sy(r)])));
const RAIL_HEX = new Set();
RAIL_PATHS.forEach(p => p.forEach(([c, r]) => RAIL_HEX.add(key(c, r))));

/* 公路：以战史与地方志可考的公路线为准（杞睢、杞太等） */
const ROADS = [
  { name:'开商公路',   pts:[[2,4],[3,5],[4,4],[5,2],[6,2]] },
  { name:'杞睢公路',   pts:[[3,5],[4,4]] },
  { name:'杞太公路',   pts:[[3,5],[4,6]] },
  { name:'商徐公路',   pts:[[6,2],[8,2],[9,2],[11,2]] },
  { name:'商亳公路',   pts:[[6,2],[6,4],[6,6]] },
  { name:'徐蚌公路',   pts:[[11,2],[10,5],[11,6],[11,8]] },
  { name:'商夏永公路', pts:[[6,2],[7,3],[8,5]] },
  { name:'萧永公路',   pts:[[11,3],[9,4],[8,5]] }
];
const DIRT_ROADS = [
  { name:'', pts:[[4,4],[6,3],[7,3]] },
  { name:'', pts:[[4,7],[5,8],[6,8]] },
  { name:'', pts:[[9,7],[8,7],[7,7]] },
  { name:'', pts:[[11,7],[9,8]] },
  { name:'', pts:[[11,10],[12,10],[13,9]] },
  { name:'', pts:[[16,8],[18,6],[19,6]] },
  { name:'', pts:[[18,4],[18,6]] },
  { name:'', pts:[[13,3],[15,4]] },
  { name:'', pts:[[6,6],[4,7]] },
  { name:'', pts:[[17,5],[18,5],[19,4]] },
  { name:'', pts:[[2,7],[4,7]] }
];
const ROAD_HEX = new Set();
ROADS.forEach(rd => expandPath(rd.pts.map(([c, r]) => [sx(c), sy(r)]))
  .forEach(([c, r]) => ROAD_HEX.add(key(c, r))));

const RIVERS = [
  { name:'黄 河', pts:[[0,1],[2,0],[4,0],[6,1],[8,1],[10,0],[12,0],[14,1],[16,1],[18,0],[20,1]], color:'#7fb0d0', w:7 },
  { name:'贾 鲁 河', pts:[[2,6],[3,5],[4,6],[5,7],[6,8],[6,10]], color:'#8fc0d8', w:3 },
  { name:'涡 河', pts:[[7,6],[9,7],[10,8],[11,10],[13,11]], color:'#8fbedb', w:4 },
  { name:'浍 河', pts:[[10,8],[11,9],[12,9],[13,10],[14,10]], color:'#8fbedb', w:3 },
  { name:'颍 河', pts:[[6,12],[8,12],[10,11],[12,11],[14,12]], color:'#8fbedb', w:3 }
];

function terrainAt(c, r) {
  const loc = LOC_BY_HEX[key(c, r)];
  if (loc) {
    return {
      code: loc.type === 'city' ? 'C' : 'T',
      name: loc.type === 'city' ? '城市' : '城镇',
      mv: loc.type === 'city' ? 2 : 1,
      defShift: loc.type === 'city' ? 2 : 1,
      cap: loc.type === 'city' ? 3 : 2,
      loc
    };
  }
  const ch = (TERRAIN_ROWS[r] || '')[c] || '.';
  if (ch === 'R') return { code:'R', name:'河流', mv:2, defShift:1, cap:2 };
  if (ch === 'H') return { code:'H', name:'丘陵', mv:2, defShift:1, cap:2 };
  if (ch === 'M') return { code:'M', name:'沼泽', mv:3, defShift:1, cap:2 };
  return { code:'.', name:'平原', mv:1, defShift:0, cap:2 };
}

/* ---------------- 剧本数据 ---------------- */
const SCENARIOS = {
  huaihai: {
    key:'huaihai',
    name:'淮海战役',
    date:'1948.11.6 — 1949.1.10',
    turns:16,
    daysPerTurn:4,
    killVp:4,
    objectives: [
      { id:'xuzhou', vp:6 }, { id:'kaifeng', vp:3 }, { id:'shangqiu', vp:2 },
      { id:'nianzhuang', vp:2 }, { id:'shuangduiji', vp:2 }, { id:'chenguanzhuang', vp:2 }
    ],
    subtitle:'徐州剿总 vs 华野·中野',
    brief: `
      <p>1948 年 11 月 6 日，华东野战军与中原野战军以徐州为中心发起淮海战役。国军徐州"剿总"辖第 2、7、12、13、16 兵团及绥靖区部队约 80 万人，沿陇海、津浦两路摆开"一点两线"的十字阵；解放军 60 万人，采取"先打弱敌、后打强敌"的方针，逐个分割围歼。</p>
      <h4>作战目标</h4>
      <ul>
        <li><b>解放军</b>：先围歼黄百韬第 7 兵团于碾庄，再歼黄维第 12 兵团于双堆集，最后解决徐州集团。占领徐州并歼灭 5 个以上国军军级单位即获决定性胜利。</li>
        <li><b>国军</b>：固守徐州、蚌埠两大枢纽，保住第 2 兵团主力，拖过 16 回合并按胜利点取胜。</li>
      </ul>
      <h4>剧本特殊规则</h4>
      <ul>
        <li>第 2 回合：第三绥靖区何基沣、张克侠率第 59、77 军起义，两军撤出战场。</li>
        <li>第 4 回合：黄维第 12 兵团自蒙城北进，由地图南缘（蒙城、双堆集以南）入场。</li>
        <li>每回合代表 4 天。</li>
      </ul>`,
    supply: {
      PLA: [{col:0,row:3},{col:0,row:5},{col:0,row:7},{col:1,row:4},{col:1,row:6}],
      NRA: [{id:'xuzhou'},{id:'bengbu'},{id:'shangqiu'}]
    },
    events: [
      { turn:2, type:'uprising', units:['n59','n77'],
        text:'第三绥靖区何基沣、张克侠率第59、77军在贾汪、台儿庄起义，所部撤出战场。' },
      { turn:4, type:'note', text:'黄维第12兵团由蒙城北进，企图解徐州之围。' }
    ],
    units: [
      // ---- 解放军 ----
      { id:'hy1',  side:'PLA', name:'华野第1纵队', short:'1纵',  comm:'叶飞',   type:'inf',  str:7, ma:5, col:3, row:5 },
      { id:'hy3',  side:'PLA', name:'华野第3纵队', short:'3纵',  comm:'何以祥', type:'inf',  str:6, ma:5, col:2, row:6 },
      { id:'hy4',  side:'PLA', name:'华野第4纵队', short:'4纵',  comm:'陶勇',   type:'inf',  str:7, ma:5, col:3, row:6 },
      { id:'hy6',  side:'PLA', name:'华野第6纵队', short:'6纵',  comm:'王必成', type:'inf',  str:6, ma:5, col:4, row:7 },
      { id:'hy8',  side:'PLA', name:'华野第8纵队', short:'8纵',  comm:'王建安', type:'inf',  str:6, ma:5, col:5, row:3 },
      { id:'hy9',  side:'PLA', name:'华野第9纵队', short:'9纵',  comm:'聂凤智', type:'inf',  str:6, ma:5, col:6, row:3 },
      { id:'hy10', side:'PLA', name:'华野第10纵队', short:'10纵', comm:'宋时轮', type:'inf',  str:5, ma:4, col:4, row:4 },
      { id:'hy11', side:'PLA', name:'华野第11纵队', short:'11纵', comm:'管文蔚', type:'inf',  str:4, ma:5, col:5, row:5 },
      { id:'hy13', side:'PLA', name:'华野第13纵队', short:'13纵', comm:'周志坚', type:'inf',  str:4, ma:5, col:6, row:4 },
      { id:'hyT',  side:'PLA', name:'华野特种兵纵队', short:'特纵', comm:'陈锐霆', type:'arty', str:5, ma:3, col:4, row:5 },
      { id:'lnz',  side:'PLA', name:'鲁中南纵队', short:'鲁中', comm:'傅秋涛', type:'inf', str:3, ma:5, col:7, row:3 },
      { id:'lgz',  side:'PLA', name:'两广纵队', short:'两广', comm:'曾生', type:'inf', str:3, ma:5, col:8, row:4 },
      { id:'zy1',  side:'PLA', name:'中野第1纵队', short:'中1', comm:'杨勇',   type:'inf', str:5, ma:5, col:7, row:7 },
      { id:'zy2',  side:'PLA', name:'中野第2纵队', short:'中2', comm:'陈再道', type:'inf', str:4, ma:5, col:6, row:7 },
      { id:'zy3',  side:'PLA', name:'中野第3纵队', short:'中3', comm:'陈锡联', type:'inf', str:5, ma:5, col:8, row:8 },
      { id:'zy6',  side:'PLA', name:'中野第6纵队', short:'中6', comm:'王近山', type:'inf', str:4, ma:5, col:9, row:8 },
      // ---- 国军 ----
      { id:'n25',  side:'NRA', name:'第25军', short:'25军', comm:'黄百韬', type:'inf',  str:6, ma:5, col:12, row:3 },
      { id:'n64',  side:'NRA', name:'第64军', short:'64军', comm:'刘镇湘', type:'inf',  str:4, ma:5, col:13, row:3 },
      { id:'n100', side:'NRA', name:'第100军', short:'100军', comm:'周志道', type:'inf', str:4, ma:5, col:13, row:2 },
      { id:'n44',  side:'NRA', name:'第44军', short:'44军', comm:'王泽浚', type:'inf',  str:3, ma:5, col:12, row:2 },
      { id:'n5',   side:'NRA', name:'第5军', short:'5军', comm:'邱清泉', type:'mech',  str:8, ma:6, col:11, row:3 },
      { id:'n70',  side:'NRA', name:'第70军', short:'70军', comm:'高吉人', type:'inf',  str:5, ma:5, col:10, row:2 },
      { id:'n74',  side:'NRA', name:'第74军', short:'74军', comm:'邱维达', type:'inf',  str:6, ma:5, col:10, row:3 },
      { id:'n12',  side:'NRA', name:'第12军', short:'12军', comm:'舒荣',   type:'inf',  str:4, ma:5, col:12, row:4 },
      { id:'n8',   side:'NRA', name:'第8军', short:'8军', comm:'李弥',    type:'inf',  str:5, ma:5, col:11, row:4 },
      { id:'n9',   side:'NRA', name:'第9军', short:'9军', comm:'黄淑',    type:'inf',  str:4, ma:5, col:12, row:5 },
      { id:'n41',  side:'NRA', name:'第41军', short:'41军', comm:'胡临聪', type:'inf', str:4, ma:5, col:13, row:5 },
      { id:'n47',  side:'NRA', name:'第47军', short:'47军', comm:'汪匣锋', type:'inf', str:4, ma:5, col:12, row:6 },
      { id:'n39',  side:'NRA', name:'第39军', short:'39军', comm:'王伯勋', type:'inf', str:3, ma:4, col:11, row:9 },
      { id:'n54',  side:'NRA', name:'第54军', short:'54军', comm:'阙汉骞', type:'inf', str:4, ma:5, col:12, row:9 },
      { id:'n99',  side:'NRA', name:'第99军', short:'99军', comm:'胡长青', type:'inf', str:3, ma:4, col:12, row:8 },
      { id:'n59',  side:'NRA', name:'第59军', short:'59军', comm:'何基沣', type:'inf', str:4, ma:4, col:12, row:1 },
      { id:'n77',  side:'NRA', name:'第77军', short:'77军', comm:'张克侠', type:'inf', str:4, ma:4, col:13, row:1 },
      { id:'nxz',  side:'NRA', name:'徐州守备', short:'徐州', comm:'剿总直属', type:'gar', str:3, ma:3, col:11, row:2 },
      { id:'n18',  side:'NRA', name:'第18军', short:'18军', comm:'杨伯涛', type:'mech', str:7, ma:6, col:8, row:9, entry:{ turn:4 } },
      { id:'n10',  side:'NRA', name:'第10军', short:'10军', comm:'覃道善', type:'inf',  str:4, ma:5, col:9, row:9, entry:{ turn:4 } },
      { id:'n14',  side:'NRA', name:'第14军', short:'14军', comm:'熊绶春', type:'inf',  str:3, ma:5, col:10, row:9, entry:{ turn:4 } },
      { id:'n85',  side:'NRA', name:'第85军', short:'85军', comm:'吴绍周', type:'inf',  str:4, ma:5, col:8, row:10, entry:{ turn:4 } }
    ],
    victory: {
      decap: { city:'xuzhou', kills:5 }
    }
  },

  yudong: {
    key:'yudong',
    name:'豫东战役',
    date:'1948.6.17 — 7.6',
    turns:12,
    daysPerTurn:1,
    maBonus:1,
    killVp:3,
    objectives: [
      { id:'kaifeng', vp:5 }, { id:'shangqiu', vp:2 }, { id:'longwangdian', vp:2 },
      { id:'dianji', vp:2 }, { id:'tiefosi', vp:1 }, { id:'chenxiaolou', vp:1 },
      { id:'qixian', vp:2 }, { id:'suixian', vp:2 }, { id:'minquan', vp:1 }, { id:'ningling', vp:1 }
    ],
    subtitle:'华野西线兵团 vs 中原国军',
    brief: `
      <p>1948 年 6 月，华野代司令员粟裕决心"先打开封、再歼援敌"。6 月 17 日，陈唐兵团（第3、8 纵队）奔袭河南省会开封，22 日攻克；国军急调邱清泉、区寿年、黄百韬等部驰援。华野随即弃守开封，以主力在睢县、杞县之间合围区寿年兵团，经六昼夜激战将其全歼。</p>
      <h4>作战目标</h4>
      <ul>
        <li><b>解放军</b>：12 回合内攻克开封，并歼灭区寿年兵团（第72、75 师及新编第21 旅）即获大胜；否则按胜利点判定。</li>
        <li><b>国军</b>：守住开封与商丘，救援区寿年兵团，拖过 12 回合。</li>
      </ul>
      <h4>剧本特殊规则</h4>
      <ul>
        <li>开局国军分为三个互不相连的集群：区寿年兵团（睢县—杞县）、邱清泉兵团（商丘—砀山）、黄百韬兵团（徐州以西）；开封为被围的独立守军（整编第66师等）。</li>
        <li>第 3 回合起，邱清泉兵团（第5军、第83师）自商丘西援。</li>
        <li>第 6 回合，黄百韬兵团（第25师、第3快速纵队、交警第2总队）由徐州西进，到达帝丘店。</li>
        <li>每回合代表 1 天。</li>
      </ul>
      <h4>史料依据</h4>
      <ul class="clean">
        <li>开封守军：整编第66师师部率第13旅、整编第68师1个团及河南保安第1、2旅等约3万人，由李仲辛指挥（人民网《豫东战役：粟裕斗胆直陈战中原》、百科《豫东战役》）。</li>
        <li>区寿年兵团：整编第75、72师及新编第21旅，由民权经睢县、杞县迂回开封（同上）。</li>
        <li>邱清泉兵团：整编第5军与整编第83师；黄百韬兵团：整编第25师、第3快速纵队、交警第2总队，7月1日到帝丘店（百科《豫东战役》）。</li>
        <li>公路：杞县—太康、杞县—睢县两条公路为当时主要横向通道（人民网《"排炮不动，必是十纵"——恶战睢杞》）；铁路以陇海（开封—徐州）、津浦（徐州—蚌埠）及徐贾煤运支线为主。</li>
      </ul>`,
    supply: {
      PLA: [{col:0,row:2},{col:0,row:3},{col:0,row:4},{col:0,row:5},{col:0,row:6},{col:0,row:7},{col:1,row:3},{col:1,row:5},{col:1,row:7}],
      NRA: [{id:'kaifeng'},{id:'shangqiu'},{id:'xuzhou'},{col:8,row:2},{col:9,row:2},{id:'bengbu'}]
    },
    events: [
      { turn:2, type:'note', text:'区寿年兵团由民权经睢县、杞县迂回开封，与邱清泉兵团之间出现约40公里间隙。' },
      { turn:3, type:'note', text:'邱清泉兵团（第5军、第83师）自商丘西援，企图与区寿年兵团东西对进。' },
      { turn:6, type:'note', text:'黄百韬兵团（第25师、第3快速纵队、交警第2总队）由徐州西进，到达帝丘店。' }
    ],
    units: [
      { id:'hy1',  side:'PLA', name:'华野第1纵队', short:'1纵',  comm:'叶飞',   type:'inf', str:7, ma:5, col:4, row:1 },
      { id:'hy3',  side:'PLA', name:'华野第3纵队', short:'3纵',  comm:'孙继先', type:'inf', str:6, ma:5, col:3, row:4 },
      { id:'hy4',  side:'PLA', name:'华野第4纵队', short:'4纵',  comm:'陶勇',   type:'inf', str:7, ma:5, col:5, row:1 },
      { id:'hy6',  side:'PLA', name:'华野第6纵队', short:'6纵',  comm:'王必成', type:'inf', str:6, ma:5, col:5, row:3 },
      { id:'hy8',  side:'PLA', name:'华野第8纵队', short:'8纵',  comm:'张仁初', type:'inf', str:6, ma:5, col:2, row:5 },
      { id:'hy10', side:'PLA', name:'华野第10纵队', short:'10纵', comm:'宋时轮', type:'inf', str:5, ma:4, col:3, row:6 },
      { id:'hy11', side:'PLA', name:'中野第11纵队', short:'11纵', comm:'王秉璋', type:'inf', str:4, ma:5, col:4, row:2 },
      { id:'hyT',  side:'PLA', name:'华野特种兵纵队', short:'特纵', comm:'陈锐霆', type:'arty', str:5, ma:3, col:2, row:5 },
      { id:'lg',   side:'PLA', name:'两广纵队', short:'两广', comm:'曾生', type:'inf', str:3, ma:5, col:4, row:3 },
      { id:'n66',  side:'NRA', name:'整编第66师', short:'66师', comm:'李仲辛', type:'gar', str:5, ma:3, col:2, row:4 },
      { id:'nb1',  side:'NRA', name:'河南保安第1旅', short:'保安', comm:'刘茂恩', type:'gar', str:2, ma:2, col:2, row:4 },
      { id:'q72',  side:'NRA', name:'整编第72师', short:'72师', comm:'余锦源', type:'inf', str:4, ma:4, col:4, row:5 },
      { id:'q75',  side:'NRA', name:'整编第75师', short:'75师', comm:'沈澄年', type:'inf', str:4, ma:4, col:4, row:4 },
      { id:'q21',  side:'NRA', name:'新编第21旅', short:'21旅', comm:'李文密', type:'inf', str:2, ma:4, col:5, row:4 },
      { id:'n5',   side:'NRA', name:'第5军', short:'5军', comm:'邱清泉', type:'mech', str:8, ma:6, col:7, row:2 },
      { id:'n83',  side:'NRA', name:'整编第83师', short:'83师', comm:'周志道', type:'inf', str:5, ma:5, col:8, row:2 },
      { id:'n25',  side:'NRA', name:'整编第25师', short:'25师', comm:'黄百韬', type:'inf', str:5, ma:5, col:10, row:3 },
      { id:'nfast', side:'NRA', name:'第3快速纵队', short:'快纵', comm:'—', type:'mech', str:3, ma:6, col:10, row:2 },
      { id:'njj',  side:'NRA', name:'交警第2总队', short:'交警2总', comm:'—', type:'gar', str:2, ma:4, col:9, row:3 }
    ],
    victory: {
      decap: { city:'kaifeng', killsIds:['q72','q75','q21'] }
    }
  }
};

/* ---------------- 兵力编成预设 ---------------- */
/* 每套预设 = 战力系数 + 机动修正 + 增援算子；开局前可分别为双方挑选 */
const PRESETS = {
  huaihai: {
    PLA: [
      { key:'std',   name:'标准编成', desc:'历史序列：华野 12 个纵队 + 中野 4 个纵队', strMul:1,    maAdd:0,  add:[] },
      { key:'heavy', name:'重兵强攻', desc:'增调渤海纵队、特纵重炮团；战力 +10%，机动 −1', strMul:1.10, maAdd:-1, add:[
        { id:'p_pla_bl',   side:'PLA', name:'渤海纵队',     short:'渤海', comm:'袁也烈', type:'inf',  str:4, ma:4, col:0, row:4 },
        { id:'p_pla_arty', side:'PLA', name:'特纵重炮团',   short:'重炮', comm:'陈锐霆', type:'arty', str:4, ma:3, col:1, row:2 }
      ] },
      { key:'light', name:'轻装疾进', desc:'增调侦察支队；战力 −15%，机动 +1', strMul:0.85, maAdd:1, add:[
        { id:'p_pla_rec', side:'PLA', name:'侦察支队', short:'侦察', comm:'纵队直属', type:'inf', str:2, ma:7, col:0, row:6 }
      ] }
    ],
    NRA: [
      { key:'std',   name:'标准编成', desc:'历史序列：徐州剿总 18 个军级单位', strMul:1,    maAdd:0,  add:[] },
      { key:'heavy', name:'重兵集团', desc:'增调第2兵团预备队、第13兵团；战力 +10%，机动 −1', strMul:1.10, maAdd:-1, add:[
        { id:'p_nra_2b',  side:'NRA', name:'第2兵团预备队', short:'2预', comm:'邱清泉', type:'mech', str:5, ma:6, col:14, row:4 },
        { id:'p_nra_13b', side:'NRA', name:'第13兵团',      short:'13兵', comm:'李弥',   type:'inf',  str:4, ma:5, col:14, row:3 }
      ] },
      { key:'light', name:'机动防御', desc:'增调交警总队；战力 −15%，机动 +1', strMul:0.85, maAdd:1, add:[
        { id:'p_nra_tp', side:'NRA', name:'交警总队', short:'交警', comm:'剿总直属', type:'gar', str:2, ma:5, col:14, row:5 }
      ] }
    ]
  },
  yudong: {
    PLA: [
      { key:'std',   name:'标准编成', desc:'历史序列：华野西线兵团 9 个纵队', strMul:1,    maAdd:0,  add:[] },
      { key:'heavy', name:'重兵强攻', desc:'增调渤海纵队、特纵重炮团；战力 +10%，机动 −1', strMul:1.10, maAdd:-1, add:[
        { id:'p_pla_bl',   side:'PLA', name:'渤海纵队',   short:'渤海', comm:'袁也烈', type:'inf',  str:4, ma:4, col:0, row:4 },
        { id:'p_pla_arty', side:'PLA', name:'特纵重炮团', short:'重炮', comm:'陈锐霆', type:'arty', str:4, ma:3, col:1, row:2 }
      ] },
      { key:'light', name:'轻装疾进', desc:'增调侦察支队；战力 −15%，机动 +1', strMul:0.85, maAdd:1, add:[
        { id:'p_pla_rec', side:'PLA', name:'侦察支队', short:'侦察', comm:'纵队直属', type:'inf', str:2, ma:7, col:0, row:6 }
      ] }
    ],
    NRA: [
      { key:'std',   name:'标准编成', desc:'历史序列：中原国军 10 个师/旅级单位（含开封守军）', strMul:1,    maAdd:0,  add:[] },
      { key:'heavy', name:'重兵集团', desc:'增调第13兵团、快速纵队；战力 +10%，机动 −1', strMul:1.10, maAdd:-1, add:[
        { id:'p_nra_13b', side:'NRA', name:'第13兵团', short:'13兵', comm:'李弥',   type:'inf',  str:4, ma:5, col:12, row:3 },
        { id:'p_nra_fast',side:'NRA', name:'快速纵队', short:'快纵', comm:'兵团直属', type:'mech', str:5, ma:6, col:12, row:5 }
      ] },
      { key:'light', name:'机动防御', desc:'增调交警总队；战力 −15%，机动 +1', strMul:0.85, maAdd:1, add:[
        { id:'p_nra_tp', side:'NRA', name:'交警总队', short:'交警', comm:'剿总直属', type:'gar', str:2, ma:5, col:12, row:2 }
      ] }
    ]
  }
};

function presetFor(side) {
  const list = (PRESETS[G.s.key] || {})[side] || [];
  return list.find(p => p.key === G.presets[side]) || list[0] || null;
}

/* 把预设应用到本局算子：统一战力/机动修正，再补入增援算子 */
function applyPresets() {
  ['PLA', 'NRA'].forEach(side => {
    const p = presetFor(side);
    if (!p) return;
    G.units.filter(u => u.side === side).forEach(u => {
      u.str = Math.max(1, Math.round(u.str * p.strMul));
      u.ma = Math.max(3, Math.min(8, u.ma + (p.maAdd || 0)));
      u.maxStr = u.str;
    });
    (p.add || []).forEach(t => {
      G.units.push({
        ...t, col: sx(t.col), row: sy(t.row),
        ma: t.ma + (G.s.maBonus || 0),
        maxStr: t.str, dead: false, moved: false, attacked: false,
        pending: !!t.entry, supply: true
      });
    });
  });
}

/* ---------------- 全局状态 ---------------- */
const G = {
  s: null,
  units: [],
  turn: 1,
  side: 'PLA',
  selected: null,
  reach: null,
  human: 'PLA',          // 玩家执哪一方：'PLA' | 'NRA' | null（双人同机）
  aiBoth: false,         // AI 互打：双方均由电脑操作
  busy: false,
  over: false,
  control: {},
  log: [],
  gen: 0,
  mods: { PLA: 0, NRA: 0 },   // 玩家手动强度修正（百分比）
  mood: { PLA: 1, NRA: 1 },   // 每局 AI 性格系数（进攻阈值）
  presets: { PLA: 'std', NRA: 'std' },  // 双方兵力编成预设
  hover: null,
  battleOpen: false,
  lastBattle: null
};

const TYPE_NAME = { inf:'步兵', mech:'机械化', arty:'炮兵', gar:'守备' };
const SIDE_NAME = { PLA:'解放军', NRA:'国军' };

/* ---------------- 工具 ---------------- */
function unitsAt(c, r) {
  return G.units.filter(u => !u.dead && !u.pending && u.col === c && u.row === r);
}
function unitById(id) { return G.units.find(u => u.id === id); }
function aliveUnits(side) {
  return G.units.filter(u => !u.dead && !u.pending && (!side || u.side === side));
}
function enemyOf(side) { return side === 'PLA' ? 'NRA' : 'PLA'; }
function aiSide() {
  if (G.aiBoth) return G.side === 'PLA' || G.side === 'NRA' ? G.side : null;
  return G.human ? enemyOf(G.human) : null;
}
function isAITurn() { const a = aiSide(); return !G.over && a !== null && a === G.side; }
function canAct() { return !G.busy && !G.over && !G.battleOpen && !isAITurn(); }
function inEnemyZOC(c, r, side) {
  return aliveUnits(enemyOf(side)).some(u => isAdj(u.col, u.row, c, r));
}
function hexName(c, r) {
  const loc = LOC_BY_HEX[key(c, r)];
  if (loc) return loc.name;
  return 'ABCDEFGHIJKLMNOPQRSTU'[c] + (r + 1);
}

/* ---------------- 地图渲染 ---------------- */
const TERR_FILL = { '.':'#dccfa8', 'R':'#a6c6dc', 'H':'#c0ad7b', 'M':'#a7bb8e', 'T':'#f0e6c8', 'C':'#f6efd7' };

function renderMap() {
  const svg = document.getElementById('mapSvg');
  let s = `<rect x="0" y="0" width="${MAPW}" height="${MAPH}" fill="#e7dab8"/>`;

  for (let r = 0; r < NROWS; r++) {
    for (let c = 0; c < NCOLS; c++) {
      const t = terrainAt(c, r);
      const fill = TERR_FILL[t.code] || TERR_FILL['.'];
      const cx = hx(c, r), cy = hy(r);
      const sw = t.code === 'C' ? 2.4 : (t.code === 'T' ? 1.3 : 1);
      s += `<polygon class="hex" data-hex="${c},${r}" points="${hexPoints(cx, cy)}" fill="${fill}" stroke-width="${sw}"/>`;
    }
  }

  // 公路
  ROADS.forEach(rd => {
    const pts = expandPath(rd.pts.map(([c, r]) => [sx(c), sy(r)])).map(([c, r]) => `${hx(c, r)},${hy(r)}`).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="#6b4f2c" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" opacity=".68"/>`;
    s += `<polyline points="${pts}" fill="none" stroke="#f3e7c6" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`;
  });
  // 土路
  DIRT_ROADS.forEach(rd => {
    const pts = expandPath(rd.pts.map(([c, r]) => [sx(c), sy(r)])).map(([c, r]) => `${hx(c, r)},${hy(r)}`).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="#7c6845" stroke-width="1.8" stroke-dasharray="2 5" stroke-linecap="round" opacity=".9"/>`;
  });

  // 铁路
  RAIL_PATHS.forEach(path => {
    const pts = path.map(([c, r]) => `${hx(c, r)},${hy(r)}`).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="#4a3a1f" stroke-width="3.8" stroke-linejoin="round" opacity=".72"/>`;
    s += `<polyline points="${pts}" fill="none" stroke="#f2e8cf" stroke-width="1.3" stroke-dasharray="4 5"/>`;
  });

  // 河流
  RIVERS.forEach(rv => {
    const pts = rv.pts.map(([c, r]) => `${hx(c, r)},${hy(r)}`).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="${rv.color}" stroke-width="${rv.w}" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
    const mid = rv.pts[Math.floor(rv.pts.length / 2)];
    s += `<text x="${hx(mid[0], mid[1])}" y="${hy(mid[1]) - 12}" class="terr-label" text-anchor="middle" fill="#356a8c">${rv.name}</text>`;
  });

  // 城市名
  LOCATIONS.forEach(l => {
    const cx = hx(l.col, l.row), cy = hy(l.row);
    const big = l.type === 'city';
    const v = objectiveVP(l.id);
    s += `<text x="${cx}" y="${cy + 21}" text-anchor="middle" class="city-label${big ? ' big' : ''}${v ? ' obj' : ''}">`
      + `${l.name}${v ? `<tspan class="vp-tag"> ${v}</tspan>` : ''}</text>`;
  });

  // 装饰
  s += `<g opacity=".75">
    <text x="1086" y="40" text-anchor="end" class="terr-label" style="font-size:10px">N ↑</text>
    <text x="1086" y="686" text-anchor="end" class="terr-label" style="font-size:10px;letter-spacing:2px">黄淮平原 · 1948</text>
  </g>
  <text x="14" y="24" class="terr-label" style="font-size:9px;letter-spacing:1px">陇海线　开封—商丘—徐州</text>
  <text x="14" y="38" class="terr-label" style="font-size:9px;letter-spacing:1px">津浦线　徐州—宿县—蚌埠</text>`;

  svg.innerHTML = s;
  svg.onclick = (ev) => {
    const t = ev.target.closest('[data-hex]');
    if (!t) return;
    const [c, r] = t.dataset.hex.split(',').map(Number);
    onHexClick(c, r);
  };
}

function clearHighlights() {
  document.querySelectorAll('#mapSvg .hex').forEach(el => el.classList.remove('hl-move', 'hl-atk', 'hl-sel'));
}
function markHex(c, r, cls) {
  const el = document.querySelector(`#mapSvg [data-hex="${c},${r}"]`);
  if (el) el.classList.add(cls);
}

/* ---------------- 算子渲染 ---------------- */
const counterEls = new Map();

function renderCounters() {
  const layer = document.getElementById('counterLayer');
  if (!layer) return;
  const seen = new Set();
  const groups = {};
  aliveUnits().forEach(u => {
    const k = key(u.col, u.row);
    (groups[k] = groups[k] || []).push(u);
  });
  Object.keys(groups).forEach(k => {
    const [c, r] = k.split(',').map(Number);
    const arr = groups[k].slice().sort((a, b) => b.str - a.str);
    const cx = hx(c, r), cy = hy(r);
    arr.forEach((u, i) => {
      const n = arr.length;
      let ox = 0, oy = 0, compact = false;
      if (n === 2) { ox = i === 0 ? -10 : 10; oy = i === 0 ? -9 : 9; compact = true; }
      if (n >= 3) {
        ox = i === 0 ? -12 : (i === 1 ? 12 : 0);
        oy = i === 0 ? -11 : (i === 1 ? -11 : 11);
        compact = true;
      }
      seen.add(u.id);
      let el = counterEls.get(u.id);
      let created = false;
      if (!el) {
        el = document.createElement('div');
        el.className = 'counter';
        el.dataset.uid = u.id;
        layer.appendChild(el);
        counterEls.set(u.id, el);
        created = true;
        setTimeout(() => el.classList.remove('spawn'), 520);
      }
      const done = u.side === G.side && u.moved && u.attacked;
      el.className = 'counter' + (u.side === 'NRA' ? ' nra' : '') + (compact ? ' compact' : '')
        + (G.selected && G.selected.id === u.id ? ' sel' : '') + (done ? ' done' : '')
        + (created ? ' spawn' : '');
      el.dataset.hex = c + ',' + r;
      el.style.left = (cx + ox) + 'px';
      el.style.top = (cy + oy) + 'px';
      el.style.zIndex = 10 + r;
      const flag = u.supply ? '' : '<div class="c-star">⚠</div>';
      el.innerHTML = `<div class="c-name">${u.short}</div><div class="c-str">${u.str}</div>`
        + `<div class="c-ma">${effMA(u)}</div><div class="c-side">${u.side === 'PLA' ? '解' : '国'}</div>${flag}`;
      el.onclick = (ev) => { ev.stopPropagation(); onUnitClick(u); };
    });
  });
  counterEls.forEach((el, id) => {
    if (!seen.has(id)) { el.remove(); counterEls.delete(id); }
  });
}

function renderHighlights() {
  clearHighlights();
  if (!G.selected) return;
  const u = G.selected;
  markHex(u.col, u.row, 'hl-sel');
  if (G.reach) {
    Object.keys(G.reach).forEach(k => {
      if (k === key(u.col, u.row)) return;
      const [c, r] = k.split(',').map(Number);
      markHex(c, r, 'hl-move');
    });
  }
  if (!u.attacked) {
    neighbors(u.col, u.row).forEach(([c, r]) => {
      if (unitsAt(c, r).some(x => x.side !== u.side)) markHex(c, r, 'hl-atk');
    });
  }
}

/* ---------------- 移动 ---------------- */
function effMA(u) {
  return Math.max(1, u.ma - (u.supply === false ? 1 : 0));
}

/* 单格移动消耗：铁路 0.5，公路 0.75，其余按地形 */
function stepCost(u, fc, fr, tc, tr) {
  const t = terrainAt(tc, tr);
  let step = t.mv;
  if (RAIL_HEX.has(key(fc, fr)) && RAIL_HEX.has(key(tc, tr))) step = Math.min(step, 0.5);
  if (u.type === 'mech' && RAIL_HEX.has(key(tc, tr))) step = Math.min(step, 0.5);
  if (ROAD_HEX.has(key(fc, fr)) && ROAD_HEX.has(key(tc, tr))) step = Math.min(step, 0.75);
  return step;
}

function computeReach(u) {
  const start = key(u.col, u.row);
  const budget = effMA(u);
  const cost = { [start]: 0 };
  const open = [[0, u.col, u.row]];
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, c, r] = open.shift();
    if (d > cost[key(c, r)]) continue;
    for (const [nc, nr] of neighbors(c, r)) {
      const stack = unitsAt(nc, nr);
      if (stack.some(x => x.side !== u.side)) continue;
      const t = terrainAt(nc, nr);
      if (stack.length >= t.cap) continue;
      const step = stepCost(u, c, r, nc, nr);
      // 敌控制区摩擦：可穿越，但每进入一格额外 +1 移动力
      const zoc = inEnemyZOC(nc, nr, u.side) ? 1 : 0;
      const nd = d + step + zoc;
      if (nd > budget + 1e-9) continue;
      const k = key(nc, nr);
      if (cost[k] === undefined || nd < cost[k] - 1e-9) {
        cost[k] = nd;
        open.push([nd, nc, nr]);
      }
    }
  }
  return cost;
}

function applyMoveState(u, c, r) {
  u.col = c; u.row = r; u.moved = true;
  const loc = LOC_BY_HEX[key(c, r)];
  if (loc && G.control[loc.id] !== u.side) {
    G.control[loc.id] = u.side;
    addLog(`${SIDE_NAME[u.side]}占领${loc.name}${objectiveVP(loc.id) ? `（${objectiveVP(loc.id)} VP）` : ''}`, u.side === 'PLA' ? 'hl' : 'nra');
    return loc;
  }
  return null;
}

function moveUnit(u, c, r) {
  const cap = applyMoveState(u, c, r);
  G.selected = null; G.reach = null;
  Sound.move();
  renderAll();
  if (cap) captureFx(cap, u.side);
}

/* 求取实际行进路径（与移动力/地形/铁路规则一致） */
function findPath(u, tc, tr) {
  const startK = key(u.col, u.row), targetK = key(tc, tr);
  if (startK === targetK) return [];
  const budget = effMA(u);
  const dist = { [startK]: 0 };
  const prev = {};
  const open = [[0, u.col, u.row]];
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, c, r] = open.shift();
    if (d > dist[key(c, r)] + 1e-9) continue;
    for (const [nc, nr] of neighbors(c, r)) {
      const stack = unitsAt(nc, nr);
      if (stack.some(x => x.side !== u.side)) continue;
      const t = terrainAt(nc, nr);
      if (stack.length >= t.cap) continue;
      const step = stepCost(u, c, r, nc, nr);
      const nd = d + step;
      if (nd > budget + 1e-9) continue;
      const k = key(nc, nr);
      if (dist[k] === undefined || nd < dist[k] - 1e-9) {
        dist[k] = nd; prev[k] = key(c, r);
        if (!inEnemyZOC(nc, nr, u.side)) open.push([nd, nc, nr]);
      }
    }
  }
  if (dist[targetK] === undefined) return [[tc, tr]];
  const path = [];
  let cur = targetK;
  while (cur && cur !== startK) {
    const [c, r] = cur.split(',').map(Number);
    path.unshift([c, r]);
    cur = prev[cur];
  }
  return path;
}

/* 玩家移动：逐格推进 + 行军轨迹 */
function startHumanMove(u, c, r) {
  const path = findPath(u, c, r);
  if (!path.length) return;
  G.selected = null; G.reach = null;
  G.busy = true;
  Sound.move();
  renderAll();
  const ms = 240;
  drawMoveTrail(u.col, u.row, path, path.length * ms);
  const last = path[path.length - 1];
  let i = 0;
  (function step() {
    if (i >= path.length) {
      const cap = applyMoveState(u, last[0], last[1]);
      G.busy = false;
      renderAll();
      if (cap) captureFx(cap, u.side);
      return;
    }
    const h = path[i++];
    u.col = h[0]; u.row = h[1];
    Sound.step();
    renderCounters();
    setTimeout(step, ms);
  })();
}

/* ---------------- 音效（WebAudio 合成，无外部音频文件） ---------------- */
const Sound = (function () {
  let ctx = null, master = null, enabled = true;
  function ensure() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(o) {
    const c = ensure(); if (!c || !enabled) return;
    const t0 = c.currentTime + (o.delay || 0);
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t0 + o.dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain || 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g).connect(master);
    osc.start(t0); osc.stop(t0 + o.dur + 0.03);
  }
  function noise(o) {
    const c = ensure(); if (!c || !enabled) return;
    const dur = o.dur || 0.2;
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = o.hp ? 'highpass' : 'lowpass'; f.frequency.value = o.freq || 1200;
    const g = c.createGain(); const t0 = c.currentTime + (o.delay || 0);
    g.gain.setValueAtTime(o.gain || 0.22, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }
  return {
    unlock() { ensure(); },
    setEnabled(v) { enabled = v; if (master) master.gain.value = v ? 0.5 : 0; if (v) ensure(); },
    isEnabled() { return enabled; },
    click() { tone({ freq: 560, dur: 0.04, gain: 0.05, type: 'square' }); },
    move() {
      tone({ freq: 230, to: 150, dur: 0.2, gain: 0.11, type: 'triangle' });
      noise({ freq: 900, dur: 0.14, gain: 0.05, hp: true });
    },
    step() { tone({ freq: 130, to: 100, dur: 0.055, gain: 0.05, type: 'square' }); },
    combat() {
      noise({ freq: 800, dur: 0.34, gain: 0.26 });
      tone({ freq: 150, to: 52, dur: 0.4, gain: 0.2, type: 'sawtooth', delay: 0.02 });
    },
    cannon() {
      noise({ freq: 420, dur: 0.5, gain: 0.34 });
      tone({ freq: 92, to: 40, dur: 0.5, gain: 0.24, type: 'square', delay: 0.02 });
    },
    dice() {
      noise({ freq: 2600, dur: 0.05, gain: 0.08, hp: true });
      noise({ freq: 2600, dur: 0.05, gain: 0.07, hp: true, delay: 0.08 });
      noise({ freq: 2600, dur: 0.05, gain: 0.06, hp: true, delay: 0.16 });
    },
    capture() {
      tone({ freq: 523, dur: 0.16, gain: 0.13, type: 'triangle' });
      tone({ freq: 784, dur: 0.2, gain: 0.13, type: 'triangle', delay: 0.13 });
      tone({ freq: 1046, dur: 0.3, gain: 0.1, type: 'triangle', delay: 0.26 });
    },
    turn(side) {
      const base = side === 'PLA' ? 660 : 392;
      tone({ freq: base, dur: 0.12, gain: 0.09, type: 'triangle' });
      tone({ freq: base * 1.5, dur: 0.18, gain: 0.08, type: 'triangle', delay: 0.12 });
    },
    over(win) {
      const seq = win ? [523, 659, 784, 1046] : [392, 330, 262];
      seq.forEach((f, i) => tone({ freq: f, dur: 0.26, gain: 0.11, type: 'triangle', delay: i * 0.16 }));
    }
  };
})();

/* ---------------- 动画特效 ---------------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function fxSvg() { return document.getElementById('fxSvg'); }
function fxText() { return document.getElementById('fxText'); }
function hexCenter(c, r) { return [hx(c, r), hy(r)]; }

function drawMoveTrail(sc, sr, path, dur) {
  const svg = fxSvg(); if (!svg) return;
  const pts = [[sc, sr]].concat(path).map(h => hexCenter(h[0], h[1]));
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const pl = document.createElementNS(SVGNS, 'polyline');
  pl.setAttribute('points', pts.map(p => p.join(',')).join(' '));
  pl.setAttribute('class', 'move-trail');
  pl.setAttribute('stroke-dasharray', len);
  pl.setAttribute('stroke-dashoffset', len);
  svg.appendChild(pl);
  requestAnimationFrame(() => {
    pl.style.transition = `stroke-dashoffset ${dur}ms linear`;
    pl.setAttribute('stroke-dashoffset', 0);
  });
  setTimeout(() => { pl.classList.add('fade'); setTimeout(() => pl.remove(), 520); }, dur);
}

function resLabel(res) {
  if (res === 'NE') return '对峙';
  if (res === 'EX') return '两败俱伤';
  if (res === 'R') return '守方后退';
  if (res[0] === 'A') return '攻方 −' + res[1];
  if (res[0] === 'D') return '守方 −' + res[1];
  return res;
}
function resTone(res) {
  if (res === 'EX') return 'ex';
  if (res === 'NE') return 'ne';
  if (res === 'R' || res[0] === 'D') return 'good';
  return 'bad';
}

function floatLabel(x, y, text, tone) {
  const layer = fxText(); if (!layer) return;
  const el = document.createElement('div');
  el.className = 'float-label ' + (tone || '');
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

function burstFx(x, y, side) {
  const svg = fxSvg(); if (!svg) return;
  const c = document.createElementNS(SVGNS, 'circle');
  c.setAttribute('cx', x);
  c.setAttribute('cy', y);
  c.setAttribute('r', 7);
  c.setAttribute('class', 'blast' + (side === 'NRA' ? ' nra' : ''));
  svg.appendChild(c);
  setTimeout(() => c.remove(), 620);
}

function shakeHexCounters(c, r) {
  document.querySelectorAll(`#counterLayer .counter[data-hex="${c},${r}"]`).forEach(el => {
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 480);
  });
}

function combatFx(side, atkHexes, tc, tr, res, opt) {
  opt = opt || {};
  const svg = fxSvg(); if (!svg || !atkHexes.length) return;
  let ax = 0, ay = 0;
  atkHexes.forEach(h => { const p = hexCenter(h[0], h[1]); ax += p[0]; ay += p[1]; });
  ax /= atkHexes.length; ay /= atkHexes.length;
  const [dx, dy] = hexCenter(tc, tr);
  const len = Math.hypot(dx - ax, dy - ay);
  const ang = Math.atan2(dy - ay, dx - ax);
  const g = document.createElementNS(SVGNS, 'g');
  g.setAttribute('class', 'combat-fx' + (side === 'NRA' ? ' nra' : ''));

  // 炮口闪光
  const mz = document.createElementNS(SVGNS, 'circle');
  mz.setAttribute('cx', ax); mz.setAttribute('cy', ay); mz.setAttribute('r', 7);
  mz.setAttribute('class', 'muzzle');
  svg.appendChild(mz);
  setTimeout(() => mz.remove(), 380);

  // 弹道：线 + 箭头 + 飞行曳光
  const line = document.createElementNS(SVGNS, 'line');
  line.setAttribute('x1', ax); line.setAttribute('y1', ay);
  line.setAttribute('x2', dx); line.setAttribute('y2', dy);
  line.setAttribute('class', 'atk-line');
  line.setAttribute('stroke-dasharray', len);
  line.setAttribute('stroke-dashoffset', len);
  g.appendChild(line);
  const head = document.createElementNS(SVGNS, 'polygon');
  const h1x = dx - 13 * Math.cos(ang - 0.42), h1y = dy - 13 * Math.sin(ang - 0.42);
  const h2x = dx - 13 * Math.cos(ang + 0.42), h2y = dy - 13 * Math.sin(ang + 0.42);
  head.setAttribute('points', `${dx},${dy} ${h1x},${h1y} ${h2x},${h2y}`);
  head.setAttribute('class', 'atk-head');
  g.appendChild(head);
  const tracer = document.createElementNS(SVGNS, 'circle');
  tracer.setAttribute('cx', ax); tracer.setAttribute('cy', ay);
  tracer.setAttribute('r', opt.arty ? 4.5 : 3);
  tracer.setAttribute('class', 'tracer');
  g.appendChild(tracer);
  svg.appendChild(g);
  requestAnimationFrame(() => {
    line.style.transition = 'stroke-dashoffset .17s ease-out';
    line.setAttribute('stroke-dashoffset', 0);
    head.style.transition = 'opacity .12s ease-out .12s';
    head.style.opacity = 1;
    tracer.style.transition = 'transform .17s ease-out';
    tracer.style.transform = `translate(${dx - ax}px,${dy - ay}px)`;
  });

  // 命中：爆炸、冲击环、火花、算子反馈、伤害浮字
  setTimeout(() => {
    burstFx(dx, dy, side);
    const ring = document.createElementNS(SVGNS, 'circle');
    ring.setAttribute('cx', dx); ring.setAttribute('cy', dy); ring.setAttribute('r', 9);
    ring.setAttribute('class', 'blast-ring');
    svg.appendChild(ring);
    setTimeout(() => ring.remove(), 600);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * 2 * i / 7 + Math.random() * 0.4;
      const L = 9 + Math.random() * 8;
      const ln = document.createElementNS(SVGNS, 'line');
      ln.setAttribute('x1', dx); ln.setAttribute('y1', dy);
      ln.setAttribute('x2', dx + Math.cos(a) * L); ln.setAttribute('y2', dy + Math.sin(a) * L);
      ln.setAttribute('class', 'spark');
      svg.appendChild(ln);
      setTimeout(() => ln.remove(), 560);
    }
    atkHexes.forEach(([c, r]) => {
      document.querySelectorAll(`#counterLayer .counter[data-hex="${c},${r}"]`).forEach(el => {
        el.classList.add('fire'); setTimeout(() => el.classList.remove('fire'), 380);
      });
    });
    document.querySelectorAll(`#counterLayer .counter[data-hex="${tc},${tr}"]`).forEach(el => {
      el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 520);
    });
    if (opt.lossA) floatLabel(ax, ay - 10, '−' + opt.lossA, 'bad');
    if (opt.lossD) floatLabel(dx, dy - 10, '−' + opt.lossD, 'bad');
  }, 170);
  setTimeout(() => g.remove(), 640);
}

function captureFx(loc, side) {
  Sound.capture();
  const svg = fxSvg();
  const [cx, cy] = hexCenter(loc.col, loc.row);
  const hexEl = document.querySelector(`#mapSvg [data-hex="${loc.col},${loc.row}"]`);
  if (hexEl) {
    hexEl.classList.add('captured');
    setTimeout(() => hexEl.classList.remove('captured'), 1000);
  }
  if (svg) {
    const ring = document.createElementNS(SVGNS, 'circle');
    ring.setAttribute('cx', cx); ring.setAttribute('cy', cy); ring.setAttribute('r', 12);
    ring.setAttribute('class', 'cap-ring' + (side === 'NRA' ? ' nra' : ''));
    svg.appendChild(ring);
    setTimeout(() => ring.remove(), 1100);
  }
  floatLabel(cx, cy - 30, `${SIDE_NAME[side]}占领 ${loc.name}`, side === 'NRA' ? 'nra' : 'pla');
}

/* ---------------- 战斗 ---------------- */
const CRT_COLS = [
  { label: '1:2', v: 0.5 }, { label: '1:1', v: 1 }, { label: '3:2', v: 1.5 }, { label: '2:1', v: 2 },
  { label: '3:1', v: 3 }, { label: '4:1', v: 4 }, { label: '5:1', v: 5 }, { label: '6:1', v: 6 }
];
const CRT = [
  ['A2', 'A2', 'A1', 'A1', 'NE', 'NE', 'D1', 'D1'],
  ['A2', 'A1', 'A1', 'NE', 'NE', 'D1', 'D1', 'R'],
  ['A1', 'A1', 'NE', 'NE', 'D1', 'D1', 'R', 'D2'],
  ['A1', 'NE', 'NE', 'D1', 'D1', 'R', 'D2', 'D2'],
  ['NE', 'NE', 'D1', 'D1', 'R', 'D2', 'D2', 'D3'],
  ['NE', 'D1', 'D1', 'D2', 'D2', 'D2', 'EX', 'D3']
];

function inZOCOf(c, r, side) {
  return aliveUnits(side).some(u => isAdj(u.col, u.row, c, r));
}
function hexDist(c1, r1, c2, r2) { return Math.abs(c1 - c2) + Math.abs(r1 - r2); }

function applyLosses(group, n) {
  for (let i = 0; i < n; i++) {
    const alive = group.filter(u => !u.dead && u.str > 0).sort((a, b) => b.str - a.str);
    if (!alive.length) break;
    const t = alive[0];
    t.str -= 1;
    if (t.str <= 0) {
      t.str = 0; t.dead = true;
      addLog(`${SIDE_NAME[t.side]} ${t.name} 被歼灭`, t.side === 'PLA' ? 'nra' : 'hl');
    }
  }
}

function retreatStack(group, fromC, fromR, enemySide) {
  const alive = group.filter(u => !u.dead);
  if (!alive.length) return;
  const cands = neighbors(fromC, fromR).filter(([c, r]) => {
    const st = unitsAt(c, r);
    if (st.some(x => x.side !== alive[0].side)) return false;
    return st.length < terrainAt(c, r).cap;
  });
  if (!cands.length) {
    applyLosses(alive, 1);
    addLog('退路被断，额外损失 1 点战力', 'nra');
    return;
  }
  cands.sort((a, b) => {
    const az = inZOCOf(a[0], a[1], enemySide) ? 1 : 0;
    const bz = inZOCOf(b[0], b[1], enemySide) ? 1 : 0;
    if (az !== bz) return az - bz;
    return hexDist(b[0], b[1], fromC, fromR) - hexDist(a[0], a[1], fromC, fromR);
  });
  const [c, r] = cands[0];
  alive.forEach(u => { u.col = c; u.row = r; });
  addLog(`${SIDE_NAME[alive[0].side]}被迫后退至 ${hexName(c, r)}`, 'sys');
}

function modFactor(side) { return 1 + (G.mods[side] || 0) / 100; }

function combatPreview(side, tc, tr) {
  const defs = unitsAt(tc, tr).filter(x => x.side !== side);
  if (!defs.length) return null;
  const attackers = aliveUnits(side).filter(a => !a.attacked && isAdj(a.col, a.row, tc, tr));
  if (!attackers.length) return null;

  const atkStr = Math.max(1, Math.round(attackers.reduce((s, a) => s + a.str, 0) * modFactor(side) * 10) / 10);
  const defStr = Math.max(1, Math.round(defs.reduce((s, d) => s + d.str, 0) * modFactor(enemyOf(side)) * 10) / 10);
  const ratio = atkStr / defStr;

  let col = 0;
  for (let i = 0; i < CRT_COLS.length; i++) if (ratio + 1e-9 >= CRT_COLS[i].v) col = i;

  const mods = [];
  let shift = 0;
  const t = terrainAt(tc, tr);
  if (t.defShift) { shift -= t.defShift; mods.push(`${t.name}防御 −${t.defShift}`); }

  const arty = aliveUnits(side).filter(a => a.type === 'arty' && isAdj(a.col, a.row, tc, tr));
  if (arty.length) { shift += 1; mods.push('炮兵支援 +1'); }

  const surrounded = neighbors(tc, tr).every(([c, r]) => {
    const st = unitsAt(c, r);
    if (st.some(x => x.side === side)) return true;
    if (st.some(x => x.side !== side)) return false;
    return inZOCOf(c, r, side);
  });
  if (surrounded) { shift += 1; mods.push('守军被围 +1'); }

  if (attackers.some(a => a.supply === false)) { shift -= 1; mods.push('攻方断补 −1'); }
  if (defs.some(d => d.supply === false)) { shift += 1; mods.push('守方断补 +1'); }

  const colIndex = Math.max(0, Math.min(7, col + shift));
  return { defs, attackers, atkStr, defStr, mods, surrounded, colIndex };
}

function doCombat(u, tc, tr, silent) {
  const p = combatPreview(u.side, tc, tr);
  if (!p) return null;
  const side = u.side;
  const { defs, attackers, atkStr, defStr, mods, surrounded, colIndex } = p;
  const atkHexes = attackers.map(a => [a.col, a.row]);
  const dice = 1 + Math.floor(Math.random() * 6);
  const res = CRT[dice - 1][colIndex];

  let text = '';
  if (res === 'NE') {
    text = '双方对峙，未分胜负（NE）';
  } else if (res === 'EX') {
    applyLosses(attackers, 1);
    applyLosses(defs, 1);
    retreatStack(attackers, tc, tr, enemyOf(side));
    text = '两败俱伤（EX）：双方各损失 1 点战力，攻方后退';
  } else if (res[0] === 'A') {
    applyLosses(attackers, +res[1]);
    text = `攻击受挫（${res}）：攻方损失 ${res[1]} 点战力`;
  } else if (res[0] === 'D') {
    applyLosses(defs, +res[1]);
    text = `攻击得手（${res}）：守方损失 ${res[1]} 点战力`;
  } else if (res === 'R') {
    if (surrounded) {
      applyLosses(defs, 1);
      text = '守军无路可退（R→D1）：损失 1 点战力';
    } else {
      retreatStack(defs, tc, tr, side);
      text = '守军被迫后退（R）';
    }
  }

  // 突破：守军被歼或被迫退走、目标格空出时，最强攻方免费推进一格
  let breakText = '';
  if ((res[0] === 'D' || res === 'R') && !unitsAt(tc, tr).length) {
    const adv = attackers.filter(a => !a.dead).sort((a, b) => b.str - a.str)[0];
    if (adv) {
      const cap = applyMoveState(adv, tc, tr);
      adv.moved = true;
      breakText = `；${adv.short} 突破推进`;
      if (cap) captureFx(cap, side);
    }
  }

  attackers.forEach(a => { a.attacked = true; a.moved = true; });
  addLog(`${SIDE_NAME[side]} ${attackers.map(a => a.short).join('、')} 攻击 ${hexName(tc, tr)}：`
    + `战力 ${atkStr}:${defStr}（${CRT_COLS[colIndex].label}）骰 ${dice} → ${res}。${text}${breakText}`, side === 'PLA' ? 'hl' : 'nra');

  const afterA = attackers.filter(a => !a.dead).reduce((s, a) => s + a.str, 0);
  const afterD = defs.filter(d => !d.dead).reduce((s, d) => s + d.str, 0);
  const lossA = Math.max(0, atkStr - afterA), lossD = Math.max(0, defStr - afterD);

  const hasArty = attackers.some(a => a.type === 'arty');
  Sound.unlock();
  setTimeout(() => { hasArty ? Sound.cannon() : Sound.combat(); }, 140);
  combatFx(side, atkHexes, tc, tr, res, { lossA, lossD, arty: hasArty });
  // 无论玩家还是 AI，都展示战斗结算面板
  G.lastBattle = showBattle({
    side, auto: !!silent, autoMs: silent ? 3000 : 0,
    atkStr, defStr, colLabel: CRT_COLS[colIndex].label, dice, mods, text, res, lossA, lossD,
    atkName: attackers.map(a => a.short).join('、'),
    defName: defs.filter(d => !d.dead).map(d => d.short).join('、') || '（已歼灭）'
  });
  renderAll();
  setTimeout(checkVictory, 30);
  return res;
}

/* ---------------- 补给 ---------------- */
function supplySources(side) {
  const out = [];
  (G.s.supply[side] || []).forEach(s => {
    if (s.id) {
      if (G.control[s.id] === side) {
        const l = LOCATIONS.find(x => x.id === s.id);
        if (l) out.push([l.col, l.row]);
      }
    } else out.push([sx(s.col), sy(s.row)]);
  });
  // 控制的战略要地即为就地补给点（双方通用）
  (G.s.objectives || []).forEach(o => {
    if (G.control[o.id] !== side) return;
    const l = LOCATIONS.find(x => x.id === o.id);
    if (l) out.push([l.col, l.row]);
  });
  return out;
}

function computeSupply(side) {
  const dist = {};
  const q = [];
  supplySources(side).forEach(([c, r]) => { dist[key(c, r)] = 0; q.push([0, c, r]); });
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [d, c, r] = q.shift();
    if (d > dist[key(c, r)]) continue;
    if (d >= 10) continue;
    for (const [nc, nr] of neighbors(c, r)) {
      if (unitsAt(nc, nr).some(u => u.side !== side)) continue;
      // 敌军控制区阻断补给线，但己方部队占据的格子可以通行
      if (inEnemyZOC(nc, nr, side) && !unitsAt(nc, nr).some(u => u.side === side)) continue;
      const nd = d + 1;
      if (dist[key(nc, nr)] === undefined || nd < dist[key(nc, nr)]) {
        dist[key(nc, nr)] = nd;
        q.push([nd, nc, nr]);
      }
    }
  }
  return dist;
}

function refreshSupply(side) {
  const dist = computeSupply(side);
  aliveUnits(side).forEach(u => { u.supply = dist[key(u.col, u.row)] !== undefined; });
}

/* ---------------- 事件 / 增援 ---------------- */
function handleEvent(ev) {
  if (ev.text) addLog(ev.text, 'sys');
  if (ev.type === 'uprising') {
    (ev.units || []).forEach(id => {
      const u = unitById(id);
      if (u && !u.dead) {
        u.dead = true; u.removed = true;
        addLog(`${u.name} 起义，撤出战场`, 'sys');
      }
    });
  }
}

function spawnReinforcements() {
  G.units.filter(u => u.pending).forEach(u => {
    if (G.turn < u.entry.turn) return;
    let spot = [u.col, u.row];
    if (unitsAt(u.col, u.row).length >= terrainAt(u.col, u.row).cap) {
      const cand = neighbors(u.col, u.row).find(([c, r]) =>
        unitsAt(c, r).length < terrainAt(c, r).cap && !unitsAt(c, r).some(x => x.side !== u.side));
      if (!cand) return;
      spot = cand;
    }
    u.col = spot[0]; u.row = spot[1]; u.pending = false;
    addLog(`${SIDE_NAME[u.side]} ${u.name} 抵达 ${hexName(u.col, u.row)}`, u.side === 'PLA' ? 'hl' : 'nra');
  });
}

/* ---------------- 回合流程 ---------------- */
function resetSideFlags(side) {
  aliveUnits(side).forEach(u => { u.moved = false; u.attacked = false; });
}

function startTurn() {
  G.selected = null; G.reach = null;
  G.side = 'PLA';
  Sound.turn('PLA');
  addLog(`—— 第 ${G.turn} 回合　${G.s.date.split('—')[0].trim()} ——`, 'sys');
  (G.s.events || []).filter(e => e.turn === G.turn).forEach(handleEvent);
  spawnReinforcements();
  resetSideFlags('PLA');
  refreshSupply('PLA'); refreshSupply('NRA');
  renderAll();
  if (isAITurn()) {
    toast(`第 ${G.turn} 回合 · 解放军（AI）行动`);
    setTimeout(() => aiTurn(), 520);
  } else {
    toast(`第 ${G.turn} 回合 · 解放军行动`);
  }
}

function switchSide(s) {
  G.side = s; G.selected = null; G.reach = null;
  resetSideFlags(s);
  refreshSupply(s);
  renderAll();
  toast(`第 ${G.turn} 回合 · ${SIDE_NAME[s]}${aiSide() === s ? '（AI）' : ''}行动`);
  Sound.turn(s);
  if (aiSide() === s && !G.over) setTimeout(() => aiTurn(), 450);
}

function endTurn(force) {
  if (G.over || G.busy) return;
  if (!force && isAITurn()) return;
  if (G.side === 'PLA') {
    switchSide('NRA');
  } else {
    finishRound();
  }
}

function finishRound() {
  ['PLA', 'NRA'].forEach(side => {
    refreshSupply(side);
    aliveUnits(side).forEach(u => { if (u.supply === false) u.str = Math.max(1, u.str - 1); });
  });
  addLog('回合结束：断补部队战力减 1。', 'sys');
  renderAll();
  if (checkVictory()) return;
  G.turn++;
  if (G.turn > G.s.turns) { endByVP(); return; }
  startTurn();
}

const KILL_VP = 3;   // 每歼灭 1 个敌军单位（剧本可用 killVp 覆盖）

/* 战略要地分值：仅剧本 objectives 中列出的地点计分，避免国军靠大后方城镇白拿分 */
function objectiveVP(id) {
  const list = (G.s && G.s.objectives) || [];
  const o = list.find(x => x.id === id);
  return o ? o.vp : 0;
}

function locById(id) { return LOCATIONS.find(l => l.id === id); }

function calcVP() {
  let pla = 0, nra = 0;
  LOCATIONS.forEach(l => {
    const v = objectiveVP(l.id);
    if (!v) return;
    if ((G.control[l.id] || 'NRA') === 'PLA') pla += v; else nra += v;
  });
  const kv = (G.s && G.s.killVp) || KILL_VP;
  pla += G.units.filter(u => u.dead && u.side === 'NRA' && !u.removed).length * kv;
  nra += G.units.filter(u => u.dead && u.side === 'PLA' && !u.removed).length * kv;
  return { pla, nra };
}

function checkVictory() {
  if (G.over) return false;
  const v = G.s.victory.decap || {};
  if (v.city && G.control[v.city] === 'PLA') {
    if (v.kills) {
      const kills = G.units.filter(u => u.dead && u.side === 'NRA' && !u.removed).length;
      if (kills >= v.kills) {
        const loc = LOCATIONS.find(l => l.id === v.city);
        endGame('PLA', `攻克${loc ? loc.name : '徐州'}并歼灭国军 ${kills} 个军，取得决定性胜利`);
        return true;
      }
    }
    if (v.killsIds) {
      const ok = v.killsIds.every(id => { const u = unitById(id); return u && u.dead; });
      if (ok) { endGame('PLA', '攻克开封并全歼区寿年兵团，豫东会战大胜'); return true; }
    }
  }
  return false;
}

function endByVP() {
  const { pla, nra } = calcVP();
  if (pla > nra) endGame('PLA', `回合耗尽，胜利点 解放军 ${pla} : ${nra} 国军，解放军获胜`);
  else endGame('NRA', `回合耗尽，胜利点 解放军 ${pla} : ${nra} 国军，国军守住阵线`);
}

/* ---------------- AI ---------------- */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function distField(tc, tr) {
  const d = { [key(tc, tr)]: 0 };
  const q = [[0, tc, tr]];
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [dd, c, r] = q.shift();
    if (dd > d[key(c, r)]) continue;
    for (const [nc, nr] of neighbors(c, r)) {
      const nd = dd + Math.max(1, terrainAt(nc, nr).mv);
      if (d[key(nc, nr)] === undefined || nd < d[key(nc, nr)]) {
        d[key(nc, nr)] = nd;
        q.push([nd, nc, nr]);
      }
    }
  }
  return d;
}

const CRT_NET = [
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]
];
function netOf(v) {
  if (v === 'NE') return 0;
  if (v === 'EX') return -0.2;
  if (v === 'R') return 0.8;
  if (v[0] === 'A') return -Number(v[1]);
  return Number(v[1]);
}
CRT.forEach((row, i) => row.forEach((v, j) => { CRT_NET[i][j] = netOf(v); }));

function attackNet(colIndex) {
  let s = 0;
  for (let i = 0; i < 6; i++) s += CRT_NET[i][colIndex];
  return s / 6;
}

function bestTarget(u) {
  if (u.attacked) return null;
  let best = null;
  neighbors(u.col, u.row).forEach(([c, r]) => {
    const p = combatPreview(u.side, c, r);
    if (!p) return;
    const loc = LOC_BY_HEX[key(c, r)];
    const score = attackNet(p.colIndex) + (loc ? 0.3 : 0) + (Math.random() - 0.5) * 0.6;
    if (!best || score > best.score) {
      best = { c, r, score, colIndex: p.colIndex, atk: p.atkStr, def: p.defStr };
    }
  });
  return best;
}

function aiObjective(u) {
  const side = u.side, enemy = enemyOf(side);

  // 断补部队先向补给源靠拢
  if (u.supply === false) {
    const srcs = supplySources(side);
    if (srcs.length) {
      srcs.sort((a, b) => hexDist(u.col, u.row, a[0], a[1]) - hexDist(u.col, u.row, b[0], b[1]));
      return srcs[0];
    }
  }

  // 炮兵：靠拢正在进攻的友军，为下一轮攻击提供 +1 列支援
  if (u.type === 'arty') {
    const engaged = aliveUnits(enemy).filter(e =>
      aliveUnits(side).some(f => f.id !== u.id && isAdj(f.col, f.row, e.col, e.row)));
    if (!engaged.length) return null;          // 无攻势时炮兵不追击，留在后方
    engaged.sort((a, b) => hexDist(u.col, u.row, a.col, a.row) - hexDist(u.col, u.row, b.col, b.row));
    return [engaged[0].col, engaged[0].row];
  }

  // 国军据点守军：关键要地未受威胁则固守；普通城镇驻军可机动
  const hereLoc = LOC_BY_HEX[key(u.col, u.row)];
  if (side === 'NRA' && hereLoc && (G.control[hereLoc.id] || 'NRA') === side && objectiveVP(hereLoc.id) > 0) {
    const threatened = aliveUnits(enemy).some(e => hexDist(e.col, e.row, u.col, u.row) <= 2);
    if (!threatened) return null;
  }

  // 国军全局：只有战略要地失守或受威胁时才行动，避免全军训总反扑
  if (side === 'NRA') {
    const objs = (G.s.objectives || []);
    const enemyHolds = objs.some(o => G.control[o.id] === 'PLA');
    const underThreat = objs.some(o =>
      (G.control[o.id] || 'NRA') === 'NRA' &&
      aliveUnits('PLA').some(e => hexDist(e.col, e.row, locById(o.id).col, locById(o.id).row) <= 3));
    if (!enemyHolds && !underThreat) return null;
    // 只调动距相关要地 12 格以内的部队，纵深守军继续固守
    const near = objs.some(o => {
      const l = locById(o.id); if (!l) return false;
      const relevant = G.control[o.id] === 'PLA'
        || aliveUnits('PLA').some(e => hexDist(e.col, e.row, l.col, l.row) <= 3);
      return relevant && hexDist(u.col, u.row, l.col, l.row) <= 12;
    });
    if (!near) return null;
  }

  // 选目标：战略要地 + 敌军补给枢纽，并惩罚扎堆，促使部队分散机动
  let best = null;
  LOCATIONS.forEach(l => {
    const ctrl = G.control[l.id] || 'NRA';
    const d = hexDist(u.col, u.row, l.col, l.row);
    const lv = objectiveVP(l.id) || 0.8;
    const isEnemySrc = (G.s.supply[enemy] || []).some(s => s.id === l.id);
    const raid = side === 'PLA' && isEnemySrc ? 2.2 : 0;
    const crowd = aliveUnits(side).filter(f => f.id !== u.id && hexDist(f.col, f.row, l.col, l.row) <= 2).length;
    let score;
    if (ctrl === side) {
      const th = aliveUnits(enemy).some(e => hexDist(e.col, e.row, l.col, l.row) <= 3);
      if (!th) return;
      score = d - lv * 1.2 + (Math.random() - 0.5) * 1.6;
    } else {
      const wAw = side === 'PLA' ? 2.6 : 1.8;
      score = d - (lv + raid) * wAw + crowd * 0.8 + (Math.random() - 0.5) * 1.6;
      if (lv < 1 && d > 7) return;
    }
    if (!best || score < best.score) best = { score, col: l.col, row: l.row };
  });
  if (best) return [best.col, best.row];

  const es = aliveUnits(enemy);
  if (!es.length) return null;
  es.sort((a, b) => hexDist(u.col, u.row, a.col, a.row) - hexDist(u.col, u.row, b.col, b.row));
  return [es[0].col, es[0].row];
}

async function aiMove(u) {
  if (u.moved || u.dead) return;
  const obj = aiObjective(u);
  if (!obj) return;
  const reach = computeReach(u);
  const dist = distField(obj[0], obj[1]);
  let bestD = Infinity;
  const best = [];
  Object.keys(reach).forEach(k => {
    const [c, r] = k.split(',').map(Number);
    if (c === u.col && r === u.row) return;
    const d = dist[k];
    if (d === undefined) return;
    if (d < bestD - 1e-6) { bestD = d; best.length = 0; best.push(k); }
    else if (Math.abs(d - bestD) <= 1e-6) best.push(k);
  });
  if (!best.length) return;
  const [c, r] = best[Math.floor(Math.random() * best.length)].split(',').map(Number);

  // 不孤军深入（放宽）：只有明显劣势且非机械化、且补给正常时才止步
  const enemy = enemyOf(u.side);
  const risk = aliveUnits(enemy).filter(e => isAdj(e.col, e.row, c, r)).reduce((s, e) => s + e.str, 0);
  const sup = aliveUnits(u.side).filter(f => f.id !== u.id && isAdj(f.col, f.row, c, r)).reduce((s, f) => s + f.str, 0);
  const defBonus = 1 + 0.35 * terrainAt(c, r).defShift;
  if (u.type !== 'mech' && u.supply !== false && risk > (sup + u.str) * defBonus * 1.9) return;

  const path = findPath(u, c, r);
  if (path.length) drawMoveTrail(u.col, u.row, path, Math.max(160, path.length * 140));
  moveUnit(u, c, r);
  await sleep(140);
}

/* AI 攻击后等待结算面板播放完毕，再继续行动 */
async function settleBattle() {
  if (G.lastBattle) {
    const p = G.lastBattle;
    G.lastBattle = null;
    await p;
  }
}

async function aiTurn() {
  if (G.over || G.busy || aiSide() !== G.side) return;
  G.busy = true;
  const gen = G.gen;
  const side = G.side;
  const alive = () => gen === G.gen && !G.over && aiSide() === side;
  // 单位行动顺序随机化（机械化部队仍优先），避免每局走同一条线
  const units = aliveUnits(side).slice()
    .map(u => ({ u, k: (u.type === 'mech' ? 0 : 1) + Math.random() * 0.85 }))
    .sort((a, b) => a.k - b.k)
    .map(o => o.u);
  const mood = G.mood[side] || 1;   // 每局 AI 进攻倾向
  const minAtk = (side === 'PLA' ? 0.15 : 0.4) * mood;
  const minAtk2 = (side === 'PLA' ? 0.1 : 0.3) * mood;

  // 1) 就地可打之敌，先行开火
  for (const u of units) {
    if (!alive()) { G.busy = false; return; }
    if (u.dead || u.attacked || u.type === 'arty') continue;
    const t = bestTarget(u);
    if (t && t.score >= minAtk) { doCombat(u, t.c, t.r, true); await settleBattle(); await sleep(120); }
  }
  // 2) 炮兵跟进，占据支援位置
  for (const u of units) {
    if (!alive()) { G.busy = false; return; }
    if (u.dead || u.moved || u.type !== 'arty') continue;
    await aiMove(u);
  }
  // 3) 主力推进 / 争夺城镇
  for (const u of units) {
    if (!alive()) { G.busy = false; return; }
    if (u.dead || u.moved || u.type === 'arty') continue;
    await aiMove(u);
  }
  // 4) 推进后再打
  for (const u of units) {
    if (!alive()) { G.busy = false; return; }
    if (u.dead || u.attacked) continue;
    const t = bestTarget(u);
    if (t && t.score >= minAtk2) { doCombat(u, t.c, t.r, true); await settleBattle(); await sleep(120); }
  }
  if (G.over) { G.busy = false; renderAll(); return; }
  G.busy = false;
  renderAll();
  await sleep(120);
  endTurn(true);
}

/* ---------------- 界面 ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function addLog(text, cls) {
  G.log.push({ text, cls: cls || '' });
  if (G.log.length > 120) G.log.shift();
  renderLog();
}
function renderLog() {
  const box = document.getElementById('logList');
  if (!box) return;
  box.innerHTML = G.log.map(e => `<div class="log-item ${e.cls}">${e.text}</div>`).join('');
  box.scrollTop = box.scrollHeight;
}

function renderAll() {
  if (G.selected && G.selected.dead) { G.selected = null; G.reach = null; }
  renderCounters();
  renderHighlights();
  renderHUD();
  renderPanel();
}

function renderHUD() {
  document.getElementById('statTurn').textContent = G.turn;
  document.getElementById('statMaxTurn').textContent = G.s.turns;
  document.getElementById('statSide').textContent = G.over ? '推演结束' : SIDE_NAME[G.side];
  document.getElementById('tbTurn').textContent = `第 ${G.turn} 回合`;
  document.getElementById('tbSide').textContent = G.over ? '推演结束'
    : `${SIDE_NAME[G.side]}${isAITurn() ? '（AI）' : ''}行动`;
  document.getElementById('turnBanner').classList.toggle('nra', G.side === 'NRA');
  document.getElementById('capTurn').textContent = `第 ${G.turn} 回合`;

  const vp = calcVP();
  document.getElementById('vpPla').textContent = vp.pla;
  document.getElementById('vpNra').textContent = vp.nra;

  const pla = aliveUnits('PLA'), nra = aliveUnits('NRA');
  const ps = pla.reduce((s, u) => s + u.str, 0), ns = nra.reduce((s, u) => s + u.str, 0);
  const pf = G.mods.PLA || 0, nf = G.mods.NRA || 0;
  const sign = v => (v > 0 ? '+' : '') + v;
  document.getElementById('statForce').innerHTML =
    `解放军　${pla.length} 个单位 · 战力 ${ps}<br>国军　　${nra.length} 个单位 · 战力 ${ns}`
    + `<br><span class="modnote">编成：解 ${(presetFor('PLA') || {}).name || '—'} · 国 ${(presetFor('NRA') || {}).name || '—'}</span>`
    + (pf || nf ? `<br><span class="modnote">强度修正：解 ${sign(pf)}% · 国 ${sign(nf)}%</span>` : '');
  const sl = document.getElementById('modPLA'), sn = document.getElementById('modNRA');
  if (sl && document.activeElement !== sl) sl.value = pf;
  if (sn && document.activeElement !== sn) sn.value = nf;
  document.getElementById('modValPLA').textContent = sign(pf) + '%';
  document.getElementById('modValNRA').textContent = sign(nf) + '%';

  const btn = document.getElementById('btnEndTurn');
  if (G.over) btn.textContent = '推演结束';
  else if (G.aiBoth) btn.textContent = 'AI 自动推演中…';
  else if (isAITurn()) btn.textContent = 'AI 行动中…';
  else btn.textContent = `结束${SIDE_NAME[G.side]}回合`;
  btn.disabled = G.over || G.busy || G.battleOpen || isAITurn();
}

function renderPanel() {
  const u = G.selected;
  const body = document.getElementById('unitBody');
  const empty = document.getElementById('unitEmpty');
  if (!u) { body.hidden = true; empty.hidden = false; return; }
  body.hidden = false; empty.hidden = true;

  const t = terrainAt(u.col, u.row);
  document.getElementById('ucSide').textContent = SIDE_NAME[u.side];
  document.getElementById('ucSide').className = 'uc-side' + (u.side === 'NRA' ? ' nra' : '');
  document.getElementById('ucType').textContent = TYPE_NAME[u.type] || '步兵';
  document.getElementById('ucName').textContent = u.name;
  document.getElementById('ucMeta').textContent = `${u.comm ? '主官 ' + u.comm + ' · ' : ''}位置 ${hexName(u.col, u.row)}`;
  document.getElementById('ucStr').textContent = u.str;
  document.getElementById('ucMa').textContent = effMA(u);
  document.getElementById('ucTerr').textContent = t.name;
  const sup = document.getElementById('ucSupply');
  sup.textContent = u.supply ? '通' : '断';
  sup.style.color = u.supply ? '#3d5220' : '#7c2d18';

  const flags = [];
  if (u.side === G.side) {
    if (u.attacked) flags.push('<span class="flag">已攻击</span>');
    else if (u.moved) flags.push('<span class="flag ok">已移动 · 尚可攻击</span>');
    else flags.push('<span class="flag ok">本回合未行动</span>');
  } else {
    flags.push('<span class="flag">敌军单位</span>');
  }
  if (u.supply === false) flags.push('<span class="flag warn">补给中断</span>');
  if (!u.attacked && u.side === G.side && !isAITurn()) {
    const tg = bestTarget(u);
    if (tg) flags.push(`<span class="flag">可攻击 · ${CRT_COLS[tg.colIndex].label}</span>`);
  }
  document.getElementById('ucFlags').innerHTML = flags.join('');
}

function selectUnit(u) {
  if (!canAct()) return;
  Sound.click();
  G.selected = u;
  G.reach = (u.side === G.side && !u.moved) ? computeReach(u) : null;
  renderAll();
}

function onUnitClick(u) {
  if (!canAct()) return;
  if (u.side !== G.side) {
    if (G.selected && G.selected.side === G.side && !G.selected.attacked
      && isAdj(G.selected.col, G.selected.row, u.col, u.row)) {
      doCombat(G.selected, u.col, u.row);
      return;
    }
    G.selected = u; G.reach = null;
    renderAll();
    return;
  }
  selectUnit(u);
}

function onHexClick(c, r) {
  if (!canAct()) return;
  const stack = unitsAt(c, r);
  const own = stack.find(u => u.side === G.side);
  const enemy = stack.find(u => u.side !== G.side);

  if (G.selected && G.selected.side === G.side) {
    const u = G.selected;
    if (enemy && !u.attacked && isAdj(u.col, u.row, c, r)) { doCombat(u, c, r); return; }
    if (!enemy && G.reach && G.reach[key(c, r)] !== undefined) { startHumanMove(u, c, r); return; }
  }
  if (own) selectUnit(own);
  else if (enemy) { G.selected = enemy; G.reach = null; renderAll(); }
  else { G.selected = null; G.reach = null; renderAll(); }
}

/* ---------------- 战斗结算面板 ---------------- */
let battleSeq = 0;
function showBattle(d) {
  const seq = ++battleSeq;
  const box = document.querySelector('#modalCombat .modal-box');
  const dice = document.getElementById('btDice');
  const result = document.getElementById('btResult');
  const stamp = document.getElementById('btStamp');
  const loss = document.getElementById('btLoss');
  const bar = document.getElementById('btAutoBar');
  const aiTag = document.getElementById('btAiTag');
  const confirm = document.getElementById('btConfirm');

  document.getElementById('btAtk').textContent = d.atkName;
  document.getElementById('btAtkStr').textContent = d.atkStr;
  document.getElementById('btDef').textContent = d.defName;
  document.getElementById('btDefStr').textContent = d.defStr;
  document.getElementById('btOdds').textContent = d.colLabel;
  document.getElementById('btMods').innerHTML = (d.mods || []).join('<br>') || '无修正';
  aiTag.hidden = !d.auto;
  confirm.disabled = !!d.auto;
  confirm.textContent = d.auto ? '自动继续…' : '确认';
  loss.innerHTML = `攻击方 <b class="a">−${d.lossA || 0}</b>　防守方 <b class="d">−${d.lossD || 0}</b>`;
  stamp.className = 'bt-stamp';
  stamp.textContent = '—';
  result.textContent = '掷骰中…';
  result.style.color = '#e8d9b4';
  dice.textContent = '?';
  dice.className = 'dice rolling';
  const autoMs = d.auto ? (d.autoMs || 3000) : 0;
  bar.hidden = !d.auto;
  bar.style.setProperty('--bt-auto', autoMs + 'ms');
  const barI = bar.querySelector('i');
  barI.style.animation = 'none';
  void barI.offsetWidth;
  barI.style.animation = '';
  openModal('modalCombat');
  Sound.dice();

  // 掷骰滚动 → 定格 → 战果印章
  const spin = setInterval(() => { dice.textContent = 1 + Math.floor(Math.random() * 6); }, 70);
  clearTimeout(showBattle._t);
  showBattle._t = setTimeout(() => {
    if (seq !== battleSeq) return;
    clearInterval(spin);
    dice.textContent = d.dice;
    dice.className = 'dice landed';
    const tone = resTone(d.res);
    result.textContent = `${d.res}　${d.text}`;
    result.style.color = tone === 'bad' ? '#ffb4a2' : (tone === 'good' ? '#b9e3a8' : '#e8d9b4');
    stamp.textContent = d.res;
    const cls = d.res === 'EX' ? 'EX' : (d.res === 'NE' ? 'NE' : d.res[0]);
    stamp.className = 'bt-stamp ' + cls + ' show';
  }, 620);

  G.battleOpen = true;
  renderHUD();
  return new Promise(resolve => {
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      clearInterval(spin);
      if (seq === battleSeq) {
        closeModal('modalCombat');
        G.battleOpen = false;
        renderHUD();
      }
      resolve();
    };
    confirm.onclick = finish;
    document.getElementById('btClose').onclick = finish;
    if (autoMs) setTimeout(finish, autoMs);
  });
}

/* ---------------- 结局 ---------------- */
function endGame(side, reason) {
  if (G.over) return;
  G.over = true;
  G.busy = false;
  G.battleOpen = false;
  battleSeq++;
  closeModal('modalCombat');
  Sound.over(side === 'PLA');
  const vp = calcVP();
  addLog(`【推演结束】${reason}`, 'hl');
  document.getElementById('briefTitle').textContent = side === 'PLA' ? '解放军胜利' : '国军守住阵线';
  document.getElementById('briefBody').innerHTML = `
    <p style="font-size:15px;line-height:1.9">${reason}</p>
    <h4>最终胜利点</h4>
    <p>解放军 <b>${vp.pla}</b> ： 国军 <b>${vp.nra}</b></p>
    <h4>战场态势</h4>
    <p>第 ${G.turn} 回合／共 ${G.s.turns} 回合。解放军在场 ${aliveUnits('PLA').length} 个单位，
    国军在场 ${aliveUnits('NRA').length} 个单位。</p>`;
  const btn = document.getElementById('btnBriefStart');
  btn.textContent = '再来一局';
  btn.onclick = () => { closeModal('modalBrief'); setupScenario(G.s.key); };
  openModal('modalBrief');
  renderHUD();
}

/* ---------------- 弹窗基础 ---------------- */
function openModal(id) { document.getElementById(id).hidden = false; }
function closeModal(id) { document.getElementById(id).hidden = true; }

/* ---------------- 规则手册动态内容 ---------------- */
function buildRoster() {
  const mk = (side) => aliveOrAll(side).map(u => `
    <div class="roster-item ${side === 'NRA' ? 'nra' : ''}">
      <span class="rc">${u.short.slice(0, 2)}</span>
      <span class="rn">${u.name}</span>
      <span class="rs">${u.str}／${u.ma}</span>
    </div>`).join('');
  document.getElementById('rosterPla').innerHTML = mk('PLA');
  document.getElementById('rosterNra').innerHTML = mk('NRA');
}
function aliveOrAll(side) { return G.units.filter(u => u.side === side); }

function buildCRT() {
  let html = '<table class="crt"><thead><tr><th>骰点</th>';
  CRT_COLS.forEach(c => { html += `<th>${c.label}</th>`; });
  html += '</tr></thead><tbody>';
  CRT.forEach((row, i) => {
    html += `<tr><td>${i + 1}</td>`;
    row.forEach(v => {
      const cls = v === 'EX' ? 'EX' : v[0];
      html += `<td class="${cls}">${v}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  document.getElementById('crtWrap').innerHTML = html;
}

/* ---------------- 剧本简报 ---------------- */
function showBrief() {
  document.getElementById('briefTitle').textContent = `剧本：${G.s.name}（${G.s.date}）`;
  const compose = ['PLA', 'NRA'].map(side => {
    const list = (PRESETS[G.s.key] || {})[side] || [];
    const btns = list.map(p =>
      `<button class="cbtn${p.key === G.presets[side] ? ' active' : ''}" data-side="${side}" data-key="${p.key}">${p.name}</button>`
    ).join('');
    const cur = presetFor(side);
    return `<div class="compose-row">
      <span class="clabel ${side === 'NRA' ? 'nra' : 'pla'}">${SIDE_NAME[side]}</span>
      <div class="cbtns">${btns}</div>
      <div class="cdesc">${cur ? cur.desc : ''}</div>
    </div>`;
  }).join('');
  document.getElementById('briefBody').innerHTML = `
    <p class="lead" style="font-size:13px">${G.s.subtitle}　·　${G.s.turns} 回合　·　每回合 ${G.s.daysPerTurn} 天</p>
    <div class="compose">
      <div class="compose-title">兵力编成 <span>开局前可分别为双方挑选</span></div>
      ${compose}
    </div>
    ${G.s.brief}
    <p class="note" style="margin-top:14px">对局模式在顶部下拉框选择：<b>玩家执解放军</b>／<b>玩家执国军</b>／<b>AI 互打</b>／<b>双人同机</b>。右栏“阵营强度”可再微调交战战力。</p>`;
  document.querySelectorAll('#briefBody .cbtn').forEach(b => {
    b.onclick = () => {
      G.presets[b.dataset.side] = b.dataset.key;
      Sound.click();
      setupScenario(G.s.key);
    };
  });
  const btn = document.getElementById('btnBriefStart');
  btn.textContent = '开始推演';
  btn.onclick = () => closeModal('modalBrief');
  openModal('modalBrief');
}

/* ---------------- 初始化 ---------------- */
function setupScenario(k) {
  const s = SCENARIOS[k];
  if (!s) return;
  G.s = s;
  // 算子坐标从原 15×11 基准映射到加密后的 21×15 棋盘
  G.units = s.units.map(u => ({
    ...u,
    col: sx(u.col), row: sy(u.row),
    ma: u.ma + (s.maBonus || 0),
    maxStr: u.str,
    dead: false, moved: false, attacked: false,
    pending: !!u.entry, supply: true
  }));
  applyPresets();
  G.turn = 1;
  G.side = 'PLA';
  G.selected = null;
  G.reach = null;
  G.over = false;
  G.busy = false;
  G.battleOpen = false;
  G.lastBattle = null;
  battleSeq++;
  closeModal('modalCombat');
  G.log = [];
  G.control = {};
  G.gen++;
  G.mood = { PLA: 0.85 + Math.random() * 0.3, NRA: 0.85 + Math.random() * 0.3 };
  LOCATIONS.forEach(l => { G.control[l.id] = 'NRA'; });

  document.getElementById('capScenario').textContent = s.name;
  document.getElementById('scenarioSel').value = k;

  renderMap();
  buildRoster();
  buildCRT();
  startTurn();
  renderLog();
  showBrief();
}

function fitMap() {
  const vp = document.getElementById('mapViewport');
  const stage = document.getElementById('mapStage');
  if (!vp || !stage) return;
  const availW = vp.clientWidth;
  const availH = Math.max(420, Math.min(window.innerHeight - 210, 820));
  const k = Math.min(availW / MAPW, availH / MAPH);
  stage.style.transform = `scale(${k})`;
  vp.style.height = Math.round(MAPH * k) + 'px';
}

function nextUnit() {
  if (!canAct()) return;
  const list = aliveUnits(G.side).filter(u => !u.moved || !u.attacked);
  if (!list.length) { toast('本回合已无未行动单位'); return; }
  const idx = G.selected ? list.findIndex(u => u.id === G.selected.id) : -1;
  selectUnit(list[(idx + 1) % list.length]);
}

function init() {
  stampBuild();
  const unlockAudio = () => Sound.unlock();
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);
  const bs = document.getElementById('btnSound');
  if (bs) {
    bs.onclick = () => {
      Sound.unlock();
      const on = !Sound.isEnabled();
      Sound.setEnabled(on);
      bs.textContent = on ? '音效 开' : '音效 关';
      bs.classList.toggle('active', !on);
      if (on) Sound.click();
    };
  }

  document.getElementById('btnRules').onclick = () => {
    buildRoster();
    openModal('modalRules');
  };
  document.getElementById('btnNew').onclick = () => setupScenario(G.s.key);
  const sel = document.getElementById('sideSel');
  sel.value = G.aiBoth ? 'both' : (G.human || 'none');
  sel.onchange = () => {
    Sound.unlock();
    Sound.click();
    const v = sel.value;
    G.aiBoth = v === 'both';
    G.human = (v === 'both' || v === 'none') ? null : v;
    G.selected = null; G.reach = null;
    renderAll();
    if (G.aiBoth) toast('AI 互打：双方均由电脑指挥');
    else if (G.human) toast(`你执${SIDE_NAME[G.human]}，AI 执${SIDE_NAME[enemyOf(G.human)]}`);
    else toast('双人同机模式：双方均由你操作');
    if (isAITurn() && !G.busy) setTimeout(() => aiTurn(), 400);
  };
  document.getElementById('btnEndTurn').onclick = () => endTurn();
  document.getElementById('btnNextUnit').onclick = () => nextUnit();
  document.getElementById('btnClearLog').onclick = () => { G.log = []; renderLog(); };
  document.getElementById('scenarioSel').onchange = (ev) => setupScenario(ev.target.value);

  // 阵营强度调节
  const modVal = side => {
    const v = G.mods[side] || 0;
    document.getElementById('modVal' + side).textContent = (v > 0 ? '+' : '') + v + '%';
  };
  [['modPLA', 'PLA'], ['modNRA', 'NRA']].forEach(([id, side]) => {
    const el = document.getElementById(id);
    el.value = G.mods[side] || 0;
    el.oninput = () => {
      G.mods[side] = Number(el.value);
      modVal(side);
      renderHUD();
      if (G.selected) renderPanel();
    };
  });
  document.getElementById('btnModReset').onclick = () => {
    G.mods.PLA = 0; G.mods.NRA = 0;
    document.getElementById('modPLA').value = 0;
    document.getElementById('modNRA').value = 0;
    modVal('PLA'); modVal('NRA');
    renderHUD();
    if (G.selected) renderPanel();
    toast('阵营强度已重置');
  };

  document.querySelectorAll('[data-close]').forEach(b => {
    b.onclick = () => closeModal(b.dataset.close);
  });
  document.querySelectorAll('#ruleTabs .tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('#ruleTabs .tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const p = document.querySelector(`.panel[data-panel="${tab.dataset.tab}"]`);
      if (p) p.classList.add('active');
    };
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('.modal:not([hidden])').forEach(m => m.hidden = true);
    if (e.code === 'Space') { e.preventDefault(); endTurn(); }
  });

  window.addEventListener('resize', fitMap);

  setupScenario('huaihai');
  fitMap();
  setTimeout(fitMap, 60);
}

init();
