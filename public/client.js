const $ = (id) => document.getElementById(id);
const route = location.pathname.replace(/^\/|\/$/g,'');
const navigation = document.querySelector('.district-nav');
const activeLink = [...navigation.querySelectorAll('a')].find((link) => link.pathname === '/' + route);
const isHome = route === '';
if (activeLink) activeLink.setAttribute('aria-current','page');
$('home-hero').hidden = !isHome;
$('news').hidden = !isHome;
$('home-layout').classList.toggle('home-layout',isHome);
$('page-title').hidden = isHome;
if (!isHome && activeLink) {
  $('page-title').textContent = activeLink.textContent;
  document.title = `${activeLink.textContent} · Distrito 47`;
}
const area = [...document.querySelectorAll('[data-area]')].find((section) => section.dataset.area === route);
if (area) area.hidden = false;

const money = new Intl.NumberFormat('pt-BR',{ style:'currency', currency:'BRL', maximumFractionDigits:0 });
let data;
let busy = false;
let refreshing = false;
let revision = 0;

async function api(path, input) {
  const response = await fetch('/api/' + path,input === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(input)
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error),{ status:response.status });
  return result;
}

function note(element, message, error = false) {
  element.textContent = message;
  element.dataset.error = error;
}

function button(label, disabled, onClick) {
  const control = document.createElement('button');
  control.className = 'action';
  control.textContent = label;
  control.disabled = disabled;
  control.addEventListener('click',onClick);
  return control;
}

function card(icon, title, description, details, control) {
  const row = document.createElement('article');
  row.className = 'mission';
  const mark = document.createElement('span');
  mark.className = 'icon';
  mark.setAttribute('aria-hidden','true');
  mark.textContent = icon;
  const body = document.createElement('div');
  const heading = document.createElement('h3');
  heading.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.textContent = description;
  const metadata = document.createElement('span');
  metadata.className = 'mono muted';
  metadata.textContent = details;
  body.append(heading,paragraph,metadata);
  row.append(mark,body,control);
  return row;
}

function rank(list, member = false) {
  if (!list.length) {
    const empty = document.createElement('li');
    empty.textContent = 'Nenhuma gangue criada.';
    return [empty];
  }
  return list.map((entry,index) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'rank-name';
    label.textContent = `${index + 1}. ${entry.name}${member ? ` · ${entry.members} integrante(s)` : ''}`;
    const points = document.createElement('span');
    points.className = 'mono';
    points.textContent = entry.score;
    row.append(label,points);
    if (member && !data.gang) row.append(button('Entrar',false,() => action('joinGang',{id:entry.id})));
    if (entry.id === (member ? data.gang?.id : data.id)) row.className = 'gold';
    return row;
  });
}

function renderMarket() {
  if (!data?.market) return;
  const {market,state,now} = data;
  const restriction = state.until > now;
  const quantity = $('trade-quantity').valueAsNumber;
  const invalid = !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20;
  $('market-clock').textContent = 'Próxima cotação às ' + new Date(market.nextAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  $('market-items').replaceChildren(...market.items.map((good) => {
    const owned = state.tradeStock[good.id] || 0;
    const controls = document.createElement('div');
    controls.className = 'actions trade-actions';
    for (const [side,label] of [['buy','Comprar'],['sell','Vender']]) {
      const total = good[side] * quantity;
      const blocked = side === 'buy' ? state.cash < total || owned + quantity > market.maxStock : owned < quantity;
      const trade = button(label,restriction || invalid || blocked,
        () => action('trade',{id:good.id,side,quantity,period:market.period}));
      trade.setAttribute('aria-label',`${label} ${good.name}${invalid ? '' : ` por ${money.format(total)}`}`);
      controls.append(trade);
    }
    return card('◇',good.name,`${good.dealer} · ${good.type} · Estoque ${owned}/${market.maxStock}`,
      `Compra ${money.format(good.buy)} · Venda ${money.format(good.sell)} por unidade`,controls);
  }));
}

function initializeCasino() {
  const grid = $('lottery-grid');
  for (let number = 1; number <= 24; number++) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.name = 'pick';
    box.value = number;
    const text = document.createElement('span');
    text.textContent = number;
    label.append(box,text);
    grid.append(label);
  }
  grid.addEventListener('change',() => {
    const selected = grid.querySelectorAll(':checked').length;
    $('lottery-count').textContent = `Números · ${selected}/4`;
    grid.querySelectorAll('input:not(:checked)').forEach((box) => { box.disabled = selected === 4; });
  });
  document.querySelectorAll('.wager').forEach((form) => {
    form.addEventListener('submit',(event) => {
      event.preventDefault();
      if (!data) return;
      const status = form.querySelector('[role=status]');
      const fields = new FormData(form);
      const game = form.dataset.game;
      const pick = game === 'lottery' ? fields.getAll('pick').map(Number) : fields.get('pick');
      if (game === 'lottery' && pick.length !== 4) {
        note(status,'Marque quatro números diferentes.',true);
        return;
      }
      action('bet',{game,pick,stake:Number(fields.get('stake'))},status);
    });
  });
}

function display(next) {
  data = next;
  $('auth').hidden = Boolean(data);
  $('dashboard').hidden = !data;
  $('logout').hidden = !data;
  if (!data) return;
  const {state, climate, name, level, now, gang, progression} = data;
  const penalty = state.until > now;
  $('climate').textContent = `${climate.name} · Limite de ${climate.capacity} EN · ${climate.cost ? `+${climate.cost} EN por corre` : 'Custo normal nos corres'} · Próximo clima à meia-noite UTC`;
  $('energy').textContent = `${state.energy}/${climate.capacity}`;
  $('energy-bar').style.width = `${100 * state.energy / climate.capacity}%`;
  $('recovery').textContent = state.energy === climate.capacity ? 'Energia cheia' : `+1 a cada minuto`;
  $('health').textContent = `${state.health}/${climate.maxHealth}`;
  $('health-bar').style.width = `${100 * state.health / climate.maxHealth}%`;
  $('health-recovery').textContent = state.health === climate.maxHealth ? 'Vida cheia' : `+1 a cada ${climate.healthTick / 1000}s`;
  $('cash').textContent = money.format(state.cash);
  $('level').textContent = level;
  $('xp').textContent = `${progression.earned}/${progression.required} XP`;
  $('xp-bar').style.width = `${100 * progression.earned / progression.required}%`;
  if (route === 'perfil') {
    const profile = data.profiles.find((entry) => entry.id === state.profile);
    $('profile-details').textContent = profile
      ? `${profile.name} · ${profile.description}`
      : 'Escolha uma especialidade permanente para este personagem.';
    $('profiles').replaceChildren(...(profile ? [] : data.profiles.map((entry) => {
      const tile = document.createElement('div');
      tile.className = 'profile-tile';
      const name = document.createElement('h3');
      name.textContent = entry.mark + ' ' + entry.name;
      const description = document.createElement('p');
      description.className = 'mini muted';
      description.textContent = entry.description;
      const choose = button('Escolher',false,() => {
        if (window.confirm(`Escolher ${entry.name} como especialidade permanente?`)) action('profile',{id:entry.id});
      });
      choose.setAttribute('aria-label','Escolher ' + entry.name);
      tile.append(name,description,choose);
      return tile;
    })));
  }
  $('score').textContent = state.score;
  $('player').textContent = name;
  if (route === 'corres') {
    $('restriction').hidden = !penalty;
    $('restriction').textContent = penalty ? `${state.penalty} · faltam ${Math.ceil((state.until - now) / 1000)}s` : '';
    const missionRows = data.missions.map((mission) => {
      const blocked = penalty ? 'Aguarde' : level < mission.level ? `Nível ${mission.level}`
        : mission.gang && !gang ? 'Requer gangue' : mission.risks.length && state.health < data.minRiskHealth
          ? 'Vida baixa' : mission.energy > state.energy ? 'Sem energia' : '';
      const risk = mission.risks.map((entry) =>
        `${entry.chance}% ${entry.label}${entry.damage ? ` (−${entry.damage} PV)` : ''}`).join(' · ');
      const riskTotal = mission.risks.reduce((total,entry) => total + entry.chance,0);
      const success = Math.round(mission.chance * (100 - riskTotal) / 100);
      return card(({drive:'↯',stealth:'◈',fight:'✦',trade:'≋'})[mission.kind],mission.name,`${success}% de êxito${risk ? ` · ${risk}` : ''}${mission.drops.length ? ` · Achados no êxito: ${mission.drops.map(drop => `${drop.name} ${drop.chance}%`).join(', ')}` : ''}`,`${mission.energy} EN · ${money.format(mission.cash)} · ${mission.xp} XP · ${mission.score} INF`,
        button(blocked || 'Jogar',Boolean(blocked),() => action('mission',{id:mission.id})));
    });
    $('missions').replaceChildren(...missionRows);
  }
  if (route === 'mercado') {
    $('shop').replaceChildren(...data.items.map((item) => {
      const owned = state.inventory.includes(item.id);
      return card('◇',item.name,item.description,`${item.type} · ${money.format(item.cost)}`,
        button(owned ? 'Comprado' : 'Comprar',owned || state.cash < item.cost,() => action('buy',{id:item.id})));
    }));
  }
  if (route === 'apoio') {
    const rest = Math.max(0,Math.ceil((state.nextRest - now) / 1000));
    $('rest-details').textContent = `Refeição: +30 EN. Descanso: +${state.inventory.includes('home') ? 40 : 20} EN a cada 3 min.` + (rest ? ` Disponível em ${rest}s.` : '');
    document.querySelector('[data-action=rest]').disabled = penalty || rest > 0 || state.energy >= climate.capacity;
    $('health-details').textContent = `Primeiros socorros recuperam até ${data.medkit.health} de vida por ${money.format(data.medkit.cash)}. Corres perigosos exigem pelo menos ${data.minRiskHealth} de vida.`;
    document.querySelector('[data-action=heal]').disabled = state.health >= climate.maxHealth || state.cash < data.medkit.cash;
    document.querySelector('[data-action=meal]').disabled = penalty || state.cash < 45 || state.energy >= climate.capacity;
  }
  if (route === 'desafios') {
    $('daily-details').textContent = state.claimed ? 'Prêmio resgatado. Um novo desafio começa à meia-noite UTC.' : `${Math.min(state.wins,3)}/3 corres bem-sucedidos · R$ 90 e 10 de influência.`;
    document.querySelector('[data-action=daily]').disabled = state.claimed || state.wins < 3;
  }
  if (route === 'gangues') {
    $('membership').textContent = gang ? 'Sua gangue · ' + gang.name : 'Crie uma gangue ou entre em uma existente. O ranking soma a influência dos integrantes.';
    $('create-gang').hidden = Boolean(gang);
    $('create-gang').querySelector('button').disabled = state.cash < 120;
    document.querySelector('[data-action=leaveGang]').hidden = !gang;
    $('gangs').replaceChildren(...rank(data.gangs,true));
  }
  if (route === 'negociacoes') renderMarket();
  if (route === 'cassino') {
    if (!$('animal-pick').options.length) {
      for (const animal of data.betting.animals) $('animal-pick').add(new Option(animal,animal));
    }
    document.querySelectorAll('.wager button').forEach((control) => {
      control.disabled = penalty || state.cash < data.betting.min;
    });
    $('last-bet').hidden = !state.lastBet;
    $('last-bet').textContent = state.lastBet || '';
  }
  if (route === 'treinos') {
    const active = state.training;
    const status = $('training-status');
    status.hidden = !active;
    if (active) {
      const course = data.trainings.find((entry) => entry.id === active.id);
      const remaining = Math.ceil((active.endsAt - now) / 1000);
      status.textContent = `${course.name} · termina em ${Math.floor(remaining / 60)} min ${remaining % 60} s, às ${new Date(active.endsAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}.`;
    }
    $('trainings').replaceChildren(...data.trainings.map((course) => {
      const rank = state.skills[course.id] || 0;
      const label = rank >= data.maxTrainingRank ? 'No máximo' : penalty ? 'Aguarde' : active ? 'Treino em curso'
        : state.cash < course.cash || state.energy < course.energy ? 'Recursos insuficientes' : 'Iniciar treino';
      return card('↗',course.name,course.description,
        `${course.duration / 60_000} min · ${money.format(course.cash)} · ${course.energy} EN · Graduação ${rank}/${data.maxTrainingRank}`,
        button(label,label !== 'Iniciar treino',() => action('train',{id:course.id})));
    }));
  }
  if (route === 'pets') {
    const companion = data.pets.find((entry) => entry.id === state.pet);
    $('pet-status').textContent = companion
      ? `Seu companheiro · ${companion.name}. ${companion.description}`
      : 'Cada personagem pode adotar um companheiro permanente.';
    $('pets').replaceChildren(...data.pets.map((pet) => {
      const label = companion?.id === pet.id ? 'Adotado' : 'Adotar';
      return card(pet.mark,pet.name,pet.description,money.format(pet.cash),
        button(label,Boolean(companion) || state.cash < pet.cash,() => {
          if (window.confirm(`Adotar ${pet.name} como seu companheiro permanente?`)) action('adopt',{id:pet.id});
        }));
    }));
  }
  if (route === 'ranking') $('board').replaceChildren(...rank(data.board));
  if (route === 'atividade') $('feed').replaceChildren(...(state.feed.length ? state.feed : ['Escolha um corre para começar.']).map((entry) => {
      const item = document.createElement('li');
      item.textContent = entry;
      return item;
    }));
  }
  
  async function action(type, extras = {}, status = $('feedback')) {
    if (busy) return;
    busy = true;
    revision++;
    try {
      const next = await api('action',{action:type,...extras});
      display(next);
      note(status,next.message);
    } catch (error) {
      if (error.status === 401) display(null);
      note(data ? $('feedback') : $('auth-feedback'),error.message,true);
    } finally {
      busy = false;
  }
}

$('account').addEventListener('submit',async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  revision++;
  const fields = new FormData(event.currentTarget);
  try {
    display(await api(event.submitter?.value || 'login',Object.fromEntries(fields)));
    $('account').reset();
    note($('auth-feedback'),'');
  } catch (error) {
    note($('auth-feedback'),error.message,true);
  } finally {
    busy = false;
  }
});
$('create-gang').addEventListener('submit',(event) => {
  event.preventDefault();
  action('createGang',{name:new FormData(event.currentTarget).get('name')});
});
document.querySelectorAll('[data-action]').forEach((control) => {
  control.addEventListener('click',() => action(control.dataset.action));
});
$('logout').addEventListener('click',async () => {
  if (busy) return;
  busy = true;
  revision++;
  try {
    await api('logout',{});
    display(null);
    note($('feedback'),'');
  } catch (error) {
    note($('feedback'),error.message,true);
  } finally {
    busy = false;
  }
});

async function refresh() {
  if (busy || refreshing) return;
  refreshing = true;
  const currentRevision = revision;
  try {
    const next = await api('state');
    if (!busy && currentRevision === revision) display(next);
  } catch (error) {
    if (busy || currentRevision !== revision) return;
    if (error.status === 401 && data) {
      display(null);
      note($('auth-feedback'),'Sessão encerrada. Entre novamente.',true);
    } else if (error.status !== 401) {
      note(data ? $('feedback') : $('auth-feedback'),'Conexão indisponível. Tente novamente.',true);
    }
  } finally {
    refreshing = false;
  }
}
if (route === 'cassino') initializeCasino();
if (route === 'negociacoes') $('trade-quantity').addEventListener('input',renderMarket);
$('account').querySelectorAll('button').forEach((control) => { control.disabled = false; });
if (new URLSearchParams(location.search).get('login') === 'google-error') {
  note($('auth-feedback'),'Não foi possível entrar com Google. Tente novamente.',true);
  history.replaceState(null,'',location.pathname);
}
api('config').then(({google}) => { $('google-login').hidden = !google; }).catch(() => {});
refresh();
setInterval(() => {
  if (data && !document.hidden && !document.activeElement?.matches('#missions button, #shop button, #gangs button, #profiles button, #trainings button, #pets button, #market-items button')) refresh();
},5000);
