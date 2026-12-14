import {basicSetup} from 'codemirror';
import {EditorState} from '@codemirror/state';
import {EditorView,keymap,hoverTooltip} from '@codemirror/view';
import {indentWithTab, indentSelection} from '@codemirror/commands';
import {oneDark} from '@codemirror/theme-one-dark';
import {setDiagnostics} from '@codemirror/lint';
import {javascript} from '@codemirror/lang-javascript';
import {autocompletion} from '@codemirror/autocomplete';
import {MergeView} from '@codemirror/merge';
import {$} from './elements.js';

export function sourceEditor({changed,reference,explain}) {
  function symbolAt(view,pos) {
    const line=view.state.doc.lineAt(pos);
    for (const match of line.text.matchAll(/\bapi(?:\??\.[\w$]+)+/g)) {
      const from=line.from+match.index, end=from+match[0].length;
      if(from<=pos && end>=pos)return {from,end,path:match[0].replaceAll('?.','.')};
    }
    return null;
  }
  const documentation=hoverTooltip((view,pos)=>{
    const symbol=symbolAt(view,pos);
    if(!symbol)return null;
    const row=reference().find(r=>r.path===symbol.path);
    if(!row)return null;
    return {pos:symbol.from,end:symbol.end,above:true,create() {
      const dom=document.createElement('div'),title=document.createElement('strong');
      dom.className='symbol-help';
      title.textContent=row.signature||row.path;
      dom.append(title,document.createTextNode(row.description));
      const open=document.createElement('button');
      open.textContent='API reference · F1';
      open.onclick=()=>explain(row.path);
      dom.append(open);
      return {dom};
    }};
  },{hoverTime:430});
  const hint=context=>{
    const token=context.matchBefore(/\bapi(?:\??\.[\w$]*)*/);
    if(!token&&!context.explicit) return null;
    const typed=token?.text??'api.';
    const prefix=typed.replaceAll('?.','.');
    const depth=prefix==='api'?2:prefix.split('.').length;
    const matches=reference().filter(entry=>entry.path.startsWith(prefix));
    const direct=matches.filter(row=>row.path.split('.').length===depth);
    const options=(direct.length?direct:matches).map(entry=>({
      label:entry.path,detail:entry.signature?.slice(entry.path.length),type:entry.kind==='function'?'function':'property',
      info:entry.description,apply:(view,completion,from,to)=>{
        const call=entry.kind==='function' && view.state.doc.sliceString(to,to+1)!=='(';
        const path=typed+entry.path.slice(prefix.length);
        view.dispatch({changes:{from,to,insert:path+(call?'()':'')},selection:{anchor:from+path.length+(call?1:0)}});
      },
    }));
    return options.length?{from:token?.from??context.pos,options}:null;
  };
  const makeState=doc=>EditorState.create({doc,extensions:[
    basicSetup,oneDark,javascript(),documentation,EditorState.tabSize.of(2),
    autocompletion({override:[hint],activateOnTyping:true,maxRenderedOptions:18}),
    keymap.of([indentWithTab,{key:'F1',run:view=>{
      explain(symbolAt(view,view.state.selection.main.head)?.path??'');return true;
    }}]),
    EditorView.contentAttributes.of({'aria-label':'JavaScript editor',spellcheck:'false'}),
    EditorView.updateListener.of(change=>{
      if(change.docChanged) changed(change.state.doc.toString());
      if(change.selectionSet||change.docChanged) cursor(change.state);
    }),
  ]});
  const editor=new EditorView({parent:$('code'),state:makeState('')});
  let merge;
  function cursor(state) {
    const pos=state.selection.main.head, line=state.doc.lineAt(pos);
    $('cursor').textContent='Ln '+line.number+', Col '+(pos-line.from+1)+' · '+state.doc.length.toLocaleString()+' chars';
  }
  function position(n) {
    return editor.state.doc.line(Math.min(editor.state.doc.lines,Math.max(1,n|0)));
  }
  function insert(text) {
    const {from,to}=editor.state.selection.main;
    editor.dispatch({changes:{from,to,insert:text},selection:{anchor:from+text.length},scrollIntoView:true});
    editor.focus();
  }
  return {
    load(text,state) {
      editor.setState(state??makeState(text));
      cursor(editor.state);
    },
    current:()=>editor.state,insert,focus:()=>editor.focus(),measure:()=>editor.requestMeasure(),
    format() {
      const selection=editor.state.selection;
      editor.dispatch({selection:{anchor:0,head:editor.state.doc.length}});
      const before=editor.state.doc;
      indentSelection(editor);
      if(before===editor.state.doc) editor.dispatch({selection});
    },
    jump(line) {
      const {from,to}=position(line);
      editor.dispatch({selection:{anchor:from,head:to},effects:EditorView.scrollIntoView(from,{y:'center'})});
      editor.focus();
    },
    diagnostics(rows) {
      editor.dispatch(setDiagnostics(editor.state,rows.map(row=>{
        const line=position(row.line), from=Math.min(line.to,line.from+Math.max(0,(row.column??1)-1));
        return {from,to:Math.min(line.to,from+Math.max(1,(editor.state.wordAt(from)?.to??from)-from)),
          severity:row.severity,message:row.message,source:row.code};
      })));
    },
    clearDiff(){merge?.destroy();merge=null;$('diff').replaceChildren();},
    diff(left,right) {
      this.clearDiff();
      const pane=doc=>({doc,extensions:[javascript(),oneDark,EditorState.readOnly.of(true),EditorView.editable.of(false),EditorView.lineWrapping]});
      merge=new MergeView({a:pane(left),b:pane(right),parent:$('diff'),gutter:true,highlightChanges:true,
        collapseUnchanged:{margin:4,minSize:10}});
    },
  };
}
