import './styles/book-reader.css';

// Authors can insert references to bundled illustrations. No URLs, markup
// or executable content from a remote shard ever reach the page renderer.
const plates = {
  Dawn:'valley-at-dawn', Academy:'arcane-academy', Stars:'astrolabe',
  Gallery:'gallery-at-dusk', Armory:'armory-leather',
};
const plateName=line=>/^\[Plate: (Dawn|Academy|Stars|Gallery|Armory)\]$/.exec(line)?.[1];
const bytes=value=>new TextEncoder().encode(value).length;

export class BookReader {
  constructor(info,index,storageKey,{capture,save,exit,request}) {
    this.info=info;
    this.index=index;
    this.key=storageKey;
    this.capture=capture;
    this.save=save;
    this.exit=exit;
    this.request=request;
    this.el=document.createElement('dialog');
    this.el.className='uo-panel book-reader';
    this.el.setAttribute('aria-label','Illustrated reader');
    this.el.onkeydown=this.el.onkeyup=e=>e.stopPropagation();
    this.el.oncancel=e=>{e.preventDefault();this.leave();};
    this.el.onclick=e=>this.action(e.target.closest('button')?.dataset.action);
    this.el.innerHTML=`
      <header>
        <div><small>Library &nbsp; · &nbsp; <span data-count></span></small>
          <input aria-label="Book title" data-title maxlength="60" placeholder="Untitled"></div>
        <button data-action="back">Back to game</button>
      </header>
      <div class="br-content">
        <article>
          <div class="br-page"></div>
          <div class="br-signature"><span>By</span><input aria-label="Author" data-author maxlength="30" placeholder="Unknown"></div>
        </article>
        <aside>
          <div class="br-plate"><img alt=""><span></span></div>
          <div class="br-shelf">
            <label>Illustration<select aria-label="Illustration"></select></label>
            <button data-action="insert">Inscribe plate</button>
          </div>
          <label>Private margin note<textarea rows="4" maxlength="1200" data-note placeholder="On this device only"></textarea></label>
          <div class="br-shelf">
            <button data-action="note">Save note</button><button data-action="mark">Bookmark</button>
          </div>
          <button data-action="jump">Go to bookmark</button>
        </aside>
      </div>
      <footer>
        <button data-action="prev" aria-label="Previous page">‹</button>
        <span data-index></span>
        <button data-action="next" aria-label="Next page">›</button>
        <output role="status"></output><button data-action="save">Send edits</button>
      </footer>`;
    this.$=query=>this.el.querySelector(query);
    this.button=key=>this.$('[data-action="'+key+'"]');
    this.title=this.$('[data-title]');
    this.author=this.$('[data-author]');
    this.title.value=info.title??'';
    this.author.value=info.author??'';
    this.title.readOnly=this.author.readOnly=!info.writable;
    this.button('save').hidden=this.button('insert').hidden=!info.writable;
    this.select=this.$('select');
    for (const name of Object.keys(plates)) {
      const option=document.createElement('option');
      option.value=option.textContent=name;
      this.select.appendChild(option);
    }
    this.select.onchange=()=>this.paint();
    this.note=this.$('[data-note]');
    this.$('[data-count]').textContent=info.writable?'Manuscript':'Reading copy';
    this.showPage();
    document.body.appendChild(this.el);
    this.el.showModal();
  }

  message(value) {this.$('output').textContent=value;}
  get(key) {
    try {return localStorage.getItem(this.key+key)??'';} catch {return '';}
  }
  store(key,text) {
    try {
      if (text) localStorage.setItem(this.key+key,text);
      else localStorage.removeItem(this.key+key);
      return true;
    } catch {this.message('Browser storage is unavailable.');return false;}
  }
  saveNote() {
    if (this.note.value===this.initialNote) return true;
    if (!this.store('.note.'+this.index,this.note.value)) return false;
    this.initialNote=this.note.value;
    return true;
  }
  bookmark() {
    const n=Number.parseInt(this.get('.mark'),10);
    return n>=0&&n<this.info.pageCount?n:-1;
  }
  paint() {
    const name=this.select.value;
    const img=this.$('img');
    img.onerror=()=>{img.hidden=true;};
    img.hidden=false;
    img.src='/custom/ui/'+plates[name]+'.webp';
    this.$('.br-plate span').textContent=name;
  }
  showPage() {
    const {index,info}=this;
    this.request?.(index);
    const lines=info.pages[index]??[];
    const panel=this.$('.br-page');
    panel.replaceChildren();
    this.editor=null;
    const plate=lines.map(plateName).find(Boolean);
    this.select.value=plate??'Dawn';
    this.paint();
    if (info.writable) {
      this.editor=document.createElement('textarea');
      this.editor.setAttribute('aria-label','Page text');
      this.editor.value=lines.join('\n');
      this.editor.placeholder='Eight lines per page. Up to 79 characters each.';
      this.editor.oninput=()=>this.capture(index,this.editor.value);
      panel.appendChild(this.editor);
    } else {
      panel.textContent=lines.filter(line=>!plateName(line)).join('\n');
      if (!panel.textContent) panel.textContent=plate?'Plate · '+plate:'—';
    }
    this.note.value=this.initialNote=this.get('.note.'+index);
    const mark=this.bookmark();
    this.button('jump').hidden=mark===-1;
    this.button('jump').textContent='Go to page '+(mark+1);
    this.button('mark').textContent=mark===index?'Unmark':'Bookmark';
    this.button('prev').disabled=index<=0;
    this.button('next').disabled=index+1>=info.pageCount;
    this.$('[data-index]').textContent=(index+1)+' / '+info.pageCount;
    this.message('');
  }
  refresh(changed) {
    if (!changed.has(this.index)) return;
    if (this.editor) this.editor.value=this.info.pages[this.index].join('\n');
    else {
      const {value}=this.note;
      this.showPage();
      this.note.value=value;
    }
  }
  action(action) {
    if (!action) return;
    if (action==='back') return this.leave();
    if (action==='note') {
      if (this.saveNote()) this.message('Stored on this device.');
      return;
    }
    if (action==='save'&&this.info.writable) {
      const title=this.title.value.trim(),author=this.author.value.trim();
      if (bytes(title)>60 || bytes(author)>30) return this.message('Title limit 60 bytes. Author limit 30 bytes.');
      this.message(this.save(title,author) ? 'Edits sent.' : 'Check page length and connection.');
      return;
    }
    if (action==='insert'&&this.editor) {
      const lines=this.editor.value?this.editor.value.split('\n').filter(line=>!plateName(line)):[];
      if (lines.length>=8) return this.message('Free one line for the plate.');
      this.editor.value=[`[Plate: ${this.select.value}]`,...lines].join('\n');
      this.capture(this.index,this.editor.value);
      return;
    }
    if (!this.saveNote()) return;
    if (action==='mark') {
      if (!this.store('.mark',this.bookmark()===this.index?'':String(this.index))) return;
    } else if (action==='jump') this.index=Math.max(0,this.bookmark());
    else if (action==='next') this.index=Math.min(this.info.pageCount-1,this.index+1);
    else if (action==='prev') this.index=Math.max(0,this.index-1);
    this.showPage();
  }
  leave() {
    if (!this.saveNote()&&!globalThis.confirm('Discard this unsaved margin note?')) return;
    this.exit(this.index);
  }
  dispose() {
    this.el.close();
    this.el.remove();
  }
}
