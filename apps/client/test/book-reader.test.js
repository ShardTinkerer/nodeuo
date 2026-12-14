// @vitest-environment happy-dom
import { afterEach,describe,expect,it,vi } from 'vitest';
import { BookReader } from '../src/ui/book-reader.js';

afterEach(()=>{document.body.replaceChildren();localStorage.clear();});

describe('illustrated reader',()=>{
  it('keeps markup inert and stores notes and bookmarks only in the current local profile',()=>{
    const info={title:'<script>',author:'A',writable:false,pageCount:2,pages:[['[Plate: Academy]','<svg onload=bad>'],['Echo']]};
    const reader=new BookReader(info,0,'local',{});
    expect(reader.$('svg')).toBeNull();
    expect(reader.$('img').src).toContain('/custom/ui/arcane-academy.webp');
    expect(reader.$('.br-page').textContent).toBe('<svg onload=bad>');
    reader.note.value='A marginal note';
    reader.action('next');
    reader.action('mark');
    reader.dispose();
    const reopened=new BookReader(info,0,'local',{});
    expect(reopened.note.value).toBe('A marginal note');
    reopened.action('jump');
    expect(reopened.index).toBe(1);
    expect(reopened.note.value).toBe('');
    reopened.dispose();
    const other=new BookReader(info,0,'other',{});
    expect(other.note.value).toBe('');
    expect(other.bookmark()).toBe(-1);
    other.dispose();
  });
  it('uses plain-text plate references and checks UTF-8 header limits before sending',()=>{
    const save=vi.fn(()=>true),capture=vi.fn();
    const r=new BookReader({title:'Noon',author:'A',pageCount:1,writable:true,pages:[['Welcome']]},0,'local',{save,capture});
    r.select.value='Stars';
    r.action('insert');
    expect(capture).toHaveBeenCalledWith(0,'[Plate: Stars]\nWelcome');
    r.author.value='Ł'.repeat(16);
    r.action('save');
    expect(save).not.toHaveBeenCalled();
    r.author.value='Łucja';
    r.action('save');
    expect(save).toHaveBeenCalledWith('Noon','Łucja');
    r.dispose();
  });
});
