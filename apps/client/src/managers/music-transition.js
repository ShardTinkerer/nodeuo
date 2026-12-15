// Wait for "playing" before releasing the audible stream. Slow asset
// loading therefore adds latency to a region change, never a hole in it.
// At most two elements and a single animation callback are live.
export class MusicTransition {
  constructor(target){
    this.target=target;
    this.amount=1;
  }
  begin(el) {
    if(this.current===el) return;
    if(this.current && this.current.volume>0 && !this.current.paused) {
      this.previous?.pause();
      this.previous=this.current;
    } else this.current?.pause();
    this.current=el;
    this.start=null;
    this.previousLevel=this.previous?.volume??0;
    el.volume=0;
    el.addEventListener('playing',()=>{
      if(this.current!==el || this.start!==null) return;
      this.start=performance.now();
      this.refresh();
    },{once:true});
    this.refresh();
  }
  stop(force=false){
    if(force) {
      this.current?.pause();
      this.previous?.pause();
      this.previous=this.current=null;
      if(this.raf!=null) cancelAnimationFrame(this.raf);
      this.raf=null;
      this.amount=1;
      this.bard=false;
      return;
    }
    if(this.current?.volume>0) {
      this.previous?.pause();
      this.previous=this.current;
    } else this.current?.pause();
    this.current=null;
    this.previousLevel=this.previous?.volume??0;
    this.start=performance.now();
    this.refresh();
  }
  duck(active){
    if(this.bard===active) return;
    this.bard=active;
    this.refresh();
  }
  refresh(){
    if(this.raf!=null || !(this.current || this.previous)) return;
    this.raf=requestAnimationFrame(now=>{
      this.raf=null;
      const goal=this.bard?.38:1;
      this.amount+=(goal-this.amount)*.18;
      if(Math.abs(this.amount-goal)<.002) this.amount=goal;
      const cap=Math.min(1,Math.max(0,this.target()*this.amount));
      const t=this.start===null?0:Math.min(1,Math.max(0,(now-this.start)/950));
      if(this.current) this.current.volume=cap*Math.sin(t*Math.PI/2);
      if(this.previous) {
        this.previous.volume=Math.min(cap,this.previousLevel)*Math.cos(t*Math.PI/2);
        if(t===1){ this.previous.pause(); this.previous=null; }
      }
      if((this.start!==null && t<1) || this.amount!==goal) this.refresh();
    });
  }
}
