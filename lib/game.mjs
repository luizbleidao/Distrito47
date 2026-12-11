export const profiles = [
  { id:'wheel', name:'Piloto de fuga', mark:'↯', description:'−4 EN em entregas e corridas.' },
  { id:'ghost', name:'Fantasma', mark:'◈', description:'−6 pontos percentuais de risco de prisão em corres de infiltração.' },
  { id:'iron', name:'Braço de ferro', mark:'✦', description:'+8 pontos percentuais de êxito em disputas.' },
  { id:'broker', name:'Intermediário', mark:'≋', description:'+20% de dinheiro em serviços e negócios.' },
];

export const missions = [
  { id:'recycle', kind:'trade', name:'Coletar recicláveis', level:1, energy:10, cash:24, xp:16, score:2, chance:100 },
  { id:'delivery', kind:'drive', name:'Entrega no Mercado Velho', level:1, energy:16, cash:52, xp:26, score:5, chance:90 },
  { id:'repair', kind:'trade', name:'Reparo no ferro-velho', level:1, energy:19, cash:70, xp:30, score:6, chance:95 },
  { id:'race', kind:'drive', name:'Corrida clandestina', level:2, energy:24, cash:105, xp:40, score:9, chance:78, jail:12 },
  { id:'vault', kind:'stealth', name:'Golpe no Cassino Vazio', level:2, energy:27, cash:135, xp:45, score:12, chance:72, jail:18 },
  { id:'club', kind:'trade', name:'Turno extra no Subsolo', level:2, energy:25, cash:125, xp:42, score:10, chance:75, overdose:14 },
  { id:'arena', kind:'fight', name:'Arena de sucata', level:3, energy:32, cash:180, xp:58, score:17, chance:76, gear:true },
  { id:'dock', kind:'fight', name:'Disputa pelo cais', level:3, energy:36, cash:235, xp:70, score:24, chance:72, jail:15, gear:true, gang:true },
  { id:'convoy', kind:'drive', name:'Circuito da Pedreira', level:4, energy:34, cash:250, xp:82, score:25, chance:80 },
  { id:'terminal', kind:'stealth', name:'Infiltração no Terminal', level:5, energy:39, cash:320, xp:100, score:33, chance:74, jail:20 },
  { id:'auction', kind:'trade', name:'Leilão da Madrugada', level:6, energy:42, cash:380, xp:118, score:39, chance:76 },
  { id:'tower', kind:'fight', name:'Torneio da Torre', level:7, energy:46, cash:460, xp:140, score:49, chance:74, gear:true, gang:true },
];
export const items = [
  { id:'arc', name:'Lançador de arco', type:'Arma fictícia', cost:210, description:'+8 pontos percentuais de êxito em disputas compatíveis.' },
  { id:'vest', name:'Colete de placas', type:'Armadura', cost:175, description:'−4 de energia em disputas compatíveis.' },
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
export const newState = (now) => ({ energy:100, cash:50, xp:0, xpVersion:2, profile:null, score:0, at:now, until:0, penalty:'', nextRest:0, inventory:[], feed:[], day:day(now), wins:0, claimed:false });
const xpForLevel = (level) => (level - 1) * (100 + 20 * (level - 2));

export function progression(state) {
  const level = 1 + Math.floor((Math.sqrt(6400 + 80 * state.xp) - 80) / 40);
  const floor = xpForLevel(level);
  const required = xpForLevel(level + 1) - floor;
  return { level, earned:state.xp - floor, required };
}

export function levelOf(state) {
  return progression(state).level;
}

function migrateProgression(state) {
  if (state.xpVersion === 2) return;
  const level = 1 + Math.floor(state.xp / 100);
  const baseline = xpForLevel(level);
  const required = xpForLevel(level + 1) - baseline;
  state.xp = baseline + Math.floor((state.xp % 100) * required / 100);
  state.xpVersion = 2;
}


export function world(state, now) {
  const climate = climates[day(now) % climates.length];
  const hasHome = state.inventory.includes('home');
  return { ...climate, capacity:100 + climate.delta + (hasHome ? 20 : 0), tick:hasHome ? 15_000 : 25_000, nextClimate:(day(now) + 1) * DAY };
}

export function refresh(state, now) {
  migrateProgression(state);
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
  const wheel = state.profile === 'wheel' && mission.kind === 'drive';
  const ghost = state.profile === 'ghost' && mission.kind === 'stealth';
  const iron = state.profile === 'iron' && mission.kind === 'fight';
  const broker = state.profile === 'broker' && mission.kind === 'trade';
  const gap = Math.max(0,levelOf(state) - mission.level);
  return {
    ...mission,
    energy:mission.energy + world(state,now).cost - (vest ? 4 : 0) - (wheel ? 4 : 0),
    chance:Math.min(100,mission.chance + (arc ? 8 : 0) + (iron ? 8 : 0)),
    jail:Math.max(0,(mission.jail || 0) - (ghost ? 6 : 0)),
    cash:broker ? Math.floor(mission.cash * 1.2) : mission.cash,
    xp:Math.floor(mission.xp * Math.max(0.25,1 - 0.15 * gap)),
  };
}

export function record(state, message) {
  state.feed.unshift(message);
  state.feed.length = Math.min(8, state.feed.length);
  return message;
}
