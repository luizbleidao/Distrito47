export const MAX_TRAINING_RANK = 5;
export const MAX_HEALTH = 100;
export const MIN_RISK_HEALTH = 20;
const ENERGY_TICK = 60_000;
export const MEDKIT = { cash:30, health:35 };
export const trainings = [
  { id:'mobility', name:'Mobilidade', duration:120_000, cash:35, energy:10, description:'−1 EN por graduação em entregas e corridas.' },
  { id:'tactics', name:'Tática', duration:300_000, cash:60, energy:15, description:'−2 pontos percentuais de risco de prisão por graduação em infiltrações.' },
  { id:'control', name:'Controle de arena', duration:600_000, cash:90, energy:20, description:'+2 pontos percentuais de êxito por graduação em disputas.' },
  { id:'resistance', name:'Resistência', duration:1_800_000, cash:130, energy:25, description:'+4 de energia máxima por graduação.' },
];
export const pets = [
  { id:'dog', name:'Cão vira-lata', mark:'🐕', cash:95, description:'+8 de energia máxima.' },
  { id:'cat', name:'Gato de cais', mark:'🐈', cash:95, description:'Recupera 1 ponto de vida a cada 75 segundos, em vez de 90.' },
  { id:'pigeon', name:'Pombo-correio', mark:'🕊', cash:95, description:'+10% no dinheiro recebido em entregas e corridas.' },
];

export function finishTraining(state, now) {
  if (!state.training || state.training.endsAt > now) return;
  const training = trainings.find((entry) => entry.id === state.training.id);
  state.training = null;
  if (!training) return;
  const rank = Math.min(MAX_TRAINING_RANK,(state.skills[training.id] || 0) + 1);
  state.skills[training.id] = rank;
  record(state,`${training.name} concluído · graduação ${rank}.`);
}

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
  { id:'race', kind:'drive', name:'Corrida clandestina', level:2, energy:24, cash:105, xp:40, score:9, chance:78, jail:12, accident:18, police:6 },
  { id:'vault', kind:'stealth', name:'Golpe no Cassino Vazio', level:2, energy:27, cash:135, xp:45, score:12, chance:72, jail:18, police:12 },
  { id:'club', kind:'trade', name:'Turno extra no Subsolo', level:2, energy:25, cash:125, xp:42, score:10, chance:75, overdose:14, accident:5 },
  { id:'arena', kind:'fight', name:'Arena de sucata', level:3, energy:32, cash:180, xp:58, score:17, chance:76, gear:true, fight:25 },
  { id:'dock', kind:'fight', name:'Disputa pelo cais', level:3, energy:36, cash:235, xp:70, score:24, chance:72, jail:15, police:10, fight:25, gear:true, gang:true },
  { id:'convoy', kind:'drive', name:'Circuito da Pedreira', level:4, energy:34, cash:250, xp:82, score:25, chance:80, accident:21 },
  { id:'terminal', kind:'stealth', name:'Infiltração no Terminal', level:5, energy:39, cash:320, xp:100, score:33, chance:74, jail:20, police:13 },
  { id:'auction', kind:'trade', name:'Leilão da Madrugada', level:6, energy:42, cash:380, xp:118, score:39, chance:76 },
  { id:'tower', kind:'fight', name:'Torneio da Torre', level:7, energy:46, cash:460, xp:140, score:49, chance:74, gear:true, fight:29, gang:true },
];
export const items = [
  { id:'arc', name:'Lançador de arco', type:'Arma fictícia', cost:210, description:'+8 pontos percentuais de êxito em disputas compatíveis.' },
  { id:'vest', name:'Colete de placas', type:'Armadura', cost:175, description:'−4 de energia em disputas compatíveis.' },
  { id:'home', name:'Apartamento no Alto', type:'Casa', cost:320, description:'+20 de energia máxima e +20 EN no descanso.' },
];
const climates = [
  { name:'Tempo ameno', delta:0, cost:0 },
  { name:'Frente fria', delta:-15, cost:3 },
  { name:'Chuva forte', delta:0, cost:2 },
  { name:'Onda de calor', delta:-5, cost:1 },
];
const DAY = 86_400_000;
export const day = (now) => Math.floor(now / DAY);
export const newState = (now) => ({ energy:100, health:MAX_HEALTH, healthAt:now, cash:50, xp:0, xpVersion:2, profile:null, pet:null, training:null, skills:{}, score:0, at:now, until:0, penalty:'', nextRest:0, inventory:[], feed:[], day:day(now), wins:0, claimed:false });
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
  const capacity = 100 + climate.delta + (hasHome ? 20 : 0) + (state.pet === 'dog' ? 8 : 0) + (state.skills?.resistance || 0) * 4;
  return { ...climate, capacity, tick:ENERGY_TICK, healthTick:state.pet === 'cat' ? 75_000 : 90_000, maxHealth:MAX_HEALTH, nextClimate:(day(now) + 1) * DAY };
}

export function refresh(state, now) {
  migrateProgression(state);
  state.skills ??= {};
  state.tradeStock ??= {};
  const endOfTraining = state.training?.endsAt;
  if (endOfTraining <= now && state.training.id === 'resistance') {
    const split = Math.max(state.at,endOfTraining);
    regenerateEnergy(state,split);
    finishTraining(state,now);
  } else {
    finishTraining(state,now);
  }
  regenerateEnergy(state,now);
  state.health ??= MAX_HEALTH;
  state.healthAt ??= now;
  const { healthTick } = world(state,now);
  const healed = Math.max(0,Math.floor((now - state.healthAt) / healthTick));
  state.health = Math.min(MAX_HEALTH,state.health + healed);
  state.healthAt = state.health === MAX_HEALTH ? now : state.healthAt + healed * healthTick;
  if (state.day !== day(now)) {
    state.day = day(now);
    state.wins = 0;
    state.claimed = false;
  }
}

function regenerateEnergy(state, now) {
  // Split at weather changes, preserving partial regeneration intervals.
  state.at = Math.max(state.at,now - DAY * 4);
  let cursor = state.at;
  while (cursor < now) {
    const { capacity, tick, nextClimate } = world(state,cursor);
    const end = Math.min(now,nextClimate);
    const gained = Math.floor((end - state.at) / tick);
    state.energy = Math.min(capacity,state.energy + gained);
    state.at = state.energy === capacity ? end : state.at + gained * tick;
    cursor = end;
  }
  state.energy = Math.min(state.energy,world(state,now).capacity);
}

export const riskTypes = [
  { id:'jail', label:'prisão', damage:0, duration:120_000, message:'Você foi preso por 2 minutos.' },
  { id:'overdose', label:'overdose', damage:30, duration:180_000, message:'Você ficará em observação por 3 minutos.' },
  { id:'accident', label:'acidente', damage:23, duration:0, message:'Você se feriu em um acidente.' },
  { id:'police', label:'agressão policial', damage:28, duration:75_000, message:'Você sofreu agressão policial e ficará recolhido por 75 segundos.' },
  { id:'fight', label:'ferimento em luta', damage:26, duration:0, message:'Você saiu ferido da luta.' },
];

export function offer(mission, state, now) {
  const vest = mission.gear && state.inventory.includes('vest');
  const arc = mission.gear && state.inventory.includes('arc');
  const wheel = state.profile === 'wheel' && mission.kind === 'drive';
  const ghost = state.profile === 'ghost' && mission.kind === 'stealth';
  const iron = state.profile === 'iron' && mission.kind === 'fight';
  const broker = state.profile === 'broker' && mission.kind === 'trade';
  const skills = state.skills || {};
  const mobility = mission.kind === 'drive' ? skills.mobility || 0 : 0;
  const tactics = mission.kind === 'stealth' ? skills.tactics || 0 : 0;
  const control = mission.kind === 'fight' ? skills.control || 0 : 0;
  const multiplier = broker ? 1.2 : mission.kind === 'drive' && state.pet === 'pigeon' ? 1.1 : 1;
  const gap = Math.max(0,levelOf(state) - mission.level);
  const risks = riskTypes.flatMap((risk) => {
    const chance = Math.max(0,(mission[risk.id] || 0) - (risk.id === 'jail' ? (ghost ? 6 : 0) + tactics * 2 : 0));
    return chance ? [{ ...risk, chance, damage:Math.max(0,risk.damage - (state.inventory.includes('vest') && ['fight','police'].includes(risk.id) ? 8 : 0)) }] : [];
  });
  return {
    ...mission,
    risks,
    energy:mission.energy + world(state,now).cost - (vest ? 4 : 0) - (wheel ? 4 : 0) - mobility,
    chance:Math.min(100,mission.chance + (arc ? 8 : 0) + (iron ? 8 : 0) + control * 2),
    jail:Math.max(0,(mission.jail || 0) - (ghost ? 6 : 0) - tactics * 2),
    cash:Math.floor(mission.cash * multiplier),
    xp:Math.floor(mission.xp * Math.max(0.25,1 - 0.15 * gap)),
  };
}

export function record(state, message) {
  state.feed.unshift(message);
  state.feed.length = Math.min(8, state.feed.length);
  return message;
}
