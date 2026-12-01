// D07/D08/D06: read only the local Management checkout. Never execute its source.
// Run automatically at predev/prebuild when MILKTYWAY_MANAGEMENT_DIR is configured.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
const root=process.cwd();
const source=process.env.MILKTYWAY_MANAGEMENT_DIR||process.argv[2];
const remote=process.env.MILKTYWAY_MANAGEMENT_REMOTE==='1';
if(!source&&!remote){console.log('[MilktyWay] No Management checkout configured; using reviewed static snapshot (not live data).');process.exit(0);}
const mgmt=source?path.resolve(source):null;
const files=['src/pages/shared/business-demo.ts','src/data/sales/products.ts','src/pages/shared/sales-pricing.ts','src/pages/sales/CustomersPage.tsx'];
let revision='local unversioned checkout';
const sources=new Map();
if(mgmt){for(const file of files)sources.set(file,fs.readFileSync(path.join(mgmt,file),'utf8'));try{revision=execFileSync('git',['-C',mgmt,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}}
else{
  // Pin all four reads to one commit to avoid a mixed snapshot. Public repo, no secret/token.
  async function checked(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json'}});if(!r.ok)throw Error('Management source request failed: '+r.status);return r;}
  const head=await (await checked('https://api.github.com/repos/ELDucAnh/Milkty-Way-FrontEnd/commits/main')).json();
  revision=head.sha;if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Invalid Management revision');
  await Promise.all(files.map(async file=>sources.set(file,await (await checked('https://raw.githubusercontent.com/ELDucAnh/Milkty-Way-FrontEnd/'+revision+'/'+file)).text())));
}
const read=file=>ts.createSourceFile(file,sources.get(file),ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
function initializer(file,name){let found;function visit(n){if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.name.text===name)found=n.initializer;ts.forEachChild(n,visit);}visit(read(file));if(!found)throw Error('Missing '+name);return found;}
function literal(n){if(ts.isAsExpression(n)||ts.isParenthesizedExpression(n)||ts.isSatisfiesExpression(n))return literal(n.expression);if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))return n.text;if(ts.isNumericLiteral(n))return Number(n.text);if(n.kind===ts.SyntaxKind.TrueKeyword)return true;if(n.kind===ts.SyntaxKind.FalseKeyword)return false;if(n.kind===ts.SyntaxKind.NullKeyword)return null;if(ts.isArrayLiteralExpression(n))return n.elements.map(literal);if(ts.isObjectLiteralExpression(n)){const result=Object.create(null);for(const p of n.properties){if(!ts.isPropertyAssignment(p)||!(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))throw Error('Unsupported object member: '+p.getText());if(p.name.text==='maxPoints'&&p.initializer.getText()==='Infinity')continue;result[p.name.text]=literal(p.initializer);}return result;}throw Error('Unsupported expression (review sync script): '+n.getText().slice(0,100));}
const store=initializer('src/pages/shared/business-demo.ts','INITIAL_STORES');
if(!ts.isCallExpression(store)||!ts.isPropertyAccessExpression(store.expression)||store.expression.name.text!=='map')throw Error('Branch structure changed');
const branches=literal(store.expression.expression);
const products=literal(initializer('src/data/sales/products.ts','products')).map(({id,sku,name,price,stock,category})=>({id,sku,name,price,stock,category}));
const pricing='src/pages/shared/sales-pricing.ts';
const size=literal(initializer(pricing,'POS_SIZE_SURCHARGE'));
const toppings=literal(initializer(pricing,'POS_TOPPINGS'));
const sugar=literal(initializer(pricing,'POS_SUGAR_OPTIONS'));
const ice=literal(initializer(pricing,'POS_ICE_OPTIONS'));
const raw=literal(initializer('src/pages/sales/CustomersPage.tsx','TIER_RULES'));
// Only parse fixed discounts when the exact Management label still matches the agreed contract.
const tiers=Object.fromEntries(['member','silver','gold','vip'].map(k=>{const r=raw[k];if(!r)throw Error('Missing tier '+k);const percent=r.discountPercent;const flat=percent?0:Number((r.discountText.match(/^Giảm ([\d.]+) ₫ \/ đơn$/)||[])[1]?.replaceAll('.',''));if(!Number.isSafeInteger(flat)||!Number.isFinite(percent))throw Error('Cannot parse tier '+k);return [k,{minPoints:r.minPoints,flat,percent}];}));
function assert(ok,message){if(!ok)throw Error(message);}
const unique=arr=>new Set(arr).size===arr.length;
assert(branches.length>0&&branches.every(b=>Array.isArray(b)&&b.length===5&&b.slice(0,4).every(s=>typeof s==='string'))&&unique(branches.map(b=>b[0])),'Bad branches');
assert(products.length>0&&unique(products.map(p=>p.id))&&unique(products.map(p=>p.sku))&&products.every(p=>Number.isSafeInteger(p.id)&&typeof p.sku==='string'&&typeof p.name==='string'&&Number.isSafeInteger(p.price)&&p.price>=0&&Number.isSafeInteger(p.stock)&&p.stock>=0&&['milk-tea','fruit-tea','seasonal','combo'].includes(p.category)),'Bad products or unsupported category');
assert(Object.keys(size).sort().join(',')==='L,M'&&Object.values(size).every(n=>Number.isSafeInteger(n)&&n>=0),'Unsupported size');
assert(toppings.length>0&&unique(toppings.map(t=>t.id))&&unique(toppings.map(t=>t.name))&&toppings.every(t=>typeof t.id==='string'&&typeof t.name==='string'&&Number.isSafeInteger(t.price)&&t.price>=0),'Bad toppings');
assert([sugar,ice].every(a=>Array.isArray(a)&&a.length>0&&unique(a)&&a.every(s=>typeof s==='string')),'Bad options');
const rules=Object.values(tiers);assert(rules[0].minPoints===0&&rules.every((r,i)=>Number.isSafeInteger(r.minPoints)&&(!i||r.minPoints>rules[i-1].minPoints)&&Number.isSafeInteger(r.flat)&&r.flat>=0&&r.percent>=0&&r.percent<=100),'Bad tier thresholds');
const snapshot={source:'Management source snapshot '+revision,branches,products,size,toppings,sugar,ice,tiers};
const target=path.join(root,'src/customer/services/managementSnapshot.json');
fs.writeFileSync(target+'.tmp',JSON.stringify(snapshot,null,2)+'\n');fs.renameSync(target+'.tmp',target);
console.log(`[MilktyWay] Snapshot refreshed: ${branches.length} branches, ${products.length} products. No live inventory, orders or customer records imported.`);
