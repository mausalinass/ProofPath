import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(new URL('../apps/web/package.json',import.meta.url));
const ts=require('typescript');
const catalog=JSON.parse(fs.readFileSync(new URL('../apps/web/src/i18n/catalog.json',import.meta.url),'utf8'));
const native=new Set(['Español','English']);
const missing=[];
for(const dir of ['apps/web/src','apps/web/src/pages','apps/web/src/components'])for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.tsx')&&!n.includes('.test.'))){
 const file=dir+'/'+name,source=fs.readFileSync(file,'utf8'),ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 /** Record a UI string that has no catalog entry, with its file and line. */
 function check(value,node){const key=value.replace(/\s+/g,' ').trim();if(key&&/[A-Za-zÁÉÍÓÚáéíóúñ¿]/.test(key)&&!native.has(key)&&!Object.hasOwn(catalog,key))missing.push(`${file}:${ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1}: ${key}`)}
 /** Check every translatable string in a syntax node and its descendants. */
 function visit(node){if(ts.isJsxText(node))check(node.text,node);if(ts.isJsxAttribute(node)&&['aria-label','placeholder','message','submitLabel','title'].includes(node.name.text)&&node.initializer&&ts.isStringLiteral(node.initializer))check(node.initializer.text,node);if(ts.isCallExpression(node)&&node.expression.getText(ast)==='t'&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0]))check(node.arguments[0].text,node);ts.forEachChild(node,visit)}visit(ast)
}
for(const [key,values] of Object.entries(catalog))if(!Array.isArray(values)||values.length!==2||values.some(v=>typeof v!=='string'||!v.trim()))missing.push('Invalid ES/EN catalog entry: '+key);
if(missing.length){console.error(missing.join('\n'));process.exitCode=1}else console.log(`ES/EN catalog complete for checked static UI surfaces (${Object.keys(catalog).length} aliases).`);
