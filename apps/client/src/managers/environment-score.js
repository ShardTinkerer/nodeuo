import { isBossTarget } from './acoustic-places.js';

// Original eight-beat motifs. Each row is an instrument part in half-beat
// cells. Negative one is a rest. Independent voices share a single timeline.
const MOTIFS = {
  meadow: [62,69,74,-1,76,74,69,-1,67,-1,64,62,69,-1,-1,-1],
  dusk: [57,-1,64,69,72,71,-1,67,64,-1,60,62,57,-1,-1,-1],
  coast: [62,69,74,76,79,-1,76,74,69,-1,67,69,62,-1,-1,-1],
  stone: [50,-1,-1,57,62,-1,65,-1,64,-1,60,-1,57,-1,-1,-1],
  guild: [58,65,70,-1,72,74,77,-1,75,74,72,70,65,-1,-1,-1],
  danger: [50,-1,50,57,58,-1,57,53,50,53,57,-1,52,53,52,48],
  titan: [38,38,-1,45,46,45,41,-1,38,38,41,43,45,-1,41,40],
  forest:[64,71,-1,74,78,-1,76,71,-1,69,67,71,64,-1,-1,-1],
  crypt:[45,-1,52,-1,55,-1,53,-1,46,-1,53,52,48,-1,-1,-1],
  tavern:[62,66,69,74,73,71,69,66,67,71,76,74,69,66,62,-1],
  chapel:[60,-1,67,72,76,-1,79,-1,77,76,72,67,65,-1,60,-1],
  market:[65,69,72,74,76,74,72,69,67,64,67,72,65,-1,-1,-1],
  library:[59,66,71,74,-1,78,74,71,69,66,-1,64,62,59,-1,-1],
  tempest:[50,-1,57,58,65,-1,64,62,58,-1,57,53,52,50,-1,-1],
  watch:[55,62,67,-1,66,62,-1,60,59,-1,62,57,55,-1,-1,-1],
};

export function sceneMotif({combat, target, region, guild, coastal, night, tempest}) {
  if(combat) return isBossTarget(target) ? 'titan' : 'danger';
  if(guild || region==='guild') return 'guild';
  if(region==='dungeon'||region==='cave'||region==='underwater') return 'stone';
  if(region==='crypt' || region==='tavern' || region==='library') return region;
  if(region==='hall' || region==='cathedral' || region==='shrine') return 'chapel';
  if(tempest) return 'tempest';
  if(region==='town') return night?'watch':'market';
  if(region==='forest') return night?'dusk':'forest';
  return coastal ? 'coast' : night ? 'dusk' : 'meadow';
}

function tone(ctx,output,t,frequency,duration,level,drum=false,bright=false) {
  const osc=ctx.createOscillator(), envelope=ctx.createGain();
  osc.type=bright ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(frequency,t);
  if(drum) osc.frequency.exponentialRampToValueAtTime(38,t+.16);
  envelope.gain.setValueAtTime(.00001,t);
  envelope.gain.exponentialRampToValueAtTime(level,t+(drum?.009:.027));
  envelope.gain.exponentialRampToValueAtTime(.00001,t+duration);
  osc.connect(envelope);
  envelope.connect(output);
  osc.start(t);
  osc.stop(t+duration+.01);
}

export function playPhrase(ctx,output,name,start=ctx.currentTime) {
  const melody=MOTIFS[name]??MOTIFS.meadow;
  const urgent=name==='danger'||name==='titan';
  const beat=urgent?.248:name==='tavern'?.267:name==='market'?.335:.415;
  const root=440 * 2**((melody[0]-69)/12);
  for(let i=0;i<melody.length;i++){
    const t=start+beat*i;
    if(i%4===0) {
      tone(ctx,output,t,root*(i===8?.75:.5),beat*6,.095);
      if(urgent) tone(ctx,output,t,110,.48,.19,true);
    }
    const note=melody[i];
    if(note<0) continue;
    const hz=440 * 2**((note-69)/12);
    tone(ctx,output,t,hz,beat*(name==='tavern'?2.15:3.4),.09,false,urgent||name==='tavern');
    tone(ctx,output,t+.008,hz*2.002,beat*1.25,.04);
    // Quiet delayed overtone evokes a plucked string resonating in a hall.
    if(!urgent) tone(ctx,output,t+beat*.83,hz*1.499,beat*3.1,.017);
  }
  return melody.length*beat;
}

// No network calls, workers, animation callbacks or independent timers.
// The scene samples the mixer at 4 Hz. Ramps and notes run on the audio
// clock; a hidden tab or server disconnect cannot build up missed beats.
export class EnvironmentScore {
  constructor(ctx, master, music, sfx) {
    this.ctx=ctx;
    this.music=music;
    this.sfx=sfx;
    this.bed=ctx.createGain();
    this.bed.gain.value=0;
    this.bed.connect(master);
    this.score=null;
    this.rain=null;
    this.nextBeat=this.nextAccent=0;
    this._wind=0;
  }
  rainLoop() {
    const ctx=this.ctx;
    const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const samples=noise.getChannelData(0);
    // Gently band-limited noise + short decaying drops.
    let low=0, drop=0;
    for(let i=0;i<samples.length;i++){
      const n=Math.random()*2-1;
      low+=.35*(n-low);
      drop = Math.random()<.002 ? .5 : drop*.972;
      samples[i]=.6*low+n*(drop+.04);
    }
    const src=ctx.createBufferSource();
    src.buffer=noise;
    src.loop=true;
    const filter=ctx.createBiquadFilter();
    filter.type='lowpass';
    filter.Q.value=.4;
    src.connect(filter);
    filter.connect(this.bed);
    src.start();
    this.rain={src,filter};
  }
  tick({weather,exposure,ambient,motif,score,recorded,combat,allowCombat,bard}) {
    const ctx=this.ctx, now=ctx.currentTime;
    const rain=weather?.kind===0||weather?.kind===1;
    const level=rain ? Math.min(1,Math.max(0,Number(weather.particles)||0)/70) : 0;
    const volume=ambient*level*exposure*.53;
    if(volume>.001) {
      if(!this.rain) this.rainLoop();
      this.rain.filter.frequency.setTargetAtTime(550+exposure*4900,now,.28);
      this._wind=now;
    } else if(this.rain && now-this._wind>4) {
      this.rain.src.stop();
      this.rain.filter.disconnect();
      this.rain=null;
    }
    this.bed.gain.setTargetAtTime(volume,now,.35);
    const wanted=score && !bard && !(combat && !allowCombat) && (!recorded || combat || motif==='guild');
    if(this.current!==motif || this.recorded!==recorded || !wanted){
      this.fade();
      this.nextBeat=now;
    }
    this.current=motif;
    this.recorded=recorded;
    if(!wanted || now<this.nextBeat) return;
    if(!this.score){
      this.score=ctx.createGain();
      this.score.gain.setValueAtTime(0,now);
      this.score.gain.linearRampToValueAtTime(1,now+.35);
      this.score.connect(this.music);
    }
    if(recorded && motif==='guild') {
      // Short unpitched ceremonial cadence under an authored track.
      for (const beat of [0,.21,.6,1.08]) tone(ctx,this.score,now+beat,121,.34,.073,true);
      this.nextBeat=now+12;
    }else if(recorded){
      // Never lay a second melody over a shard's authored soundtrack.
      tone(ctx,this.score,now,99,.31,.095,true);
      tone(ctx,this.score,now+.18,78,.31,.063,true);
      if (motif==='titan') tone(ctx,this.score,now+.53,55,.52,.112,true);
      this.nextBeat=now+(motif==='titan'?.82:1.26);
    }else{
      const duration=playPhrase(ctx,this.score,motif,now+.035);
      this.nextBeat=now+duration+(combat ? 0 : 7);
    }
  }
  metalStep(volume){
    const t=this.ctx.currentTime;
    for(const hz of [1285,1813,2248]){
      tone(this.ctx,this.sfx,t,hz,.12,volume*.022);
    }
  }
  fade() {
    if(!this.score) return;
    const now=this.ctx.currentTime;
    this.score.gain.cancelScheduledValues(now);
    this.score.gain.setTargetAtTime(0,now,.09);
    // All scheduled voices stop on their own and release this gain node.
    this.score=null;
  }
  destroy() {
    this.fade();
    this.bed.disconnect();
    this.rain?.src.stop();
    this.rain?.filter.disconnect();
    this.rain=null;
  }
}
