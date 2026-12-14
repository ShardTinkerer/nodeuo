// Static inspection only. Never import code from an editor draft.
import path from 'node:path';
import { parse } from 'acorn';

const roleByFolder = {
  commands:'command', crafting:'craft', gumps:'gump', items:'item', npcs:'mobile', properties:'property',
  quests:'quest', regions:'region', skills:'skill', spawns:'spawn', spells:'spell', systems:'service',
};
const hooks = new Set(['onUse','onEquip','onUnequip','onWalkOn','onWalkOff','onDrop','onPickUp','onCreate','onDestroy','onTick']);
const names = node => node?.name ?? node?.value;
const field = (node,key) => node?.properties?.find(p=>names(p.key)===key)?.value;
const callee = node => node?.type==='MemberExpression'
  ? [callee(node.object),names(node.property)].filter(Boolean).join('.') : node?.name??'';
const literal = node => node?.type==='Literal' && typeof node.value==='string' ? node.value : null;
const pos = node => ({line:node.loc.start.line,column:node.loc.start.column+1});
export const isNestedScript = rel => /^(?:items\/scripts\/|spells\/[^/]+\/)/.test(rel) || /\.mjs$/i.test(rel);

export function analyzeScript(rel, source, detailed=true) {
  const commands=new Set(), items=new Set(), events=new Set(), ai=new Set(), methods=new Set();
  const regions=[], imports=[], outline=[], fields=[], diagnostics=[], api=new Set();
  let type=roleByFolder[rel.split('/')[0]]??'module';
  let tree, hasDefault=false, registration=false, hasTimer=false;
  try {
    tree=parse(source,{ecmaVersion:'latest',sourceType:'module',locations:true,allowHashBang:true});
  } catch (error) {
    diagnostics.push({severity:'error',code:'syntax',message:error.message,line:error.loc?.line??1,column:(error.loc?.column??0)+1});
  }
  const recordImport = node => {
    const specifier=literal(node);
    if (!specifier) return;
    const target=specifier.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel),specifier)) : null;
    imports.push({specifier,target,...pos(node)});
  };
  function visit(node,parent) {
    if (!node?.type) return;
    const object=node.type==='Property'||node.type==='MethodDefinition';
    if (node.type==='ExportDefaultDeclaration') {
      hasDefault=true;
      registration=['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','Identifier'].includes(node.declaration.type);
    }
    if (node.type==='ExportNamedDeclaration' || node.type==='ExportAllDeclaration' || node.type==='ImportDeclaration' || node.type==='ImportExpression') {
      if (node.specifiers?.some(row=>names(row.exported)==='default')) hasDefault=registration=true;
      recordImport(node.source);
    }
    if (object && hooks.has(names(node.key))) methods.add(names(node.key));
    if (node.type==='CallExpression') {
      const key=callee(node.callee), args=node.arguments;
      const name=literal(field(args[0],'name')), first=literal(args[0]);
      if (name && /(?:commands\.register|lifecycle\.command)$/.test(key)) commands.add(name);
      if (name && /(?:itemScripts\.register|registerItemScript)$/.test(key)) items.add(name);
      if (name && /registerBehavior$/.test(key)) ai.add(name);
      if (first && /(?:lifecycle\.event|events\.(?:on|emit|once))$/.test(key)) events.add(first);
      if (first && /on(?:Enter|Leave)Region$/.test(key)) regions.push({hook:key.split('.').at(-1),region:first});
      if (key.startsWith('api.')) api.add(key);
      if (key.endsWith('setInterval')) hasTimer=true;
      if (detailed && ['setInterval','setTimeout'].includes(key)) diagnostics.push({
        severity:'warning',code:'unowned-timer',message:'Use api.lifecycle.'+key+' so reloading releases this timer.',...pos(node),
      });
      if (detailed && /\.events\.(?:on|once)$/.test(key)) diagnostics.push({
        severity:'info',code:'listener',message:'Check disposal on reload or use api.lifecycle.event.',...pos(node),
      });
    }
    if (detailed) {
      if ((node.type==='WhileStatement' && node.test?.value===true) || (node.type==='ForStatement' && !node.test)) {
        diagnostics.push({severity:'warning',code:'check-loop',message:'Check the exit condition. An endless loop stops the shard.',...pos(node)});
      }
      const func=['FunctionExpression','ArrowFunctionExpression'].includes(node.value?.type??node.init?.type);
      const name=['FunctionDeclaration','ClassDeclaration'].includes(node.type)?node.id?.name
        :func && node.type==='VariableDeclarator'?node.id?.name:func&&object?names(node.key):null;
      if (name && outline.length<500) outline.push({name,kind:node.type==='ClassDeclaration'?'class':object?'method':'function',...pos(node)});
      const value=object&&!node.computed&&parent?.type==='ObjectExpression'?node.value
        :node.type==='VariableDeclarator'&&node.id.type==='Identifier'?node.init:null;
      const key=object?names(node.key):node.id?.name;
      if (key && value?.type==='Literal' && ['number','string','boolean'].includes(typeof value.value)
          && !value.regex && !/[\r\n]/.test(String(value.value)) && value.loc.start.line===value.loc.end.line
          && String(value.value).length<=256 && Number.isFinite(typeof value.value==='number'?value.value:0)
          && fields.length<500) {
        fields.push({key,kind:typeof value.value,value:value.value,start:value.start,end:value.end,...pos(value)});
      }
    }
    for (const [k,v] of Object.entries(node)) {
      if (!v || typeof v!=='object' || k==='loc') continue;
      if (Array.isArray(v)) {for (const child of v) if(child?.type) visit(child,node);}
      else if(v.type) visit(v,node);
    }
  }
  if (tree) visit(tree,null);
  if (commands.size) type='command';
  else if (items.size||methods.size) type='item';
  else if (ai.size || rel.startsWith('npcs/ai/')) type='ai';
  else if (regions.length) type='region';
  else if (type==='module' && events.size) type='event';
  else if (type==='module' && hasTimer) type='service';
  const role=isNestedScript(rel)?'module':registration?'entry':'helper';
  return {path:rel, type, role, hasDefault, bytes:Buffer.byteLength(source), commands:[...commands],itemScripts:[...items],
    ai:[...ai],events:[...events],regions,hooks:[...methods], imports, ...(detailed?{fields,outline,api:[...api].sort()}:{}), diagnostics};
}

export function linkScripts(rows, spellData={}) {
  const files=new Map(rows.map(row=>[row.path,row]));
  const connect=(from,to)=>{
    const row=files.get(from), target=files.get(to);
    if (!row || !target || row.dependencies.includes(to)) return;
    row.dependencies.push(to);
    target.dependents.push(from);
  };
  for (const row of rows) { row.dependencies=[]; row.dependents=[]; }
  for (const row of rows) {
    for (const edge of row.imports) if (edge.target) connect(row.path,edge.target);
  }
  for (const value of Object.values(spellData)) {
    if (typeof value?.script==='string') connect('spells/index.js',path.posix.join('spells',value.script));
  }
  return files;
}
