import { randomInt } from 'node:crypto';
import { row } from './db.mjs';

const PERIOD = 30 * 60_000;
export const MAX_STOCK = 99;
export const BET = { min:5, max:100 };
export const animals = ['Onça','Arara','Lobo','Tatu','Capivara','Coruja','Jacaré','Raposa'];
export const goods = [
  { id:'bruma', name:'Bruma Azul', type:'Droga fictícia', dealer:'Vulto', base:62 },
  { id:'sal', name:'Sal de Neon', type:'Droga fictícia', dealer:'Vulto', base:104 },
  { id:'chip', name:'Chip industrial', type:'Peça rara', dealer:'Mecânica Íris', base:54 },
  { id:'watch', name:'Relógio de coleção', type:'Objeto valioso', dealer:'Avaliador do cais', base:128 },
  { id:'gem', name:'Âmbar do cais', type:'Pedra rara', dealer:'Avaliador do cais', base:218 },
];

const loot = {
  repair: [['chip',24]],
  delivery: [['chip',10],['bruma',8]],
  race: [['watch',18]],
  vault: [['watch',20],['gem',9]],
  club: [['bruma',20],['sal',13]],
  terminal: [['sal',23],['chip',18]],
  auction: [['gem',24],['watch',20]],
  dock: [['sal',22],['gem',15]],
  tower: [['gem',30]],
};

export function dropsFor(missionId) {
  return (loot[missionId] || []).map(([id,chance]) => ({id,name:goods.find(good => good.id === id).name,chance}));
}

export function collectLoot(missionId, stock, draw = randomInt) {
  return dropsFor(missionId).filter((drop) => {
    if ((stock[drop.id] || 0) >= MAX_STOCK || draw(100) >= drop.chance) return false;
    stock[drop.id] = (stock[drop.id] || 0) + 1;
    return true;
  });
}

export async function marketQuotes(client, now) {
  const period = Math.floor(now / PERIOD);
  let saved = await row(client,'SELECT prices FROM market_quotes WHERE period=$1',[period]);
  if (!saved) {
    const prices = Object.fromEntries(goods.map((good) => [
      good.id,Math.max(1,Math.round(good.base * randomInt(70,136) / 100)),
    ]));
    saved = await row(client,`INSERT INTO market_quotes(period,prices) VALUES ($1,$2)
      ON CONFLICT DO NOTHING RETURNING prices`,[period,JSON.stringify(prices)]);
    saved ??= await row(client,'SELECT prices FROM market_quotes WHERE period=$1',[period]);
  }
  return { period, nextAt:(period + 1) * PERIOD, maxStock:MAX_STOCK, items:goods.map(({base,...good}) => ({
    ...good,buy:saved.prices[good.id],sell:Math.floor(saved.prices[good.id] * 0.84),
  })) };
}

export function settleBet(game, pick, draw = randomInt) {
  switch (game) {
    case 'roulette': {
      if (pick !== 'even' && pick !== 'odd') return null;
      const number = draw(13);
      const winning = number > 0 && (number % 2 === 0 ? 'even' : 'odd') === pick;
      return { name:'Roleta do Cais', drawn:String(number), multiplier:winning ? 2 : 0 };
    }
    case 'animal': {
      if (!animals.includes(pick)) return null;
      const animal = animals[draw(animals.length)];
      return { name:'Bicho do Cais', drawn:animal, multiplier:animal === pick ? 7 : 0 };
    }
    case 'lottery': {
      if (!Array.isArray(pick) || pick.length !== 4 || new Set(pick).size !== 4
        || !pick.every(number => Number.isSafeInteger(number) && number >= 1 && number <= 24)) return null;
      const pool = Array.from({length:24},(_,index) => index + 1);
      const numbers = Array.from({length:4},() => pool.splice(draw(pool.length),1)[0]).sort((a,b) => a-b);
      const matches = numbers.filter(number => pick.includes(number)).length;
      return { name:'Grande-Sena do Distrito', drawn:numbers.join(', '), matches, multiplier:[0,0,5,35,1000][matches] };
    }
    default:
      return null;
  }
}
