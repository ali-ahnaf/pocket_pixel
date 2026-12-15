#!/usr/bin/env node
// Builds static HTML mock-ups of the Home, Debts, Stats, Profile and SMS automation screens, plus a banner page that lines them up.
//
//   node scripts/build-mock-screens.js [outDir]        (default: ../../docs/mock-screens)
//
// Sprites and colors are read from the app's own pixelIcons.ts and theme.ts, and sizes use the same react-native-size-matters
// scaling (ms) as the app on a 390pt wide phone. Numbers come from mock-backup.sqlite (see generate-mock-backup.js, run
// automatically when the file is missing), so the pages match what the app shows after restoring that backup.
// Banner PNG (Chrome must be installed), from the repo root:
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --force-device-scale-factor=1 \
//     --window-size=1920,1080 --screenshot=assets/mock-banner.png file://$PWD/docs/mock-screens/banner.html

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ts = require('typescript');
const Database = require('better-sqlite3');

require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  module._compile(outputText, file);
};
const src = path.join(__dirname, '../src');
const { PIXEL_ICONS, SPRITE_OUTLINE, SPRITE_HIGHLIGHT } = require(path.join(src, 'lib/pixelIcons.ts'));
const { color: c, shadow } = require(path.join(src, 'theme.ts'));
const { wealthTier } = require(path.join(src, 'lib/wealth.ts'));

const out = path.resolve(process.argv[2] ?? path.join(__dirname, '../../../docs/mock-screens'));
const fontRoot = path.join(__dirname, '../../../node_modules/@expo-google-fonts');
const FONTS = [
  ['Anybody', 800, 'anybody/800ExtraBold/Anybody_800ExtraBold.ttf'],
  ['Inter', 400, 'inter/400Regular/Inter_400Regular.ttf'],
  ['Inter', 700, 'inter/700Bold/Inter_700Bold.ttf'],
  ['JetBrains Mono', 700, 'jetbrains-mono/700Bold/JetBrainsMono_700Bold.ttf'],
];

// ---------- scaling ----------
const W = 390;
const H = 844;
const INSET_TOP = 47;
const INSET_BOTTOM = 34;
/** react-native-size-matters moderateScale with the default 0.5 factor, guideline width 350. */
const ms = (n) => Math.round((n + ((W / 350) * n - n) * 0.5) * 100) / 100;
const px = (n) => `${ms(n)}px`;

// ---------- sprites ----------
const iconCache = new Map();
const icon = (name, size = 16) => {
  const key = `${name}:${size}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const sprite = PIXEL_ICONS[name];
  if (!sprite) throw new Error(`Unknown pixel icon ${name}`);
  const fills = { k: SPRITE_OUTLINE, w: SPRITE_HIGHLIGHT, ...sprite.palette };
  const runs = new Map();
  sprite.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const k = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === k) end++;
      if (k !== '.') runs.set(k, `${runs.get(k) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`);
      x = end;
    }
  });
  const side = Math.round(ms(size));
  const paths = [...runs].map(([k, d]) => `<path fill="${fills[k]}" d="${d}"/>`).join('');
  const svg = `<svg class="ic" width="${side}" height="${side}" viewBox="0 0 16 16" shape-rendering="crispEdges">${paths}</svg>`;
  iconCache.set(key, svg);
  return svg;
};
/** Tags and vaults store lucide names; the app falls back to a "?" sprite for unknown ones. */
const toPixelIcon = (name) => (name && name in PIXEL_ICONS ? name : 'CircleHelp');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- data (from the mock backup) ----------
const dbPath = path.join(__dirname, '../mock-backup.sqlite');
if (!fs.existsSync(dbPath)) execFileSync(process.execPath, [path.join(__dirname, 'generate-mock-backup.js'), dbPath], { stdio: 'inherit' });
const db = new Database(dbPath, { readonly: true });

// The pages show the last full month, since the current one is only a few days old. The app opens on the current month.
const now = new Date();
const periodDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const monthKey = `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(2, '0')}`;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const user = db.prepare('SELECT * FROM users').get();
const vaults = db.prepare('SELECT * FROM vaults WHERE deletedAt IS NULL ORDER BY rowid').all();
const tags = db.prepare('SELECT * FROM tags WHERE deletedAt IS NULL ORDER BY rowid').all();
const vaultById = Object.fromEntries(vaults.map((v) => [v.id, v]));
const tagById = Object.fromEntries(tags.map((t) => [t.id, t]));
const tagLinks = db.prepare('SELECT transactionId, tagId FROM transaction_tags ORDER BY rowid').all();
const tagsOf = (id) => tagLinks.filter((l) => l.transactionId === id).map((l) => tagById[l.tagId]);

const monthTxs = db
  .prepare(`SELECT * FROM expenses WHERE deletedAt IS NULL AND interval IS NULL AND date LIKE ? ORDER BY date DESC, updatedAt DESC`)
  .all(`${monthKey}-%`)
  .map((e) => ({ ...e, amount: Number(e.amount), vault: vaultById[e.vaultId] ?? null, tags: tagsOf(e.id) }));
const quests = db
  .prepare('SELECT * FROM expenses WHERE deletedAt IS NULL AND interval IS NOT NULL ORDER BY title')
  .all()
  .map((e) => ({ ...e, amount: Number(e.amount), tags: tagsOf(e.id) }));
const debts = db.prepare('SELECT * FROM debts WHERE deletedAt IS NULL AND completed = 0 ORDER BY rowid').all();

const sum = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
// ponytail: the app derives the avatar mood from the current month; this uses the month shown, which has a full month of data.
const tier = wealthTier({ income: sum(monthTxs, 'income'), expense: sum(monthTxs, 'expense') });
const TIER_LOOT = { broke: [], tight: ['Coins'], comfy: ['MoneyBag', 'Coins'], rich: ['Crown', 'Trophy', 'MoneyBag'] };
const TIER_MOOD = { broke: 'Sad', tight: 'Neutral', comfy: 'Happy', rich: 'Happy' };

const formatCurrency = (n) => `⛁ ${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatCoins = (n) => `⛁ ${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const formatDate = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${SHORT_MONTHS[m - 1]} ${d}`;
};
const formatTime = (stamp) => {
  const [h, m] = stamp.slice(11, 16).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// ---------- shared css ----------
const css = `
${FONTS.map(([family, weight, file]) => `@font-face{font-family:'${family}';font-weight:${weight};src:url('fonts/${path.basename(file)}') format('truetype')}`).join('\n')}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#050507}
/* React Native defaults: every view is a flex column that does not shrink. */
div{display:flex;flex-direction:column;flex-shrink:0;min-width:0;position:relative}
span{display:block}
.row{flex-direction:row}
.ic{display:block;flex-shrink:0;image-rendering:pixelated}
.grow{flex:1 1 0;flex-shrink:1}
.shrink{flex-shrink:1}
.phone{width:${W}px;height:${H}px;background:${c.bg};overflow:hidden;font-family:'Inter',sans-serif;color:${c.onSurface}}
.scroll{position:absolute;inset:0;overflow-y:auto;scrollbar-width:none;padding:${INSET_TOP + ms(16)}px ${px(16)} ${INSET_BOTTOM + ms(32)}px}
.scroll::-webkit-scrollbar,.scrollarea::-webkit-scrollbar{display:none}
.scrollarea{position:absolute;inset:0;overflow-y:auto;scrollbar-width:none}
.col{position:absolute;inset:0}
.statusbar{position:absolute;top:0;left:0;right:0;height:${INSET_TOP}px;z-index:20;flex-direction:row;align-items:flex-end;justify-content:space-between;padding:0 28px 8px 34px;pointer-events:none}
.statusbar .time{font:700 15px 'Inter',sans-serif;color:${c.onSurface}}
.statusbar .right{flex-direction:row;align-items:center;gap:6px}
.bars{flex-direction:row;align-items:flex-end;gap:2px;height:11px}
.bars i{display:block;width:3px;background:${c.onSurface}}
.battery{width:25px;height:12px;border:1.5px solid ${c.onSurfaceVariant};border-radius:3px;padding:1.5px}
.battery i{display:block;width:100%;height:100%;background:${c.onSurface};border-radius:1px}
.homebar{position:absolute;left:50%;bottom:8px;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:${c.onSurface};opacity:.7;z-index:20}

/* shared pieces */
.rncard{background:${c.surfaceHigh};border:${px(4)} solid ${c.border};padding:${px(20)};box-shadow:${shadow.card}}
.btn{flex-direction:row;gap:${px(8)};align-items:center;justify-content:center;border:${px(4)} solid ${c.border}}
.btn span{font:800 var(--fs)/var(--lh) 'Anybody',sans-serif;text-transform:uppercase;letter-spacing:.8px}
.btn.sm{padding:${px(4)} ${px(12)};--fs:${px(12)};--lh:${px(16)}}
.btn.md{padding:${px(8)} ${px(16)};--fs:${px(14)};--lh:${px(20)}}
.btn.lg{padding:${px(12)} ${px(24)};--fs:${px(16)};--lh:${px(24)}}
.btn.primary{background:${c.primary};box-shadow:${shadow.button.primary}}.btn.primary span{color:${c.onPrimary}}
.btn.secondary{background:${c.secondaryContainer};box-shadow:${shadow.button.secondary}}.btn.secondary span{color:${c.onSecondaryContainer}}
.btn.danger{background:${c.errorContainer};box-shadow:${shadow.button.danger}}.btn.danger span{color:${c.onErrorContainer}}
.btn.ghost{background:transparent;border-color:${c.outline};box-shadow:${shadow.button.ghost}}.btn.ghost span{color:${c.onSurface}}
.badge{align-self:flex-start;flex-direction:row;align-items:center;gap:${px(4)};border:${px(2)} solid ${c.border};padding:${px(4)} ${px(8)}}
.badge span{font:700 ${px(12)}/${px(12)} 'JetBrains Mono',monospace;text-transform:uppercase}
.badge.primary{background:${c.primary}}.badge.primary span{color:${c.onPrimary}}
.badge.tertiary{background:${c.tertiaryContainer};padding-top:0;padding-bottom:0;align-self:flex-end}.badge.tertiary span{color:${c.onTertiaryContainer}}
.input{min-height:${px(44)};background:${c.surfaceLowest};color:${c.onSurface};border:${px(4)} solid ${c.border};font:400 ${px(16)} 'Inter',sans-serif;padding:${px(8)} ${px(12)};box-shadow:${shadow.input};justify-content:center;white-space:pre-wrap}
.input.ph{color:${c.outline}}
.input.multi{justify-content:flex-start;font:700 ${px(12)}/${px(18)} 'JetBrains Mono',monospace}
.label{font:700 ${px(12)}/${px(12)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant};text-transform:uppercase;margin-bottom:${px(4)}}
.dropdown{height:${px(56)};padding:0 ${px(16)};flex-direction:row;align-items:center;justify-content:space-between;background:${c.surfaceLowest};border:${px(4)} solid ${c.border}}

/* app bar and tab bar */
.appbar{z-index:1;flex-direction:row;align-items:center;gap:${px(12)};padding:${INSET_TOP + ms(8)}px ${px(16)} ${px(8)};background:${c.surface};border-bottom:${px(4)} solid ${c.border}}
.appbar .menu{width:${px(44)};height:${px(44)};align-items:center;justify-content:center;background:${c.surfaceHigh};border:${px(4)} solid ${c.border}}
.appbar .title{flex:1 1 0;text-align:center;font:800 ${px(18)}/normal 'Anybody',sans-serif;color:${c.primary};text-transform:uppercase}
.appbar .avatar{width:${px(44)};height:${px(44)};border:${px(4)} solid ${c.border};background:${c.secondaryContainer};box-shadow:${shadow.toggleActive}}
.appbar .badge-loot{position:absolute;left:${px(-10)};bottom:${px(-8)};flex-direction:row}
.tabbar{flex-direction:row;justify-content:space-around;align-items:center;padding:${px(8)} ${px(8)} ${INSET_BOTTOM}px;background:${c.surfaceLow};border-top:${px(4)} solid ${c.border}}
.tab{width:${px(64)};height:${px(64)};align-items:center;justify-content:center;border:${px(4)} solid transparent;margin-bottom:${px(8)}}
.tab .lbl{font:700 ${px(10)}/normal 'JetBrains Mono',monospace;margin-top:${px(4)};color:${c.outline}}
.tab .dim{opacity:.6}
.tab.active{background:${c.primary};border-color:${c.border};transform:translateY(-2px);box-shadow:${shadow.toggleActive}}
.tab.active .lbl{color:${c.onPrimary}}
.fab{position:absolute;right:${px(16)};bottom:${px(16)};width:${px(64)};height:${px(64)};align-items:center;justify-content:center;background:${c.primary};border:${px(4)} solid ${c.border};box-shadow:${shadow.coin}}
.fab span{font:800 ${px(32)}/${px(36)} 'Anybody',sans-serif;color:${c.onPrimary}}
.fab.wand{width:${px(56)};height:${px(56)}}

/* home */
.month{flex-direction:row;align-items:center;justify-content:space-between;background:${c.surface};border:${px(4)} solid ${c.border};padding:${px(16)};box-shadow:${shadow.card}}
.month .nav{width:${px(44)};height:${px(44)};align-items:center;justify-content:center;background:${c.bg};border:${px(4)} solid ${c.outline}}
.month .center{flex:1 1 0;align-items:center;justify-content:center;min-height:${px(60)}}
.month .t{font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif;color:${c.primary};text-align:center}
.month .cur{margin-top:${px(4)};border:${px(2)} solid ${c.primary};background:${c.bg};padding:0 ${px(8)};height:${px(24)};justify-content:center}
.month .cur span{font:700 ${px(10)} 'JetBrains Mono',monospace;color:${c.primary};text-transform:uppercase}
.heading{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace;color:${c.outline};text-transform:uppercase}
.status-rows{gap:${px(8)};border-top:${px(4)} solid ${c.border};padding-top:${px(8)}}
.kv-row{flex-direction:row;justify-content:space-between;align-items:center}
.kv-row .l{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurface}}
.kv-row .v{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace}
.income{color:${c.primary}}.expense{color:${c.error}}
.status-foot{border-top:${px(4)} solid ${c.border};padding-top:${px(16)}}
.yield{font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif;text-decoration:underline}
.blocks{flex-direction:row;height:${px(28)};padding:${px(3)};gap:${px(2)};background:${c.surfaceLowest};border:${px(4)} solid ${c.border}}
.blocks i{display:block;flex:1}
.budget{margin-top:${px(16)};padding-top:${px(16)};border-top:1px solid ${c.border}}
.budget .h{flex-direction:row;justify-content:space-between;margin-bottom:${px(4)}}
.budget .h span{font:700 ${px(10)} 'JetBrains Mono',monospace;color:${c.outline}}
.budget .h span+span{color:${c.onSurface}}
.budget .track{width:100%;height:${px(8)};border-radius:999px;overflow:hidden;background:${c.surfaceHighest}}
.budget .fill{height:100%;background:${c.primary}}
.drops{background:${c.surface};border:${px(4)} solid ${c.border};padding:${px(16)};gap:${px(16)};box-shadow:${shadow.card}}
.drops-head{flex-direction:row;justify-content:space-between;align-items:center;border-bottom:${px(4)} solid ${c.border};padding-bottom:${px(8)}}
.sortbtn{width:${px(80)};min-height:${px(28)};flex-direction:row;align-items:center;justify-content:space-between;gap:${px(4)};padding:0 ${px(8)};background:${c.bg};border:${px(2)} solid ${c.border}}
.sortbtn.order{justify-content:center}
.sortbtn span,.filterbtn span{font:700 ${px(10)} 'JetBrains Mono',monospace;color:${c.onSurface};text-transform:uppercase;flex-shrink:1}
.filterbtn{flex:1 1 0;min-height:${px(32)};flex-direction:row;align-items:center;justify-content:space-between;gap:${px(4)};padding:0 ${px(8)};background:${c.bg};border:${px(2)} solid ${c.border}}
.search{flex-direction:row;align-items:center;gap:${px(8)};padding:0 ${px(8)};background:${c.bg};border:${px(2)} solid ${c.border}}
.search span{flex:1 1 0;min-height:${px(36)};justify-content:center;font:700 ${px(10)} 'JetBrains Mono',monospace;color:${c.outline}}
.drop{flex-direction:row;align-items:center;gap:${px(16)};padding:${px(12)};border:${px(4)} solid ${c.border};background:${c.bg};box-shadow:${shadow.card}}
.drop-ic{width:${px(40)};height:${px(40)};align-items:center;justify-content:center;border:${px(2)} solid ${c.border}}
.drop-title{font:700 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurface};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.drop-cat{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurfaceVariant}}
.chips9{flex-direction:row;flex-wrap:wrap;gap:${px(4)};margin-top:${px(2)}}
.chips9 span{font:700 ${px(9)}/${px(11)} 'JetBrains Mono',monospace;text-transform:uppercase;color:${c.onSurface};border:1px dashed ${c.outline};padding:${px(2)} ${px(4)}}
.vchip{align-self:flex-start;margin-top:${px(2)};font:700 ${px(9)}/${px(11)} 'JetBrains Mono',monospace;text-transform:uppercase;color:${c.outline};background:${c.surface};border:1px solid ${c.border};padding:${px(2)} ${px(4)}}
.side{align-items:flex-end;gap:${px(4)}}
.side .amt{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace}
.side .meta{font:400 ${px(10)}/${px(14)} 'Inter',sans-serif;color:${c.outline}}

/* debts */
.page-head{gap:${px(16)};padding-bottom:${px(16)};margin-bottom:${px(16)};border-bottom:${px(4)} solid ${c.surfaceHighest}}
.h1{font:800 ${px(20)}/${px(31)} 'Anybody',sans-serif;color:${c.primary}}
.sub{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurfaceVariant}}
.debt{padding:${px(12)};gap:${px(12)}}
.debt-main{flex-direction:row;align-items:center;gap:${px(12)}}
.debt-ic{width:${px(48)};height:${px(48)};align-items:center;justify-content:center;border:${px(4)} solid ${c.border}}
.debt-title{font:800 ${px(20)}/${px(26)} 'Anybody',sans-serif;color:${c.onSurface};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.caps11{font:700 ${px(11)}/${px(16)} 'JetBrains Mono',monospace;text-transform:uppercase}
.due-row{flex-direction:row;align-items:center;gap:${px(4)};margin-top:${px(2)}}
.due-row span{color:${c.onSurfaceVariant}}
.notes{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurfaceVariant};margin-top:${px(2)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* stats */
.page-head2{border-bottom:${px(4)} solid ${c.surfaceHighest};padding-bottom:${px(16)};gap:${px(4)}}
.flabel{font:700 ${px(10)} 'JetBrains Mono',monospace;color:${c.outline};text-transform:uppercase;margin-left:${px(4)}}
.vchips{flex-direction:row;flex-wrap:wrap;gap:${px(4)}}
.vchips span{padding:${px(4)} ${px(12)};border:2px solid ${c.border};background:${c.surface};font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurface}}
.vchips span.on{background:${c.primary};color:${c.onPrimary}}
.period{min-height:${px(48)};padding:0 ${px(12)};flex-direction:row;align-items:center;gap:${px(8)};background:${c.surface};border:${px(4)} solid ${c.border};box-shadow:${shadow.card}}
.period span{flex:1 1 0;font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurface}}
.export{width:${px(48)};height:${px(48)};align-items:center;justify-content:center;background:${c.surface};border:${px(4)} solid ${c.border};box-shadow:${shadow.card}}
.export span{font-size:${px(20)};color:${c.primary}}
.scard{padding:${px(12)};gap:${px(12)};overflow:hidden}
.bgglyph{position:absolute;right:${px(-16)};top:${px(-16)};opacity:.1}
.mlabel{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace;color:${c.outline};text-transform:uppercase}
.mvalue{font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif}
.mhint{flex-direction:row;align-items:center;gap:${px(4)}}
.mhint span{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif}
.netvalue{font:800 ${px(20)}/${px(31)} 'Anybody',sans-serif;color:${c.secondary}}
.stitle{font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif;color:${c.onSurface}}
.stitle.div{border-bottom:${px(4)} solid ${c.border};padding-bottom:${px(8)}}
.between{flex-direction:row;justify-content:space-between;align-items:center;gap:${px(12)}}
.inline{flex-direction:row;align-items:center;gap:${px(8)}}
.swatch{width:${px(12)};height:${px(12)};border:2px solid ${c.border}}
.body14{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurface}}
.muted14{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurfaceVariant}}
.atrack{height:${px(24)};background:${c.surfaceLow};border:${px(4)} solid ${c.border};overflow:hidden}
.atrack i{display:block;height:100%}
.inset{gap:${px(12)};background:${c.surfaceLow};padding:${px(12)};border:${px(4)} solid ${c.border};box-shadow:${shadow.card}}
.vname{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace;color:${c.onSurface};text-transform:uppercase}
.small11{font:400 ${px(11)}/${px(16)} 'Inter',sans-serif;color:${c.onSurfaceVariant}}
.savings{font:800 ${px(18)}/normal 'Anybody',sans-serif}
.pbar-label{font:700 ${px(12)}/${px(12)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant};text-transform:uppercase;margin-bottom:${px(4)}}
.over{font:700 ${px(11)} 'JetBrains Mono',monospace;color:${c.error};text-transform:uppercase}
.legend{flex-direction:row;flex-wrap:wrap;column-gap:${px(16)};row-gap:${px(4)}}
.plot{flex-direction:row;height:${px(200)};gap:${px(4)}}
.yaxis{width:${px(36)};justify-content:space-between;align-items:flex-end}
.axis{font:400 ${px(10)} 'Inter',sans-serif;color:${c.outline}}
.bars{flex:1 1 0;flex-direction:row;align-items:flex-end;gap:1px;border-left:2px solid ${c.border};border-bottom:2px solid ${c.border}}
.bars>div{flex:1 1 0;height:100%;flex-direction:column-reverse;justify-content:flex-start}
.bars>div>i{display:block;width:100%}
.xaxis{flex-direction:row;justify-content:space-between;margin-left:${px(40)}}
.drain-ic{padding:${px(8)};border:${px(4)} solid ${c.border}}
.drain-amt{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace;color:${c.error};text-transform:uppercase}

/* profile */
.sec{gap:${px(12)};margin-top:${px(16)};margin-bottom:${px(12)}}
.sec-head{flex-direction:row;align-items:center;justify-content:space-between;gap:${px(12)};padding-bottom:${px(8)}}
.sec-head.line{border-bottom:${px(4)} solid ${c.outlineVariant}}
.sec-head .tg{flex:1 1 0;flex-direction:row;align-items:center;gap:${px(8)};min-height:${px(44)}}
.sec-head .tt{flex-shrink:1;font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif}
.flip{transform:rotate(180deg)}
.profile-card{gap:${px(20)};padding:${px(24)};background:${c.surfaceLow};border-color:${c.secondaryContainer};box-shadow:${shadow.toggleActive}}
.avatar-wrap{width:${px(96)};height:${px(96)};border:${px(4)} solid ${c.border}}
.avatar-edit{position:absolute;right:${px(-8)};bottom:${px(-8)};width:${px(32)};height:${px(32)};align-items:center;justify-content:center;background:${c.primary};border:${px(4)} solid ${c.border}}
.vgrid{flex-direction:row;flex-wrap:wrap;margin:0 ${px(-8)}}
.vcell{width:50%;padding:${px(8)}}
.vcard{flex:1 1 auto;padding:${px(8)};justify-content:space-between;border-color:${c.outlineVariant};background:${c.surfaceHigh}}
.vcard.def{border-color:${c.primary}}
.vcard .name{flex:1 1 0;font:800 ${px(18)}/${px(22)} 'Anybody',sans-serif;color:${c.onSurface}}
.sq{width:${px(32)};height:${px(32)};align-items:center;justify-content:center;border:2px solid ${c.border}}
.ibtn{width:${px(32)};height:${px(32)};align-items:center;justify-content:center;border:2px solid ${c.border};background:${c.surfaceHighest};box-shadow:${shadow.button.ghost}}
.ibtn.danger{background:${c.errorContainer}}
.quest{padding:${px(16)};overflow:hidden}
.quest .corner{position:absolute;top:0;right:0;padding:${px(6)};border-left:${px(4)} solid ${c.border};border-bottom:${px(4)} solid ${c.border}}
.quest .qt{font:800 ${px(18)}/${px(24)} 'Anybody',sans-serif;color:${c.onSurface};margin-top:${px(8)};margin-right:${px(32)}}
.quest .qd{font:400 ${px(14)}/${px(21)} 'Inter',sans-serif;color:${c.onSurfaceVariant};margin-bottom:${px(16)}}
.amountbox{flex-direction:row;align-items:center;justify-content:space-between;gap:${px(8)};background:${c.bg};border:${px(4)} solid ${c.border};padding:${px(8)};margin-bottom:${px(16)};box-shadow:${shadow.card}}
.amountbox .a{flex-shrink:1;font:700 ${px(16)} 'Inter',sans-serif}
.freq{background:${c.surfaceHigh};border:${px(4)} solid ${c.border};padding:${px(4)} ${px(8)};flex-direction:row;align-items:center;gap:${px(4)}}
.freq span{font:700 ${px(12)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant}}
.qcat{flex-shrink:1;border:${px(4)} solid ${c.border};padding:${px(4)} ${px(8)}}
.qcat span{font:700 ${px(12)} 'JetBrains Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tagrow{flex-direction:row;align-items:center;justify-content:space-between;gap:${px(8)};padding:${px(12)};border-color:${c.outlineVariant};background:${c.surfaceHigh}}
.tagrow .n{flex:1 1 0;font:800 ${px(16)}/${px(26)} 'Anybody',sans-serif;color:${c.onSurface}}
.tagrow .act{padding:${px(4)};border:2px solid transparent}
.tagsearch .input{padding-left:${px(36)}}
.tagsearch .glyph{position:absolute;left:${px(12)};bottom:12px}

/* sms automation flow */
.back{flex-direction:row;align-items:center;gap:${px(8)};align-self:flex-start}
.back span{font:700 ${px(12)}/${px(16)} 'JetBrains Mono',monospace;text-transform:uppercase;letter-spacing:.6px;color:${c.onSurface}}
.grid-bg{position:absolute;inset:0;pointer-events:none}
.listener-label{font:700 ${px(11)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant};text-transform:uppercase;letter-spacing:1px}
.branch{padding-left:${px(32)}}
.abs{position:absolute;pointer-events:none}
.node{border:${px(4)} solid ${c.border};padding:${px(12)};gap:${px(8)}}
.node.dashed{border-style:dashed}
.node-head{flex-direction:row;align-items:center;gap:${px(12)}}
.icon-box{width:${px(40)};height:${px(40)};border:${px(4)} solid ${c.border};align-items:center;justify-content:center}
.caption{font:700 ${px(10)}/${px(12)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant};text-transform:uppercase;letter-spacing:1px}
.node-title{font:700 ${px(13)}/${px(17)} 'JetBrains Mono',monospace;color:${c.onSurface};text-transform:uppercase}
.detail{font:400 ${px(11)}/${px(15)} 'Inter',sans-serif;color:${c.onSurfaceVariant};white-space:pre-line}
.action-row{flex-direction:row;align-items:center;justify-content:space-between;gap:${px(8)}}
.action-label{font:700 ${px(11)} 'JetBrains Mono',monospace;color:${c.onSurfaceVariant};text-transform:uppercase}
.tag-btn{border:${px(4)} solid ${c.border};background:${c.surfaceHigh};padding:${px(2)} ${px(8)}}
.tag-btn span{font:700 ${px(11)} 'JetBrains Mono',monospace;color:${c.onSurface};text-transform:uppercase}
.day-input{width:${px(96)}}
.add{border:${px(4)} dashed ${c.border};padding:${px(12)};align-items:center}
.add span{font:700 ${px(12)} 'JetBrains Mono',monospace;color:${c.primary};text-transform:uppercase;text-align:center}

/* standalone page */
body.page{display:flex;justify-content:center;padding:32px 0}
`;

// ---------- components ----------
const el = (cls, inner, style = '') => `<div class="${cls}"${style ? ` style="${style}"` : ''}>${inner}</div>`;
const text = (cls, s, style = '') => `<span class="${cls}"${style ? ` style="${style}"` : ''}>${esc(s)}</span>`;

const statusBar = () =>
  `<div class="statusbar"><span class="time">9:41</span><div class="right"><div class="bars"><i style="height:4px"></i><i style="height:6px"></i><i style="height:8px"></i><i style="height:11px"></i></div><div class="battery"><i></i></div></div></div><div class="homebar"></div>`;

const button = (label, { variant = 'primary', size = 'md', ic, style = '' } = {}) => el(`btn ${variant} ${size}`, `${ic ? icon(ic, { sm: 14, md: 18, lg: 22 }[size]) : ''}${text('', label)}`, style);

const input = (value, { label, placeholder, multi, height } = {}) =>
  el('', `${label ? text('label', label) : ''}${el(`input${value ? '' : ' ph'}${multi ? ' multi' : ''}`, esc(value || placeholder || ''), height ? `height:${px(height)}` : '')}`, 'width:100%');

const phone = (inner) => el('phone', `${inner}${statusBar()}`);
const scroll = (inner, gap = 16) => el('scroll', inner, `gap:${px(gap)}`);

const avatarSprite = (size) => icon(`Avatar${user.avatar.replace('retro:', '')}${TIER_MOOD[tier]}`, size);

const appBar = () =>
  el(
    'appbar',
    `${el('menu', icon('Menu', 24))}${text('title', 'Pocket Pixel')}${el(
      'avatar',
      avatarSprite(36) +
        el(
          'badge-loot',
          TIER_LOOT[tier]
            .slice(0, 1)
            .map((n) => icon(n, 14))
            .join(''),
        ),
    )}`,
  );

const TABS = [
  ['home', 'HOME', 'Home'],
  ['stats', 'STATS', 'ChartColumn'],
  ['debts', 'DEBTS', 'Coins'],
  ['profile', 'PROFILE', 'User'],
];
const tabBar = (active) => el('tabbar', TABS.map(([id, label, ic]) => el(`tab${id === active ? ' active' : ''}`, `${el(id === active ? '' : 'dim', icon(ic, 24))}${text('lbl', label)}`)).join(''));

/** A screen with the app bar on top and the tab bar below; `content` scrolls, `floating` stays put (the FAB). */
const tabScreen = (active, content, { gap = 16, floating = '', top = 0 } = {}) =>
  phone(
    el(
      'col',
      appBar() +
        el(
          '',
          el('scrollarea', content, `gap:${px(gap)};padding:${px(16)} ${px(16)} ${px(96)}`).replace('<div class="scrollarea"', `<div class="scrollarea" data-top="${top}"`) + floating,
          'flex:1 1 0;min-height:0;overflow:hidden',
        ) +
        tabBar(active),
    ),
  );

const rncard = (inner, style = '', cls = '') => el(`rncard ${cls}`, inner, style);

const progressBlocks = (pct) => {
  const filled = Math.round(Math.min(Math.max(pct / 100, 0), 1) * 16);
  return el('blocks', Array.from({ length: 16 }, (_, i) => `<i style="background:${i < filled ? c.primary : c.surfaceHigh}"></i>`).join(''));
};

// ---------- home ----------
const defaultVault = vaults.find((v) => v.isDefault) ?? vaults[0];

const dropRow = (tx) => {
  const tag = tx.tags[0];
  const iconName = tx.type === 'expense' ? tag?.icon || tx.vault?.icon || 'ShoppingCart' : tx.vault?.icon || 'Coins';
  const bg = tag?.backgroundColor ?? (tx.type === 'income' ? c.primaryContainer : c.errorContainer);
  const body = el(
    '',
    `${text('drop-title', tx.title || (tx.type === 'income' ? 'Unnamed Income' : 'Unnamed Expense'))}${
      tx.tags.length ? el('chips9', tx.tags.map((t) => text('', t.name)).join('')) : text('drop-cat', tx.type === 'income' ? 'Income' : 'Expense')
    }${tx.vault ? text('vchip', tx.vault.name) : ''}`,
    'flex:1 1 0;min-width:0',
  );
  const side = el(
    'side',
    `${text(`amt ${tx.type === 'income' ? 'income' : 'expense'}`, `${tx.type === 'income' ? '+' : '-'}${formatCurrency(tx.amount)}`)}${
      tx.isTransfer ? el('badge tertiary', text('', 'Transfer')) : ''
    }${text('meta', formatDate(tx.date))}${text('meta', formatTime(tx.updatedAt))}`,
  );
  return el('drop', `${el('drop-ic', icon(toPixelIcon(iconName), 22), `background:${bg}`)}${body}${side}`);
};

const homeScreen = () => {
  const drops = monthTxs.filter((t) => t.vaultId === defaultVault.id);
  const income = sum(drops, 'income');
  const expenses = sum(drops, 'expense');
  const net = income - expenses;
  const budget = Number(defaultVault.monthlyBudget) || 0;
  const usage = budget > 0 ? Math.min((expenses / budget) * 100, 100) : 0;
  const budgetProgress = income > 0 ? Math.min((expenses / income) * 100, 100) : 0;

  const monthBar = el(
    'month',
    `${el('nav', icon('ChevronLeft', 20))}${el('center', `${text('t', `${MONTH_NAMES[periodDate.getMonth()].toUpperCase()} ${periodDate.getFullYear()}`)}${el('cur', text('', 'Current Month'))}`)}${el('nav', icon('ChevronRight', 20))}`,
  );
  const status = rncard(
    `${text('heading', 'Status')}${el(
      'status-rows',
      `${el('kv-row', `${text('l', 'Loot Gained')}${text('v income', `+${formatCurrency(income)}`)}`)}${el('kv-row', `${text('l', 'Gold Spent')}${text('v expense', `-${formatCurrency(expenses)}`)}`)}`,
    )}${el(
      'status-foot',
      `${el('kv-row', `${text('heading', 'Net Yield')}${text(`yield ${net >= 0 ? 'income' : 'expense'}`, `${net >= 0 ? '+' : '-'}${formatCurrency(net)}`)}`, 'align-items:flex-end')}${el('', progressBlocks(budgetProgress), `margin-top:${px(16)}`)}${
        budget > 0 ? el('budget', `${el('h', `${text('', `Budget Usage (${formatCurrency(budget)})`)}${text('', `${usage.toFixed(0)}%`)}`)}${el('track', el('fill', '', `width:${usage}%`))}`) : ''
      }`,
    )}`,
    `padding:${px(16)};gap:${px(16)}`,
  );
  const dropsCard = el(
    'drops',
    el(
      'drops-head',
      `${text('heading', 'Recent Drops')}${el('', `${el('sortbtn', `${text('', 'Date')}${icon('ChevronDown', 16)}`)}${el('sortbtn order', icon('ChevronDown', 16))}`, `flex-direction:row;gap:${px(8)}`)}`,
    ) +
      el('search', `${icon('Search', 16)}${text('', 'SEARCH DROPS...')}`) +
      el(
        '',
        `${el('filterbtn', `${text('', defaultVault.name)}${icon('ChevronDown', 16)}`)}${el('filterbtn', `${text('', 'All Tags')}${icon('ChevronDown', 16)}`)}`,
        `flex-direction:row;gap:${px(8)}`,
      ),
  );
  const list = el('', drops.slice(0, 12).map(dropRow).join(''), `gap:${px(12)}`);
  const fab = el('fab', text('', '+'));
  return tabScreen('home', el('', monthBar + status + dropsCard, `gap:${px(16)};margin-bottom:${px(12)}`) + list, { gap: 0, floating: fab, top: 250 });
};

// ---------- debts ----------
const formatDueDate = (d) => d.split('-').reverse().join('/');

const debtCard = (d) => {
  const isIncome = d.type === 'income';
  const info = el(
    '',
    `${text('debt-title', d.title)}${text(`caps11 ${isIncome ? 'income' : 'expense'}`, `${formatCurrency(Number(d.amount))} · ${d.type}`)}${
      d.dueDate ? el('due-row', `${icon('Calendar', 14)}${text('caps11', `Due ${formatDueDate(d.dueDate)}`)}`) : ''
    }${d.notes ? text('notes', d.notes) : ''}`,
    'flex:1 1 0;min-width:0',
  );
  return rncard(
    `${el('debt-main', `${el('debt-ic', icon(isIncome ? 'ArrowUpRight' : 'ArrowDownRight', 28), `background:${isIncome ? c.primaryContainer : c.errorContainer}`)}${info}`)}${el(
      '',
      `${button('Apply', { size: 'sm', ic: 'Check' })}${button('Discard', { size: 'sm', variant: 'danger' })}`,
      `flex-direction:row;gap:${px(8)}`,
    )}`,
    '',
    'debt',
  );
};

const debtsScreen = () =>
  tabScreen(
    'debts',
    el(
      'page-head',
      `${el('', `${text('h1', 'Debts')}${text('sub', 'Templates you can apply as expenses or income whenever they come due.')}`)}${el(
        '',
        `${el('dropdown', `${text('', 'Incomplete', `font:700 ${px(16)} 'Inter',sans-serif;color:${c.primary}`)}${icon('ChevronDown', 16)}`, 'flex:1 1 0')}${button('+ New', { style: `height:${px(56)}` })}`,
        `flex-direction:row;align-items:center;gap:${px(8)}`,
      )}`,
    ) + el('', debts.map(debtCard).join(''), `gap:${px(12)}`),
    { gap: 0 },
  );

// ---------- stats ----------
const SERIES_COLORS = ['#c0f36e', '#6c9bf2', '#ff9e6b', '#d0bcff'];
const OVERFLOW_COLOR = '#8d937f';
const TAG_COLORS = [c.error, c.tertiary, c.secondary, c.outline, c.primary];

const statsData = () => {
  const [y, m] = monthKey.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const expenses = monthTxs.filter((t) => t.type === 'expense');
  const dayIndex = (t) => Number(t.date.slice(8)) - 1;
  const daily = Array(days).fill(0);
  monthTxs.forEach((t) => (daily[dayIndex(t)] += t.type === 'income' ? t.amount : -t.amount));
  let run = 0;
  const netLine = daily.map((v) => (run += v));
  const totalExpenses = sum(monthTxs, 'expense');
  const tagTotals = {};
  expenses.forEach((t) => (t.tags.length ? t.tags.map((x) => x.name) : ['Other']).forEach((k) => (tagTotals[k] = (tagTotals[k] ?? 0) + t.amount)));
  const allocation = Object.entries(tagTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([label, amount]) => ({ label, amount, percent: Math.round((amount / totalExpenses) * 100) }));
  const vaultSavings = vaults.map((vault) => {
    const own = monthTxs.filter((t) => t.vaultId === vault.id);
    const inc = sum(own, 'income');
    const spent = sum(own, 'expense');
    const budget = Number(vault.monthlyBudget) || 0;
    return { vault, income: inc, spent, savings: inc - spent, budget, progress: budget > 0 ? Math.min((spent / budget) * 100, 100) : 0, isOver: budget > 0 && spent > budget };
  });
  const buckets = vaults
    .map((vault) => {
      const values = Array(days).fill(0);
      expenses.filter((t) => t.vaultId === vault.id).forEach((t) => (values[dayIndex(t)] += t.amount));
      return { name: vault.name, values, total: values.reduce((s, v) => s + v, 0) };
    })
    .filter((b) => b.total > 0)
    .sort((a, b) => b.total - a.total);
  const series = buckets.slice(0, 4);
  const overflow = buckets.slice(4);
  if (overflow.length) series.push({ name: `Other (${overflow.length})`, values: overflow.reduce((acc, b) => acc.map((v, i) => v + b.values[i]), Array(days).fill(0)) });
  return { days, netLine, allocation, vaultSavings, series, totalExpenses, topDrains: [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 3) };
};

const sparkline = (values) => {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(100 - ((v - min) / range) * 100).toFixed(1)}`).join(' ');
  return el(
    '',
    `<svg width="100%" height="100%" viewBox="0 -5 100 110" preserveAspectRatio="none"><polyline points="${points}" fill="none" stroke="${c.border}" stroke-width="6" stroke-linejoin="miter" stroke-linecap="square" vector-effect="non-scaling-stroke" transform="translate(0,4)"/><polyline points="${points}" fill="none" stroke="${c.secondary}" stroke-width="4" stroke-linejoin="miter" stroke-linecap="square" vector-effect="non-scaling-stroke"/></svg>`,
    `flex-direction:row;height:${px(64)};width:100%;max-width:${px(200)};margin-top:${px(8)}`,
  );
};

const compact = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(Math.round(v)));
const seriesColor = (i) => SERIES_COLORS[i] ?? OVERFLOW_COLOR;

const statsScreen = () => {
  const s = statsData();
  const net = sum(monthTxs, 'income') - s.totalExpenses;
  const chips = (names, active) => el('vchips', names.map((n, i) => text(i === active ? 'on' : '', n)).join(''));
  const vaultNames = vaults.map((v) => v.name);

  const header = el('page-head2', `${text('h1', 'Analytics')}${text('sub', 'Track your loot and resource consumption.')}`);
  const filters = el(
    '',
    `${el('', `${text('flabel', 'Source Vaults')}${chips(['All Vaults', ...vaultNames], 0)}`, `gap:${px(4)}`)}${el(
      '',
      `${text('flabel', 'Period')}${el(
        '',
        `${el('', el('period', `${icon('Calendar', 20)}${text('', `${MONTH_NAMES[periodDate.getMonth()]} ${periodDate.getFullYear()}`)}${icon('ChevronDown', 16)}`), 'flex:1 1 0')}${button('Current', { variant: 'ghost', size: 'sm' })}${el('export', text('', '⤓'))}`,
        `flex-direction:row;align-items:center;gap:${px(8)}`,
      )}`,
      `gap:${px(4)}`,
    )}`,
    `gap:${px(12)}`,
  );
  const metric = (glyph, label, value, cls, hint, hintIcon) =>
    rncard(`${el('bgglyph', icon(glyph, 96))}${text('mlabel', label)}${text(`mvalue ${cls}`, value)}${el('mhint', `${icon(hintIcon, 14)}${text(cls, hint)}`)}`, '', 'scard');
  const metrics = el(
    '',
    `${el('', metric('MoneyBag', 'Total Hoard', formatCoins(sum(monthTxs, 'income')), 'income', 'Income this period', 'ArrowUpRight'), 'flex:1 1 0')}${el(
      '',
      metric('Flame', 'Resources Burned', formatCoins(s.totalExpenses), 'expense', 'Expenses this period', 'ArrowDownRight'),
      'flex:1 1 0',
    )}`,
    `flex-direction:row;gap:${px(16)}`,
  );
  const netCard = rncard(`${el('bgglyph', icon('Gem', 96))}${text('mlabel', 'Net Yield')}${text('netvalue', `${net >= 0 ? '+' : '-'}${formatCoins(net)}`)}${sparkline(s.netLine)}`, '', 'scard');

  const allocation = rncard(
    `${el('', `${text('stitle', 'Resource Allocation')}${text('sub', 'Where your gold is going this cycle.')}`)}${s.allocation
      .slice(0, 6)
      .map(({ label, amount, percent }, i) =>
        el(
          '',
          `${el('between', `${el('inline', `${el('swatch', '', `background:${TAG_COLORS[i % TAG_COLORS.length]}`)}${text('body14', label)}`)}${text('muted14', `${formatCoins(amount)} · ${percent}%`)}`)}${el(
            'atrack',
            `<i style="width:${Math.min(percent, 100)}%;background:${TAG_COLORS[i % TAG_COLORS.length]}"></i>`,
          )}`,
          `gap:${px(4)}`,
        ),
      )
      .join('')}`,
    '',
    'scard',
  );

  const savings = rncard(
    `${el('', `${text('stitle', 'Vault Savings')}${text('sub', 'Current savings (income − expense) per vault.')}`)}${s.vaultSavings
      .map(({ vault, income: inc, spent, savings: sv, budget, progress, isOver }) =>
        el(
          'inset',
          `${el('between', `${el('', `${text('vname', vault.name)}${text('small11', `${formatCoins(inc)} in · ${formatCoins(spent)} out`)}`, 'flex:1 1 0')}${text('savings', `${sv >= 0 ? '+' : '-'}${formatCoins(sv)}`, `color:${sv >= 0 ? c.secondary : c.error}`)}`)}${
            budget > 0
              ? el(
                  '',
                  `${text('pbar-label', `${formatCoins(spent)} / ${formatCoins(budget)}`)}${el(
                    'blocks',
                    Array.from({ length: 16 }, (_, i) => `<i style="background:${i < Math.round((progress / 100) * 16) ? (isOver ? c.error : c.primary) : c.surfaceHigh}"></i>`).join(''),
                  )}${isOver ? text('over', `Over budget by ${formatCoins(spent - budget)}`) : ''}`,
                  `gap:${px(4)}`,
                )
              : ''
          }`,
        ),
      )
      .join('')}`,
    '',
    'scard',
  );

  const stack = Array.from({ length: s.days }, (_, i) => s.series.reduce((t, x) => t + x.values[i], 0));
  const maxStack = Math.max(...stack, 1);
  const columns = Array.from({ length: s.days }, (_, i) =>
    el('', s.series.map((x, k) => (x.values[i] > 0 ? `<i style="height:${(x.values[i] / maxStack) * 100}%;background:${seriesColor(k)}"></i>` : '')).join('')),
  ).join('');
  const chart = rncard(
    `${el('', `${el('inline', `${icon('TrendingUp', 20)}${text('stitle', 'Daily Expenses')}`, `gap:${px(4)}`)}${text('sub', 'Expense burn per day, by vault.')}`)}${chips(['All', ...vaultNames], 0)}${el(
      '',
      `${el('legend', s.series.map((x, i) => el('inline', `${el('swatch', '', `background:${seriesColor(i)}`)}${text('muted14', x.name)}`)).join(''))}${el(
        'plot',
        `${el('yaxis', `${text('axis', compact(maxStack))}${text('axis', '0')}`)}${el('bars', columns)}`,
      )}${el('xaxis', `${text('axis', '1')}${text('axis', String(s.days))}`)}`,
      `gap:${px(12)}`,
    )}`,
    '',
    'scard',
  );

  const drains = rncard(
    `${text('stitle div', 'Top Drains')}${s.topDrains
      .map((t) =>
        el(
          'inset between',
          `${el('inline', `${el('drain-ic', icon(toPixelIcon(t.tags[0]?.icon || t.vault?.icon || 'ShoppingCart'), 20), `background:${t.tags[0]?.backgroundColor || c.onErrorContainer}`)}${text('body14', t.title || t.tags[0]?.name || 'Expense', 'flex:1 1 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}`, 'flex:1 1 0;min-width:0')}${text('drain-amt', `-${formatCoins(t.amount)}`)}`,
          'flex-direction:row',
        ),
      )
      .join('')}`,
    '',
    'scard',
  );

  return tabScreen('stats', header + filters + metrics + netCard + allocation + savings + chart + drains, { gap: 16, floating: el('fab wand', icon('WandSparkles', 32)) });
};

// ---------- profile ----------
const sectionHeader = (ic, title, tone, open, add) =>
  el(
    'sec-head' + (add ? ' line' : ''),
    `${el('tg', `${icon(ic, 24)}${text('tt', title, `color:${tone}`)}${el(open ? 'flip' : '', icon('ChevronDown', 20))}`)}${add ? button('Add', { size: 'sm', ic: 'Plus' }) : ''}`,
  );

const ibtn = (ic, danger) => el(`ibtn${danger ? ' danger' : ''}`, icon(ic, 18));
const rowOf = (inner, gap = 8) => el('', inner, `flex-direction:row;gap:${px(gap)}`);

const vaultCard = (v) => {
  const top = el(
    '',
    `${el('', `${el('sq', icon(toPixelIcon(v.icon || 'Briefcase'), 20), `background:${v.backgroundColor}`)}${text('name', v.name)}`, `flex-direction:row;align-items:center;gap:${px(8)}`)}${v.isDefault ? el('badge primary', text('', 'Default')) : ''}${text('muted14', v.description || '', `margin-bottom:${px(8)}`)}`,
    `gap:${px(8)}`,
  );
  const actions = v.isDefault
    ? el('', ibtn('Pencil'), `flex-direction:row;justify-content:flex-end;margin-top:${px(8)}`)
    : el('', `${icon('Star', 22)}${rowOf(ibtn('Pencil') + ibtn('Trash', true))}`, `flex-direction:row;justify-content:space-between;align-items:center;margin-top:${px(8)}`);
  return el('vcell', rncard(top + actions, '', `vcard${v.isDefault ? ' def' : ''}`));
};

const questCard = (q) => {
  const isExpense = q.type === 'expense';
  const names = q.tags.map((t) => t.name);
  return rncard(
    `${el('corner', icon(isExpense ? 'ArrowDownRight' : 'ArrowUpRight', 18), `background:${isExpense ? c.error : c.primary}`)}${text('qt', q.title)}${text('qd', names.join(', '))}${el(
      'amountbox',
      `${text(`a ${isExpense ? 'expense' : 'income'}`, `${isExpense ? '-' : '+'} ${formatCurrency(q.amount)}`)}${el('freq', `${icon('Calendar', 14)}${text('', q.interval[0].toUpperCase() + q.interval.slice(1))}`)}`,
    )}${el(
      '',
      `${el('qcat', text('', `#${names[0] || 'Uncategorized'}`, `color:${isExpense ? c.onTertiaryContainer : c.onSecondaryContainer}`), `background:${isExpense ? c.tertiaryContainer : c.secondaryContainer}`)}${rowOf(ibtn('Pencil') + ibtn('Trash', true))}`,
      `flex-direction:row;align-items:center;justify-content:space-between;gap:${px(8)}`,
    )}`,
    `border-color:${isExpense ? c.errorContainer : c.primaryContainer}`,
    'quest',
  );
};

const tagRow = (t) =>
  rncard(
    `${el('', `${el('sq', icon(toPixelIcon(t.icon || 'Tag'), 20), `background:${t.backgroundColor}`)}${text('n', t.name)}`, `flex:1 1 0;flex-direction:row;align-items:center;gap:${px(8)}`)}${rowOf(
      el('act', icon('Pencil', 20)) + el('act', icon('Trash', 20)),
      4,
    )}`,
    '',
    'tagrow',
  );

const profileScreen = () => {
  const profile = rncard(
    `${el('', `${el('avatar-wrap', avatarSprite(88) + el('avatar-edit', icon('Pencil', 18)))}${el('', TIER_LOOT[tier].map((n) => icon(n, 32)).join(''), `flex-direction:row;align-items:flex-end;gap:${px(2)}`)}`, `flex-direction:row;align-items:flex-end;gap:${px(16)}`)}${input(user.name, { label: 'Player Name' })}${button('Save changes')}`,
    '',
    'profile-card',
  );
  const sections =
    el('sec', sectionHeader('User', 'Player Profile', c.primary, true) + profile) +
    el('sec', sectionHeader('Briefcase', 'Your Vaults', c.primary, true, true) + el('vgrid', vaults.map(vaultCard).join(''))) +
    el('sec', sectionHeader('Repeat', 'Recurring Quests', c.secondary, true, true) + el('', quests.map(questCard).join(''), `gap:${px(12)}`)) +
    el(
      'sec',
      sectionHeader('Tag', 'Tags', c.tertiary, true, true) +
        el('tagsearch', `${input('', { placeholder: 'Search tags...' })}${el('glyph', icon('Search', 18))}`) +
        el('', tags.map(tagRow).join(''), `gap:${px(12)}`),
    );
  return tabScreen('profile', sections, { gap: 0 });
};

// ---------- sms automation flow ----------
const GAP = ms(24);
const STUB_Y = ms(32);
const RAIL_X = ms(12);
const INDENT = ms(32);

const rail = (kind, top, { bottom, height } = {}) => {
  if (kind === 'none') return '';
  const geo = `top:${top}px;${bottom !== undefined ? `bottom:${bottom}px;` : ''}${height !== undefined ? `height:${height}px;` : ''}left:${RAIL_X}px;width:${px(4)}`;
  if (kind === 'solid') return el('abs', '', `${geo};background:${c.tertiary}`);
  return el('abs', el('abs', '', `left:0;top:-${px(4)};width:${px(8)};height:${ms(1200)}px;border:${px(4)} dashed ${c.outline}`), `${geo};overflow:hidden`);
};

const branch = (above, below, nodes, dashedStub = false) => {
  const tint = dashedStub ? c.outline : c.tertiary;
  return el(
    'branch',
    `${rail(above, -GAP, { height: GAP + STUB_Y + ms(4) })}${rail(below, STUB_Y, { bottom: 0 })}` +
      el('abs', '', `top:${STUB_Y}px;left:${RAIL_X}px;width:${INDENT - RAIL_X - ms(8)}px;height:${px(4)};background:${tint}`) +
      el(
        'abs',
        '',
        `top:${STUB_Y - ms(4)}px;left:${INDENT - ms(8)}px;width:0;height:0;border-top:${px(6)} solid transparent;border-bottom:${px(6)} solid transparent;border-left:${px(8)} solid ${tint}`,
      ) +
      el('', nodes.join('')),
  );
};

const downArrow = (dashed = false) => {
  const tint = dashed ? c.outline : c.tertiary;
  return el(
    '',
    el('', '', `width:${px(4)};flex:1 1 0;background:${tint}`) +
      el('', '', `width:0;height:0;border-left:${px(6)} solid transparent;border-right:${px(6)} solid transparent;border-top:${px(8)} solid ${tint}`),
    `align-items:center;height:${GAP}px`,
  );
};

const node = ({ caption, ic, iconBg, title, detail, tint, dashed = false, children = '' }) =>
  el(
    `node${dashed ? ' dashed' : ''}`,
    `${el('node-head', `${el('icon-box', icon(ic, 24), `background:${iconBg}`)}${el('grow', `${text('caption', caption)}${text('node-title', title)}`)}`)}${detail ? text('detail', detail) : ''}${children}`,
    `background:${tint}`,
  );

const dayInput = (value) => el('day-input', el(`input${value ? '' : ' ph'}`, value || 'none'));

const templateActions = (t) =>
  el('action-row', `${text('action-label', 'Tag')}${el('tag-btn', text('', `${t.tag} +`))}`) +
  el('action-row', `${text('action-label', 'Billing day')}${dayInput(t.billingDay)}`) +
  text('detail', t.billingDay ? `After day ${t.billingDay}, books on day ${t.billingDay} of the next month` : "Keeps the email's date");

const fieldsOf = (body) =>
  (body.match(/\{(\w+)\}/g) ?? [])
    .map((token) => token.slice(1, -1))
    .filter((f) => f !== 'any')
    .join(', ');

const smsFlow = ({ label, vault, filter, templates }) => {
  const trigger = node({
    caption: 'Trigger',
    ic: 'Zap',
    iconBg: c.tertiary,
    tint: '#1d2433',
    title: 'SMS sender',
    detail: `${label}, vault ${vault}\n${filter ? `Text contains "${filter}"` : 'Any text'}. Tap to edit`,
  });
  const branches = templates.map((t, i) =>
    branch('solid', i === templates.length - 1 ? 'dashed' : 'solid', [
      node({ caption: 'Logic', ic: 'FileText', iconBg: '#d7a8ff', tint: '#2a2338', title: t.name, detail: `Reads: ${fieldsOf(t.body)}. Tap to edit` }),
      downArrow(),
      node({ caption: 'Action', ic: 'Check', iconBg: c.primary, tint: '#1b2a1a', title: 'Create transaction', children: templateActions(t) }),
    ]),
  );
  const ai = branch(
    'dashed',
    'none',
    [
      node({ caption: 'Logic', ic: 'CircleHelp', iconBg: c.outline, tint: 'transparent', title: 'No template matches', dashed: true }),
      downArrow(true),
      node({
        caption: 'Action',
        ic: 'Sparkles',
        iconBg: '#ff9e7a',
        tint: '#1b2a1a',
        title: 'Parse with OpenRouter',
        detail: 'Slower. The result goes to Pending for review',
        children:
          input('', { label: 'Guidance (optional)', placeholder: 'e.g. these are always groceries', multi: true, height: 72 }) +
          el('action-row', `${text('action-label', 'Card billing day')}${dayInput(null)}`) +
          text('detail', "Keeps the email's date"),
      }),
    ],
    true,
  );
  return el('', trigger + el('', branches.join('') + ai + el('add', text('', '+ Add template'), `margin-left:${INDENT}px`), `padding-top:${GAP}px;gap:${GAP}px`));
};

const gridBackground = () => {
  const g = ms(24);
  return `<svg class="grid-bg" width="100%" height="100%"><defs><pattern id="grid" width="${g}" height="${g}" patternUnits="userSpaceOnUse"><path d="M0 1H${g}M1 0V${g}" stroke="${c.gridLine}" stroke-width="2"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/></svg>`;
};

const TEMPLATES_SMS = [
  { name: 'Pixel Bank debit text', body: 'Debited {amount} from a/c {card_last4} at {merchant} on {date}.', tag: 'Groceries', billingDay: null },
  { name: 'Pixel Bank cash-out text', body: 'You withdrew {amount} from ATM {merchant}. {any}', tag: 'Transport', billingDay: null },
];

const smsFlowScreen = () =>
  phone(
    gridBackground() +
      scroll(
        el('back', `${icon('ChevronLeft', 16)}${text('', 'SMS')}`) +
          el('', `${text('listener-label', 'Listener 1')}${smsFlow({ label: 'PIXELBANK', vault: defaultVault.name, filter: 'debited', templates: TEMPLATES_SMS })}`, `gap:${px(8)}`),
        32,
      ),
  );

// ---------- pages ----------
const SCREENS = {
  home: ['Home', homeScreen],
  debts: ['Debts', debtsScreen],
  stats: ['Stats', statsScreen],
  profile: ['Profile', profileScreen],
  'sms-automation': ['SMS automation flow', smsFlowScreen],
};
const BANNER_ORDER = ['home', 'debts', 'stats', 'profile', 'sms-automation'];

const SCALE = 0.82;
const bannerCss = `
body.banner{margin:0;width:1920px;height:1080px;overflow:hidden;position:relative;background:linear-gradient(180deg,#1a1038 0%,#2d1b5e 45%,#6b3fa0 100%);font-family:'Inter',sans-serif}
.stars{position:absolute;inset:0}
.stars i{position:absolute;display:block;width:8px;height:8px;background:#e9d8ff;opacity:.6}
.hero{position:absolute;top:56px;left:0;right:0;align-items:center;gap:22px}
.plate{background:#2a1a3a;border:8px solid #0e0e10;box-shadow:inset 4px 4px 0 rgba(255,255,255,.18),inset -4px -4px 0 rgba(0,0,0,.5),8px 8px 0 rgba(0,0,0,.5);padding:14px 44px}
.plate span{font:800 76px/1 'Anybody',sans-serif;color:#f4ecd8;letter-spacing:2px;text-shadow:4px 4px 0 #000}
.tagline span{font:800 34px/42px 'Anybody',sans-serif;color:${c.primary};text-align:center;text-shadow:3px 3px 0 #000}
.phones{position:absolute;left:0;right:0;top:318px;flex-direction:row;justify-content:center;gap:36px}
.frame{width:${Math.round(W * SCALE) + 12}px;height:${Math.round(H * SCALE) + 12}px;border:6px solid #0e0e10;box-shadow:8px 8px 0 rgba(0,0,0,.5)}
.frame .clip{width:${Math.round(W * SCALE)}px;height:${Math.round(H * SCALE)}px;overflow:hidden;background:${c.bg}}
.frame .clip .phone{transform:scale(${SCALE});transform-origin:top left}
`;
const starPositions = Array.from({ length: 36 }, (_, i) => [((i * 197) % 1900) + 10, ((i * 83) % 330) + 10]);

const bannerPage = () => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pocket Pixel banner</title><link rel="stylesheet" href="mock.css"><style>${bannerCss}</style></head>
<body class="banner">
<div class="stars">${starPositions.map(([x, y]) => `<i style="left:${x}px;top:${y}px"></i>`).join('')}</div>
<div class="hero"><div class="plate"><span>Pocket Pixel</span></div><div class="tagline"><span>A retro RPG themed expense tracker for managing income,<br>expenses, savings, and recurring finances</span></div></div>
<div class="phones">${BANNER_ORDER.map((id) => `<div class="frame"><div class="clip">${SCREENS[id][1]()}</div></div>`).join('')}</div>
<script>document.querySelectorAll('[data-top]').forEach((e) => (e.scrollTop = +e.dataset.top));</script></body></html>`;

const screenPage = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="mock.css"></head>
<body class="page">${body}<script>document.querySelectorAll('[data-top]').forEach((e) => (e.scrollTop = +e.dataset.top));</script></body></html>`;

// ---------- write ----------
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const [, , file] of FONTS) fs.copyFileSync(path.join(fontRoot, file), path.join(out, 'fonts', path.basename(file)));
fs.writeFileSync(path.join(out, 'mock.css'), css);
for (const [id, [title, render]] of Object.entries(SCREENS)) fs.writeFileSync(path.join(out, `${id}.html`), screenPage(title, render()));
fs.writeFileSync(path.join(out, 'banner.html'), bannerPage());
console.log(`Wrote ${Object.keys(SCREENS).length} screens and banner.html to ${out} (tier: ${tier}, month: ${monthKey})`);
