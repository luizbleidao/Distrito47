import { animals, BET, collectLoot, dropsFor, marketQuotes, settleBet } from './economy.mjs';
import { transaction, row } from './db.mjs';
import { googleEnabled, startGoogle, finishGoogle } from './google.mjs';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { missions, items, profiles, trainings, pets, MAX_TRAINING_RANK, MAX_HEALTH, MIN_RISK_HEALTH, MEDKIT, newState, progression, levelOf, world, refresh, offer, record } from './game.mjs';

const hashPassword = promisify(scrypt);
const sessionAge = 7 * 86_400_000;
const roll = (chance = 0) => randomInt(100) < chance;
const digest = (token) => createHash('sha256').update(token).digest('hex');
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

async function snapshot(client, player, now, message = null) {
  const state = JSON.parse(player.state);
  refresh(state, now);
  const market = await marketQuotes(client,now);
  const board = (await client.query('SELECT id,name,score FROM players ORDER BY score DESC,id LIMIT 20')).rows;
  const gangs = (await client.query(`SELECT g.id,g.name,COUNT(p.id)::integer AS members,COALESCE(SUM(p.score),0)::integer AS score
    FROM gangs g LEFT JOIN players p ON p.gang=g.id GROUP BY g.id ORDER BY score DESC,g.id LIMIT 50`)).rows;
  const ownGang = player.gang ? await row(client,'SELECT id,name FROM gangs WHERE id=$1',[player.gang]) : null;
  return { now, name:player.name, id:player.id, gang:ownGang, state, climate:world(state, now),
    level:levelOf(state), progression:progression(state), profiles, trainings, pets, maxTrainingRank:MAX_TRAINING_RANK, minRiskHealth:MIN_RISK_HEALTH, medkit:MEDKIT, board, gangs, market, betting:{...BET,animals}, missions:missions.map((mission) => ({...offer(mission,state,now),drops:dropsFor(mission.id)})), items, message };
}

function runAction(id, input, now) {
  return transaction(async (client) => {
    const player = await row(client,'SELECT id,name,state,gang FROM players WHERE id=$1 FOR UPDATE',[id]);
    now = Date.now();
    const state = JSON.parse(player.state);
    refresh(state, now);
    function requireAvailable() {
      if (state.until > now) fail(state.penalty + '. Aguarde a liberação.', 409);
    }
    let message;
    const previousLevel = levelOf(state);
    switch (input.action) {
      case 'bet': {
        requireAvailable();
        const stake = input.stake;
        if (!Number.isSafeInteger(stake) || stake < BET.min || stake > BET.max) fail('Aposta fora do limite.');
        if (state.cash < stake) fail('Saldo insuficiente.',409);
        const result = settleBet(input.game,input.pick);
        if (!result) fail('Escolha inválida para esta aposta.');
        const payout = stake * result.multiplier;
        state.cash += payout - stake;
        const hits = result.matches === undefined ? '' : ` · ${result.matches}/4 acertos`;
        message = `${result.name} · Saiu ${result.drawn}${hits} · ${payout ? `Prêmio de R$ ${payout}` : `Sem prêmio (−R$ ${stake})`}.`;
        if (payout) message += ` Saldo da aposta: +R$ ${payout - stake}.`;
        state.lastBet = message;
        break;
      }
      case 'trade': {
        requireAvailable();
        const { id, side, quantity, period } = input;
        if (!['buy','sell'].includes(side) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) fail('Negociação inválida.');
        const market = await marketQuotes(client,now);
        if (period !== market.period) fail('A cotação mudou. Confira os novos valores.',409);
        const good = market.items.find((entry) => entry.id === id);
        if (!good) fail('Item inválido.');
        const owned = state.tradeStock[id] || 0;
        const buying = side === 'buy';
        const total = good[side] * quantity;
        if (buying && (state.cash < total || owned + quantity > market.maxStock)) fail('Saldo ou espaço insuficiente.',409);
        if (!buying && owned < quantity) fail('Estoque insuficiente.',409);
        state.cash += buying ? -total : total;
        state.tradeStock[id] = owned + (buying ? quantity : -quantity);
        message = `${buying ? 'Compra' : 'Venda'} · ${quantity} × ${good.name} por R$ ${total}.`;
        break;
      }
      case 'profile': {
        const profile = profiles.find((entry) => entry.id === input.id);
        if (!profile || state.profile) fail('Perfil indisponível. Cada conta pode escolher uma especialidade.',409);
        state.profile = profile.id;
        message = 'Especialidade escolhida · ' + profile.name;
        break;
      }
      case 'train': {
        requireAvailable();
        const course = trainings.find((entry) => entry.id === input.id);
        if (!course) fail('Treino inválido.');
        if (state.training) fail('Você já tem um treino em andamento.',409);
        if ((state.skills[course.id] || 0) >= MAX_TRAINING_RANK) fail('Graduação máxima atingida.',409);
        if (state.cash < course.cash || state.energy < course.energy) fail('Dinheiro ou energia insuficientes.',409);
        state.cash -= course.cash;
        state.energy -= course.energy;
        state.training = { id:course.id, endsAt:now + course.duration };
        message = 'Treino iniciado · ' + course.name;
        break;
      }
      case 'adopt': {
        const pet = pets.find((entry) => entry.id === input.id);
        if (!pet) fail('Pet inválido.');
        if (state.pet || state.cash < pet.cash) fail('Adoção indisponível.',409);
        if (pet.id === 'cat') state.healthAt = now;
        state.cash -= pet.cash;
        state.pet = pet.id;
        message = 'Pet adotado · ' + pet.name;
        break;
      }
      case 'mission': {
        requireAvailable();
        const base = missions.find((mission) => mission.id === input.id);
        if (!base) fail('Corre inválido.');
        const mission = offer(base,state,now);
        if (levelOf(state) < mission.level || (mission.gang && !player.gang)) fail('Requisitos ainda não atendidos.', 409);
        if (state.energy < mission.energy) fail('Energia insuficiente.', 409);
        if (mission.risks.length && state.health < MIN_RISK_HEALTH) fail('Recupere sua vida antes de tentar esse corre.',409);
        state.energy -= mission.energy;
        let outcome = randomInt(100);
        const incident = mission.risks.find((risk) => {
          outcome -= risk.chance;
          return outcome < 0;
        });
        if (incident) {
          state.health = Math.max(0,state.health - incident.damage);
          const duration = Math.max(incident.duration,state.health === 0 ? 90_000 : 0);
          if (duration) {
            state.until = now + duration;
            state.penalty = state.health === 0 ? 'Em atendimento' : {
              jail:'Preso', overdose:'Em observação após overdose', police:'Recuperando-se de agressão policial',
            }[incident.id];
          }
          if (incident.id === 'overdose') state.energy = 0;
          message = `${mission.name} · ${incident.message}${incident.damage ? ` −${incident.damage} de vida.` : ''}`;
        } else if (roll(mission.chance)) {
          state.cash += mission.cash;
          state.xp += mission.xp;
          state.score += mission.score;
          state.wins++;
          message = `${mission.name} · +R$ ${mission.cash}, +${mission.xp} XP e +${mission.score} influência.`;
          const found = collectLoot(mission.id,state.tradeStock);
          if (found.length) message += ' Você encontrou: ' + found.map(drop => drop.name).join(', ') + '.';

        } else {
          const earned = Math.max(1,Math.floor(mission.xp / 3));
          state.xp += earned;
          message = `${mission.name} · O corre falhou. +${earned} XP pela tentativa.`;
        }
        break;
      }
      case 'heal': {
        if (state.health >= MAX_HEALTH || state.cash < MEDKIT.cash) fail('Primeiros socorros indisponíveis agora.',409);
        const recovered = Math.min(MEDKIT.health,MAX_HEALTH - state.health);
        state.cash -= MEDKIT.cash;
        state.health += recovered;
        message = `Primeiros socorros · +${recovered} de vida.`;
        break;
      }
      case 'meal':
      case 'rest': {
        requireAvailable();
        const meal = input.action === 'meal';
        const cost = meal ? 45 : 0;
        const capacity = world(state,now).capacity;
        if (state.cash < cost || state.energy === capacity || (!meal && state.nextRest > now)) fail('Recuperação indisponível agora.', 409);
        const recovery = Math.min(capacity - state.energy, meal ? 30 : state.inventory.includes('home') ? 40 : 20);
        state.cash -= cost;
        state.energy += recovery;
        if (!meal) state.nextRest = now + 180_000;
        message = `+${recovery} de energia.`;
        break;
      }
      case 'buy': {
        const item = items.find((entry) => entry.id === input.id);
        if (!item || state.inventory.includes(item.id) || state.cash < item.cost) fail('Compra indisponível.', 409);
        state.cash -= item.cost;
        state.inventory.push(item.id);
        if (item.id === 'home') state.at = now;
        message = 'Compra realizada · ' + item.name;
        break;
      }
      case 'daily':
        if (state.wins < 3 || state.claimed) fail('Recompensa diária indisponível.', 409);
        state.claimed = true;
        state.cash += 90;
        state.score += 10;
        message = 'Desafio diário · +R$ 90 e +10 influência.';
        break;
      case 'createGang': {
        const name = cleanName(input.name, 24);
        if (player.gang || state.cash < 120) fail('Criar gangue exige R$ 120 e estar sem gangue.', 409);
        const result = await row(client,'INSERT INTO gangs(name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id',[name]);
        if (!result) fail('Nome de gangue já usado.',409);
        await client.query('UPDATE players SET gang=$1 WHERE id=$2',[result.id,id]);
        player.gang = result.id;
        state.cash -= 120;
        message = 'Gangue criada · ' + name;
        break;
      }
      case 'joinGang': {
        if (player.gang || !Number.isSafeInteger(input.id)) fail('Saia da sua gangue antes de entrar em outra.', 409);
        const gang = await row(client,'SELECT name FROM gangs WHERE id=$1 FOR UPDATE',[input.id]);
        if (!gang) fail('Gangue indisponível.', 404);
        await client.query('UPDATE players SET gang=$1 WHERE id=$2',[input.id,id]);
        player.gang = input.id;
        message = 'Você entrou em ' + gang.name;
        break;
      }
      case 'leaveGang':
        if (!player.gang) fail('Você já está sem gangue.', 409);
        await client.query('SELECT id FROM gangs WHERE id=$1 FOR UPDATE',[player.gang]);
        await client.query('UPDATE players SET gang=NULL WHERE id=$1',[id]);
        await client.query('DELETE FROM gangs WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM players WHERE gang=$1)',[player.gang]);
        player.gang = null;
        message = 'Você saiu da gangue.';
        break;
      default: fail('Ação inválida.');
    }
    if (levelOf(state) > previousLevel) message += ` Você chegou ao nível ${levelOf(state)}.`;
    record(state,message);
    player.state = JSON.stringify(state);
    await client.query('UPDATE players SET state=$1,score=$2 WHERE id=$3',[player.state,state.score,id]);
    return snapshot(client,player,now,message);
  });
}

function cleanName(value, max) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 3 || name.length > max || !/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(name)) fail(`Use 3 a ${max} caracteres, com letras sem acento, números, espaço, hífen ou sublinhado.`);
  return name;
}

async function limitAuth(request, now) {
  const ip = request.headers['x-vercel-forwarded-for'] || request.socket?.remoteAddress || 'unknown';
  const bucket = digest(ip + ':' + Math.floor(now / 60_000));
  const slot = await transaction(async (client) => {
    await client.query('DELETE FROM auth_limits WHERE expires <= $1',[now]);
    return row(client,`INSERT INTO auth_limits VALUES ($1,1,$2)
      ON CONFLICT(bucket) DO UPDATE SET count=auth_limits.count+1 RETURNING count`,[bucket,now + 60_000]);
  });
  if (slot.count > 30) fail('Muitas tentativas. Acesse novamente em um minuto.',429);
}

async function body(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') fail('Envie JSON.', 415);
  if (request.body !== undefined) return validateBody(request.body);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4096) fail('Pedido muito grande.', 413);
    chunks.push(chunk);
  }
  return validateBody(Buffer.concat(chunks).toString());
}

function validateBody(body) {
  try {
    const serialized = typeof body === 'string' ? body : JSON.stringify(body);
    if (Buffer.byteLength(serialized) > 4096) fail('Pedido muito grande.',413);
    const data = JSON.parse(serialized);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    return data;
  } catch (error) {
    if (error.status) throw error;
    fail('JSON inválido.');
  }
}

function cookie(token, age, secure) {
  return `district_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`;
}

async function startSession(player,now,response,secure,extraCookie) {
  const token = randomBytes(32).toString('hex');
  const result = await transaction(async (client) => {
    await client.query('DELETE FROM sessions WHERE expires <= $1',[now]);
    await client.query('INSERT INTO sessions VALUES ($1,$2,$3)',[digest(token),player.id,now + sessionAge]);
    return snapshot(client,player,now);
  });
  const sessionCookie = cookie(token,sessionAge / 1000,secure);
  response.setHeader('Set-Cookie',extraCookie ? [sessionCookie,extraCookie] : sessionCookie);
  return result;
}

async function googlePlayer(subject, now) {
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 47))',[subject]);
    const existing = await row(client,'SELECT id,name,state,gang FROM players WHERE google_sub=$1',[subject]);
    if (existing) return existing;
    for (let attempt = 0; attempt < 5; attempt++) {
      const name = 'Jogador-' + randomBytes(5).toString('hex');
      const player = await row(client,`INSERT INTO players(name,google_sub,state) VALUES ($1,$2,$3)
        ON CONFLICT DO NOTHING RETURNING id,name,state,gang`,[name,subject,JSON.stringify(newState(now))]);
      if (player) return player;
    }
    throw new Error('Could not assign Google player name');
  });
}

export default async function serve(request, response) {
  const now = Date.now();
  const url = new URL(request.url,'http://localhost');
  const path = url.pathname === '/api/dispatch' ? '/api/' + url.searchParams.get('operation') : url.pathname;
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Referrer-Policy','same-origin');
  const secure = request.headers['x-forwarded-proto'] === 'https' || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || '');
  const send = (status,data) => {
    response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    response.end(JSON.stringify(data));
  };
  try {
    if (request.method === 'GET' && path === '/api/config') return send(200,{google:googleEnabled()});
    if (request.method === 'GET' && path === '/api/google') {
      if (!googleEnabled()) fail('Login Google indisponível.',503);
      const redirect = startGoogle(secure);
      response.writeHead(302,{'Location':redirect.location,'Set-Cookie':redirect.cookie,'Cache-Control':'no-store'});
      return response.end();
    }
    if (request.method === 'GET' && path === '/api/google-callback') {
      if (!googleEnabled()) fail('Login Google indisponível.',503);
      try {
        const identity = await finishGoogle(url,request.headers,secure);
        const player = await googlePlayer(identity.subject,now);
        await startSession(player,now,response,secure,identity.cookie);
        response.writeHead(303,{'Location':'/','Cache-Control':'no-store'});
      } catch {
        response.writeHead(303,{'Location':'/?login=google-error','Cache-Control':'no-store'});
      }
      return response.end();
    }
    if (request.method === 'POST' && request.headers['sec-fetch-site'] === 'cross-site') fail('Origem inválida.',403);
    if (request.method === 'POST' && ['/api/register','/api/login'].includes(path)) {
      await limitAuth(request,now);
      const input = await body(request);
      const name = cleanName(input.name,20);
      if (typeof input.password !== 'string' || input.password.length < 10 || input.password.length > 128) fail('A senha deve ter de 10 a 128 caracteres.');
      let player;
      if (path === '/api/register') {
        const salt = randomBytes(16).toString('hex');
        const hash = (await hashPassword(input.password,salt,64)).toString('hex');
        player = await transaction((client) => row(client,`INSERT INTO players(name,salt,hash,state)
          VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,name,state,gang`,[name,salt,hash,JSON.stringify(newState(now))]));
        if (!player) fail('Esse nome de jogador já existe.',409);
      } else {
        player = await transaction((client) => row(client,'SELECT id,name,state,gang,salt,hash FROM players WHERE lower(name)=lower($1)',[name]));
        const hash = await hashPassword(input.password,player?.salt || 'district47-dummy',64);
        if (!player?.hash || !timingSafeEqual(hash,Buffer.from(player.hash,'hex'))) fail('Usuário ou senha inválidos.',401);
      }
      return send(200,await startSession(player,now,response,secure));
    }
    const token = /(?:^|;\s*)district_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
    if (request.method === 'POST' && path === '/api/logout') {
      if (token) await transaction((client) => client.query('DELETE FROM sessions WHERE token=$1',[digest(token)]));
      response.setHeader('Set-Cookie',cookie('',0,secure));
      return send(200,{ok:true});
    }
    if ((request.method === 'GET' && path === '/api/state') || (request.method === 'POST' && path === '/api/action')) {
      if (!token) fail('Entre na sua conta.',401);
      const player = await transaction((client) => row(client,`SELECT p.id,p.name,p.state,p.gang FROM sessions s
        JOIN players p ON p.id=s.player WHERE s.token=$1 AND s.expires>$2`,[digest(token),now]));
      if (!player) fail('Entre na sua conta.',401);
      return send(200,path === '/api/state' ? await transaction((client) => snapshot(client,player,now))
        : await runAction(player.id,await body(request),Date.now()));
    }
    fail('Página indisponível.',404);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent) send(error.status || 500,{error:error.status ? error.message : 'Erro interno. Tente novamente.'});
  }
}
