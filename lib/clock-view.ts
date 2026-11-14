/** Display-only clock guard. Never edits persisted timer timestamps. */
export type ClockView={wall:number;monotonic:number;now:number;reliable:boolean};
export function initialClock(wall:number,monotonic:number):ClockView{return {wall,monotonic,now:wall,reliable:true};}
export function observeClock(previous:ClockView,wall:number,monotonic:number):ClockView{
  const elapsed=monotonic-previous.monotonic;
  const stable=Number.isFinite(wall)&&Number.isFinite(elapsed)&&elapsed>=0&&Math.abs((wall-previous.wall)-elapsed)<=5000;
  const reliable=previous.reliable&&stable;
  return {wall,monotonic,now:reliable?wall:previous.now+(Number.isFinite(elapsed)?Math.max(0,elapsed):0),reliable};
}
