// A player-run school belongs to the property. Enrolment is free. The
// certificate is an ordinary signed book, and payment needs a separate
// confirmation after both instructor and student complete the practical.
import { mobileBySerial } from '../../_entities.js';
import { packItems } from '../../_inventory.js';
import { destroyItemBySerial } from '../../_items.js';

const HELP = '[university | teach <CEG / #spell / +recipe> <fee> <school name> | enroll | graduate <fee> | close';
const LIMIT = 64;
const account = mob => String(mob.client?.account?.username ?? mob.client?.accountName ?? mob.accountName ?? '').trim().toLowerCase();
const validFee = n => Number.isInteger(n) && n >= 0 && n <= 10000;
const say = (mob, msg) => mob.client?.sendSystemMessage?.(msg);

function lesson(api, teacher, code) {
  if (/^[A-G]{2,8}$/.test(code)) return { name:'Performance', instruction:'Play [playinstrument ' + code };
  if (/^#[1-9]\d{0,8}$/.test(code)) {
    const draft = api.spellComposer?.getPublished?.(Number(code.slice(1)));
    if (draft?.studyAllowed === true && draft.ownerAccount === account(teacher)) {
      return { name:draft.name, instruction:'Learn ' + code + ' in your Codex and cast the spell.' };
    }
  }
  if (/^\+[1-9]\d{0,8}$/.test(code)) {
    const recipe = api.systems?.crafting?.getRecipe?.(Number(code.slice(1)));
    if (recipe) return { name:recipe.name, instruction:'Complete [craft ' + recipe.id };
  }
  return null;
}

function classAt(api, mob) {
  if (!mob?.client || mob.client._closed || mob.client.mobile !== mob || !(mob.hp > 0) || mob.dead || mob.ghost || mob.hidden
    || !account(mob) || mobileBySerial(api,mob.serial) !== mob) return null;
  const h = api.houses.houseAt(mob.x,mob.y,mob.map);
  return h && api.houses.roleOf(h,mob.serial) !== 'banned' && !h.editing ? h : null;
}

function current(h) {
  const c = h?.university;
  return c && c.teacher === h.ownerSerial && validFee(c.fee) && Array.isArray(c.pupils)
    && c.pupils.length <= LIMIT && typeof c.code === 'string' ? c : null;
}

function instructor(api, h, student) {
  const teacher = mobileBySerial(api,h.ownerSerial);
  if (!teacher || classAt(api,teacher) !== h || account(student) === account(teacher)
    || Math.abs(teacher.z - student.z) > 15 || Math.max(Math.abs(teacher.x - student.x), Math.abs(teacher.y - student.y)) > 8) return null;
  return teacher;
}

function sendItem(api, mob, item) {
  // The trade is already committed. A disconnected viewer will see the
  // updated contents when reopening the container.
  try {
    mob.client.send(item.amount > 0 ? api.protocol.containerContentUpdate(item,item.parent) : api.protocol.removeEntity(item.serial));
  } catch { /* disconnected */ }
}

function issue(api, student, teacher, course, seat) {
  const costs = [];
  let balance = course.fee, paper = false;
  for (const item of packItems(api,student)) {
    if (!Number.isInteger(item.amount) || item.amount <= 0 || item === student.client.heldItem) continue;
    if (item.definitionId === 'blank-scroll' && !paper) {
      costs.push([item,1]);
      paper = true;
    } else if (item.itemId === 0x0eed && balance) {
      const amount = Math.min(item.amount,balance);
      costs.push([item,amount]);
      balance -= amount;
    }
    if (!balance && paper) break;
  }
  if (!paper || balance) return say(student,'Bring a blank scroll and ' + course.fee + ' gold in your pack.');
  const award = {
    itemId:0x0ff2, hue:1154, amount:1, script:'readable-book', writable:false,
    name:'Diploma of ' + student.name + ' · ' + course.name, title:course.name, author:teacher.name,
    pages:[['Certificate of study',course.name,student.name,course.subject,course.code,
      'Master ' + teacher.name, new Date().toISOString().slice(0,10)]],
  };
  // Reserve both outputs synchronously. A failed allocation cannot charge
  // the student, hand out a free diploma or consume the enrolment.
  const give = (who,data) => api.game.mobile.giveItem(who,data,{notify:false,randomGrid:true});
  let book, gold;
  try {
    book = give(student,award);
    if (book && course.fee) gold = give(teacher,{ itemId:0x0eed, amount:course.fee, name:'gold coins', stackable:true });
  } catch (error) {
    api.log?.('University delivery failed: ' + error.message);
  }
  if (!book || (course.fee && !gold)) {
    if (book) destroyItemBySerial(api,book.serial);
    return say(student,'Both participants need a backpack. No fee was taken.');
  }
  seat.diploma = book.serial;
  for (const [item,amount] of costs) {
    item.amount -= amount;
    if (!item.amount) destroyItemBySerial(api,item.serial);
    else api.world.markEntityProperties?.(item,'item');
  }
  api.houses.markChanged();
  for (const [item] of costs) sendItem(api,student,item);
  sendItem(api,student,book);
  if (gold) sendItem(api,teacher,gold);
  say(teacher,student.name + ' graduated. Tuition received · ' + course.fee + ' gp.');
  say(student,'Your signed diploma is in your pack.');
}

function board(api, student, h, handle) {
  const state = student.client, c = current(h), owner = h.ownerSerial === student.serial;
  const seat = c?.pupils.find(p => p.serial === student.serial);
  const layout = ['{ page 0 }','{ resizepic 0 0 2620 552 408 }'];
  const texts = [], actions = new Map();
  function line(x,y,value,hue = 1153,w = 496) {
    layout.push('{ croppedtext ' + [x,y,w,24,hue,texts.length].join(' ') + ' }');
    texts.push(String(value));
  }
  function field(x,y,id,w,limit,value) {
    layout.push('{ resizepic ' + x + ' ' + y + ' 3000 ' + w + ' 30 }');
    layout.push('{ textentrylimited ' + [x+6,y+4,w-12,22,1153,id,texts.length,limit].join(' ') + ' }');
    texts.push(String(value));
  }
  function button(x,y,label,action,w = 220) {
    const id = actions.size + 1;
    actions.set(id,action);
    layout.push('{ button ' + x + ' ' + y + ' 4005 4007 1 0 ' + id + ' }');
    line(x+34,y,label,1153,w);
  }
  line(26,22,'University   /   ' + (c?.name ?? 'Found a school'),53);
  line(26,57,'Master  ·  ' + h.ownerName + (c ? '     |     ' + c.fee + ' gp on graduation' : ''),2419);
  if (c) {
    line(26,90,c.subject + '   /   ' + c.code,70);
    line(26,119,c.instruction);
    line(26,148,c.open ? 'Open   ·   ' + c.pupils.length + ' enrolled   ·   ' + c.pupils.filter(s => s.diploma).length + ' certified'
      : 'Awaiting the master’s live demonstration.',2419);
  }
  if (owner) {
    line(26,181,'School name',2419);
    line(286,181,'Practical',2419);
    line(427,181,'Fee (gp)',2419);
    field(26,205,1,244,28,c?.name ?? 'Academy of the Lyre');
    field(286,205,2,130,10,c?.code ?? 'CEG');
    field(427,205,3,95,5,c?.fee ?? 0);
    line(26,245,'2–8 notes A–G  /  #study spell ID  /  +craft recipe ID');
    line(26,273,'A new class clears this register. Existing diplomas remain.',2419);
    button(26,312,c ? 'Replace class' : 'Found school',read => ['teach',read(2),read(3),read(1)]);
    if (c) button(290,312,'Close class',() => ['close']);
  } else if (c) {
    line(26,196,'Both players must attend. Enrolment is free.',2419);
    line(26,225,'Bring one blank scroll and ' + c.fee + ' gp for your diploma.');
    line(26,254,c.code.startsWith('#') ? 'Ask the master for a study scroll. Learn before casting.' : 'The master must witness your practical.');
    if (seat?.diploma) line(26,308,'Diploma issued   /   ' + seat.diploma,70);
    else if (seat?.passed) button(26,308,'Pay ' + c.fee + ' gp and receive diploma',() => ['graduate',String(c.fee)],440);
    else if (seat) line(26,308,'Enrolled   /   Complete the practical above.',70);
    else if (c.open) button(26,308,'Enrol for free',() => ['enroll']);
  } else line(26,115,'No school is open here.');
  button(26,360,'Refresh',() => []);
  layout.push('{ button 490 360 4017 4019 1 0 0 }');
  api.gumps.send(state,{definitionId:'server:housing:university',gumpId:0x554e4956,layout:layout.join(' '),texts,lifetimeMs:60000},reply => {
    const action = actions.get(reply.buttonId);
    if (!action || state._closed || student.client !== state || state.mobile !== student) return;
    if (classAt(api,student) !== h || current(h) !== c) return say(student,'The class has changed. Open [university again.');
    const args = action(id => String(reply.textEntries?.find(t => t.entryId === id)?.text ?? '').trim());
    handle(student,args);
  });
}

export default function register(api) {
  if (!api.commands || !api.houses || !api.events?.on) return () => {};
  let disposed = false;
  function handle(mob,args) {
    if (disposed) return;
    const h = classAt(api,mob);
    if (!h) return say(mob,'Stand inside a house, alive and visible, outside design mode.');
    const c = current(h), [action,field,fee,...title] = args;
    if (!action) return board(api,mob,h,handle);
    if (action === 'teach' || action === 'close') {
      if (h.ownerSerial !== mob.serial) return say(mob,'Only the property owner may teach a class.');
      if (action === 'close') h.university = null;
      else {
        const name = title.join(' ').trim(), code = String(field).toUpperCase(), subject = lesson(api,mob,code);
        if (!subject) return say(mob,'Enter 2–8 notes, your #study edition ID or a +recipe ID.');
        if (!/^[\p{L}\p{N} .’'-]{2,28}$/u.test(name) || !/^\d+$/.test(fee) || !validFee(Number(fee))) {
          return say(mob,'Choose a 2–28 character school name and tuition of 0–10,000 gold.');
        }
        h.university = { name, code, subject:subject.name, instruction:subject.instruction, teacher:mob.serial,
          fee:Number(fee), open:false, pupils:[] };
      }
      api.houses.markChanged();
      return say(mob,h.university ? 'Demonstrate the lesson here. ' + h.university.instruction : 'School closed.');
    }
    if (!c?.open) return say(mob,'The master has not yet demonstrated a class.');
    const teacher = instructor(api,h,mob);
    if (!teacher) return say(mob,'Stand close to a master from another account inside this classroom.');
    const seat = c.pupils.find(p => p.serial === mob.serial);
    if (seat?.diploma) return say(mob,'You already graduated from this class.');
    if (action === 'enroll') {
      if (!seat) {
        if (c.pupils.length >= LIMIT) return say(mob,'This class is full.');
        c.pupils.push({serial:mob.serial,passed:false});
        api.houses.markChanged();
      }
      return say(mob,'Enrolled. ' + c.instruction);
    }
    if (action !== 'graduate') return say(mob,HELP);
    if (!seat?.passed) return say(mob,'Enrol and complete the practical first.');
    if (field !== String(c.fee)) return say(mob,'Confirm the current fee in [university.');
    issue(api,mob,teacher,c,seat);
  }
  function submit(mob,code) {
    if (disposed) return;
    const h = classAt(api,mob), c = current(h);
    if (!c || code !== c.code) return;
    if (mob.serial === c.teacher) {
      if (c.open) return;
      c.open = true;
      say(mob,'Demonstration complete. Your class is open for enrolment.');
    } else {
      const seat = c.pupils.find(p => p.serial === mob.serial);
      if (!seat || seat.passed || !c.open || !instructor(api,h,mob)) return;
      if (code.startsWith('#') && !Array.from(packItems(api,mob)).some(item =>
        (item.script === 'spell-schema-codex' || item.definitionId === 'spell-schema-codex')
        && (!item.boundAccount || item.boundAccount.toLowerCase() === account(mob))
        && item.schemaSpells?.includes(Number(code.slice(1))))) {
        return say(mob,'Learn this edition in your own Codex before the practical.');
      }
      seat.passed = true;
      say(mob,'Practical passed. Open [university for your diploma.');
    }
    api.houses.markChanged();
  }
  const events = {
    'instrument:played': ({player,notes}) => submit(player,notes),
    'schema:cast': ({player,spellId}) => submit(player,'#' + spellId),
    'craft:completed': ({player,recipe,result}) => { if (result?.ok) submit(player,'+' + recipe.id); },
  };
  for (const [name,fn] of Object.entries(events)) api.events.on(name,fn);
  api.commands.register({name:'university',access:'Player',help:HELP,
    run({sender,state,args},tokens = args ?? []) {
      if (sender && sender.client === state) handle(sender,tokens);
    }});
  return () => {
    disposed = true;
    api.commands.unregister('university');
    for (const [name,fn] of Object.entries(events)) api.events.off?.(name,fn);
  };
}
