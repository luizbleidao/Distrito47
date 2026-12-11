export const missions = [
  { id:'recycle', name:'Coletar recicláveis', level:1, energy:10, cash:24, xp:16, score:2, chance:100 },
  { id:'delivery', name:'Entrega no Mercado Velho', level:1, energy:16, cash:52, xp:26, score:5, chance:90 },
  { id:'repair', name:'Reparo no ferro-velho', level:1, energy:19, cash:70, xp:30, score:6, chance:95 },
  { id:'race', name:'Corrida clandestina', level:2, energy:24, cash:105, xp:40, score:9, chance:78, jail:12 },
  { id:'vault', name:'Golpe no Cassino Vazio', level:2, energy:27, cash:135, xp:45, score:12, chance:72, jail:18 },
  { id:'club', name:'Turno extra no Subsolo', level:2, energy:25, cash:125, xp:42, score:10, chance:75, overdose:14 },
  { id:'arena', name:'Arena de sucata', level:3, energy:32, cash:180, xp:58, score:17, chance:76, gear:true },
  { id:'dock', name:'Disputa pelo cais', level:3, energy:36, cash:235, xp:70, score:24, chance:72, jail:15, gear:true, gang:true },
];
export const items = [
  { id:'arc', name:'Lançador de arco', type:'Arma fictícia', cost:210, description:'+8 pontos percentuais de êxito na arena e no cais.' },
  { id:'vest', name:'Colete de placas', type:'Armadura', cost:175, description:'−4 de energia na arena e no cais.' },
  { id:'home', name:'Apartamento no Alto', type:'Casa', cost:320, description:'+20 de energia máxima e regeneração passiva mais rápida.' },
];
const climates = [
  { name:'Tempo ameno', delta:0, cost:0 },
  { name:'Frente fria', delta:-15, cost:3 },
  { name:'Chuva forte', delta:0, cost:2 },
  { name:'Onda de calor', delta:-5, cost:1 },
];
const DAY = 86_400_000;
export const day = (now) => Math.floor(now / DAY);
export const newState = (now) => ({ energy:100, cash:50, xp:0, score:0, at:now, until:0, penalty:'', nextRest:0, inventory:[], feed:[], day:day(now), wins:0, claimed:false });
export const levelOf = (state) => 1 + Math.floor(state.xp / 100);

export function world(state, now) {
  const climate = climates[day(now) % climates.length];
  const hasHome = state.inventory.includes('home');
  return { ...climate, capacity:100 + climate.delta + (hasHome ? 20 : 0), tick:hasHome ? 15_000 : 25_000, nextClimate:(day(now) + 1) * DAY };
}

export function refresh(state, now) {
  // Account for each weather interval so an offline player can regenerate across a change.
  let cursor = Math.max(state.at, now - DAY * 4);
  while (cursor < now) {
    const { capacity, tick, nextClimate } = world(state, cursor);
    const end = Math.min(now, nextClimate);
    state.energy = Math.min(capacity, state.energy + Math.floor((end - cursor) / tick));
    if (state.energy === capacity || end === nextClimate) state.at = end;
    else state.at = cursor + Math.floor((end - cursor) / tick) * tick;
    cursor = end;
  }
  state.energy = Math.min(state.energy, world(state, now).capacity);
  if (state.day !== day(now)) {
    state.day = day(now);
    state.wins = 0;
    state.claimed = false;
  }
}

export function offer(mission, state, now) {
  const vest = mission.gear && state.inventory.includes('vest');
  const arc = mission.gear && state.inventory.includes('arc');
  return { ...mission, energy:mission.energy + world(state, now).cost - (vest ? 4 : 0), chance:mission.chance + (arc ? 8 : 0) };
}

export function record(state, message) {
  state.feed.unshift(message);
  state.feed.length = Math.min(8, state.feed.length);
  return message;
}
