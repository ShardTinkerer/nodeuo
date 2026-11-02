import { ScrollArea } from '../src/ui/controls/scroll-area.js';
import { Control } from '../src/ui/control.js';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const scroll = new ScrollArea({ width: 100, height: 40 });
const child = new Control();
child.setSize(20, 20);
child.setPosition(5, 60);
scroll.add(child);

assert(scroll.content.children.includes(child.node), 'control child should render inside clipped content');
assert(scroll.pickAt(6, 25)?.control !== child, 'offscreen child should not be hittable before scroll');

scroll.scrollTo(40);
assert(scroll.scrollY === 40, 'scrollY getter should expose current scroll position');
assert(scroll.pickAt(6, 25)?.control === child, 'scrolled child should be hittable in viewport coordinates');
assert(scroll.pickAt(90, 10)?.control === scroll, 'scrollbar hit should target scroll area');

let onScrollCalls = 0;
scroll.onScroll = () => { onScrollCalls++; };
scroll.scrollTo(20);
assert(scroll.scrollY === 20, 'scrollTo should update scrollY');
assert(onScrollCalls === 1, 'onScroll should fire only when scroll changes');
scroll.scrollTo(20);
assert(onScrollCalls === 1, 'onScroll should not fire when scroll stays unchanged');

scroll.remove(child);
assert(!scroll.content.children.includes(child.node), 'removed control should leave clipped content');

scroll.beginBulkUpdate();
const a = new Control();
a.setSize(10, 10);
a.setPosition(0, 0);
const b = new Control();
b.setSize(10, 10);
b.setPosition(0, 60);
scroll.add(a);
scroll.add(b);
scroll.remove(a);
scroll.endBulkUpdate();
assert(scroll.children.length === 1 && scroll.children[0] === b, 'bulk add/remove should keep control list exact');
assert(scroll.content.children.includes(b.node), 'bulk child should render inside clipped content');

// Native vendor art has a 177px content viewport but only a 127px track.
const vendor = new ScrollArea({ width: 215, height: 177, contentHeight: 354,
  scrollbarHeight: 127, scrollbarBackground: false });
assert(vendor.contentWidth === 201, 'public content width must exclude the scrollbar gutter');
assert(vendor._mask.getLocalBounds().height === 177, 'a shorter track must not shorten the content mask');
assert(vendor._bar.getLocalBounds().height === 0, 'native artwork may opt out of the generic track background');
vendor.scrollTo(177);
let thumb = vendor._handle.getLocalBounds();
assert(thumb.height === 64, 'thumb ratio should use viewport/content while fitting the 127px track');
assert(thumb.y + thumb.height === 127, 'bottom thumb must stop exactly at the native track bottom');
vendor.scrollTo(0);
thumb = vendor._handle.getLocalBounds();
assert(thumb.y === 0, 'top thumb must start at the track top');
vendor.onMouseDown(0, 210, 150, { clientY: 150 });
assert(vendor.scrollY === 0 && !vendor._dragging, 'the viewport below a short track must not page-scroll');
vendor.onMouseDown(0, 210, 100, { clientY: 100 });
assert(vendor.scrollY === 177, 'page-down in the track must advance one full content viewport');

const tiny = new ScrollArea({ width: 100, height: 8, contentHeight: 200 });
tiny.scrollTo(192);
thumb = tiny._handle.getLocalBounds();
assert(thumb.height <= 8 && thumb.y + thumb.height <= 8, 'minimum thumb height must fit tracks shorter than 16px');

const empty = new ScrollArea({ width: 100, height: 40, autoHideScrollbar: true });
assert(!empty._handle.visible, 'an empty shop pane must not paint a full-height thumb');
empty.setContentHeight(200);
assert(empty._handle.visible, 'an overflowing shop pane must expose its scrollbar');
empty.setContentHeight(20);
assert(!empty._handle.visible, 'clearing or filtering content must hide the unnecessary thumb');

// A virtualized list's explicit height must survive partial row mounts and
// hidden pooled rows. Automatic lists should ignore both visibility flags.
const pooled = new ScrollArea({ width: 100, height: 40 });
const shown = new Control(); shown.setSize(10, 20);
const hiddenByNode = new Control(); hiddenByNode.setSize(10, 20); hiddenByNode.setPosition(0, 5000);
pooled.add(shown); pooled.add(hiddenByNode);
hiddenByNode.node.visible = false;
pooled._measureContent();
assert(pooled.contentHeight === 20, 'hidden pooled Pixi nodes must not inflate automatic content height');
hiddenByNode.node.visible = true;
hiddenByNode.visible = false;
pooled._measureContent();
assert(pooled.contentHeight === 20, 'hidden pooled Controls must not inflate automatic content height');
pooled.setContentHeight(1000);
pooled.scrollTo(960);
pooled.beginBulkUpdate();
const resident = new Control(); resident.setSize(10, 20); resident.setPosition(0, 20);
pooled.add(resident);
pooled.endBulkUpdate();
assert(pooled.contentHeight === 1000 && pooled.scrollY === 960,
  'mounting virtual rows must preserve explicit logical height and scroll position');
pooled.setContentHeight(null);
assert(pooled.contentHeight === 40, 'null content height should restore automatic visible-row measurement');

let invalidations = 0;
const resized = new ScrollArea({ width: 100, height: 40, contentHeight: 400 });
resized._uiManager = { _invalidatePickCache: () => { invalidations++; } };
resized.scrollTo(360);
assert(invalidations === 1, 'scrolling must invalidate the screen-point hit cache');
resized.scrollTo(360);
assert(invalidations === 1, 'an unchanged scroll position should leave the hit cache intact');
resized.setSize(100, 200);
assert(resized.scrollY === 200, 'growing the viewport must clamp an existing bottom scroll');
assert(resized.content.position.y === -200, 'resize clamp must update the rendered content offset');
assert(invalidations > 1, 'resizing must invalidate stale viewport hit bounds');

// Browser pointer deltas are CSS pixels; the track geometry is in logical UI
// pixels. Also release global drag listeners when the area is disposed.
const oldWindow = globalThis.window;
const listeners = new Map();
globalThis.window = {
  addEventListener: (type, fn) => listeners.set(type, fn),
  removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); },
};
try {
  vendor._uiManager = { scale: 1.25, _invalidatePickCache() {} };
  vendor.scrollTo(0);
  vendor.onMouseDown(0, 210, 10, { clientY: 50 });
  listeners.get('mousemove')({ clientY: 50 + 63 * 1.25 });
  assert(vendor.scrollY === 177, 'dragging 63 logical pixels must traverse the 127px track at UI scale 1.25');
  listeners.get('mouseup')();
  assert(listeners.size === 0 && !vendor._dragging, 'pointer release must remove drag listeners');
  vendor.scrollTo(0);
  vendor.onMouseDown(0, 210, 10, { clientY: 50 });
  vendor.dispose();
  assert(listeners.size === 0, 'closing a scroll area mid-drag must remove global listeners');
} finally {
  if (oldWindow === undefined) delete globalThis.window;
  else globalThis.window = oldWindow;
}
for (const area of [scroll, tiny, empty, pooled, resized]) area.dispose();

console.log('[smoke:scroll-area] ok viewport/track, thumb bounds, row pools, virtual height, resize, hit cache, scaled drag');
