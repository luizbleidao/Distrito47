import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import handler from './lib/handler.mjs';

const files = new Map([
  ['/', ['text/html; charset=utf-8','index.html']],
  ...["corres", "perfil", "mercado", "gangues", "ranking", "apoio", "desafios", "atividade", "treinos", "pets", "cassino", "negociacoes"].map((route) => ['/' + route, ['text/html; charset=utf-8','index.html']]),
  ['/district.css', ['text/css; charset=utf-8','district.css']],
  ['/client.js', ['text/javascript; charset=utf-8','client.js']],
  ['/hero.webp', ['image/webp','hero.webp']],
]);

createServer((request,response) => {
  const file = request.method === 'GET' && files.get(new URL(request.url,'http://localhost').pathname);
  if (!file) return handler(request,response);
  const [type,name] = file;
  response.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff'});
  response.end(readFileSync(new URL('./public/' + name,import.meta.url)));
}).listen(Number(process.env.PORT || 3000),'127.0.0.1');
